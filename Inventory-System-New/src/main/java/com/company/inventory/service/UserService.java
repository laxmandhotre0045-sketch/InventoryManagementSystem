package com.company.inventory.service;

import java.util.List;

import com.company.inventory.dto.request.CreateUserRequest;
import com.company.inventory.dto.request.UpdateUserRequest;
import com.company.inventory.dto.response.UserResponse;
import com.company.inventory.entity.Role;

/**
 * Account management. Every mutating method is reserved for the master admin —
 * the controller enforces that with {@code @PreAuthorize}, and the implementation
 * re-checks the account-level invariants (single master admin, master admin is
 * immutable to others, no self-destructive actions) so the rules hold regardless
 * of how the service is called.
 */
public interface UserService {

    List<UserResponse> list();

    UserResponse create(CreateUserRequest request);

    UserResponse update(Long id, UpdateUserRequest request, String actingEmail);

    UserResponse updateRole(Long id, Role role, String actingEmail);

    UserResponse setActive(Long id, boolean active, String actingEmail);

    /** Sets a new password and signs the account out everywhere. Only the owner may reset the owner. */
    void resetPassword(Long id, String newPassword, String actingEmail);

    /** One-time link the administrator passes on, so the person picks their own password. */
    com.company.inventory.dto.AccountSecurityDtos.ResetLinkResponse resetLink(Long id, String actingEmail);

    /** Turns off two-step sign-in for someone who lost their phone (and signs them out). */
    void resetTwoFactor(Long id, String actingEmail);

    void delete(Long id, String currentUsernameOrEmail);
}
