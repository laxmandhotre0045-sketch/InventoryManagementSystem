package com.company.inventory.dto;

import java.time.LocalDateTime;
import java.util.List;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Requests and responses of the secure-login endpoints (F4). */
public final class AccountSecurityDtos {

    private AccountSecurityDtos() {
    }

    /** Second step of sign-in: the challenge from step one plus an app code or backup code. */
    public record TwoFactorLoginRequest(@NotBlank String challengeToken, @NotBlank String code) {
    }

    public record ForgotPasswordRequest(@NotBlank @Email String email) {
    }

    public record ResetPasswordRequest(@NotBlank String token,
                                       @NotBlank @Size(min = 8, max = 100, message = "Password must be at least 8 characters") String password) {
    }

    public record ChangePasswordRequest(@NotBlank String currentPassword,
                                        @NotBlank @Size(min = 8, max = 100, message = "Password must be at least 8 characters") String newPassword) {
    }

    public record CodeRequest(@NotBlank String code) {
    }

    public record PasswordRequest(@NotBlank String password) {
    }

    public record TwoFactorSetupResponse(String secret, String otpauthUri) {
    }

    public record BackupCodesResponse(List<String> backupCodes) {
    }

    public record SignInEvent(LocalDateTime at, boolean success, String event, String ip, String device) {
    }

    public record SecurityOverview(boolean twoFactorEnabled, int backupCodesLeft,
                                   LocalDateTime passwordChangedAt, List<SignInEvent> recentSignIns) {
    }

    /** One-time reset link for a user, made by an administrator (no email needed). */
    public record ResetLinkResponse(String token, LocalDateTime expiresAt) {
    }
}
