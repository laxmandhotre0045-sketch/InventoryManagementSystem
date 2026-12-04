package com.company.inventory.service;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

import org.springframework.stereotype.Service;

import com.company.inventory.dto.request.AccessRoleRequest;
import com.company.inventory.dto.response.AccessRoleResponse;
import com.company.inventory.dto.response.AccessRoleResponse.PermissionInfo;
import com.company.inventory.entity.AccessRole;
import com.company.inventory.entity.Permission;
import com.company.inventory.entity.SystemRole;
import com.company.inventory.exception.ResourceInUseException;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.AccessRoleRepository;
import com.company.inventory.repository.UserRepository;
import com.company.inventory.security.PermissionResolver;
import com.company.inventory.tenant.TenantContext;

/** The current company's roles: built-in ones plus any the owner creates. */
@Service
public class AccessRoleService {

    private final AccessRoleRepository roleRepository;
    private final UserRepository userRepository;

    public AccessRoleService(AccessRoleRepository roleRepository, UserRepository userRepository) {
        this.roleRepository = roleRepository;
        this.userRepository = userRepository;
    }

    public List<PermissionInfo> catalogue() {
        return Arrays.stream(Permission.values())
                .map(p -> new PermissionInfo(p.name(), p.getModule(), p.getAction(), p.getDescription()))
                .toList();
    }

    public List<AccessRoleResponse> list() {
        return roleRepository.findAllByOrderByLockedDescIdAsc().stream().map(this::toResponse).toList();
    }

    public AccessRoleResponse create(AccessRoleRequest request) {
        String name = cleanName(request.getName());
        if (roleRepository.existsByNameIgnoreCase(name)) {
            throw new IllegalArgumentException("A role named '" + name + "' already exists");
        }
        AccessRole role = roleRepository.save(AccessRole.builder()
                .name(name)
                .description(trim(request.getDescription()))
                .permissions(Permission.toCsv(parseStrict(request.getPermissions())))
                .locked(Boolean.FALSE)
                .build());
        return toResponse(role);
    }

    public AccessRoleResponse update(Long id, AccessRoleRequest request) {
        AccessRole role = require(id);
        if (Boolean.TRUE.equals(role.getLocked())) {
            throw new ResourceInUseException("The " + role.getName() + " role is built in and cannot be changed");
        }
        String name = cleanName(request.getName());
        if (!name.equalsIgnoreCase(role.getName()) && roleRepository.existsByNameIgnoreCase(name)) {
            throw new IllegalArgumentException("A role named '" + name + "' already exists");
        }
        role.setName(name);
        role.setDescription(trim(request.getDescription()));
        role.setPermissions(Permission.toCsv(parseStrict(request.getPermissions())));
        return toResponse(roleRepository.save(role));
    }

    public void delete(Long id) {
        AccessRole role = require(id);
        if (Boolean.TRUE.equals(role.getLocked())) {
            throw new ResourceInUseException("The " + role.getName() + " role is built in and cannot be deleted");
        }
        long users = userRepository.countByAccessRoleIdAndCompanyId(id, TenantContext.current());
        if (users > 0) {
            throw new ResourceInUseException(users + " user(s) still have the " + role.getName()
                    + " role. Give them another role first.");
        }
        roleRepository.delete(role);
    }

    public AccessRole require(Long id) {
        return roleRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Role not found"));
    }

    public AccessRole systemRole(SystemRole systemRole) {
        return roleRepository.findBySystemKey(systemRole.name())
                .orElseGet(() -> createSystemRole(systemRole));
    }

    /** Creates any missing built-in role for the current company. Idempotent. */
    public void ensureSystemRoles() {
        for (SystemRole s : SystemRole.values()) {
            systemRole(s);
        }
    }

    private AccessRole createSystemRole(SystemRole s) {
        String name = roleRepository.existsByNameIgnoreCase(s.getDisplayName())
                ? s.getDisplayName() + " (built-in)" : s.getDisplayName();
        return roleRepository.save(AccessRole.builder()
                .name(name)
                .description(s.getDescription())
                .permissions(Permission.toCsv(s.getPermissions()))
                .systemKey(s.name())
                .locked(s.isLocked())
                .build());
    }

    private AccessRoleResponse toResponse(AccessRole r) {
        List<String> perms = new ArrayList<>();
        Permission.withImplied(Permission.parse(r.getPermissions())).forEach(p -> perms.add(p.name()));
        return AccessRoleResponse.builder()
                .id(r.getId())
                .name(r.getName())
                .description(r.getDescription())
                .permissions(perms)
                .systemKey(r.getSystemKey())
                .locked(Boolean.TRUE.equals(r.getLocked()))
                .userCount(userRepository.countByAccessRoleIdAndCompanyId(r.getId(), TenantContext.current()))
                .build();
    }

    private static Set<Permission> parseStrict(List<String> names) {
        Set<Permission> out = EnumSet.noneOf(Permission.class);
        if (names != null) {
            for (String n : names) {
                try {
                    out.add(Permission.valueOf(n.trim()));
                } catch (IllegalArgumentException ex) {
                    throw new IllegalArgumentException("Unknown permission: " + n);
                }
            }
        }
        if (out.isEmpty()) {
            throw new IllegalArgumentException("Choose at least one permission");
        }
        return Permission.withImplied(out);
    }

    private static String cleanName(String s) {
        String name = s == null ? "" : s.trim().replaceAll("\\s+", " ");
        if (name.equalsIgnoreCase(PermissionResolver.OWNER_ROLE_NAME)) {
            throw new IllegalArgumentException("'Owner' is reserved for the company owner");
        }
        return name;
    }

    private static String trim(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
