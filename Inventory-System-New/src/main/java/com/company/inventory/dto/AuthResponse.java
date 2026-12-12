package com.company.inventory.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Data
@Setter
@Getter
@NoArgsConstructor
@AllArgsConstructor
public class AuthResponse {
    private String token;
    private String tokenType = "Bearer";
    private String email;
    private String role;
    /** The account's name, so the UI can greet a person rather than an email address. */
    private String username;
    /** The company the account belongs to (shown in the header). */
    private Long companyId;
    private String companyName;
    /** False until the company's setup wizard is finished (F2). */
    private boolean onboarded = true;
    /** Role display name ("Owner", "Store Keeper", ...). */
    private String roleName;
    /** Effective permission names; the UI shows/hides features with these. */
    private java.util.List<String> permissions;
    /**
     * Password was right but the account uses two-step sign-in: no token yet. Send
     * {@link #challengeToken} with the app code to /auth/login/2fa.
     */
    private boolean twoFactorRequired;
    private String challengeToken;
    /** Two-step sign-in is on for this account (shown on the Security page). */
    private boolean twoFactorEnabled;

    /** E4: the company requires two-step sign-in and this account has not set it up yet. */
    private boolean twoFactorSetupRequired;
    /** E4: sign out after this many idle minutes (0 = never). */
    private int idleTimeoutMinutes;
    /** E4: the company's password rules, so forms can guide people before they submit. */
    private int minPasswordLength = 8;
    private boolean requireMixedPassword;

    public AuthResponse(String token, String email, String role) {
        this.token = token;
        this.email = email;
        this.role = role;
    }

    public AuthResponse(String token, String email, String role, String username) {
        this(token, email, role);
        this.username = username;
    }
}
