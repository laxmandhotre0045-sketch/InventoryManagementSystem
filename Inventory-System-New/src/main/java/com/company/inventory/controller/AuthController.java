package com.company.inventory.controller;

import java.time.Duration;
import java.util.Locale;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.AccountSecurityDtos.BackupCodesResponse;
import com.company.inventory.dto.AccountSecurityDtos.ChangePasswordRequest;
import com.company.inventory.dto.AccountSecurityDtos.CodeRequest;
import com.company.inventory.dto.AccountSecurityDtos.ForgotPasswordRequest;
import com.company.inventory.dto.AccountSecurityDtos.PasswordRequest;
import com.company.inventory.dto.AccountSecurityDtos.ResetPasswordRequest;
import com.company.inventory.dto.AccountSecurityDtos.SecurityOverview;
import com.company.inventory.dto.AccountSecurityDtos.TwoFactorLoginRequest;
import com.company.inventory.dto.AccountSecurityDtos.TwoFactorSetupResponse;
import com.company.inventory.dto.AuthRequest;
import com.company.inventory.dto.AuthResponse;
import com.company.inventory.dto.request.SignupRequest;
import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.entity.Role;
import com.company.inventory.entity.User;
import com.company.inventory.repository.UserRepository;
import com.company.inventory.security.JwtService;
import com.company.inventory.security.LoginGuard;
import com.company.inventory.security.PermissionResolver;
import com.company.inventory.service.AccountSecurityService;
import com.company.inventory.service.CompanyService;
import com.company.inventory.tenant.TenantContext;

import io.jsonwebtoken.Claims;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/auth")
public class AuthController {

    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final CompanyService companyService;
    private final PermissionResolver permissionResolver;
    private final LoginGuard loginGuard;
    private final AccountSecurityService security;

    /** Company security policy (E4): network allow-list, password rules, forced 2FA. */
    @org.springframework.beans.factory.annotation.Autowired
    private com.company.inventory.securitycenter.SecurityPolicyService policies;

    /** Self-service company sign-up. Turn off with SIGNUP_ENABLED=false for invite-only installs. */
    @Value("${app.signup.enabled:true}")
    private boolean signupEnabled;

    public AuthController(AuthenticationManager authenticationManager,
                          JwtService jwtService,
                          UserRepository userRepository,
                          PasswordEncoder passwordEncoder,
                          CompanyService companyService,
                          PermissionResolver permissionResolver,
                          LoginGuard loginGuard,
                          AccountSecurityService security) {
        this.permissionResolver = permissionResolver;
        this.authenticationManager = authenticationManager;
        this.jwtService = jwtService;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.companyService = companyService;
        this.loginGuard = loginGuard;
        this.security = security;
    }

    // ---- sign in ---------------------------------------------------------------------------

    /**
     * Step one of sign-in. Wrong passwords count towards a 15-minute lock (5 per account,
     * 30 per network). Accounts with two-step sign-in get a challenge instead of a token.
     */
    @PostMapping("/login")
    public ResponseEntity<?> login(@Valid @RequestBody AuthRequest request, HttpServletRequest http) {
        String email = request.getEmail().trim();
        String ip = AccountSecurityService.clientIp(http);
        loginGuard.checkLogin(email, ip);
        try {
            authenticationManager.authenticate(new UsernamePasswordAuthenticationToken(email, request.getPassword()));
        } catch (BadCredentialsException ex) {
            int left = loginGuard.recordFailure(email, ip);
            User known = userRepository.findByEmail(email).orElse(null);
            security.recordEvent(known, email, false, "BAD_PASSWORD", http);
            String message = left == 0
                    ? "Too many failed sign-in attempts. Your account is locked for 15 minutes."
                    : left <= 2 ? "Invalid email or password. " + left + (left == 1 ? " attempt" : " attempts")
                            + " left before the account is locked for 15 minutes."
                    : "Invalid email or password";
            return ResponseEntity.status(left == 0 ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.UNAUTHORIZED)
                    .body(ApiResponse.failure(message, null));
        } catch (DisabledException ex) {
            security.recordEvent(userRepository.findByEmail(email).orElse(null), email, false, "DISABLED", http);
            throw ex;
        }

        User user = userRepository.findByEmail(email).orElseThrow();
        if (!policies.ipAllowed(user.getCompanyId(), ip)) {
            security.recordEvent(user, email, false, "IP_BLOCKED", http);
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(ApiResponse.failure(
                    "Your company only allows sign-in from approved networks, and " + ip + " is not one of them.", null));
        }
        if (user.isTwoFactorEnabled()) {
            AuthResponse challenge = new AuthResponse();
            challenge.setEmail(user.getEmail());
            challenge.setTwoFactorRequired(true);
            challenge.setChallengeToken(jwtService.generateTwoFactorChallenge(user.getEmail(), user.currentTokenVersion()));
            return ResponseEntity.ok(challenge);
        }
        loginGuard.recordSuccess(email);
        security.recordEvent(user, email, true, "OK", http);
        return ResponseEntity.ok(tokenFor(user));
    }

    /** Step two: the authenticator-app code (or a one-time backup code). */
    @PostMapping("/login/2fa")
    public ResponseEntity<?> loginTwoFactor(@Valid @RequestBody TwoFactorLoginRequest request, HttpServletRequest http) {
        Claims claims;
        try {
            claims = jwtService.parse(request.challengeToken());
        } catch (RuntimeException ex) {
            return unauthorized("Your sign-in has expired. Enter your password again.");
        }
        if (!JwtService.PURPOSE_TWO_FACTOR.equals(claims.get(JwtService.PURPOSE))) {
            return unauthorized("Your sign-in has expired. Enter your password again.");
        }
        String email = claims.getSubject();
        String ip = AccountSecurityService.clientIp(http);
        loginGuard.checkLogin(email, ip);
        User user = userRepository.findByEmail(email).orElse(null);
        if (user == null || !user.isEnabled() || user.currentTokenVersion() != JwtService.tokenVersionOf(claims)) {
            return unauthorized("Your sign-in has expired. Enter your password again.");
        }
        if (!policies.ipAllowed(user.getCompanyId(), ip)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(ApiResponse.failure(
                    "Your company only allows sign-in from approved networks, and " + ip + " is not one of them.", null));
        }
        if (!security.verifySecondFactor(user, request.code())) {
            int left = loginGuard.recordFailure(email, ip);
            security.recordEvent(user, email, false, "BAD_CODE", http);
            return ResponseEntity.status(left == 0 ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.UNAUTHORIZED)
                    .body(ApiResponse.failure(left == 0
                            ? "Too many wrong codes. Your account is locked for 15 minutes."
                            : "That code is not right. Use the newest code from your app, or a backup code.", null));
        }
        loginGuard.recordSuccess(email);
        security.recordEvent(user, email, true, "OK_2FA", http);
        return ResponseEntity.ok(tokenFor(user));
    }

    /** Creates a new company with the caller as its owner, and signs them straight in. */
    @PostMapping("/signup")
    public ResponseEntity<?> signup(@Valid @RequestBody SignupRequest request, HttpServletRequest http) {
        if (!signupEnabled) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(ApiResponse.failure("Sign-up is disabled on this server. Ask your administrator for an account.", null));
        }
        loginGuard.throttle("signup", AccountSecurityService.clientIp(http), 5, Duration.ofHours(1),
                "Too many new companies created from this network.");
        User owner = companyService.signup(request);
        security.recordEvent(owner, owner.getEmail(), true, "SIGNUP", http);
        return ResponseEntity.status(HttpStatus.CREATED).body(tokenFor(owner));
    }

    // ---- forgotten password ------------------------------------------------------------------

    @PostMapping("/forgot-password")
    public ResponseEntity<ApiResponse<Void>> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request,
                                                            HttpServletRequest http) {
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        loginGuard.throttle("forgot-ip", AccountSecurityService.clientIp(http), 10, Duration.ofMinutes(15),
                "Too many reset requests.");
        loginGuard.throttle("forgot-email", email, 3, Duration.ofHours(1),
                "A reset was requested for this email recently.");
        security.requestReset(email, http);
        return ResponseEntity.ok(ApiResponse.success(
                "If that email has an account, a reset link is on its way. No email? Ask your administrator for a reset link.",
                null));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<?> resetPassword(@Valid @RequestBody ResetPasswordRequest request, HttpServletRequest http) {
        loginGuard.throttle("reset-ip", AccountSecurityService.clientIp(http), 20, Duration.ofMinutes(15),
                "Too many attempts.");
        User user = security.resetPassword(request.token(), request.password());
        loginGuard.recordSuccess(user.getEmail());
        security.recordEvent(user, user.getEmail(), true, "PASSWORD_RESET", http);
        return ResponseEntity.ok(ApiResponse.success("Password changed. Sign in with your new password.", null));
    }

    // ---- the signed-in account -----------------------------------------------------------------

    /**
     * The signed-in account as the UI needs it (no new token). Called on page load so a role
     * changed by the owner takes effect in the UI without signing out.
     */
    @GetMapping("/me")
    public ResponseEntity<AuthResponse> me(Authentication authentication) {
        return ResponseEntity.ok(describe(current(authentication), null));
    }

    /**
     * A fresh token for someone still signed in. The app calls this while it is being used,
     * so a session lasts as long as people keep working instead of ending a fixed hour after
     * sign-in. The role is read again from the account, and a suspended account is refused.
     * The new token keeps the account's token version, so "sign out everywhere" still applies.
     */
    @PostMapping("/refresh")
    public ResponseEntity<AuthResponse> refresh(Authentication auth) {
        User user = auth == null ? null : userRepository.findByEmail(auth.getName()).orElse(null);
        if (user == null || !user.isEnabled()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        return ResponseEntity.ok(tokenFor(user));
    }

    @GetMapping("/security")
    public ResponseEntity<SecurityOverview> securityOverview(Authentication authentication) {
        return ResponseEntity.ok(security.overview(current(authentication)));
    }

    /** Changes the password; other devices are signed out, this one gets a fresh token. */
    @PostMapping("/security/password")
    public ResponseEntity<AuthResponse> changePassword(@Valid @RequestBody ChangePasswordRequest request,
                                                       Authentication authentication, HttpServletRequest http) {
        User user = security.changePassword(current(authentication), request.currentPassword(), request.newPassword());
        security.recordEvent(user, user.getEmail(), true, "PASSWORD_CHANGED", http);
        return ResponseEntity.ok(tokenFor(user));
    }

    /** Signs out every device (including old tokens); this device gets a fresh token. */
    @PostMapping("/security/logout-all")
    public ResponseEntity<AuthResponse> logoutEverywhere(Authentication authentication, HttpServletRequest http) {
        User user = security.signOutEverywhere(current(authentication));
        security.recordEvent(user, user.getEmail(), true, "SIGNED_OUT_ALL", http);
        return ResponseEntity.ok(tokenFor(user));
    }

    @PostMapping("/security/2fa/setup")
    public ResponseEntity<TwoFactorSetupResponse> setupTwoFactor(Authentication authentication) {
        return ResponseEntity.ok(security.setupTwoFactor(current(authentication)));
    }

    @PostMapping("/security/2fa/enable")
    public ResponseEntity<BackupCodesResponse> enableTwoFactor(@Valid @RequestBody CodeRequest request,
                                                               Authentication authentication, HttpServletRequest http) {
        User user = current(authentication);
        BackupCodesResponse codes = security.enableTwoFactor(user, request.code());
        security.recordEvent(user, user.getEmail(), true, "2FA_ON", http);
        return ResponseEntity.ok(codes);
    }

    @PostMapping("/security/2fa/disable")
    public ResponseEntity<ApiResponse<Void>> disableTwoFactor(@Valid @RequestBody PasswordRequest request,
                                                              Authentication authentication, HttpServletRequest http) {
        User user = security.disableTwoFactor(current(authentication), request.password());
        security.recordEvent(user, user.getEmail(), true, "2FA_OFF", http);
        return ResponseEntity.ok(ApiResponse.success("Two-step sign-in is off", null));
    }

    @PostMapping("/security/2fa/backup-codes")
    public ResponseEntity<BackupCodesResponse> newBackupCodes(@Valid @RequestBody PasswordRequest request,
                                                              Authentication authentication) {
        return ResponseEntity.ok(security.regenerateBackupCodes(current(authentication), request.password()));
    }

    // ---- administration -------------------------------------------------------------------

    @PostMapping("/register")
    @PreAuthorize("hasAuthority('PERM_USERS_MANAGE')")
    public ResponseEntity<ApiResponse<String>> register(@Valid @RequestBody AuthRequest request) {
        if (userRepository.existsByEmail(request.getEmail())) {
            return ResponseEntity.badRequest()
                    .body(ApiResponse.failure("Email already exists", null));
        }

        policies.checkPassword(TenantContext.current(), request.getPassword(), request.getEmail());
        String username = request.getEmail().substring(0, request.getEmail().indexOf('@'));
        if (userRepository.existsByUsername(username)) {
            username = username + System.currentTimeMillis();
        }

        User user = User.builder()
                .username(username)
                .email(request.getEmail())
                .password(passwordEncoder.encode(request.getPassword()))
                .role(Role.USER)
                .companyId(TenantContext.current())
                .build();
        userRepository.save(user);
        return ResponseEntity.ok(ApiResponse.success("User registered successfully", null));
    }

    // ---- helpers ------------------------------------------------------------------------------

    private User current(Authentication authentication) {
        return userRepository.findByEmail(authentication.getName()).orElseThrow();
    }

    private static ResponseEntity<ApiResponse<Object>> unauthorized(String message) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(ApiResponse.failure(message, null));
    }

    private AuthResponse tokenFor(User user) {
        return describe(user, jwtService.generateToken(user.getEmail(), user.getRole().name(), user.currentTokenVersion()));
    }

    private AuthResponse describe(User user, String token) {
        AuthResponse response = new AuthResponse(token, user.getEmail(), user.getRole().name(), user.getUsername());
        response.setCompanyId(user.getCompanyId());
        response.setCompanyName(companyService.nameOf(user.getCompanyId()));
        response.setOnboarded(companyService.isOnboarded(user.getCompanyId()));
        response.setRoleName(permissionResolver.roleName(user));
        response.setPermissions(permissionResolver.effective(user).stream().map(Enum::name).sorted().toList());
        response.setTwoFactorEnabled(user.isTwoFactorEnabled());
        var policy = policies.policy(user.getCompanyId());
        response.setTwoFactorSetupRequired(policy.requireTwoFactor() && !user.isTwoFactorEnabled());
        response.setIdleTimeoutMinutes(policy.idleTimeoutMinutes());
        response.setMinPasswordLength(policy.minPasswordLength());
        response.setRequireMixedPassword(policy.requireMixed());
        return response;
    }
}
