package com.company.inventory.dto.request;

import java.util.ArrayList;
import java.util.List;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class AccessRoleRequest {

    @NotBlank(message = "Role name is required")
    @Size(min = 2, max = 60, message = "Role name must be 2–60 characters")
    private String name;

    @Size(max = 255)
    private String description;

    /** Permission names, e.g. ["COMPONENTS_VIEW", "STOCK_ADJUST"]. */
    private List<String> permissions = new ArrayList<>();
}
