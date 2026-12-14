package com.company.inventory.suppliers;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

/**
 * Suppliers in depth (F22): a scorecard per supplier worked out from purchase orders,
 * invoices and returns, a price list of everything bought from them, spend over time,
 * terms, and more than one contact.
 *
 * <p>Score (0–100) = on-time deliveries 50% + fill rate 30% + quality (not returned) 20%,
 * over the last 12 months. A supplier with no received orders has no score yet.</p>
 */
@Service
public class SupplierInsightsService {

    public record Terms(Integer paymentTermsDays, BigDecimal creditLimit, String website, String city, Integer rating, String tags) {}
    public record Contact(String name, String role, String phone, String email, Boolean primary) {}

    private final JdbcTemplate jdbc;

    public SupplierInsightsService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // ---- scorecards for the list ---------------------------------------------------------------

    public List<Map<String, Object>> scorecards() {
        long co = company();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> s : jdbc.queryForList("SELECT id, supplier_name, rating, city, payment_terms_days FROM suppliers "
                + "WHERE company_id = ? ORDER BY supplier_name", co)) {
            long id = ((Number) s.get("id")).longValue();
            Map<String, Object> m = metrics(co, id, (String) s.get("supplier_name"));
            m.put("id", id);
            m.put("rating", s.get("rating"));
            m.put("city", s.get("city"));
            m.put("paymentTermsDays", s.get("payment_terms_days"));
            out.add(m);
        }
        return out;
    }

    // ---- full profile ---------------------------------------------------------------------------

    public Map<String, Object> profile(long id) {
        long co = company();
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM suppliers WHERE id = ? AND company_id = ?", id, co);
        if (rows.isEmpty()) throw new ResourceNotFoundException("Supplier not found");
        Map<String, Object> s = rows.get(0);
        String name = (String) s.get("supplier_name");

        Map<String, Object> supplier = new LinkedHashMap<>();
        for (String k : List.of("id", "supplier_code", "supplier_name", "contact_person", "phone", "email", "address", "tax_number",
                "status", "notes", "payment_terms_days", "credit_limit", "website", "city", "rating", "tags")) {
            supplier.put(camel(k), s.get(k));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("supplier", supplier);
        out.put("score", metrics(co, id, name));
        out.put("spend", spendByMonth(co, id, name));
        out.put("priceList", priceList(co, id, name));
        out.put("orders", jdbc.queryForList("SELECT id, po_number AS poNumber, status, order_date AS orderDate, expected_date AS expectedDate, "
                + "received_at AS receivedAt, total FROM purchase_orders WHERE company_id = ? AND supplier_id = ? "
                + "ORDER BY created_at DESC LIMIT 12", co, id));
        out.put("invoices", jdbc.queryForList("SELECT id, invoice_number AS invoiceNumber, purchase_date AS purchaseDate, total_amount AS total "
                + "FROM purchases WHERE company_id = ? AND (supplier_id = ? OR (supplier_id IS NULL AND supplier_name = ?)) "
                + "ORDER BY purchase_date DESC, id DESC LIMIT 12", co, id, name));
        out.put("returns", jdbc.queryForList("SELECT r.id, r.return_number AS returnNumber, r.status, r.reason, r.created_at AS createdAt, "
                + "r.credit_amount AS credit, COALESCE(SUM(l.quantity), 0) AS quantity FROM stock_returns r "
                + "LEFT JOIN stock_return_lines l ON l.stock_return_id = r.id WHERE r.company_id = ? AND r.kind = 'RETURN' "
                + "AND (r.supplier_id = ? OR (r.supplier_id IS NULL AND r.supplier_name = ?)) GROUP BY r.id ORDER BY r.created_at DESC LIMIT 10",
                co, id, name));
        out.put("contacts", contacts(co, id));
        out.put("preferredFor", jdbc.queryForList("SELECT id, item_code AS itemCode, component_name AS name, quantity, minimum_quantity AS minimumQuantity "
                + "FROM components WHERE company_id = ? AND preferred_supplier_id = ? AND status <> 'ARCHIVED' ORDER BY component_name", co, id));
        return out;
    }

    @Transactional
    public Map<String, Object> saveTerms(long id, Terms t) {
        long co = company();
        requireSupplier(co, id);
        if (t.rating() != null && (t.rating() < 1 || t.rating() > 5)) throw new IllegalArgumentException("Rating is 1 to 5 stars");
        if (t.paymentTermsDays() != null && (t.paymentTermsDays() < 0 || t.paymentTermsDays() > 365))
            throw new IllegalArgumentException("Payment terms are 0 to 365 days");
        if (t.creditLimit() != null && t.creditLimit().signum() < 0) throw new IllegalArgumentException("Credit limit can't be negative");
        jdbc.update("UPDATE suppliers SET payment_terms_days = ?, credit_limit = ?, website = ?, city = ?, rating = ?, tags = ? "
                + "WHERE id = ? AND company_id = ?", t.paymentTermsDays(), t.creditLimit(), trim(t.website(), 200), trim(t.city(), 100),
                t.rating(), trim(t.tags(), 300), id, co);
        return profile(id);
    }

    @Transactional
    public List<Map<String, Object>> addContact(long supplierId, Contact c) {
        long co = company();
        requireSupplier(co, supplierId);
        String name = trim(c.name(), 120);
        if (name == null) throw new IllegalArgumentException("Give the contact a name");
        boolean primary = Boolean.TRUE.equals(c.primary());
        if (primary) jdbc.update("UPDATE supplier_contacts SET is_primary = b'0' WHERE company_id = ? AND supplier_id = ?", co, supplierId);
        jdbc.update("INSERT INTO supplier_contacts (company_id, supplier_id, name, role, phone, email, is_primary, created_at) VALUES (?,?,?,?,?,?,?,?)",
                DbTime.args(co, supplierId, name, trim(c.role(), 80), trim(c.phone(), 40), trim(c.email(), 150), primary, LocalDateTime.now()));
        return contacts(co, supplierId);
    }

    @Transactional
    public List<Map<String, Object>> updateContact(long supplierId, long contactId, Contact c) {
        long co = company();
        requireSupplier(co, supplierId);
        String name = trim(c.name(), 120);
        if (name == null) throw new IllegalArgumentException("Give the contact a name");
        boolean primary = Boolean.TRUE.equals(c.primary());
        if (primary) jdbc.update("UPDATE supplier_contacts SET is_primary = b'0' WHERE company_id = ? AND supplier_id = ?", co, supplierId);
        int n = jdbc.update("UPDATE supplier_contacts SET name = ?, role = ?, phone = ?, email = ?, is_primary = ? "
                + "WHERE id = ? AND supplier_id = ? AND company_id = ?", name, trim(c.role(), 80), trim(c.phone(), 40),
                trim(c.email(), 150), primary, contactId, supplierId, co);
        if (n == 0) throw new ResourceNotFoundException("Contact not found");
        return contacts(co, supplierId);
    }

    @Transactional
    public List<Map<String, Object>> deleteContact(long supplierId, long contactId) {
        long co = company();
        jdbc.update("DELETE FROM supplier_contacts WHERE id = ? AND supplier_id = ? AND company_id = ?", contactId, supplierId, co);
        return contacts(co, supplierId);
    }

    // ---- metrics --------------------------------------------------------------------------------

    private Map<String, Object> metrics(long co, long id, String name) {
        LocalDate since = LocalDate.now().minusMonths(12);
        int received = 0, onTime = 0, open = 0, late = 0;
        long leadDays = 0;
        int leadCount = 0;
        BigDecimal ordered = BigDecimal.ZERO;
        LocalDate today = LocalDate.now();
        for (Map<String, Object> po : jdbc.queryForList("SELECT status, order_date, expected_date, sent_at, received_at, total "
                + "FROM purchase_orders WHERE company_id = ? AND supplier_id = ? AND (order_date IS NULL OR order_date >= ?)", co, id, since)) {
            String st = (String) po.get("status");
            if ("CANCELLED".equals(st) || "DRAFT".equals(st)) continue;
            ordered = ordered.add(po.get("total") instanceof BigDecimal b ? b : BigDecimal.ZERO);
            LocalDate expected = toDate(po.get("expected_date"));
            LocalDateTime receivedAt = toDateTime(po.get("received_at"));
            if (receivedAt != null) {
                received++;
                if (expected == null || !receivedAt.toLocalDate().isAfter(expected)) onTime++;
                LocalDateTime start = toDateTime(po.get("sent_at"));
                LocalDate from = start != null ? start.toLocalDate() : toDate(po.get("order_date"));
                if (from != null) { leadDays += Math.max(ChronoUnit.DAYS.between(from, receivedAt.toLocalDate()), 0); leadCount++; }
            } else {
                open++;
                if (expected != null && expected.isBefore(today)) late++;
            }
        }
        Map<String, Object> fill = jdbc.queryForMap("SELECT COALESCE(SUM(l.quantity), 0) AS ordered, COALESCE(SUM(LEAST(l.received_qty, l.quantity)), 0) AS got "
                + "FROM purchase_order_lines l JOIN purchase_orders p ON p.id = l.purchase_order_id WHERE p.company_id = ? AND p.supplier_id = ? "
                + "AND p.status NOT IN ('CANCELLED', 'DRAFT') AND p.received_at IS NOT NULL", co, id);
        int qtyOrdered = num(fill.get("ordered")), qtyGot = num(fill.get("got"));
        Map<String, Object> inv = jdbc.queryForMap("SELECT COALESCE(SUM(total_amount), 0) AS spend, COUNT(*) AS n, MAX(purchase_date) AS last "
                + "FROM purchases WHERE company_id = ? AND (supplier_id = ? OR (supplier_id IS NULL AND supplier_name = ?)) AND purchase_date >= ?",
                co, id, name, since);
        Integer boughtUnits = jdbc.queryForObject("SELECT COALESCE(SUM(i.quantity), 0) FROM purchase_items i JOIN purchases p ON p.id = i.purchase_id "
                + "WHERE p.company_id = ? AND (p.supplier_id = ? OR (p.supplier_id IS NULL AND p.supplier_name = ?)) AND p.purchase_date >= ?",
                Integer.class, co, id, name, since);
        Integer returned = jdbc.queryForObject("SELECT COALESCE(SUM(l.quantity), 0) FROM stock_return_lines l JOIN stock_returns r ON r.id = l.stock_return_id "
                + "WHERE r.company_id = ? AND r.kind = 'RETURN' AND (r.supplier_id = ? OR (r.supplier_id IS NULL AND r.supplier_name = ?)) AND r.created_at >= ?",
                Integer.class, DbTime.args(co, id, name, since.atStartOfDay()));
        int units = Math.max((boughtUnits == null ? 0 : boughtUnits) + qtyGot, 0);
        int ret = returned == null ? 0 : returned;

        Double onTimePct = received == 0 ? null : 100.0 * onTime / received;
        Double fillPct = qtyOrdered == 0 ? null : 100.0 * qtyGot / qtyOrdered;
        Double qualityPct = units == 0 ? null : Math.max(0, 100.0 * (units - ret) / units);
        Integer score = null;
        if (onTimePct != null || fillPct != null || qualityPct != null) {
            double w = 0, sum = 0;
            if (onTimePct != null) { sum += onTimePct * 0.5; w += 0.5; }
            if (fillPct != null) { sum += fillPct * 0.3; w += 0.3; }
            if (qualityPct != null) { sum += qualityPct * 0.2; w += 0.2; }
            score = (int) Math.round(sum / w);
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", name);
        m.put("score", score);
        m.put("grade", score == null ? null : score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : "D");
        m.put("onTimePct", round1(onTimePct));
        m.put("fillRatePct", round1(fillPct));
        m.put("qualityPct", round1(qualityPct));
        m.put("ordersReceived", received);
        m.put("openOrders", open);
        m.put("lateOrders", late);
        m.put("avgLeadDays", leadCount == 0 ? null : Math.round(10.0 * leadDays / leadCount) / 10.0);
        m.put("spend12m", ((BigDecimal) inv.get("spend")).setScale(2, RoundingMode.HALF_UP));
        m.put("ordered12m", ordered.setScale(2, RoundingMode.HALF_UP));
        m.put("invoices12m", num(inv.get("n")));
        m.put("lastPurchase", inv.get("last"));
        m.put("unitsReturned", ret);
        return m;
    }

    private List<Map<String, Object>> spendByMonth(long co, long id, String name) {
        YearMonth first = YearMonth.now().minusMonths(11);
        Map<String, BigDecimal> inv = new HashMap<>(), po = new HashMap<>();
        jdbc.query("SELECT purchase_date, total_amount FROM purchases WHERE company_id = ? AND (supplier_id = ? OR (supplier_id IS NULL AND supplier_name = ?)) "
                + "AND purchase_date >= ?", rs -> {
            LocalDate d = rs.getObject(1, LocalDate.class);
            if (d != null) inv.merge(YearMonth.from(d).toString(), nz(rs.getBigDecimal(2)), BigDecimal::add);
        }, co, id, name, first.atDay(1));
        jdbc.query("SELECT order_date, total FROM purchase_orders WHERE company_id = ? AND supplier_id = ? AND status NOT IN ('CANCELLED', 'DRAFT') "
                + "AND order_date >= ?", rs -> {
            LocalDate d = rs.getObject(1, LocalDate.class);
            if (d != null) po.merge(YearMonth.from(d).toString(), nz(rs.getBigDecimal(2)), BigDecimal::add);
        }, co, id, first.atDay(1));
        List<Map<String, Object>> out = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            String k = first.plusMonths(i).toString();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("month", k);
            m.put("invoiced", inv.getOrDefault(k, BigDecimal.ZERO));
            m.put("ordered", po.getOrDefault(k, BigDecimal.ZERO));
            out.add(m);
        }
        return out;
    }

    /** Everything bought from this supplier: last / lowest / highest price, how often, and the trend. */
    private List<Map<String, Object>> priceList(long co, long id, String name) {
        Map<Long, Map<String, Object>> items = new LinkedHashMap<>();
        Map<Long, List<Object[]>> points = new HashMap<>();
        jdbc.query("SELECT i.component_id, c.component_name, c.item_code, c.unit, c.preferred_supplier_id, i.unit_price, i.quantity, p.purchase_date "
                + "FROM purchase_items i JOIN purchases p ON p.id = i.purchase_id JOIN components c ON c.id = i.component_id "
                + "WHERE p.company_id = ? AND (p.supplier_id = ? OR (p.supplier_id IS NULL AND p.supplier_name = ?))", rs -> {
            add(items, points, rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getObject(5), id,
                    rs.getBigDecimal(6), rs.getInt(7), rs.getObject(8, LocalDate.class));
        }, co, id, name);
        jdbc.query("SELECT l.component_id, c.component_name, c.item_code, c.unit, c.preferred_supplier_id, l.unit_price, l.quantity, p.order_date "
                + "FROM purchase_order_lines l JOIN purchase_orders p ON p.id = l.purchase_order_id JOIN components c ON c.id = l.component_id "
                + "WHERE p.company_id = ? AND p.supplier_id = ? AND p.status NOT IN ('CANCELLED', 'DRAFT')", rs -> {
            add(items, points, rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getObject(5), id,
                    rs.getBigDecimal(6), rs.getInt(7), rs.getObject(8, LocalDate.class));
        }, co, id);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map.Entry<Long, Map<String, Object>> e : items.entrySet()) {
            List<Object[]> pts = points.get(e.getKey());
            pts.sort((a, b) -> ((LocalDate) a[0]).compareTo((LocalDate) b[0]));
            BigDecimal min = null, max = null, last = null, first = null;
            int qty = 0;
            List<Map<String, Object>> trend = new ArrayList<>();
            for (Object[] p : pts) {
                BigDecimal price = (BigDecimal) p[1];
                if (price == null) continue;
                if (first == null) first = price;
                min = min == null || price.compareTo(min) < 0 ? price : min;
                max = max == null || price.compareTo(max) > 0 ? price : max;
                last = price;
                qty += (Integer) p[2];
                trend.add(Map.of("date", p[0], "price", price));
            }
            Map<String, Object> m = e.getValue();
            m.put("lastPrice", last);
            m.put("minPrice", min);
            m.put("maxPrice", max);
            m.put("changePct", first == null || first.signum() == 0 || last == null ? null
                    : last.subtract(first).multiply(BigDecimal.valueOf(100)).divide(first, 1, RoundingMode.HALF_UP));
            m.put("timesBought", pts.size());
            m.put("totalQty", qty);
            m.put("lastBought", pts.isEmpty() ? null : pts.get(pts.size() - 1)[0]);
            m.put("trend", trend.size() > 12 ? trend.subList(trend.size() - 12, trend.size()) : trend);
            out.add(m);
        }
        out.sort((a, b) -> ((LocalDate) b.get("lastBought")).compareTo((LocalDate) a.get("lastBought")));
        return out;
    }

    private static void add(Map<Long, Map<String, Object>> items, Map<Long, List<Object[]>> points, long cid, String name, String code,
                            String unit, Object preferred, long supplierId, BigDecimal price, int qty, LocalDate date) {
        if (date == null) return;
        items.computeIfAbsent(cid, k -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("componentId", cid);
            m.put("name", name);
            m.put("itemCode", code);
            m.put("unit", unit);
            m.put("preferred", preferred instanceof Number n && n.longValue() == supplierId);
            return m;
        });
        points.computeIfAbsent(cid, k -> new ArrayList<>()).add(new Object[] {date, price, qty});
    }

    private List<Map<String, Object>> contacts(long co, long supplierId) {
        return jdbc.queryForList("SELECT id, name, role, phone, email, is_primary AS isPrimary FROM supplier_contacts "
                + "WHERE company_id = ? AND supplier_id = ? ORDER BY is_primary DESC, name", co, supplierId);
    }

    private void requireSupplier(long co, long id) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM suppliers WHERE id = ? AND company_id = ?", Integer.class, id, co);
        if (n == null || n == 0) throw new ResourceNotFoundException("Supplier not found");
    }

    private static String camel(String s) {
        StringBuilder b = new StringBuilder();
        boolean up = false;
        for (char ch : s.toCharArray()) {
            if (ch == '_') { up = true; continue; }
            b.append(up ? Character.toUpperCase(ch) : ch);
            up = false;
        }
        return b.toString();
    }

    private static LocalDate toDate(Object o) {
        if (o instanceof LocalDate d) return d;
        if (o instanceof java.sql.Date d) return d.toLocalDate();
        if (o instanceof LocalDateTime t) return t.toLocalDate();
        return null;
    }

    private static LocalDateTime toDateTime(Object o) {
        if (o instanceof LocalDateTime t) return t;
        if (o instanceof java.sql.Timestamp t) return t.toLocalDateTime();
        return null;
    }

    private static Double round1(Double d) {
        return d == null ? null : Math.round(d * 10) / 10.0;
    }

    private static BigDecimal nz(BigDecimal b) {
        return b == null ? BigDecimal.ZERO : b;
    }

    private static int num(Object o) {
        return o instanceof Number n ? n.intValue() : 0;
    }

    private static String trim(String s, int max) {
        if (s == null) return null;
        String t = s.trim();
        if (t.isEmpty()) return null;
        return t.length() > max ? t.substring(0, max) : t;
    }

    private static long company() {
        long co = TenantContext.current();
        if (co == TenantContext.NO_COMPANY) throw new IllegalStateException("No company");
        return co;
    }
}
