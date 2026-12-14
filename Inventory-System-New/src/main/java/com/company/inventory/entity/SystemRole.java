package com.company.inventory.entity;

import static com.company.inventory.entity.Permission.*;

import java.util.EnumSet;
import java.util.Set;

/**
 * The built-in roles every company starts with. Administrator is locked; the others are
 * starting points the owner may edit. Keep in step with V3__roles_permissions.sql.
 */
public enum SystemRole {

    ADMINISTRATOR("Administrator", "Full access to every module. Cannot manage users and roles.", true,
            EnumSet.complementOf(EnumSet.of(USERS_MANAGE))),
    STORE_KEEPER("Store Keeper", "Runs the stores: components, stock in/out, racks and equipment.", false,
            EnumSet.of(COMPONENTS_VIEW, COMPONENTS_EDIT, STOCK_ADJUST, EQUIPMENT_VIEW, EQUIPMENT_EDIT,
                    STORAGE_VIEW, STORAGE_EDIT, PROJECTS_VIEW, SUPPLIERS_VIEW, REPORTS_VIEW, SALES_VIEW)),
    PURCHASER("Purchaser", "Buys parts: purchases, invoices and suppliers.", false,
            EnumSet.of(COMPONENTS_VIEW, STORAGE_VIEW, PROJECTS_VIEW, PURCHASES_VIEW, PURCHASES_EDIT,
                    SUPPLIERS_VIEW, SUPPLIERS_EDIT, REPORTS_VIEW)),
    VIEWER("Viewer", "Read-only: can look up components, equipment, racks and projects.", false,
            EnumSet.of(COMPONENTS_VIEW, EQUIPMENT_VIEW, STORAGE_VIEW, PROJECTS_VIEW));

    private final String displayName;
    private final String description;
    private final boolean locked;
    private final Set<Permission> permissions;

    SystemRole(String displayName, String description, boolean locked, Set<Permission> permissions) {
        this.displayName = displayName;
        this.description = description;
        this.locked = locked;
        this.permissions = permissions;
    }

    public String getDisplayName() {
        return displayName;
    }

    public String getDescription() {
        return description;
    }

    public boolean isLocked() {
        return locked;
    }

    public Set<Permission> getPermissions() {
        return EnumSet.copyOf(permissions);
    }

    /** The built-in role an account with the legacy enum role maps to. */
    public static SystemRole forLegacy(Role role) {
        return role == Role.ADMIN ? ADMINISTRATOR : VIEWER;
    }
}
