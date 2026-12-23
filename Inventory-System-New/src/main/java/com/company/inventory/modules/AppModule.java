package com.company.inventory.modules;

import java.util.List;
import java.util.Locale;

/**
 * Optional modules a company can switch off (F6). Core features — components, stock
 * movements, ledger, suppliers, reports, import/export, audit, settings — are always on.
 *
 * <p>{@code writePaths}: API prefixes whose changes (POST/PUT/PATCH/DELETE) are refused while the
 * module is off. Reads stay open because other screens look up the data (an invoice can name a
 * project, a part shows its rack). {@code allPaths}: prefixes refused entirely, for modules that
 * nothing else depends on.
 */
public enum AppModule {
    EQUIPMENT("Equipment", List.of("/equipment"), List.of()),
    STORAGE_3D("Storage 3D", List.of("/storage-racks", "/storage-picks"), List.of()),
    LOCATIONS("Multiple locations", List.of("/warehouses"), List.of()),
    STOCK_COUNTS("Stock counts", List.of(), List.of("/stock-counts")),
    BATCHES("Batches & expiry", List.of("/lots"), List.of()),
    RESERVATIONS("Reservations", List.of("/reservations"), List.of()),
    KITS("Variants & kits", List.of("/item-groups", "/kits"), List.of()),
    SALES("Sales orders", List.of("/customers", "/sales-orders", "/invoices"), List.of()),
    RETURNS("Returns & scrap", List.of(), List.of("/stock-returns")),
    FAULTS("Faults & replacements", List.of("/faults"), List.of()),
    PROJECTS("Projects", List.of("/projects", "/project-usage", "/used-components", "/bom"), List.of()),
    PURCHASE_ORDERS("Purchase orders & reorder", List.of(), List.of("/purchase-orders", "/reorder")),
    PURCHASES("Purchases & invoices", List.of("/purchases", "/mobile-capture"), List.of()),
    LIBRARY("Book library", List.of(), List.of("/library"));

    private final String label;
    private final List<String> writePaths;
    private final List<String> allPaths;

    AppModule(String label, List<String> writePaths, List<String> allPaths) {
        this.label = label;
        this.writePaths = writePaths;
        this.allPaths = allPaths;
    }

    public String label() {
        return label;
    }

    /** Settings key holding "true"/"false", e.g. {@code modules.storage3d}. */
    public String settingKey() {
        return "modules." + name().toLowerCase(Locale.ROOT).replace("_", "");
    }

    /** The module that owns this request, or null when the request is not module-gated. */
    public static AppModule forRequest(String path, String method) {
        boolean write = !"GET".equals(method) && !"HEAD".equals(method) && !"OPTIONS".equals(method);
        for (AppModule m : values()) {
            for (String p : m.allPaths) if (matches(path, p)) return m;
            if (write) for (String p : m.writePaths) if (matches(path, p)) return m;
        }
        return null;
    }

    private static boolean matches(String path, String prefix) {
        return path.equals(prefix) || path.startsWith(prefix + "/");
    }
}
