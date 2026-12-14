package com.company.inventory.billing;

import java.util.EnumSet;
import java.util.Locale;
import java.util.Set;

import com.company.inventory.modules.AppModule;

/**
 * Subscription plans (F7). Prices are in rupees before GST; yearly is billed as ten months.
 * A limit of {@code -1} means unlimited. {@code excluded} lists modules the plan does not include.
 * Change prices or limits here — the billing page and the server read this one table.
 */
public enum Plan {
    FREE("Free", 0, 2, 200, 1, 10, 3,
            EnumSet.of(AppModule.STORAGE_3D, AppModule.PURCHASE_ORDERS, AppModule.FAULTS, AppModule.LIBRARY, AppModule.BATCHES, AppModule.KITS, AppModule.SALES)),
    STARTER("Starter", 999, 5, 2_000, 3, 100, 10,
            EnumSet.of(AppModule.STORAGE_3D, AppModule.LIBRARY)),
    GROWTH("Growth", 2_499, 20, 20_000, 10, 1_000, 30,
            EnumSet.noneOf(AppModule.class)),
    BUSINESS("Business", 5_999, -1, -1, -1, -1, -1,
            EnumSet.noneOf(AppModule.class));

    public static final int TRIAL_DAYS = 14;
    public static final double GST_PERCENT = 18.0;

    private final String label;
    private final int monthlyPrice;
    private final int users;
    private final int items;
    private final int locations;
    private final int aiReads;
    private final int customFields;
    private final Set<AppModule> excluded;

    Plan(String label, int monthlyPrice, int users, int items, int locations, int aiReads, int customFields, Set<AppModule> excluded) {
        this.label = label;
        this.monthlyPrice = monthlyPrice;
        this.users = users;
        this.items = items;
        this.locations = locations;
        this.aiReads = aiReads;
        this.customFields = customFields;
        this.excluded = excluded;
    }

    public String label() { return label; }
    public int monthlyPrice() { return monthlyPrice; }
    public int yearlyPrice() { return monthlyPrice * 10; }
    public Set<AppModule> excluded() { return excluded; }
    public boolean includes(AppModule module) { return !excluded.contains(module); }

    public int limit(Metric metric) {
        return switch (metric) {
            case USERS -> users;
            case ITEMS -> items;
            case LOCATIONS -> locations;
            case AI_READS -> aiReads;
            case CUSTOM_FIELDS -> customFields;
        };
    }

    public static Plan of(String name) {
        if (name == null) return FREE;
        try {
            return valueOf(name.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            return FREE;
        }
    }

    /** The cheapest plan that includes the module, for "part of the X plan" messages. */
    public static Plan cheapestWith(AppModule module) {
        for (Plan p : values()) if (p.includes(module)) return p;
        return BUSINESS;
    }
}
