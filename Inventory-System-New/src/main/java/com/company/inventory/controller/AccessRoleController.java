package com.company.inventory.controller;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.request.AccessRoleRequest;
import com.company.inventory.dto.response.AccessRoleResponse;
import com.company.inventory.dto.response.AccessRoleResponse.PermissionInfo;
import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.service.AccessRoleService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/roles")
@PreAuthorize("hasAuthority('PERM_USERS_MANAGE')")
@Tag(name = "Roles & permissions", description = "The company's roles and what each may do")
public class AccessRoleController {

    private final AccessRoleService roleService;

    public AccessRoleController(AccessRoleService roleService) {
        this.roleService = roleService;
    }

    @Operation(summary = "List roles with their permissions and user counts")
    @GetMapping
    public ResponseEntity<ApiResponse<List<AccessRoleResponse>>> list() {
        return ResponseEntity.ok(ApiResponse.success("Roles retrieved", roleService.list()));
    }

    @Operation(summary = "Every permission a role can grant, grouped by module")
    @GetMapping("/permissions")
    public ResponseEntity<ApiResponse<List<PermissionInfo>>> permissions() {
        return ResponseEntity.ok(ApiResponse.success("Permissions retrieved", roleService.catalogue()));
    }

    @Operation(summary = "Create a custom role")
    @PostMapping
    public ResponseEntity<ApiResponse<AccessRoleResponse>> create(@Valid @RequestBody AccessRoleRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Role created", roleService.create(request)));
    }

    @Operation(summary = "Edit a role (built-in Administrator is locked)")
    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<AccessRoleResponse>> update(@PathVariable Long id,
                                                                  @Valid @RequestBody AccessRoleRequest request) {
        return ResponseEntity.ok(ApiResponse.success("Role updated", roleService.update(id, request)));
    }

    @Operation(summary = "Delete an unused custom role")
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable Long id) {
        roleService.delete(id);
        return ResponseEntity.ok(ApiResponse.success("Role deleted", null));
    }
}
