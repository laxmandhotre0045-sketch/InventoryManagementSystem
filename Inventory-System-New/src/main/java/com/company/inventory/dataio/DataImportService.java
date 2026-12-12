package com.company.inventory.dataio;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Consumer;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionAspectSupport;

import com.company.inventory.dto.DataIoDtos.FieldDef;
import com.company.inventory.dto.DataIoDtos.Preview;
import com.company.inventory.dto.DataIoDtos.RowResult;
import com.company.inventory.dto.DataIoDtos.RunRequest;
import com.company.inventory.dto.DataIoDtos.RunResult;
import com.company.inventory.entity.ComponentCategory;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.ComponentStatus;
import com.company.inventory.entity.InventoryTransaction;
import com.company.inventory.entity.StockReason;
import com.company.inventory.entity.Supplier;
import com.company.inventory.entity.TransactionType;
import com.company.inventory.entity.Warehouse;
import com.company.inventory.repository.ComponentCategoryRepository;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.InventoryTransactionRepository;
import com.company.inventory.repository.SupplierRepository;
import com.company.inventory.repository.WarehouseRepository;
import com.company.inventory.service.ItemCodeGenerator;
import com.company.inventory.service.WarehouseService;

/**
 * Spreadsheet import (F20) for items, suppliers and stock levels.
 *
 * <p>Two steps: {@code dryRun} checks every row and says what would happen (create, update,
 * unchanged or the errors) without writing anything; the real run applies the rows that
 * passed and skips the rest. Rows are matched to existing records by item / supplier code
 * first, then by name, so re-importing an edited export updates instead of duplicating.
 * Every quantity change is a normal stock-ledger entry (reason OPENING for new items,
 * IMPORT otherwise).</p>
 */
@Service
public class DataImportService {

    public static final String ITEMS = "ITEMS";
    public static final String SUPPLIERS = "SUPPLIERS";
    public static final String STOCK = "STOCK";

    private record Field(String key, String label, boolean required, String hint, List<String> names) {
        FieldDef def() {
            return new FieldDef(key, label, required, hint);
        }
    }

    private static final Map<String, List<Field>> FIELDS = new LinkedHashMap<>();
    static {
        FIELDS.put(ITEMS, List.of(
                new Field("itemCode", "Item code", false, "Matches an existing item; leave blank for new items", List.of("item code", "code", "sku", "item no", "item number", "part code", "product code")),
                new Field("name", "Name", true, "Unique item name", List.of("name", "item name", "component name", "component", "item", "product", "product name", "part name", "title")),
                new Field("category", "Category", false, "Created if it doesn't exist", List.of("category", "category name", "group", "item group")),
                new Field("type", "Type", false, null, List.of("type", "sub category", "subcategory", "sub-category")),
                new Field("value", "Value", false, null, List.of("value", "rating")),
                new Field("unit", "Unit", false, "pcs, m, kg…", List.of("unit", "uom", "units", "unit of measure")),
                new Field("quantity", "Quantity", false, "Stock on hand at the default location", List.of("quantity", "qty", "stock", "on hand", "stock on hand", "opening stock", "current stock", "closing stock", "balance")),
                new Field("minimumQuantity", "Reorder point", false, "Low-stock level", List.of("min", "minimum", "min qty", "minimum quantity", "reorder level", "reorder point", "safety stock", "min stock")),
                new Field("maxQuantity", "Max stock", false, null, List.of("max", "maximum", "max qty", "max stock", "maximum quantity")),
                new Field("reorderQty", "Reorder qty", false, null, List.of("reorder qty", "reorder quantity", "order qty")),
                new Field("unitPrice", "Unit price", false, "Purchase price for one unit", List.of("unit price", "price", "cost", "rate", "purchase price", "unit cost", "cost price")),
                new Field("barcode", "Barcode", false, null, List.of("barcode", "ean", "upc", "gtin", "bar code")),
                new Field("rackNo", "Rack", false, null, List.of("rack", "rack no", "rack number")),
                new Field("shelfNo", "Shelf", false, "Number", List.of("shelf", "shelf no", "shelf number")),
                new Field("binNo", "Bin", false, "Number", List.of("bin", "bin no", "bin number", "drawer")),
                new Field("supplier", "Preferred supplier", false, "Supplier name; must already exist", List.of("supplier", "preferred supplier", "vendor", "supplier name", "vendor name")),
                new Field("leadTimeDays", "Lead time (days)", false, null, List.of("lead time", "lead time days", "lead time (days)", "lead days")),
                new Field("description", "Description", false, null, List.of("description", "details", "notes", "remarks", "specification"))));
        FIELDS.put(SUPPLIERS, List.of(
                new Field("supplierCode", "Supplier code", false, "Matches an existing supplier", List.of("supplier code", "code", "vendor code", "vendor id", "supplier id")),
                new Field("supplierName", "Name", true, null, List.of("supplier name", "name", "vendor", "vendor name", "supplier", "company", "company name")),
                new Field("contactPerson", "Contact person", false, null, List.of("contact person", "contact", "contact name", "person")),
                new Field("phone", "Phone", false, null, List.of("phone", "mobile", "phone number", "contact number", "telephone", "tel")),
                new Field("email", "Email", false, null, List.of("email", "e-mail", "email address", "mail")),
                new Field("address", "Address", false, null, List.of("address", "billing address", "location", "city")),
                new Field("taxNumber", "GSTIN / tax no.", false, null, List.of("gstin", "gst", "gst no", "gst number", "tax number", "tax no", "vat", "tax id", "pan")),
                new Field("notes", "Notes", false, null, List.of("notes", "remarks", "comments"))));
        FIELDS.put(STOCK, List.of(
                new Field("itemCode", "Item code", false, "Item code or name is needed", List.of("item code", "code", "sku", "item no", "part code", "product code")),
                new Field("name", "Name", false, null, List.of("name", "item name", "component name", "component", "item", "product", "product name")),
                new Field("location", "Location", false, "Blank = default location", List.of("location", "warehouse", "store", "site", "godown")),
                new Field("quantity", "Quantity", true, "New stock level at that location", List.of("quantity", "qty", "stock", "on hand", "counted", "count", "closing stock", "balance")),
                new Field("unitPrice", "Unit price", false, "Updates the item's price when filled", List.of("unit price", "price", "cost", "rate", "unit cost"))));
    }

    private final SpreadsheetReader reader;
    private final ComponentRepository components;
    private final ComponentCategoryRepository categories;
    private final SupplierRepository suppliers;
    private final WarehouseRepository warehouseRepo;
    private final WarehouseService warehouses;
    private final InventoryTransactionRepository transactions;
    private final ItemCodeGenerator codes;

    /** Custom fields (F8) ride along as extra columns keyed "cf.<field key>". */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.company.inventory.customfields.CustomFieldService customFields;

    /** Plan limits (F7); null only in unit tests that build this class by hand. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.company.inventory.billing.BillingService billing;

    public DataImportService(SpreadsheetReader reader, ComponentRepository components, ComponentCategoryRepository categories,
                             SupplierRepository suppliers, WarehouseRepository warehouseRepo, WarehouseService warehouses,
                             InventoryTransactionRepository transactions, ItemCodeGenerator codes) {
        this.reader = reader;
        this.components = components;
        this.categories = categories;
        this.suppliers = suppliers;
        this.warehouseRepo = warehouseRepo;
        this.warehouses = warehouses;
        this.transactions = transactions;
        this.codes = codes;
    }

    public List<FieldDef> fields(String type) {
        return fieldsOf(type).stream().map(Field::def).toList();
    }

    private List<Field> fieldsOf(String type) {
        String t = type == null ? "" : type.trim().toUpperCase(Locale.ROOT);
        List<Field> f = FIELDS.get(t);
        if (f == null) throw new IllegalArgumentException("Type must be ITEMS, SUPPLIERS or STOCK");
        List<com.company.inventory.customfields.CustomFieldService.Field> extra = customDefs(t);
        if (extra.isEmpty()) return f;
        List<Field> all = new ArrayList<>(f);
        for (var cf : extra) {
            String hint = switch (cf.type()) {
                case "DROPDOWN" -> "One of: " + String.join(", ", cf.options());
                case "DATE" -> "Date, YYYY-MM-DD";
                case "CHECKBOX" -> "Yes or no";
                case "NUMBER" -> "Number";
                default -> "Custom field";
            };
            all.add(new Field(CF + cf.key(), cf.label(), false, (cf.required() ? "Required for new rows. " : "") + hint,
                    List.of(cf.label().toLowerCase(Locale.ROOT), cf.key().replace('_', ' '))));
        }
        return all;
    }

    static final String CF = "cf.";

    /** The custom field definitions that apply to an import type. */
    public List<com.company.inventory.customfields.CustomFieldService.Field> customDefs(String type) {
        if (customFields == null) return List.of();
        return switch (type) {
            case ITEMS -> customFields.list("ITEM");
            case SUPPLIERS -> customFields.list("SUPPLIER");
            default -> List.of();
        };
    }

    /** Reads and checks the custom field columns of one row; problems go into {@code errs}. */
    private static Map<String, String> customValues(Ctx ctx, List<String> row, List<com.company.inventory.customfields.CustomFieldService.Field> defs,
                                                    boolean creating, List<String> errs) {
        Map<String, String> out = new LinkedHashMap<>();
        for (var f : defs) {
            boolean mapped = ctx.req.mapping().getOrDefault(CF + f.key(), -1) >= 0;
            String v = mapped ? ctx.get(row, CF + f.key()) : null;
            if (v == null) {
                if (creating && f.required()) errs.add(f.label() + " is required");
                continue;
            }
            try {
                out.put(f.key(), com.company.inventory.customfields.CustomFieldService.validate(f, v));
            } catch (IllegalArgumentException e) {
                errs.add(e.getMessage());
            }
        }
        return out;
    }

    /** True if any of {@code incoming} differs from what is stored. */
    private static boolean customChanged(Map<String, String> incoming, Map<String, String> stored) {
        for (var e : incoming.entrySet()) {
            String now = stored == null ? null : stored.get(e.getKey());
            if (!e.getValue().equals(now) && !("false".equals(e.getValue()) && now == null)) return true;
        }
        return false;
    }

    // ---- step 1: read the file and guess the columns ------------------------------------------

    public Preview preview(String type, byte[] content, String fileName) {
        List<Field> fields = fieldsOf(type);
        SpreadsheetReader.Table t = reader.read(content, fileName);
        Map<String, Integer> mapping = new LinkedHashMap<>();
        Set<Integer> used = new HashSet<>();
        List<String> norm = t.headers().stream().map(DataImportService::norm).toList();
        // exact synonym first, then "header contains synonym"
        for (Field f : fields) {
            int hit = -1;
            for (String n : f.names()) {
                int i = norm.indexOf(norm(n));
                if (i >= 0 && !used.contains(i)) {
                    hit = i;
                    break;
                }
            }
            if (hit >= 0) used.add(hit);
            mapping.put(f.key(), hit);
        }
        for (Field f : fields) {
            if (mapping.get(f.key()) >= 0) continue;
            outer:
            for (String n : f.names()) {
                if (n.length() < 4) continue;
                for (int i = 0; i < norm.size(); i++) {
                    if (!used.contains(i) && norm.get(i).contains(norm(n))) {
                        mapping.put(f.key(), i);
                        used.add(i);
                        break outer;
                    }
                }
            }
        }
        return new Preview(type.toUpperCase(Locale.ROOT), fileName, t.sheetName(), t.headers(), t.rows(), t.rowNumbers(),
                fields.stream().map(Field::def).toList(), mapping);
    }

    // ---- step 2: check (dry run) or apply ------------------------------------------------------

    @Transactional
    public RunResult run(RunRequest req) {
        String type = req.type().trim().toUpperCase(Locale.ROOT);
        List<Field> fields = fieldsOf(type);
        for (Field f : fields) {
            if (f.required() && req.mapping().getOrDefault(f.key(), -1) < 0) {
                throw new IllegalArgumentException("Choose the column for \"" + f.label() + "\"");
            }
        }
        if (STOCK.equals(type) && req.mapping().getOrDefault("itemCode", -1) < 0 && req.mapping().getOrDefault("name", -1) < 0) {
            throw new IllegalArgumentException("Choose the column for the item code or the item name");
        }
        if (req.dryRun()) {
            // the checks touch managed entities; make sure nothing of a dry run is ever written
            TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
        }
        long itemsBefore = billing != null && ITEMS.equals(type) ? billing.used(com.company.inventory.billing.Metric.ITEMS) : -1;
        Ctx ctx = new Ctx(req, !req.dryRun());
        switch (type) {
            case ITEMS -> items(ctx);
            case SUPPLIERS -> suppliers(ctx);
            default -> stock(ctx);
        }
        int creates = 0, updates = 0, unchanged = 0, errors = 0;
        for (RowResult r : ctx.results) {
            switch (r.action()) {
                case "CREATE" -> creates++;
                case "UPDATE" -> updates++;
                case "UNCHANGED" -> unchanged++;
                default -> errors++;
            }
        }
        if (itemsBefore >= 0) billing.requireRoom(com.company.inventory.billing.Metric.ITEMS, creates, itemsBefore);
        return new RunResult(type, !req.dryRun(), ctx.results.size(), creates, updates, unchanged, errors,
                new ArrayList<>(ctx.newCategories), ctx.results);
    }

    /** Per-run state: the rows, the results, and lookups shared between rows. */
    private static final class Ctx {
        final RunRequest req;
        final boolean apply;
        final List<RowResult> results = new ArrayList<>();
        final Set<String> newCategories = new java.util.LinkedHashSet<>();

        Ctx(RunRequest req, boolean apply) {
            this.req = req;
            this.apply = apply;
        }

        String get(List<String> row, String key) {
            Integer i = req.mapping().get(key);
            if (i == null || i < 0 || i >= row.size()) return null;
            String v = row.get(i);
            return v == null || v.isBlank() ? null : v.trim();
        }

        int rowNo(int index) {
            List<Integer> n = req.rowNumbers();
            return n != null && index < n.size() && n.get(index) != null ? n.get(index) : index + 2;
        }
    }

    // ---- items ---------------------------------------------------------------------------------

    private void items(Ctx ctx) {
        Map<String, ComponentItem> byCode = new HashMap<>();
        Map<String, ComponentItem> byName = new HashMap<>();
        Map<String, ComponentItem> byBarcode = new HashMap<>();
        for (ComponentItem c : components.findAll()) {
            if (c.getItemCode() != null) byCode.put(c.getItemCode().toLowerCase(Locale.ROOT), c);
            byName.put(c.getComponentName().toLowerCase(Locale.ROOT), c);
            if (c.getBarcode() != null) byBarcode.put(c.getBarcode().toLowerCase(Locale.ROOT), c);
        }
        Map<String, ComponentCategory> cats = new HashMap<>();
        for (ComponentCategory c : categories.findAll()) cats.put(c.getName().toLowerCase(Locale.ROOT), c);
        Map<String, Supplier> sups = supplierIndex();
        Set<String> namesInFile = new HashSet<>();
        Set<String> barcodesInFile = new HashSet<>();
        Warehouse main = warehouses.resolve(null);
        var cfDefs = customDefs(ITEMS);
        Map<Long, Map<String, String>> cfStored = cfDefs.isEmpty() ? Map.of()
                : customFields.valuesFor("ITEM", byName.values().stream().map(ComponentItem::getId).toList());

        List<List<String>> rows = ctx.req.rows();
        for (int i = 0; i < rows.size(); i++) {
            List<String> row = rows.get(i);
            List<String> errs = new ArrayList<>();
            List<String> notes = new ArrayList<>();
            String code = ctx.get(row, "itemCode");
            String name = ctx.get(row, "name");
            if (name == null && code == null) {
                ctx.results.add(new RowResult(ctx.rowNo(i), "ERROR", "(blank)", List.of("Name is empty")));
                continue;
            }
            ComponentItem existing = code != null ? byCode.get(code.toLowerCase(Locale.ROOT)) : null;
            if (existing == null && name != null) existing = byName.get(name.toLowerCase(Locale.ROOT));
            if (code != null && existing == null) notes.add("Item code " + code + " not found: a new code will be given");
            if (existing == null && name == null) {
                ctx.results.add(new RowResult(ctx.rowNo(i), "ERROR", code, List.of("No item has code " + code + " and the name is empty")));
                continue;
            }
            if (name != null && name.length() > 150) errs.add("Name is longer than 150 characters");
            // by name and by record, so a duplicate stays a duplicate after the first copy is created
            boolean dup = name != null && !namesInFile.add("n:" + name.toLowerCase(Locale.ROOT));
            if (existing != null && !namesInFile.add("#" + existing.getId())) dup = true;
            if (dup) errs.add("The same item appears more than once in the file");
            if (existing != null && name != null && !name.equalsIgnoreCase(existing.getComponentName())) {
                ComponentItem other = byName.get(name.toLowerCase(Locale.ROOT));
                if (other != null && !other.getId().equals(existing.getId())) errs.add("Another item is already called \"" + name + "\"");
            }

            Integer qty = integer(ctx.get(row, "quantity"), "Quantity", errs, false);
            Integer min = integer(ctx.get(row, "minimumQuantity"), "Reorder point", errs, false);
            Integer max = integer(ctx.get(row, "maxQuantity"), "Max stock", errs, false);
            Integer reorder = integer(ctx.get(row, "reorderQty"), "Reorder qty", errs, false);
            Integer shelf = integer(ctx.get(row, "shelfNo"), "Shelf", errs, false);
            Integer bin = integer(ctx.get(row, "binNo"), "Bin", errs, false);
            Integer lead = integer(ctx.get(row, "leadTimeDays"), "Lead time", errs, false);
            BigDecimal price = money(ctx.get(row, "unitPrice"), errs);
            String barcode = ctx.get(row, "barcode");
            if (barcode != null) {
                ComponentItem owner = byBarcode.get(barcode.toLowerCase(Locale.ROOT));
                if (owner != null && (existing == null || !owner.getId().equals(existing.getId()))) {
                    errs.add("Barcode " + barcode + " is already on " + owner.getComponentName());
                }
                if (!barcodesInFile.add(barcode.toLowerCase(Locale.ROOT))) errs.add("Barcode " + barcode + " is used twice in the file");
            }
            String supplierName = ctx.get(row, "supplier");
            Supplier supplier = null;
            if (supplierName != null) {
                supplier = sups.get(supplierName.toLowerCase(Locale.ROOT));
                if (supplier == null) notes.add("Supplier \"" + supplierName + "\" not found: left empty");
            }
            String catName = ctx.get(row, "category");
            if (existing == null && catName == null) catName = "Uncategorised";
            boolean newCategory = catName != null && !cats.containsKey(catName.toLowerCase(Locale.ROOT));
            if (newCategory && catName.length() > 100) errs.add("Category name is too long");

            Map<String, String> cfValues = customValues(ctx, row, cfDefs, existing == null, errs);
            String label = name != null ? name : existing.getComponentName();
            if (!errs.isEmpty()) {
                ctx.results.add(new RowResult(ctx.rowNo(i), "ERROR", label, errs));
                continue;
            }
            if (newCategory) ctx.newCategories.add(catName);

            ComponentItem target = existing != null ? existing : ComponentItem.builder()
                    .componentName(name).quantity(0).minimumQuantity(0).status(ComponentStatus.ACTIVE).build();
            int before = existing != null && existing.getQuantity() != null ? existing.getQuantity() : 0;
            Tracker t = new Tracker();
            if (existing != null && name != null) t.set(target.getComponentName(), name, target::setComponentName);
            if (catName != null) {
                ComponentCategory cat = cats.get(catName.toLowerCase(Locale.ROOT));
                if (cat == null && ctx.apply) {
                    cat = categories.save(ComponentCategory.builder().name(catName).build());
                    cats.put(catName.toLowerCase(Locale.ROOT), cat);
                }
                if (cat == null) {
                    t.changed = true; // new category, created on the real run
                } else if (target.getCategory() == null || !cat.getId().equals(target.getCategory().getId())) {
                    target.setCategory(cat);
                    t.changed = true;
                }
            }
            t.set(target.getType(), ctx.get(row, "type"), target::setType);
            t.set(target.getValue(), ctx.get(row, "value"), target::setValue);
            t.set(target.getUnit(), ctx.get(row, "unit"), target::setUnit);
            t.set(target.getMinimumQuantity(), min, target::setMinimumQuantity);
            t.set(target.getMaxQuantity(), max, target::setMaxQuantity);
            t.set(target.getReorderQty(), reorder, target::setReorderQty);
            if (price != null && (target.getUnitPrice() == null || target.getUnitPrice().compareTo(price) != 0)) {
                target.setUnitPrice(price);
                t.changed = true;
            }
            t.set(target.getBarcode(), barcode, target::setBarcode);
            t.set(target.getRackNo(), ctx.get(row, "rackNo"), target::setRackNo);
            t.set(target.getShelfNo(), shelf, target::setShelfNo);
            t.set(target.getBinNo(), bin, target::setBinNo);
            t.set(target.getLeadTimeDays(), lead, target::setLeadTimeDays);
            if (supplier != null) t.set(target.getPreferredSupplierId(), supplier.getId(), target::setPreferredSupplierId);
            t.set(target.getDescription(), ctx.get(row, "description"), target::setDescription);
            if (existing != null && customChanged(cfValues, cfStored.get(existing.getId()))) {
                t.changed = true;
                notes.add("Custom fields updated");
            }

            int delta = qty == null ? 0 : qty - before;
            if (existing != null && delta != 0) {
                // the default location absorbs the change; never below what other locations hold
                int elsewhere = before - warehouses.available(main, existing);
                if (qty < elsewhere) {
                    ctx.results.add(new RowResult(ctx.rowNo(i), "ERROR", label,
                            List.of(elsewhere + " are at other locations; use a Stock import per location instead")));
                    continue;
                }
                notes.add("Quantity " + before + " → " + qty);
            }
            if (existing != null && !t.changed && delta == 0) {
                ctx.results.add(new RowResult(ctx.rowNo(i), "UNCHANGED", label, notes));
                continue;
            }
            if (ctx.apply) {
                if (existing == null) {
                    target.setItemCode(codes.nextComponentCode());
                    target.setQuantity(qty == null ? 0 : qty);
                    target = components.save(target);
                    if (target.getQuantity() > 0) ledger(target, main, target.getQuantity(), StockReason.OPENING, "Opening stock (import)");
                    byName.put(target.getComponentName().toLowerCase(Locale.ROOT), target);
                } else {
                    target.setQuantity(before + delta);
                    components.save(target);
                    if (delta != 0) ledger(target, main, delta, StockReason.IMPORT, "Quantity imported: " + before + " → " + (before + delta));
                }
                if (target.getBarcode() != null) byBarcode.put(target.getBarcode().toLowerCase(Locale.ROOT), target);
                if (!cfValues.isEmpty()) customFields.save("ITEM", target.getId(), cfValues, false);
            }
            if (existing == null && qty != null && qty > 0) notes.add("Opening stock " + qty);
            ctx.results.add(new RowResult(ctx.rowNo(i), existing == null ? "CREATE" : "UPDATE", label, notes));
        }
    }

    // ---- suppliers -----------------------------------------------------------------------------

    private void suppliers(Ctx ctx) {
        Map<String, Supplier> byCode = new HashMap<>();
        Map<String, Supplier> byName = new HashMap<>();
        for (Supplier s : suppliers.findAll()) {
            if (s.getSupplierCode() != null) byCode.put(s.getSupplierCode().toLowerCase(Locale.ROOT), s);
            byName.put(s.getSupplierName().toLowerCase(Locale.ROOT), s);
        }
        Set<String> inFile = new HashSet<>();
        var cfDefs = customDefs(SUPPLIERS);
        Map<Long, Map<String, String>> cfStored = cfDefs.isEmpty() ? Map.of()
                : customFields.valuesFor("SUPPLIER", byName.values().stream().map(Supplier::getId).toList());
        List<List<String>> rows = ctx.req.rows();
        for (int i = 0; i < rows.size(); i++) {
            List<String> row = rows.get(i);
            String code = ctx.get(row, "supplierCode");
            String name = ctx.get(row, "supplierName");
            List<String> errs = new ArrayList<>();
            if (name == null) errs.add("Name is empty");
            else if (name.length() > 150) errs.add("Name is longer than 150 characters");
            String email = ctx.get(row, "email");
            if (email != null && !email.matches("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")) errs.add("Email \"" + email + "\" doesn't look right");
            if (name != null && !inFile.add(name.toLowerCase(Locale.ROOT))) errs.add("The same supplier appears more than once in the file");
            Supplier existing = code != null ? byCode.get(code.toLowerCase(Locale.ROOT)) : null;
            if (existing == null && name != null) existing = byName.get(name.toLowerCase(Locale.ROOT));
            Map<String, String> cfValues = customValues(ctx, row, cfDefs, existing == null, errs);
            if (!errs.isEmpty()) {
                ctx.results.add(new RowResult(ctx.rowNo(i), "ERROR", name == null ? "(blank)" : name, errs));
                continue;
            }
            Supplier target = existing != null ? existing : Supplier.builder().supplierName(name).status("ACTIVE").build();
            Tracker t = new Tracker();
            t.set(target.getSupplierName(), name, target::setSupplierName);
            t.set(target.getSupplierCode(), code, target::setSupplierCode);
            t.set(target.getContactPerson(), cut(ctx.get(row, "contactPerson"), 100), target::setContactPerson);
            t.set(target.getPhone(), cut(ctx.get(row, "phone"), 50), target::setPhone);
            t.set(target.getEmail(), cut(email, 100), target::setEmail);
            t.set(target.getAddress(), ctx.get(row, "address"), target::setAddress);
            t.set(target.getTaxNumber(), cut(ctx.get(row, "taxNumber"), 50), target::setTaxNumber);
            t.set(target.getNotes(), ctx.get(row, "notes"), target::setNotes);
            if (existing != null && customChanged(cfValues, cfStored.get(existing.getId()))) t.changed = true;
            if (existing != null && !t.changed) {
                ctx.results.add(new RowResult(ctx.rowNo(i), "UNCHANGED", name, List.of()));
                continue;
            }
            if (ctx.apply) {
                target = suppliers.save(target);
                byName.put(target.getSupplierName().toLowerCase(Locale.ROOT), target);
                if (!cfValues.isEmpty()) customFields.save("SUPPLIER", target.getId(), cfValues, false);
            }
            ctx.results.add(new RowResult(ctx.rowNo(i), existing == null ? "CREATE" : "UPDATE", name, List.of()));
        }
    }

    // ---- stock levels --------------------------------------------------------------------------

    private void stock(Ctx ctx) {
        Map<String, ComponentItem> byCode = new HashMap<>();
        Map<String, ComponentItem> byName = new HashMap<>();
        for (ComponentItem c : components.findAll()) {
            if (c.getItemCode() != null) byCode.put(c.getItemCode().toLowerCase(Locale.ROOT), c);
            byName.put(c.getComponentName().toLowerCase(Locale.ROOT), c);
        }
        Map<String, Warehouse> locations = new HashMap<>();
        for (Warehouse w : warehouseRepo.findAllByOrderByIsDefaultDescNameAsc()) {
            locations.put(w.getName().toLowerCase(Locale.ROOT), w);
            if (w.getCode() != null) locations.put(w.getCode().toLowerCase(Locale.ROOT), w);
        }
        Warehouse main = warehouses.resolve(null);
        Set<String> inFile = new HashSet<>();
        List<List<String>> rows = ctx.req.rows();
        for (int i = 0; i < rows.size(); i++) {
            List<String> row = rows.get(i);
            List<String> errs = new ArrayList<>();
            String code = ctx.get(row, "itemCode");
            String name = ctx.get(row, "name");
            ComponentItem c = code != null ? byCode.get(code.toLowerCase(Locale.ROOT)) : null;
            if (c == null && name != null) c = byName.get(name.toLowerCase(Locale.ROOT));
            String label = c != null ? c.getComponentName() : name != null ? name : code != null ? code : "(blank)";
            if (c == null) errs.add(code == null && name == null ? "Item code and name are empty" : "No item matches " + (code != null ? code : "\"" + name + "\""));
            String locName = ctx.get(row, "location");
            Warehouse w = locName == null ? main : locations.get(locName.toLowerCase(Locale.ROOT));
            if (w == null) errs.add("No location called \"" + locName + "\"");
            else if (!w.isActiveLocation()) errs.add(w.getName() + " is switched off");
            Integer qty = integer(ctx.get(row, "quantity"), "Quantity", errs, true);
            BigDecimal price = money(ctx.get(row, "unitPrice"), errs);
            if (c != null && w != null && !inFile.add(c.getId() + "@" + w.getId())) errs.add("This item and location appear more than once");
            if (!errs.isEmpty()) {
                ctx.results.add(new RowResult(ctx.rowNo(i), "ERROR", label, errs));
                continue;
            }
            int here = warehouses.available(w, c);
            int delta = qty - here;
            boolean priceChange = price != null && (c.getUnitPrice() == null || c.getUnitPrice().compareTo(price) != 0);
            String where = w.getName();
            if (delta == 0 && !priceChange) {
                ctx.results.add(new RowResult(ctx.rowNo(i), "UNCHANGED", label, List.of(where + ": " + here)));
                continue;
            }
            List<String> notes = new ArrayList<>();
            if (delta != 0) notes.add(where + ": " + here + " → " + qty + " (" + (delta > 0 ? "+" : "") + delta + ")");
            if (w.isDefaultLocation() && qty < 0) {
                ctx.results.add(new RowResult(ctx.rowNo(i), "ERROR", label, List.of("Quantity can't be negative")));
                continue;
            }
            if (priceChange) notes.add("Price → " + price);
            if (ctx.apply) {
                if (priceChange) c.setUnitPrice(price);
                if (delta != 0) {
                    c.setQuantity((c.getQuantity() == null ? 0 : c.getQuantity()) + delta);
                    warehouses.shift(w, c, delta);
                }
                components.save(c);
                if (delta != 0) ledger(c, w, delta, StockReason.IMPORT, "Stock imported at " + where + ": " + here + " → " + qty);
            }
            ctx.results.add(new RowResult(ctx.rowNo(i), "UPDATE", label, notes));
        }
    }

    // ---- helpers -------------------------------------------------------------------------------

    /** Sets a value only when the spreadsheet has one and it differs; remembers whether anything changed. */
    private static final class Tracker {
        boolean changed;

        <T> void set(T current, T next, Consumer<T> setter) {
            if (next == null || Objects.equals(current, next)) return;
            setter.accept(next);
            changed = true;
        }
    }

    private void ledger(ComponentItem c, Warehouse w, int delta, StockReason reason, String remarks) {
        transactions.save(InventoryTransaction.builder()
                .component(c)
                .transactionType(delta > 0 ? TransactionType.STOCK_IN : TransactionType.STOCK_OUT)
                .quantity(Math.abs(delta))
                .warehouseId(w == null ? null : w.getId())
                .reason(reason.name())
                .referenceType("IMPORT")
                .remarks(remarks)
                .createdBy(currentUser())
                .build());
    }

    private Map<String, Supplier> supplierIndex() {
        Map<String, Supplier> out = new HashMap<>();
        for (Supplier s : suppliers.findAll()) {
            out.put(s.getSupplierName().toLowerCase(Locale.ROOT), s);
            if (s.getSupplierCode() != null) out.putIfAbsent(s.getSupplierCode().toLowerCase(Locale.ROOT), s);
        }
        return out;
    }

    private static Integer integer(String v, String label, List<String> errs, boolean required) {
        if (v == null) {
            if (required) errs.add(label + " is empty");
            return null;
        }
        try {
            BigDecimal d = new BigDecimal(v.replace(",", "").trim());
            if (d.signum() < 0) {
                errs.add(label + " can't be negative");
                return null;
            }
            if (d.stripTrailingZeros().scale() > 0) {
                errs.add(label + " must be a whole number (got " + v + ")");
                return null;
            }
            return d.intValueExact();
        } catch (NumberFormatException | ArithmeticException e) {
            errs.add(label + " \"" + v + "\" is not a number");
            return null;
        }
    }

    private static BigDecimal money(String v, List<String> errs) {
        if (v == null) return null;
        String s = v.replaceAll("[₹$€£,\\s]", "").replaceFirst("(?i)^rs\\.?", "");
        try {
            BigDecimal d = new BigDecimal(s);
            if (d.signum() < 0) {
                errs.add("Price can't be negative");
                return null;
            }
            return d.setScale(2, java.math.RoundingMode.HALF_UP);
        } catch (NumberFormatException e) {
            errs.add("Price \"" + v + "\" is not a number");
            return null;
        }
    }

    private static String cut(String v, int max) {
        return v == null || v.length() <= max ? v : v.substring(0, max);
    }

    private static String norm(String s) {
        String n = Normalizer.normalize(s == null ? "" : s, Normalizer.Form.NFKD).toLowerCase(Locale.ROOT);
        return n.replaceAll("[^a-z0-9]+", " ").trim();
    }

    private static String currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? "system" : auth.getName();
    }
}
