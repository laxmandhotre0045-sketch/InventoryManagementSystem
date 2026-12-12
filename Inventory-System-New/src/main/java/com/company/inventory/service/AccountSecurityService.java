package com.company.inventory.service;

import com.company.inventory.util.DbTime;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.AccountSecurityDtos.BackupCodesResponse;
import com.company.inventory.dto.AccountSecurityDtos.ResetLinkResponse;
import com.company.inventory.dto.AccountSecurityDtos.SecurityOverview;
import com.company.inventory.dto.AccountSecurityDtos.SignInEvent;
import com.company.inventory.dto.AccountSecurityDtos.TwoFactorSetupResponse;
import com.company.inventory.entity.User;
import com.company.inventory.exception.ResourceInUseException;
import com.company.inventory.repository.UserRepository;
import com.company.inventory.security.TotpService;

import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;

/**
 * Secure-login features (F4): password change and reset, two-step sign-in with an
 * authenticator app, signing out everywhere, and the sign-in history.
 */
@Slf4j
@Service
public class AccountSecurityService {

    public static final int BACKUP_CODE_COUNT = 8;
    private static final long RESET_TTL_MINUTES = 30;

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JdbcTemplate jdbc;
    private final TotpService totp;
    private final CompanyService companyService;
    private final ObjectProvider<JavaMailSender> mailSender;
    private final SecureRandom random = new SecureRandom();

    /** Company password rules (E4); null only in unit tests that build this class by hand. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.company.inventory.securitycenter.SecurityPolicyService passwordPolicy;

    /** Where the web app is served; used to build the link in reset emails. */
    @Value("${app.public-url:http://localhost:5173}")
    private String publicUrl;

    @Value("${app.mail.from:no-reply@sensovibe.local}")
    private String mailFrom;

    public AccountSecurityService(UserRepository userRepository, PasswordEncoder passwordEncoder,
                                  JdbcTemplate jdbc, TotpService totp, CompanyService companyService,
                                  ObjectProvider<JavaMailSender> mailSender) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jdbc = jdbc;
        this.totp = totp;
        this.companyService = companyService;
        this.mailSender = mailSender;
    }

    // ---- sign-in history ----------------------------------------------------------------

    public void recordEvent(User user, String email, boolean success, String event, HttpServletRequest request) {
        try {
            String ua = request == null ? null : request.getHeader("User-Agent");
            jdbc.update("INSERT INTO login_events (user_id, company_id, email, success, event, ip, user_agent, created_at) "
                            + "VALUES (?,?,?,?,?,?,?,?)",
                    user == null ? null : user.getId(),
                    user == null ? null : user.getCompanyId(),
                    truncate(email == null ? "" : email, 120), success, event,
                    request == null ? null : clientIp(request),
                    ua == null ? null : truncate(ua, 255),
                    java.sql.Timestamp.valueOf(LocalDateTime.now()));
        } catch (RuntimeException e) {
            // History must never block a sign-in.
            log.warn("Could not record sign-in event: {}", e.getMessage());
        }
    }

    public SecurityOverview overview(User user) {
        List<SignInEvent> events = jdbc.query(
                "SELECT created_at, success, event, ip, user_agent FROM login_events WHERE user_id = ? "
                        + "ORDER BY created_at DESC LIMIT 15",
                (rs, i) -> new SignInEvent(DbTime.read(rs, 1), rs.getBoolean(2),
                        rs.getString(3), rs.getString(4), device(rs.getString(5))),
                user.getId());
        return new SecurityOverview(user.isTwoFactorEnabled(), backupCodes(user).size(),
                user.getPasswordChangedAt(), events);
    }

    // ---- passwords ------------------------------------------------------------------------

    /** Changes the password and signs out every other device. */
    @Transactional
    public User changePassword(User user, String currentPassword, String newPassword) {
        if (!passwordEncoder.matches(currentPassword, user.getPassword())) {
            throw new IllegalArgumentException("Current password is incorrect");
        }
        if (passwordEncoder.matches(newPassword, user.getPassword())) {
            throw new IllegalArgumentException("The new password must be different from the current one");
        }
        setPassword(user, newPassword);
        return userRepository.save(user);
    }

    /** Sets a password (any route), stamps the change and revokes existing sessions. */
    public void setPassword(User user, String newPassword) {
        if (passwordPolicy != null) passwordPolicy.checkPassword(user.getCompanyId(), newPassword, user.getEmail());
        user.setPassword(passwordEncoder.encode(newPassword));
        user.setPasswordChangedAt(LocalDateTime.now());
        user.revokeSessions();
    }

    @Transactional
    public User signOutEverywhere(User user) {
        user.revokeSessions();
        return userRepository.save(user);
    }

    /** One-time reset link token for a user (30 minutes). Earlier unused links stop working. */
    @Transactional
    public ResetLinkResponse issueResetToken(User user) {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime expires = now.plusMinutes(RESET_TTL_MINUTES);
        jdbc.update("UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL",
                DbTime.args(now, user.getId()));
        jdbc.update("INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, created_at) VALUES (?,?,?,?)",
                DbTime.args(user.getId(), sha256(token), expires, now));
        return new ResetLinkResponse(token, expires);
    }

    /**
     * "Forgot password". Emails a reset link when a mail server is configured; otherwise an
     * administrator makes the link from Settings → Users. The caller always gets the same
     * answer, so this cannot be used to find out which emails have accounts.
     */
    public void requestReset(String email, HttpServletRequest request) {
        Optional<User> found = userRepository.findByEmail(email.trim());
        if (found.isEmpty() || !found.get().isEnabled()) {
            return;
        }
        User user = found.get();
        JavaMailSender sender = mailSender.getIfAvailable();
        // docker-compose passes SPRING_MAIL_HOST="" when unset: treat that as "no mail server".
        if (sender instanceof org.springframework.mail.javamail.JavaMailSenderImpl impl
                && (impl.getHost() == null || impl.getHost().isBlank())) {
            sender = null;
        }
        if (sender == null) {
            log.info("Password reset requested for user {} but no mail server is configured "
                    + "(set SPRING_MAIL_HOST); an administrator can create a reset link instead.", user.getId());
            recordEvent(user, user.getEmail(), true, "RESET_REQUESTED", request);
            return;
        }
        ResetLinkResponse link = issueResetToken(user);
        String url = publicUrl.replaceAll("/+$", "") + "/reset-password?token=" + link.token();
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(mailFrom);
        message.setTo(user.getEmail());
        message.setSubject("Reset your password");
        message.setText("Hello " + user.getUsername() + ",\n\n"
                + "Someone (hopefully you) asked to reset the password of your "
                + companyService.nameOf(user.getCompanyId()) + " inventory account.\n\n"
                + "Open this link within " + RESET_TTL_MINUTES + " minutes to choose a new password:\n"
                + url + "\n\n"
                + "If you did not ask for this, ignore this email; your password stays the same.\n");
        try {
            sender.send(message);
            recordEvent(user, user.getEmail(), true, "RESET_EMAILED", request);
        } catch (RuntimeException e) {
            log.warn("Could not send the password reset email: {}", e.getMessage());
        }
    }

    /** Uses a reset link: sets the new password and signs out all devices. */
    @Transactional
    public User resetPassword(String token, String newPassword) {
        LocalDateTime now = LocalDateTime.now();
        List<Long> ids = jdbc.queryForList(
                "SELECT user_id FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?",
                Long.class, DbTime.args(sha256(token), now));
        if (ids.isEmpty()) {
            throw new IllegalArgumentException("This reset link is invalid or has expired. Ask for a new one.");
        }
        User user = userRepository.findById(ids.get(0))
                .orElseThrow(() -> new IllegalArgumentException("This reset link is invalid or has expired."));
        if (!user.isEnabled()) {
            throw new IllegalArgumentException("This account has been deactivated. Contact your administrator.");
        }
        jdbc.update("UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL",
                DbTime.args(now, user.getId()));
        setPassword(user, newPassword);
        return userRepository.save(user);
    }

    // ---- two-step sign-in -------------------------------------------------------------------

    /** Starts setup: a new secret (not yet enforced) and the QR link for the app. */
    @Transactional
    public TwoFactorSetupResponse setupTwoFactor(User user) {
        if (user.isTwoFactorEnabled()) {
            throw new ResourceInUseException("Two-step sign-in is already on. Turn it off first to change the app.");
        }
        String secret = totp.newSecret();
        user.setTotpSecret(secret);
        userRepository.save(user);
        String issuer = "SensoVibe Inventory";
        return new TwoFactorSetupResponse(secret, totp.otpauthUri(issuer, user.getEmail(), secret));
    }

    /** Confirms setup with a code from the app; returns the backup codes (shown once). */
    @Transactional
    public BackupCodesResponse enableTwoFactor(User user, String code) {
        if (user.isTwoFactorEnabled()) {
            throw new ResourceInUseException("Two-step sign-in is already on.");
        }
        if (user.getTotpSecret() == null) {
            throw new IllegalArgumentException("Start the setup first.");
        }
        if (!totp.verify(user.getTotpSecret(), code)) {
            throw new IllegalArgumentException("That code is not right. Check the time on your phone and try the newest code.");
        }
        user.setTotpEnabled(true);
        List<String> codes = storeNewBackupCodes(user);
        userRepository.save(user);
        return new BackupCodesResponse(codes);
    }

    @Transactional
    public User disableTwoFactor(User user, String password) {
        requirePassword(user, password);
        clearTwoFactor(user);
        return userRepository.save(user);
    }

    @Transactional
    public BackupCodesResponse regenerateBackupCodes(User user, String password) {
        requirePassword(user, password);
        if (!user.isTwoFactorEnabled()) {
            throw new IllegalArgumentException("Turn on two-step sign-in first.");
        }
        List<String> codes = storeNewBackupCodes(user);
        userRepository.save(user);
        return new BackupCodesResponse(codes);
    }

    /** Administrator help for someone who lost their phone. */
    @Transactional
    public void clearTwoFactorByAdmin(User user) {
        clearTwoFactor(user);
        user.revokeSessions();
        userRepository.save(user);
    }

    /**
     * Second step of sign-in: an authenticator code, or a backup code (which is then used up).
     */
    @Transactional
    public boolean verifySecondFactor(User user, String code) {
        if (!user.isTwoFactorEnabled()) return false;
        if (totp.verify(user.getTotpSecret(), code)) return true;
        if (!TotpService.looksLikeBackupCode(code)) return false;
        List<String> remaining = backupCodes(user);
        if (!remaining.remove(TotpService.hashBackupCode(code))) return false;
        user.setBackupCodes(String.join(",", remaining));
        userRepository.save(user);
        return true;
    }

    // ---- helpers ------------------------------------------------------------------------

    private void clearTwoFactor(User user) {
        user.setTotpEnabled(false);
        user.setTotpSecret(null);
        user.setBackupCodes(null);
    }

    private List<String> storeNewBackupCodes(User user) {
        List<String> codes = totp.newBackupCodes(BACKUP_CODE_COUNT);
        user.setBackupCodes(String.join(",", codes.stream().map(TotpService::hashBackupCode).toList()));
        return codes;
    }

    private static List<String> backupCodes(User user) {
        String stored = user.getBackupCodes();
        if (stored == null || stored.isBlank()) return new ArrayList<>();
        return new ArrayList<>(Arrays.asList(stored.split(",")));
    }

    private void requirePassword(User user, String password) {
        if (password == null || !passwordEncoder.matches(password, user.getPassword())) {
            throw new IllegalArgumentException("Password is incorrect");
        }
    }

    /**
     * The caller's address. Behind our nginx (a private/loopback address) the real client is
     * the last X-Forwarded-For entry, the one nginx itself appended — earlier entries come
     * from the client and could be forged to dodge the sign-in limits.
     */
    public static String clientIp(HttpServletRequest request) {
        String remote = request.getRemoteAddr();
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank() && isTrustedProxy(remote)) {
            String[] hops = forwarded.split(",");
            String last = hops[hops.length - 1].trim();
            if (!last.isEmpty()) return truncate(last, 64);
        }
        return remote;
    }

    private static boolean isTrustedProxy(String address) {
        try {
            java.net.InetAddress a = java.net.InetAddress.getByName(address);
            return a.isLoopbackAddress() || a.isSiteLocalAddress() || a.isLinkLocalAddress();
        } catch (java.net.UnknownHostException | RuntimeException e) {
            return false;
        }
    }

    /** "Chrome on Windows" from a User-Agent header. */
    static String device(String ua) {
        if (ua == null || ua.isBlank()) return "Unknown device";
        String browser = ua.contains("Edg/") ? "Edge"
                : ua.contains("OPR/") ? "Opera"
                : ua.contains("Chrome/") ? "Chrome"
                : ua.contains("Firefox/") ? "Firefox"
                : ua.contains("Safari/") ? "Safari"
                : ua.startsWith("curl") ? "curl"
                : ua.contains("PowerShell") ? "PowerShell"
                : "Browser";
        String os = ua.contains("Windows") ? "Windows"
                : ua.contains("Android") ? "Android"
                : ua.contains("iPhone") || ua.contains("iPad") ? "iOS"
                : ua.contains("Mac OS") ? "macOS"
                : ua.contains("Linux") ? "Linux"
                : null;
        return os == null ? browser : browser + " on " + os;
    }

    private static String sha256(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String truncate(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max);
    }
}
