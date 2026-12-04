package com.company.inventory.security;

import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import com.company.inventory.entity.Permission;
import com.company.inventory.entity.Role;
import com.company.inventory.entity.SystemRole;
import com.company.inventory.entity.User;

/**
 * Works out what an account may do.
 *
 * <ul>
 *   <li>Company owner (MASTER_ADMIN): every permission, always.</li>
 *   <li>Account with a role: that role's permissions (plus implied view permissions).</li>
 *   <li>Older account without a role: the built-in role matching its legacy ADMIN/USER value.</li>
 * </ul>
 *
 * <p>Reads with plain SQL scoped by the user's own company: this runs while the request is
 * still being authenticated, before the company filter is active.</p>
 */
@Component
public class PermissionResolver {

    public static final String OWNER_ROLE_NAME = "Owner";

    private final JdbcTemplate jdbc;

    public PermissionResolver(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Set<Permission> effective(User user) {
        if (user.getRole() == Role.MASTER_ADMIN) {
            return EnumSet.allOf(Permission.class);
        }
        Map<String, Object> row = roleRow(user);
        if (row != null) {
            // The locked Administrator role always means "everything but users", including
            // permissions added in later releases, so it is computed rather than stored.
            if (SystemRole.ADMINISTRATOR.name().equals(row.get("system_key"))) {
                return SystemRole.ADMINISTRATOR.getPermissions();
            }
            return Permission.withImplied(Permission.parse((String) row.get("permissions")));
        }
        return Permission.withImplied(SystemRole.forLegacy(user.getRole()).getPermissions());
    }

    /** Display name of the account's role ("Owner", "Store Keeper", a custom name, ...). */
    public String roleName(User user) {
        if (user.getRole() == Role.MASTER_ADMIN) {
            return OWNER_ROLE_NAME;
        }
        Map<String, Object> row = roleRow(user);
        return row != null ? (String) row.get("name") : SystemRole.forLegacy(user.getRole()).getDisplayName();
    }

    private Map<String, Object> roleRow(User user) {
        if (user.getAccessRoleId() == null) {
            return null;
        }
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT name, permissions, system_key FROM access_roles WHERE id = ? AND company_id = ?",
                user.getAccessRoleId(), user.getCompanyId());
        return rows.isEmpty() ? null : rows.get(0);
    }
}
