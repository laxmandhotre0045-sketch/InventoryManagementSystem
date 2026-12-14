package com.company.inventory.kits;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.request.ComponentRequest;
import com.company.inventory.dto.request.StockInRequest;
import com.company.inventory.dto.request.StockOutRequest;
import com.company.inventory.dto.response.ComponentResponse;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.reservations.ReservationService;
import com.company.inventory.service.ComponentService;
import com.company.inventory.service.InventoryTransactionService;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Item groups with variants, and kits (F18).
 *
 * <p><b>Variants</b>: an item group names the attributes its items differ by (say Value and
 * Tolerance). Every variant stays a normal item with its own stock, code and price; the group
 * only links them and keeps each one's attribute values, so the screen can show a grid.</p>
 *
 * <p><b>Kits</b>: an item made from other items. Building N kits takes the parts out of stock
 * and puts N kits in, all through the normal stock movements (reason KIT_BUILD), so batches,
 * locations and the ledger stay right. Breaking kits down does the reverse.</p>
 */
@Service
public class KitService {

    public record Line(Long componentId, Integer quantity) {}
    public record GroupDraft(String name, String description, List<String> attributes) {}
    public record KitDraft(Long componentId, String newName, Long categoryId, String note, List<Line> lines) {}

    private static final TypeReference<Map<String, String>> MAP = new TypeReference<>() {};

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final ComponentService components;
    private final InventoryTransactionService transactions;
    private final ReservationService reservations;
    @PersistenceContext
    private EntityManager em;

    public KitService(JdbcTemplate jdbc, ObjectMapper json, ComponentService components,
                      InventoryTransactionService transactions, ReservationService reservations) {
        this.jdbc = jdbc;
        this.json = json;
        this.components = components;
        this.transactions = transactions;
        this.reservations = reservations;
    }

    // ==== item groups / variants ================================================================

    public List<Map<String, Object>> groups() {
        long co = company();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> g : jdbc.queryForList(
                "SELECT id, name, description, attributes, created_at FROM item_groups WHERE company_id = ? ORDER BY name", co)) {
            out.add(group(co, g));
        }
        return out;
    }

    public Map<String, Object> group(long id) {
        long co = company();
        List<Map<String, Object>> g = jdbc.queryForList(
                "SELECT id, name, description, attributes, created_at FROM item_groups WHERE id = ? AND company_id = ?", id, co);
        if (g.isEmpty()) throw new ResourceNotFoundException("Item group not found");
        return group(co, g.get(0));
    }

    private Map<String, Object> group(long co, Map<String, Object> g) {
        long id = ((Number) g.get("id")).longValue();
        List<String> attrs = splitAttrs((String) g.get("attributes"));
        List<Map<String, Object>> variants = new ArrayList<>();
        int units = 0;
        BigDecimal value = BigDecimal.ZERO;
        int low = 0;
        for (Map<String, Object> c : jdbc.queryForList("SELECT id, item_code, component_name, quantity, minimum_quantity, unit, "
                + "unit_price, variant_values FROM components WHERE company_id = ? AND group_id = ? AND status <> 'ARCHIVED' "
                + "ORDER BY component_name", co, id)) {
            Map<String, Object> v = new LinkedHashMap<>();
            int q = num(c.get("quantity"));
            int min = num(c.get("minimum_quantity"));
            BigDecimal price = c.get("unit_price") instanceof BigDecimal b ? b : BigDecimal.ZERO;
            v.put("id", c.get("id"));
            v.put("itemCode", c.get("item_code"));
            v.put("name", c.get("component_name"));
            v.put("quantity", q);
            v.put("minimumQuantity", min);
            v.put("unit", c.get("unit"));
            v.put("unitPrice", price);
            v.put("values", readValues((String) c.get("variant_values")));
            variants.add(v);
            units += q;
            value = value.add(price.multiply(BigDecimal.valueOf(q)));
            if (q <= min) low++;
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", id);
        out.put("name", g.get("name"));
        out.put("description", g.get("description"));
        out.put("attributes", attrs);
        out.put("variants", variants);
        out.put("units", units);
        out.put("value", value);
        out.put("low", low);
        return out;
    }

    @Transactional
    public Map<String, Object> createGroup(GroupDraft d, String by) {
        long co = company();
        String name = required(d.name(), "Give the group a name", 150);
        List<String> attrs = cleanAttrs(d.attributes());
        if (exists("SELECT COUNT(*) FROM item_groups WHERE company_id = ? AND name = ?", co, name))
            throw new IllegalArgumentException("A group called '" + name + "' already exists");
        jdbc.update("INSERT INTO item_groups (company_id, name, description, attributes, created_by, created_at) VALUES (?,?,?,?,?,?)",
                DbTime.args(co, name, trim(d.description(), 500), String.join("|", attrs), by, LocalDateTime.now()));
        Long id = jdbc.queryForObject("SELECT id FROM item_groups WHERE company_id = ? AND name = ?", Long.class, co, name);
        return group(id);
    }

    @Transactional
    public Map<String, Object> updateGroup(long id, GroupDraft d) {
        long co = company();
        group(id);
        String name = required(d.name(), "Give the group a name", 150);
        List<String> attrs = cleanAttrs(d.attributes());
        if (exists("SELECT COUNT(*) FROM item_groups WHERE company_id = ? AND name = ? AND id <> ?", co, name, id))
            throw new IllegalArgumentException("A group called '" + name + "' already exists");
        jdbc.update("UPDATE item_groups SET name = ?, description = ?, attributes = ? WHERE id = ? AND company_id = ?",
                name, trim(d.description(), 500), String.join("|", attrs), id, co);
        return group(id);
    }

    @Transactional
    public void deleteGroup(long id) {
        long co = company();
        group(id);
        jdbc.update("UPDATE components SET group_id = NULL, variant_values = NULL WHERE company_id = ? AND group_id = ?", co, id);
        jdbc.update("DELETE FROM item_groups WHERE id = ? AND company_id = ?", id, co);
    }

    /** Puts an existing item into a group with its attribute values. */
    @Transactional
    public Map<String, Object> assign(long groupId, long componentId, Map<String, String> values) {
        long co = company();
        Map<String, Object> g = group(groupId);
        requireItem(co, componentId);
        Map<String, String> clean = cleanValues(castAttrs(g), values);
        String combo = clean.toString();
        for (Object o : (List<?>) g.get("variants")) {
            Map<?, ?> v = (Map<?, ?>) o;
            if (((Number) v.get("id")).longValue() != componentId && combo.equals(String.valueOf(v.get("values"))))
                throw new IllegalArgumentException("'" + v.get("name") + "' already has " + describe(clean));
        }
        jdbc.update("UPDATE components SET group_id = ?, variant_values = ? WHERE id = ? AND company_id = ?",
                groupId, write(clean), componentId, co);
        return group(groupId);
    }

    @Transactional
    public void unassign(long componentId) {
        long co = company();
        jdbc.update("UPDATE components SET group_id = NULL, variant_values = NULL WHERE id = ? AND company_id = ?", componentId, co);
    }

    /**
     * Creates one new item per combination, copying category, type, unit, price and
     * reorder level from a template item, and puts them in the group.
     */
    @Transactional
    public Map<String, Object> generate(long groupId, long templateId, List<Map<String, String>> combos) {
        long co = company();
        Map<String, Object> g = group(groupId);
        List<String> attrs = castAttrs(g);
        if (combos == null || combos.isEmpty()) throw new IllegalArgumentException("Pick at least one combination");
        if (combos.size() > 200) throw new IllegalArgumentException("At most 200 variants at a time");
        ComponentResponse t = components.getComponentById(templateId);
        String base = (String) g.get("name");
        for (Map<String, String> combo : combos) {
            Map<String, String> clean = cleanValues(attrs, combo);
            ComponentRequest r = new ComponentRequest();
            String label = String.join(" / ", clean.values());
            r.setComponentName(base + " " + label);
            r.setCategoryId(t.getCategoryId());
            r.setType(t.getType() != null ? t.getType() : base);
            r.setValue(label.length() > 100 ? label.substring(0, 100) : label);
            r.setQuantity(0);
            r.setMinimumQuantity(t.getMinimumQuantity() == null ? 0 : t.getMinimumQuantity());
            r.setUnitPrice(t.getUnitPrice());
            r.setUnit(t.getUnit());
            r.setLocation(t.getLocation());
            ComponentResponse made = components.createComponent(r);
            jdbc.update("UPDATE components SET group_id = ?, variant_values = ? WHERE id = ? AND company_id = ?",
                    groupId, write(clean), made.getId(), co);
        }
        return group(groupId);
    }

    // ==== kits ==================================================================================

    public List<Map<String, Object>> kits() {
        long co = company();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> k : jdbc.queryForList("SELECT k.id FROM kits k JOIN components c ON c.id = k.component_id "
                + "WHERE k.company_id = ? AND c.status <> 'ARCHIVED' ORDER BY c.component_name", co)) {
            out.add(kit(((Number) k.get("id")).longValue()));
        }
        return out;
    }

    public Map<String, Object> kit(long id) {
        long co = company();
        List<Map<String, Object>> k = jdbc.queryForList("SELECT k.id, k.note, k.component_id, c.component_name, c.item_code, "
                + "c.quantity, c.unit, c.unit_price FROM kits k JOIN components c ON c.id = k.component_id "
                + "WHERE k.id = ? AND k.company_id = ?", id, co);
        if (k.isEmpty()) throw new ResourceNotFoundException("Kit not found");
        Map<String, Object> row = k.get(0);
        List<Map<String, Object>> lines = new ArrayList<>();
        Integer buildable = null;
        String limitedBy = null;
        BigDecimal cost = BigDecimal.ZERO;
        for (Map<String, Object> l : jdbc.queryForList("SELECT l.component_id, l.quantity, c.component_name, c.item_code, "
                + "c.unit, c.unit_price FROM kit_lines l JOIN components c ON c.id = l.component_id "
                + "WHERE l.kit_id = ? AND l.company_id = ? ORDER BY c.component_name", id, co)) {
            long cid = ((Number) l.get("component_id")).longValue();
            int need = num(l.get("quantity"));
            Map<String, Object> a = reservations.availability(co, cid);
            int free = num(a.get("free"));
            int can = need > 0 ? free / need : 0;
            if (buildable == null || can < buildable) { buildable = can; limitedBy = (String) l.get("component_name"); }
            BigDecimal price = l.get("unit_price") instanceof BigDecimal b ? b : BigDecimal.ZERO;
            cost = cost.add(price.multiply(BigDecimal.valueOf(need)));
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("componentId", cid);
            m.put("name", l.get("component_name"));
            m.put("itemCode", l.get("item_code"));
            m.put("unit", l.get("unit"));
            m.put("quantity", need);
            m.put("onHand", a.get("onHand"));
            m.put("free", free);
            m.put("canMake", can);
            m.put("unitPrice", price);
            lines.add(m);
        }
        List<Map<String, Object>> builds = new ArrayList<>();
        jdbc.query("SELECT ref_no, quantity, note, created_by, created_at FROM kit_builds WHERE kit_id = ? AND company_id = ? "
                + "ORDER BY created_at DESC LIMIT 15", rs -> {
            Map<String, Object> b = new LinkedHashMap<>();
            b.put("refNo", rs.getString("ref_no"));
            b.put("quantity", rs.getInt("quantity"));
            b.put("note", rs.getString("note"));
            b.put("by", rs.getString("created_by"));
            b.put("at", DbTime.read(rs, "created_at"));
            builds.add(b);
        }, id, co);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", id);
        out.put("componentId", row.get("component_id"));
        out.put("name", row.get("component_name"));
        out.put("itemCode", row.get("item_code"));
        out.put("unit", row.get("unit"));
        out.put("onHand", num(row.get("quantity")));
        out.put("unitPrice", row.get("unit_price"));
        out.put("note", row.get("note"));
        out.put("partsCost", cost);
        out.put("buildable", buildable == null ? 0 : buildable);
        out.put("limitedBy", lines.size() > 0 ? limitedBy : null);
        out.put("lines", lines);
        out.put("builds", builds);
        return out;
    }

    public Map<String, Object> kitForItem(long componentId) {
        long co = company();
        List<Long> ids = jdbc.queryForList("SELECT id FROM kits WHERE company_id = ? AND component_id = ?", Long.class, co, componentId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("kit", ids.isEmpty() ? null : kit(ids.get(0)));
        out.put("usedIn", jdbc.queryForList("SELECT k.id AS kitId, c.component_name AS name, l.quantity FROM kit_lines l "
                + "JOIN kits k ON k.id = l.kit_id JOIN components c ON c.id = k.component_id "
                + "WHERE l.company_id = ? AND l.component_id = ? ORDER BY c.component_name", co, componentId));
        return out;
    }

    @Transactional
    public Map<String, Object> createKit(KitDraft d, String by) {
        long co = company();
        List<Line> lines = cleanLines(d.lines());
        Long componentId = d.componentId();
        if (componentId == null) {
            String name = required(d.newName(), "Choose an item or name a new one", 150);
            Long category = d.categoryId();
            if (category == null) {
                category = jdbc.queryForObject("SELECT category_id FROM components WHERE id = ? AND company_id = ?",
                        Long.class, lines.get(0).componentId(), co);
            }
            ComponentRequest r = new ComponentRequest();
            r.setComponentName(name);
            r.setCategoryId(category);
            r.setType("Kit");
            r.setValue("Kit");
            r.setQuantity(0);
            r.setMinimumQuantity(0);
            r.setUnit("set");
            componentId = components.createComponent(r).getId();
        } else {
            requireItem(co, componentId);
        }
        if (exists("SELECT COUNT(*) FROM kits WHERE company_id = ? AND component_id = ?", co, componentId))
            throw new IllegalArgumentException("That item is already a kit");
        final long kitItem = componentId;
        if (lines.stream().anyMatch(l -> l.componentId() == kitItem))
            throw new IllegalArgumentException("A kit can't contain itself");
        jdbc.update("INSERT INTO kits (company_id, component_id, note, created_by, created_at) VALUES (?,?,?,?,?)",
                DbTime.args(co, componentId, trim(d.note(), 500), by, LocalDateTime.now()));
        Long id = jdbc.queryForObject("SELECT id FROM kits WHERE company_id = ? AND component_id = ?", Long.class, co, componentId);
        writeLines(co, id, lines);
        return kit(id);
    }

    @Transactional
    public Map<String, Object> updateKit(long id, KitDraft d) {
        long co = company();
        Map<String, Object> k = kit(id);
        List<Line> lines = cleanLines(d.lines());
        long kitItem = ((Number) k.get("componentId")).longValue();
        if (lines.stream().anyMatch(l -> l.componentId() == kitItem))
            throw new IllegalArgumentException("A kit can't contain itself");
        jdbc.update("UPDATE kits SET note = ? WHERE id = ? AND company_id = ?", trim(d.note(), 500), id, co);
        jdbc.update("DELETE FROM kit_lines WHERE kit_id = ? AND company_id = ?", id, co);
        writeLines(co, id, lines);
        return kit(id);
    }

    @Transactional
    public void deleteKit(long id) {
        long co = company();
        kit(id);
        jdbc.update("DELETE FROM kits WHERE id = ? AND company_id = ?", id, co);
    }

    /** Builds kits: parts out, kits in. */
    @Transactional
    public Map<String, Object> build(long id, int qty, String note, String by) {
        long co = company();
        if (qty <= 0) throw new IllegalArgumentException("Quantity must be above 0");
        Map<String, Object> k = kit(id);
        List<?> lines = (List<?>) k.get("lines");
        if (lines.isEmpty()) throw new IllegalArgumentException("Add the parts this kit is made of first");
        for (Object o : lines) {
            Map<?, ?> l = (Map<?, ?>) o;
            int need = num(l.get("quantity")) * qty;
            int free = num(l.get("free"));
            if (need > free) throw new IllegalArgumentException("Not enough " + l.get("name") + ": need " + need + ", "
                    + free + " free" + (num(l.get("onHand")) > free ? " (" + l.get("onHand") + " on hand, rest reserved)" : ""));
        }
        String ref = nextRef(co);
        String text = "Kit build " + ref + ": " + qty + " x " + k.get("name");
        for (Object o : lines) {
            Map<?, ?> l = (Map<?, ?>) o;
            StockOutRequest out = new StockOutRequest();
            out.setComponentId(((Number) l.get("componentId")).longValue());
            out.setQuantity(num(l.get("quantity")) * qty);
            out.setRemarks(text);
            transactions.stockOut(out, by);
        }
        StockInRequest in = new StockInRequest();
        in.setComponentId(((Number) k.get("componentId")).longValue());
        in.setQuantity(qty);
        in.setRemarks(text);
        transactions.stockIn(in, by);
        record(co, id, ref, qty, note, by);
        em.flush(); // stock moved through JPA; read it back through JDBC
        return kit(id);
    }

    /** Breaks kits back into parts: kits out, parts in. */
    @Transactional
    public Map<String, Object> breakDown(long id, int qty, String note, String by) {
        long co = company();
        if (qty <= 0) throw new IllegalArgumentException("Quantity must be above 0");
        Map<String, Object> k = kit(id);
        int onHand = num(k.get("onHand"));
        if (qty > onHand) throw new IllegalArgumentException("Only " + onHand + " kits in stock");
        List<?> lines = (List<?>) k.get("lines");
        if (lines.isEmpty()) throw new IllegalArgumentException("This kit has no parts listed");
        String ref = nextRef(co);
        String text = "Kit breakdown " + ref + ": " + qty + " x " + k.get("name");
        StockOutRequest out = new StockOutRequest();
        out.setComponentId(((Number) k.get("componentId")).longValue());
        out.setQuantity(qty);
        out.setRemarks(text);
        transactions.stockOut(out, by);
        for (Object o : lines) {
            Map<?, ?> l = (Map<?, ?>) o;
            StockInRequest in = new StockInRequest();
            in.setComponentId(((Number) l.get("componentId")).longValue());
            in.setQuantity(num(l.get("quantity")) * qty);
            in.setRemarks(text);
            transactions.stockIn(in, by);
        }
        record(co, id, ref, -qty, note, by);
        em.flush();
        return kit(id);
    }

    // ==== helpers ===============================================================================

    private void record(long co, long kitId, String ref, int qty, String note, String by) {
        jdbc.update("INSERT INTO kit_builds (company_id, kit_id, ref_no, quantity, note, created_by, created_at) VALUES (?,?,?,?,?,?,?)",
                DbTime.args(co, kitId, ref, qty, trim(note, 500), by, LocalDateTime.now()));
    }

    private String nextRef(long co) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM kit_builds WHERE company_id = ?", Integer.class, co);
        return String.format("KB-%04d", (n == null ? 0 : n) + 1);
    }

    private void writeLines(long co, long kitId, List<Line> lines) {
        for (Line l : lines) {
            requireItem(co, l.componentId());
            jdbc.update("INSERT INTO kit_lines (company_id, kit_id, component_id, quantity) VALUES (?,?,?,?)",
                    co, kitId, l.componentId(), l.quantity());
        }
    }

    private static List<Line> cleanLines(List<Line> lines) {
        if (lines == null || lines.isEmpty()) throw new IllegalArgumentException("Add at least one part");
        Map<Long, Integer> merged = new LinkedHashMap<>();
        for (Line l : lines) {
            if (l == null || l.componentId() == null) continue;
            int q = l.quantity() == null ? 0 : l.quantity();
            if (q <= 0) throw new IllegalArgumentException("Every part needs a quantity above 0");
            merged.merge(l.componentId(), q, Integer::sum);
        }
        if (merged.isEmpty()) throw new IllegalArgumentException("Add at least one part");
        List<Line> out = new ArrayList<>();
        merged.forEach((k, v) -> out.add(new Line(k, v)));
        return out;
    }

    private void requireItem(long co, long componentId) {
        if (!exists("SELECT COUNT(*) FROM components WHERE id = ? AND company_id = ?", componentId, co))
            throw new ResourceNotFoundException("Item not found");
    }

    private boolean exists(String sql, Object... args) {
        Integer n = jdbc.queryForObject(sql, Integer.class, args);
        return n != null && n > 0;
    }

    @SuppressWarnings("unchecked")
    private static List<String> castAttrs(Map<String, Object> g) {
        return (List<String>) g.get("attributes");
    }

    private static List<String> splitAttrs(String s) {
        List<String> out = new ArrayList<>();
        if (s != null) for (String a : s.split("\\|")) if (!a.isBlank()) out.add(a.trim());
        return out;
    }

    private static List<String> cleanAttrs(List<String> attrs) {
        LinkedHashSet<String> out = new LinkedHashSet<>();
        if (attrs != null) for (String a : attrs) {
            String t = trim(a, 40);
            if (t != null) out.add(t.replace("|", "/"));
        }
        if (out.isEmpty()) throw new IllegalArgumentException("Name at least one attribute (for example Value or Size)");
        if (out.size() > 4) throw new IllegalArgumentException("At most 4 attributes");
        return new ArrayList<>(out);
    }

    private static Map<String, String> cleanValues(List<String> attrs, Map<String, String> values) {
        Map<String, String> out = new LinkedHashMap<>();
        for (String a : attrs) {
            String v = values == null ? null : trim(values.get(a), 60);
            if (v == null) throw new IllegalArgumentException("Give a value for " + a);
            out.put(a, v);
        }
        return out;
    }

    private static String describe(Map<String, String> v) {
        List<String> parts = new ArrayList<>();
        v.forEach((k, x) -> parts.add(k + " " + x));
        return String.join(", ", parts);
    }

    private Map<String, String> readValues(String s) {
        if (s == null || s.isBlank()) return Map.of();
        try { return json.readValue(s, MAP); } catch (Exception e) { return Map.of(); }
    }

    private String write(Map<String, String> v) {
        try { return json.writeValueAsString(v); } catch (Exception e) { throw new IllegalStateException(e); }
    }

    private static String required(String s, String msg, int max) {
        String t = trim(s, max);
        if (t == null) throw new IllegalArgumentException(msg);
        return t;
    }

    private static String trim(String s, int max) {
        if (s == null) return null;
        String t = s.trim();
        if (t.isEmpty()) return null;
        return t.length() > max ? t.substring(0, max) : t;
    }

    private static int num(Object o) {
        return o instanceof Number n ? n.intValue() : 0;
    }

    private static long company() {
        long co = TenantContext.current();
        if (co == TenantContext.NO_COMPANY) throw new IllegalStateException("No company");
        return co;
    }
}
