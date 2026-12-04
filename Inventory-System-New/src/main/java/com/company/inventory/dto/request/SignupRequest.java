package com.company.inventory.dto.request;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

/** Self-service sign-up: creates a new company and its owner account in one step. */
@Data
public class SignupRequest {

    @NotBlank(message = "Company name is required")
    @Size(min = 2, max = 160, message = "Company name must be 2–160 characters")
    private String companyName;

    @NotBlank(message = "Your name is required")
    @Size(min = 2, max = 70, message = "Name must be 2–70 characters")
    private String name;

    @NotBlank(message = "Email is required")
    @Email(message = "Enter a valid email address")
    @Size(max = 120)
    private String email;

    @NotBlank(message = "Password is required")
    @Size(min = 8, max = 100, message = "Password must be at least 8 characters")
    private String password;
}
