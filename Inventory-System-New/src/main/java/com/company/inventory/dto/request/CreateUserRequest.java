package com.company.inventory.dto.request;

import com.company.inventory.entity.Role;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

/** Payload for an admin to create a user account. */
@Data
public class CreateUserRequest {

    @NotBlank(message = "Name is required")
    @Size(max = 100)
    private String username;

    @NotBlank(message = "Email is required")
    @Email(message = "Email must be valid")
    private String email;

    @NotBlank(message = "Password is required")
    @Size(min = 6, message = "Password must be at least 6 characters")
    private String password;

    /** Legacy ADMIN / USER; used only when accessRoleId is not given. */
    private Role role;

    /** The company role to assign (see /roles). */
    private Long accessRoleId;
}
