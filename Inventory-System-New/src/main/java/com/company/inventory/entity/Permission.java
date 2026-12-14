package com.company.inventory.entity;

import java.util.EnumSet;
import java.util.LinkedHashSet;
import java.util.Set;

/**
 * Everything a role can be allowed to do. Checked on every API call (SecurityConfig maps URLs to
 * these) and used by the UI to hide what the signed-in user cannot use.
 *
 * <p>Granted to Spring Security as authorities named {@code PERM_<NAME>}. An "edit" permission
 * always includes its matching "view" one (see {@link #withImplied}).</p>
 */
public enum Permission {

    COMPONENTS_VIEW("Components", "View", "See components, categories and specifications"),
    COMPONENTS_EDIT("Components", "Edit", "Add, edit, archive and relocate components and categories"),
    STOCK_ADJUST("Stock", "Adjust", "Record stock in / stock out and see the movement history"),
    EQUIPMENT_VIEW("Equipment", "View", "See equipment and assets"),
    EQUIPMENT_EDIT("Equipment", "Edit", "Add and edit equipment"),
    STORAGE_VIEW("Storage 3D", "View", "See racks and drawer locations"),
    STORAGE_EDIT("Storage 3D", "Edit", "Add, edit and remove racks; print labels"),
    PROJECTS_VIEW("Projects", "View", "See projects, folders and usage"),
    PROJECTS_EDIT("Projects", "Edit", "Create projects, assign stock and team members"),
    PURCHASES_VIEW("Purchases", "View", "See purchases and invoices"),
    PURCHASES_EDIT("Purchases", "Edit", "Record purchases, read invoices with AI, delete and restore"),
    PURCHASES_APPROVE("Purchases", "Approve", "Approve purchase orders before they are sent to suppliers"),
    SUPPLIERS_VIEW("Suppliers", "View", "See suppliers"),
    SUPPLIERS_EDIT("Suppliers", "Edit", "Add and edit suppliers"),
    SALES_VIEW("Sales", "View", "See customers and sales orders"),
    SALES_EDIT("Sales", "Edit", "Add customers, create, confirm, ship and cancel sales orders"),
    REPORTS_VIEW("Reports", "View", "Open the reports"),
    LIBRARY_ACCESS("Book library", "Full access", "Use the book management module"),
    AUDIT_VIEW("Audit log", "View", "See who created, changed or deleted what, and when"),
    SETTINGS_MANAGE("Settings", "Manage", "Change company settings and team members"),
    USERS_MANAGE("Users & roles", "Manage", "Invite users, assign roles and create custom roles");

    public static final String AUTHORITY_PREFIX = "PERM_";

    private final String module;
    private final String action;
    private final String description;

    Permission(String module, String action, String description) {
        this.module = module;
        this.action = action;
        this.description = description;
    }

    public String getModule() {
        return module;
    }

    public String getAction() {
        return action;
    }

    public String getDescription() {
        return description;
    }

    public String authority() {
        return AUTHORITY_PREFIX + name();
    }

    /** Adds the permissions implied by the given ones (edit ⇒ view, stock ⇒ see components). */
    public static Set<Permission> withImplied(Set<Permission> granted) {
        Set<Permission> all = granted.isEmpty() ? EnumSet.noneOf(Permission.class) : EnumSet.copyOf(granted);
        if (all.contains(COMPONENTS_EDIT) || all.contains(STOCK_ADJUST)) all.add(COMPONENTS_VIEW);
        if (all.contains(EQUIPMENT_EDIT)) all.add(EQUIPMENT_VIEW);
        if (all.contains(STORAGE_EDIT)) all.add(STORAGE_VIEW);
        if (all.contains(PROJECTS_EDIT)) all.add(PROJECTS_VIEW);
        if (all.contains(PURCHASES_EDIT) || all.contains(PURCHASES_APPROVE)) all.add(PURCHASES_VIEW);
        if (all.contains(SUPPLIERS_EDIT)) all.add(SUPPLIERS_VIEW);
        if (all.contains(SALES_EDIT)) all.add(SALES_VIEW);
        return all;
    }

    /** Parses the comma-separated column value; unknown names (from older/newer versions) are skipped. */
    public static Set<Permission> parse(String csv) {
        Set<Permission> out = EnumSet.noneOf(Permission.class);
        if (csv == null) return out;
        for (String part : csv.split(",")) {
            String p = part.trim();
            if (p.isEmpty()) continue;
            try {
                out.add(Permission.valueOf(p));
            } catch (IllegalArgumentException ignored) {
                // a permission that no longer exists
            }
        }
        return out;
    }

    public static String toCsv(Set<Permission> permissions) {
        Set<String> names = new LinkedHashSet<>();
        for (Permission p : Permission.values()) {
            if (permissions.contains(p)) names.add(p.name());
        }
        return String.join(",", names);
    }
}
