package com.company.inventory.dto.response;

import java.time.LocalDateTime;

import com.company.inventory.entity.Role;

import lombok.Builder;
import lombok.Data;

/** Read model for a user account (never exposes the password hash). */
@Data
@Builder
public class UserResponse {

    private Long id;
    private String username;
    private String email;
    private Role role;
    private Long accessRoleId;
    /** Display name of the role: "Owner", "Store Keeper", a custom role name... */
    private String roleName;
    private boolean active;
    /** True for the single system-owner account, which no one else may modify. */
    private boolean masterAdmin;
    /** Two-step sign-in is on for this account. */
    private boolean twoFactorEnabled;
    private LocalDateTime createdAt;
}
