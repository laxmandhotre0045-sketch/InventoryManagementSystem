package com.company.inventory.entity;

import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "users")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 80)
    private String username;

    @Column(nullable = false, unique = true, length = 120)
    private String email;

    @Column(nullable = false)
    private String password;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    private Role role;

    /**
     * The company this account signs in to. Users are not tenant-filtered (sign-in must find
     * the account before the company is known), so services scope user queries by this.
     */
    @Column(name = "company_id", nullable = false)
    private Long companyId;

    /**
     * The company role (permission set) of this account. Null for the owner (who has every
     * permission) and for accounts that predate roles, which fall back to the built-in role
     * matching {@link #role}.
     */
    @Column(name = "access_role_id")
    private Long accessRoleId;

    /**
     * Whether the account may sign in. Deactivating is the reversible alternative to
     * deletion, so an account can be suspended without losing its audit trail.
     * Nullable in the column so rows created before this field existed still load;
     * {@link #isEnabled()} treats null as active.
     */
    @Column(name = "active")
    private Boolean active;

    /** Issued tokens carry this; bumping it signs the account out on every device. */
    @Column(name = "token_version", nullable = false)
    @Builder.Default
    private Integer tokenVersion = 0;

    /** Authenticator-app secret (Base32). Only enforced once {@link #totpEnabled} is true. */
    @Column(name = "totp_secret", length = 64)
    private String totpSecret;

    @Column(name = "totp_enabled", nullable = false)
    @Builder.Default
    private Boolean totpEnabled = Boolean.FALSE;

    /** Comma-separated SHA-256 hashes of unused one-time backup codes. */
    @Column(name = "backup_codes", length = 1024)
    private String backupCodes;

    @Column(name = "password_changed_at")
    private LocalDateTime passwordChangedAt;

    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public boolean isTwoFactorEnabled() {
        return Boolean.TRUE.equals(totpEnabled);
    }

    public int currentTokenVersion() {
        return tokenVersion == null ? 0 : tokenVersion;
    }

    /** Invalidates every token issued so far (sign out everywhere). */
    public void revokeSessions() {
        tokenVersion = currentTokenVersion() + 1;
    }

    /** Null-safe view of {@link #active} — pre-existing rows default to enabled. */
    public boolean isEnabled() {
        return active == null || Boolean.TRUE.equals(active);
    }

    @PrePersist
    public void prePersist() {
        createdAt = LocalDateTime.now();
        updatedAt = createdAt;
        if (active == null) {
            active = Boolean.TRUE;
        }
    }

    @PreUpdate
    public void preUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
