package com.company.inventory.service;

import com.company.inventory.modules.AppModule;
import com.company.inventory.modules.ModuleService;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dataio.DataImportService;
import com.company.inventory.dto.DataIoDtos.RunRequest;
import com.company.inventory.dto.OnboardingDtos.CompleteRequest;
import com.company.inventory.dto.OnboardingDtos.Industry;
import com.company.inventory.dto.OnboardingDtos.Result;
import com.company.inventory.dto.OnboardingDtos.SampleItem;
import com.company.inventory.dto.WarehouseDtos.LocationRequest;
import com.company.inventory.entity.Company;
import com.company.inventory.entity.ComponentCategory;
import com.company.inventory.entity.Supplier;
import com.company.inventory.entity.Warehouse;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.CompanyRepository;
import com.company.inventory.repository.ComponentCategoryRepository;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.SupplierRepository;
import com.company.inventory.tenant.TenantContext;

/**
 * The setup wizard a new company sees once (F2): business type, money and region,
 * locations, categories and optional sample data. Finishing (or skipping) stamps
 * {@code companies.onboarded_at} so the wizard doesn't show again.
 */
@Service
public class OnboardingService {

    public static final Map<String, Industry> INDUSTRIES = new LinkedHashMap<>();

    /**
     * Modules a new company of each kind starts without (F6), so a shop or kitchen is not handed
     * lab tooling it will never use. Everything can be switched back on in Settings → Modules.
     */
    private static final Map<String, List<AppModule>> MODULES_OFF = Map.of(
            "ELECTRONICS", List.of(AppModule.LIBRARY),
            "RETAIL", List.of(AppModule.EQUIPMENT, AppModule.STORAGE_3D, AppModule.FAULTS, AppModule.PROJECTS, AppModule.LIBRARY),
            "PHARMACY", List.of(AppModule.EQUIPMENT, AppModule.STORAGE_3D, AppModule.FAULTS, AppModule.PROJECTS, AppModule.LIBRARY),
            "MANUFACTURING", List.of(AppModule.LIBRARY),
            "FOOD", List.of(AppModule.EQUIPMENT, AppModule.STORAGE_3D, AppModule.FAULTS, AppModule.PROJECTS, AppModule.LIBRARY),
            "OTHER", List.of(AppModule.LIBRARY));
    static {
        add("ELECTRONICS", "Electronics & R&D lab", "cpu",
                List.of("Resistor", "Capacitor", "IC", "Diode", "Transistor", "Inductor", "Connector", "Sensor", "Microcontroller", "Module", "Other"),
                List.of("pcs", "reel", "m"),
                List.of(new SampleItem("10k Resistor 0805", "Resistor", "pcs", 500, 100, "0.40"),
                        new SampleItem("100nF Capacitor 0603", "Capacitor", "pcs", 800, 200, "0.60"),
                        new SampleItem("LM358 Op-amp", "IC", "pcs", 40, 10, "12.50"),
                        new SampleItem("ESP32-WROOM-32", "Microcontroller", "pcs", 12, 5, "320.00"),
                        new SampleItem("USB-C Connector", "Connector", "pcs", 60, 20, "18.00"),
                        new SampleItem("DHT22 Sensor", "Sensor", "pcs", 4, 5, "210.00")));
        add("RETAIL", "Retail shop", "store",
                List.of("Groceries", "Beverages", "Personal care", "Household", "Snacks", "Stationery", "Other"),
                List.of("pcs", "box", "kg", "pack"),
                List.of(new SampleItem("Basmati Rice 5 kg", "Groceries", "bag", 30, 10, "520.00"),
                        new SampleItem("Mineral Water 1 L", "Beverages", "bottle", 120, 48, "15.00"),
                        new SampleItem("Bath Soap 100 g", "Personal care", "pcs", 80, 24, "32.00"),
                        new SampleItem("Detergent 1 kg", "Household", "pack", 18, 20, "140.00"),
                        new SampleItem("Notebook A5", "Stationery", "pcs", 60, 15, "45.00")));
        add("PHARMACY", "Pharmacy & clinic", "pill",
                List.of("Tablets", "Syrups", "Injections", "Surgical", "OTC", "Ayurvedic", "Other"),
                List.of("strip", "bottle", "vial", "box"),
                List.of(new SampleItem("Paracetamol 500 mg (10s)", "Tablets", "strip", 200, 50, "18.00"),
                        new SampleItem("Cough Syrup 100 ml", "Syrups", "bottle", 35, 15, "95.00"),
                        new SampleItem("Disposable Syringe 5 ml", "Surgical", "pcs", 300, 100, "6.50"),
                        new SampleItem("Antiseptic Liquid 500 ml", "OTC", "bottle", 8, 10, "180.00"),
                        new SampleItem("Cotton Roll 100 g", "Surgical", "pcs", 40, 20, "55.00")));
        add("MANUFACTURING", "Manufacturing & workshop", "factory",
                List.of("Raw material", "Fasteners", "Tools", "Consumables", "Spare parts", "Packaging", "Finished goods", "Other"),
                List.of("pcs", "kg", "m", "box"),
                List.of(new SampleItem("MS Sheet 2 mm", "Raw material", "kg", 450, 200, "68.00"),
                        new SampleItem("Hex Bolt M8 x 40", "Fasteners", "pcs", 1200, 300, "3.20"),
                        new SampleItem("Cutting Disc 4 inch", "Consumables", "pcs", 25, 30, "35.00"),
                        new SampleItem("Bearing 6204", "Spare parts", "pcs", 16, 8, "140.00"),
                        new SampleItem("Corrugated Box 12x10x8", "Packaging", "pcs", 300, 100, "22.00")));
        add("FOOD", "Restaurant & food", "utensils",
                List.of("Vegetables", "Dairy", "Grains & pulses", "Spices", "Oils", "Beverages", "Packaging", "Other"),
                List.of("kg", "L", "pcs", "pack"),
                List.of(new SampleItem("Onion", "Vegetables", "kg", 40, 20, "35.00"),
                        new SampleItem("Paneer", "Dairy", "kg", 6, 5, "380.00"),
                        new SampleItem("Toor Dal", "Grains & pulses", "kg", 25, 10, "140.00"),
                        new SampleItem("Sunflower Oil 15 L", "Oils", "can", 3, 2, "2100.00"),
                        new SampleItem("Takeaway Container 500 ml", "Packaging", "pcs", 400, 200, "4.50")));
        add("OTHER", "Something else", "boxes",
                List.of("General", "Spare parts", "Consumables", "Tools", "Other"),
                List.of("pcs", "box", "kg"),
                List.of(new SampleItem("Sample item A", "General", "pcs", 50, 10, "100.00"),
                        new SampleItem("Sample item B", "Consumables", "pcs", 5, 10, "40.00"),
                        new SampleItem("Sample tool", "Tools", "pcs", 3, 1, "750.00")));
    }

    private static void add(String key, String label, String icon, List<String> cats, List<String> units, List<SampleItem> samples) {
        INDUSTRIES.put(key, new Industry(key, label, icon, cats, units, samples,
                MODULES_OFF.getOrDefault(key, List.of()).stream().map(Enum::name).toList()));
    }

    private final CompanyRepository companies;
    private final ComponentRepository components;
    private final ComponentCategoryRepository categories;
    private final SupplierRepository suppliers;
    private final WarehouseService warehouses;
    private final SettingsService settings;
    private final CompanyService companyService;
    private final DataImportService importer;
    private final JdbcTemplate jdbc;
    private final ModuleService moduleService;

    public OnboardingService(CompanyRepository companies, ComponentRepository components, ComponentCategoryRepository categories,
                             SupplierRepository suppliers, WarehouseService warehouses, SettingsService settings,
                             CompanyService companyService, DataImportService importer, JdbcTemplate jdbc, ModuleService moduleService) {
        this.moduleService = moduleService;
        this.companies = companies;
        this.components = components;
        this.categories = categories;
        this.suppliers = suppliers;
        this.warehouses = warehouses;
        this.settings = settings;
        this.companyService = companyService;
        this.importer = importer;
        this.jdbc = jdbc;
    }

    public List<Industry> industries() {
        return new ArrayList<>(INDUSTRIES.values());
    }

    @Transactional
    public Result complete(CompleteRequest req) {
        Company company = current();
        String user = currentUser();
        Industry industry = INDUSTRIES.getOrDefault(req.industry() == null ? "OTHER" : req.industry().toUpperCase(Locale.ROOT), INDUSTRIES.get("OTHER"));

        // ---- company + settings ------------------------------------------------------------------
        if (req.companyName() != null && !req.companyName().isBlank()) companyService.rename(req.companyName(), user);
        Map<String, String> values = new HashMap<>();
        put(values, "company.phone", req.phone());
        put(values, "company.address", req.address());
        put(values, "company.taxNumber", req.taxNumber());
        put(values, "inventory.currency", req.currency());
        put(values, "inventory.currencySymbol", req.currencySymbol());
        put(values, "preferences.timezone", req.timezone());
        put(values, "preferences.dateFormat", req.dateFormat());
        if (req.lowStockThreshold() != null) values.put("inventory.defaultLowStockThreshold", String.valueOf(req.lowStockThreshold()));
        if (!values.isEmpty()) settings.update(values, user);

        // ---- locations ---------------------------------------------------------------------------
        int locationsAdded = 0;
        List<String> locs = clean(req.locations());
        if (!locs.isEmpty()) {
            Warehouse main = warehouses.resolve(null);
            if (!main.getName().equalsIgnoreCase(locs.get(0))) {
                warehouses.update(main.getId(), new LocationRequest(locs.get(0), main.getCode(), main.getAddress(), true));
            }
            Set<String> existing = new java.util.HashSet<>();
            warehouses.list().forEach(l -> existing.add(l.name().toLowerCase(Locale.ROOT)));
            int n = 2;
            for (String name : locs.subList(1, locs.size())) {
                if (existing.contains(name.toLowerCase(Locale.ROOT))) continue;
                warehouses.create(new LocationRequest(name, code(name, n++), null, true));
                existing.add(name.toLowerCase(Locale.ROOT));
                locationsAdded++;
            }
        }

        // ---- categories --------------------------------------------------------------------------
        List<String> wanted = clean(req.categories());
        int categoriesAdded = 0;
        if (!wanted.isEmpty()) {
            Set<String> keep = new LinkedHashSet<>();
            wanted.forEach(w -> keep.add(w.toLowerCase(Locale.ROOT)));
            boolean empty = components.count() == 0;
            for (ComponentCategory c : categories.findAll()) {
                // a brand-new company swaps the starter list for the chosen one
                if (empty && !keep.contains(c.getName().toLowerCase(Locale.ROOT))) categories.delete(c);
                keep.remove(c.getName().toLowerCase(Locale.ROOT));
            }
            for (String w : wanted) {
                if (keep.contains(w.toLowerCase(Locale.ROOT))) {
                    categories.save(ComponentCategory.builder().name(w).build());
                    categoriesAdded++;
                }
            }
        }

        // ---- sample data -------------------------------------------------------------------------
        int samples = 0;
        if (Boolean.TRUE.equals(req.sampleData())) {
            List<List<String>> rows = new ArrayList<>();
            for (SampleItem s : industry.samples()) {
                rows.add(List.of(s.name(), s.category(), s.unit(), String.valueOf(s.quantity()), String.valueOf(s.reorderPoint()), s.unitPrice()));
            }
            Map<String, Integer> mapping = new HashMap<>();
            mapping.put("name", 0);
            mapping.put("category", 1);
            mapping.put("unit", 2);
            mapping.put("quantity", 3);
            mapping.put("minimumQuantity", 4);
            mapping.put("unitPrice", 5);
            samples = importer.run(new RunRequest(DataImportService.ITEMS, mapping, rows, null, false)).creates();
            if (suppliers.count() == 0) {
                suppliers.save(Supplier.builder().supplierName("Sample Supplier Co.").contactPerson("Priya Sharma")
                        .phone("+91 98765 43210").email("orders@sample-supplier.example").status("ACTIVE")
                        .notes("Sample supplier created by the setup wizard. Edit or delete it any time.").build());
            }
        }

        // ---- modules that fit this kind of business ----------------------------------------------
        moduleService.setDisabled(java.util.EnumSet.copyOf(
                java.util.stream.Stream.concat(MODULES_OFF.getOrDefault(industry.key(), List.of()).stream(), java.util.stream.Stream.of(AppModule.LIBRARY))
                        .toList()), user);

        company.setIndustry(industry.key());
        company.setOnboardedAt(LocalDateTime.now());
        companies.save(company);
        return new Result(industry.key(), locationsAdded, categoriesAdded, samples);
    }

    @Transactional
    public void skip() {
        Company c = current();
        if (c.getOnboardedAt() == null) {
            c.setOnboardedAt(LocalDateTime.now());
            companies.save(c);
        }
    }

    private Company current() {
        return companies.findById(TenantContext.current()).orElseThrow(() -> new ResourceNotFoundException("Company not found"));
    }

    private String code(String name, int n) {
        String letters = name.replaceAll("[^A-Za-z0-9]", "").toUpperCase(Locale.ROOT);
        String base = letters.isEmpty() ? "LOC" : letters.substring(0, Math.min(6, letters.length()));
        String candidate = base;
        Integer taken = jdbc.queryForObject("SELECT COUNT(*) FROM warehouses WHERE company_id = ? AND code = ?", Integer.class,
                TenantContext.current(), candidate);
        return taken != null && taken > 0 ? (base.length() > 16 ? base.substring(0, 16) : base) + n : candidate;
    }

    private static List<String> clean(List<String> in) {
        List<String> out = new ArrayList<>();
        if (in == null) return out;
        Set<String> seen = new java.util.HashSet<>();
        for (String s : in) {
            if (s == null || s.isBlank()) continue;
            String t = s.trim();
            if (t.length() > 100) t = t.substring(0, 100);
            if (seen.add(t.toLowerCase(Locale.ROOT))) out.add(t);
        }
        return out;
    }

    private static void put(Map<String, String> m, String key, String v) {
        if (v != null && !v.isBlank()) m.put(key, v.trim());
    }

    private static String currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? "system" : auth.getName();
    }
}
