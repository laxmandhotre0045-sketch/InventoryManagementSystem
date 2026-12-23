package com.company.inventory.config;

import java.util.List;
import java.util.Map;

import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import com.company.inventory.entity.AppSetting;
import com.company.inventory.entity.Company;
import com.company.inventory.repository.AppSettingRepository;
import com.company.inventory.repository.CompanyRepository;
import com.company.inventory.tenant.TenantContext;

/**
 * Seeds default settings for every company, so the Settings module is populated out of the
 * box. Idempotent: only inserts keys a company does not have yet, so edits are never
 * overwritten on restart. New companies are seeded at sign-up by CompanyProvisioner, which
 * calls {@link #seed(Map)}; this startup pass also covers keys added in later releases.
 */
@Component
@Order(30)
public class SettingsInitializer implements CommandLineRunner {

    private final AppSettingRepository settingRepository;
    private final CompanyRepository companyRepository;

    public SettingsInitializer(AppSettingRepository settingRepository, CompanyRepository companyRepository) {
        this.settingRepository = settingRepository;
        this.companyRepository = companyRepository;
    }

    private record Seed(String key, String value, String category, String type, String label) {}

    private static final List<Seed> DEFAULTS = List.of(
            // Company Information
            new Seed("company.name", "SensoVibe Reliability Pvt. Ltd.", "COMPANY", "string", "Company Name"),
            new Seed("company.email", "info@sensovibe.com", "COMPANY", "string", "Contact Email"),
            new Seed("company.phone", "+91 00000 00000", "COMPANY", "string", "Contact Phone"),
            new Seed("company.address", "", "COMPANY", "string", "Address"),
            new Seed("company.taxNumber", "", "COMPANY", "string", "GST / Tax Number"),
            new Seed("company.state", "", "COMPANY", "string", "State (place of supply for GST)"),
            new Seed("invoice.bankDetails", "", "COMPANY", "string", "Bank details printed on invoices"),
            new Seed("invoice.terms", "Goods once sold will not be taken back. Interest at 18% p.a. on payments later than the due date.", "COMPANY", "string", "Invoice terms & conditions"),
            new Seed("company.website", "https://sensovibe.com", "COMPANY", "string", "Website"),

            // System Preferences
            new Seed("preferences.dateFormat", "DD MMM YYYY", "PREFERENCES", "string", "Date Format"),
            new Seed("preferences.timezone", "Asia/Kolkata", "PREFERENCES", "string", "Timezone"),
            new Seed("preferences.itemsPerPage", "10", "PREFERENCES", "number", "Rows Per Page"),
            new Seed("preferences.language", "English", "PREFERENCES", "string", "Language"),

            // Inventory Configuration
            new Seed("inventory.currency", "INR", "INVENTORY", "string", "Currency"),
            new Seed("inventory.currencySymbol", "₹", "INVENTORY", "string", "Currency Symbol"),
            new Seed("inventory.defaultLowStockThreshold", "10", "INVENTORY", "number", "Default Low-Stock Threshold"),
            new Seed("inventory.autoGenerateItemCodes", "true", "INVENTORY", "boolean", "Auto-Generate Item Codes"),
            new Seed("inventory.allowNegativeStock", "false", "INVENTORY", "boolean", "Allow Negative Stock"),
            new Seed("inventory.defaultTaxRate", "18", "INVENTORY", "number", "Default Tax Rate (%)"),

            // Notification Settings
            new Seed("notifications.lowStockAlerts", "true", "NOTIFICATIONS", "boolean", "Low-Stock Alerts"),
            new Seed("notifications.outOfStockAlerts", "true", "NOTIFICATIONS", "boolean", "Out-of-Stock Alerts"),
            new Seed("notifications.newItemAlerts", "true", "NOTIFICATIONS", "boolean", "New Item Alerts"),
            new Seed("notifications.purchaseAlerts", "true", "NOTIFICATIONS", "boolean", "Purchase Alerts"),
            new Seed("notifications.emailNotifications", "false", "NOTIFICATIONS", "boolean", "Email Notifications"),

            // Backup & Restore (future-ready)
            new Seed("backup.autoBackup", "false", "BACKUP", "boolean", "Automatic Backup"),
            new Seed("backup.frequency", "weekly", "BACKUP", "string", "Backup Frequency"),
            new Seed("backup.retentionDays", "30", "BACKUP", "number", "Retention (days)"),

            // Optional modules (F6) — every one starts on; Settings → Modules switches them.
            new Seed("modules.equipment", "true", "MODULES", "boolean", "Equipment"),
            new Seed("modules.storage3d", "true", "MODULES", "boolean", "Storage 3D"),
            new Seed("modules.locations", "true", "MODULES", "boolean", "Multiple locations"),
            new Seed("modules.stockcounts", "true", "MODULES", "boolean", "Stock counts"),
            new Seed("modules.batches", "true", "MODULES", "boolean", "Batches & expiry"),
            new Seed("modules.reservations", "true", "MODULES", "boolean", "Reservations"),
            new Seed("modules.kits", "true", "MODULES", "boolean", "Variants & kits"),
            new Seed("modules.sales", "true", "MODULES", "boolean", "Sales orders"),
            new Seed("modules.returns", "true", "MODULES", "boolean", "Returns & scrap"),
            new Seed("modules.faults", "true", "MODULES", "boolean", "Faults & replacements"),
            new Seed("modules.projects", "true", "MODULES", "boolean", "Projects"),
            new Seed("modules.purchaseorders", "true", "MODULES", "boolean", "Purchase orders & reorder"),
            new Seed("modules.purchases", "true", "MODULES", "boolean", "Purchases & invoices"),
            new Seed("modules.library", "true", "MODULES", "boolean", "Book library")
    );

    /**
     * Settings that no longer exist. The Appearance group configured a theme and density
     * the interface never read, so it is removed rather than left as dead rows the API
     * would keep returning to clients.
     */
    private static final List<String> REMOVED_KEYS = List.of(
            "appearance.theme", "appearance.accentColor", "appearance.density");

    @Override
    public void run(String... args) {
        for (Company company : companyRepository.findAll()) {
            TenantContext.runAs(company.getId(), () -> seed(Map.of()));
        }
    }

    /**
     * Inserts every missing default for the current company. {@code initialValues} replaces
     * the default value of a key when it is first created (e.g. the company's own name).
     */
    public void seed(Map<String, String> initialValues) {
        REMOVED_KEYS.forEach(key -> settingRepository.findBySettingKey(key)
                .ifPresent(settingRepository::delete));

        for (Seed seed : DEFAULTS) {
            if (!settingRepository.existsBySettingKey(seed.key())) {
                settingRepository.save(AppSetting.builder()
                        .settingKey(seed.key())
                        .settingValue(initialValues.getOrDefault(seed.key(), seed.value()))
                        .category(seed.category())
                        .valueType(seed.type())
                        .label(seed.label())
                        .build());
            }
        }
    }
}
