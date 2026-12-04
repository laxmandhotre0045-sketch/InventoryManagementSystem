package com.company.inventory.controller;

import com.company.inventory.dto.AuthRequest;
import com.company.inventory.dto.AuthResponse;
import com.company.inventory.dto.request.SignupRequest;
import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.entity.Role;
import com.company.inventory.entity.User;
import com.company.inventory.repository.UserRepository;
import com.company.inventory.security.JwtService;
import com.company.inventory.security.PermissionResolver;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import com.company.inventory.service.CompanyService;
import com.company.inventory.tenant.TenantContext;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/auth")
public class AuthController {

    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final CompanyService companyService;
    private final PermissionResolver permissionResolver;

    /** Self-service company sign-up. Turn off with SIGNUP_ENABLED=false for invite-only installs. */
    @Value("${app.signup.enabled:true}")
    private boolean signupEnabled;

    public AuthController(AuthenticationManager authenticationManager,
                          JwtService jwtService,
                          UserRepository userRepository,
                          PasswordEncoder passwordEncoder,
                          CompanyService companyService,
                          PermissionResolver permissionResolver) {
        this.permissionResolver = permissionResolver;
        this.authenticationManager = authenticationManager;
        this.jwtService = jwtService;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.companyService = companyService;
    }

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@Valid @RequestBody AuthRequest request) {
        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.getEmail(), request.getPassword())
        );

        User user = userRepository.findByEmail(request.getEmail()).orElseThrow();
        return ResponseEntity.ok(tokenFor(user));
    }

    /** Creates a new company with the caller as its owner, and signs them straight in. */
    @PostMapping("/signup")
    public ResponseEntity<?> signup(@Valid @RequestBody SignupRequest request) {
        if (!signupEnabled) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(ApiResponse.failure("Sign-up is disabled on this server. Ask your administrator for an account.", null));
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(tokenFor(companyService.signup(request)));
    }

    /**
     * A fresh token for someone still signed in. The app calls this while it is being used,
     * so a session lasts as long as people keep working instead of ending a fixed hour after
     * sign-in. The role is read again from the account, and a suspended account is refused.
     */
    @PostMapping("/refresh")
    public ResponseEntity<AuthResponse> refresh(org.springframework.security.core.Authentication auth) {
        User user = auth == null ? null : userRepository.findByEmail(auth.getName()).orElse(null);
        if (user == null || !user.isEnabled()) {
            return ResponseEntity.status(org.springframework.http.HttpStatus.UNAUTHORIZED).build();
        }
        // Same answer as sign-in: company, role name and permissions are read again, so a
        // role change reaches an open session at the next refresh.
        return ResponseEntity.ok(tokenFor(user));
    }

    @PostMapping("/register")
    @PreAuthorize("hasAuthority('PERM_USERS_MANAGE')")
    public ResponseEntity<ApiResponse<String>> register(@Valid @RequestBody AuthRequest request) {
        if (userRepository.existsByEmail(request.getEmail())) {
            return ResponseEntity.badRequest()
                    .body(ApiResponse.failure("Email already exists", null));
        }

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

    /**
     * The signed-in account as the UI needs it (no new token). Called on page load so a role
     * changed by the owner takes effect in the UI without signing out.
     */
    @GetMapping("/me")
    public ResponseEntity<AuthResponse> me(Authentication authentication) {
        User user = userRepository.findByEmail(authentication.getName()).orElseThrow();
        return ResponseEntity.ok(describe(user, null));
    }

    private AuthResponse tokenFor(User user) {
        return describe(user, jwtService.generateToken(user.getEmail(), user.getRole().name()));
    }

    private AuthResponse describe(User user, String token) {
        AuthResponse response = new AuthResponse(token, user.getEmail(), user.getRole().name(), user.getUsername());
        response.setCompanyId(user.getCompanyId());
        response.setCompanyName(companyService.nameOf(user.getCompanyId()));
        response.setRoleName(permissionResolver.roleName(user));
        response.setPermissions(permissionResolver.effective(user).stream().map(Enum::name).sorted().toList());
        return response;
    }
}