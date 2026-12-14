package com.company.inventory.sales;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.request.StockOutRequest;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.reservations.ReservationService;
import com.company.inventory.service.InventoryTransactionService;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;

/**
 * Customers and sales orders (F23).
 *
 * <p>DRAFT → CONFIRMED (stock reserved for the customer, as much as is free) → PARTIAL →
 * SHIPPED. Shipping takes stock out (reason SALE) and uses up the order's reservations; it
 * may also use free stock beyond what was reserved, never other customers' reservations.
 * CLOSED ends a part-shipped order and lets the rest go; CANCELLED ends an unshipped one.</p>
 */
@Service
public class SalesService {

    public static final Set<String> OPEN = Set.of("CONFIRMED", "PARTIAL");

    public record CustomerDraft(String name, String contactPerson, String phone, String email, String gstin, String billingAddress,
                                String shippingAddress, String city, String state, Integer paymentTermsDays, String notes) {}
    public record LineDraft(Long componentId, Integer quantity, BigDecimal unitPrice, BigDecimal discountPct, BigDecimal taxPercent) {}
    public record OrderDraft(Long customerId, LocalDate orderDate, LocalDate dueDate, String reference, String notes,
                             List<LineDraft> lines, Boolean confirm) {}
    public record ShipLine(Long lineId, Integer quantity) {}
    public record Shipment(List<ShipLine> lines, String carrier, String tracking, String note, Long warehouseId) {}

    private final JdbcTemplate jdbc;
    private final ReservationService reservations;
    private final InventoryTransactionService transactions;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.company.inventory.approvals.ApprovalEngine approvals;
    @PersistenceContext
    private EntityManager em;

    public SalesService(JdbcTemplate jdbc, ReservationService reservations, InventoryTransactionService transactions) {
        this.jdbc = jdbc;
        this.reservations = reservations;
        this.transactions = transactions;
    }

    // ==== customers =============================================================================

    public List<Map<String, Object>> customers() {
        long co = company();
        return DbTime.list(jdbc, "SELECT c.id, c.code, c.name, c.contact_person AS contactPerson, c.phone, c.email, c.gstin, "
                + "c.billing_address AS billingAddress, c.shipping_address AS shippingAddress, c.city, c.state, "
                + "c.payment_terms_days AS paymentTermsDays, c.notes, c.status, "
                + "COUNT(o.id) AS orders, SUM(CASE WHEN o.status IN ('CONFIRMED','PARTIAL') THEN 1 ELSE 0 END) AS openOrders, "
                + "COALESCE(SUM(CASE WHEN o.status NOT IN ('DRAFT','CANCELLED') THEN o.total ELSE 0 END), 0) AS revenue, "
                + "MAX(o.order_date) AS lastOrder FROM customers c LEFT JOIN sales_orders o ON o.customer_id = c.id "
                + "WHERE c.company_id = ? AND c.status = 'ACTIVE' GROUP BY c.id ORDER BY revenue DESC, c.name", co);
    }

    @Transactional
    public Map<String, Object> saveCustomer(Long id, CustomerDraft d, String by) {
        long co = company();
        String name = required(d.name(), "Give the customer a name", 150);
        if (exists("SELECT COUNT(*) FROM customers WHERE company_id = ? AND name = ? AND status = 'ACTIVE' AND id <> ?", co, name, id == null ? -1 : id))
            throw new IllegalArgumentException("A customer called '" + name + "' already exists");
        if (d.paymentTermsDays() != null && (d.paymentTermsDays() < 0 || d.paymentTermsDays() > 365))
            throw new IllegalArgumentException("Payment terms are 0 to 365 days");
        Object[] vals = {name, trim(d.contactPerson(), 120), trim(d.phone(), 40), trim(d.email(), 150), trim(d.gstin(), 20),
                trim(d.billingAddress(), 500), trim(d.shippingAddress(), 500), trim(d.city(), 100), trim(d.state(), 100),
                d.paymentTermsDays(), trim(d.notes(), 1000)};
        if (id == null) {
            String code = nextNumber(co, "customers", "code", "CUS-", 3);
            List<Object> args = new ArrayList<>(List.of(co, code));
            args.addAll(java.util.Arrays.asList(vals));
            args.add(by);
            args.add(LocalDateTime.now());
            jdbc.update("INSERT INTO customers (company_id, code, name, contact_person, phone, email, gstin, billing_address, shipping_address, "
                    + "city, state, payment_terms_days, notes, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    DbTime.args(args));
            id = jdbc.queryForObject("SELECT id FROM customers WHERE company_id = ? AND code = ?", Long.class, co, code);
        } else {
            requireCustomer(co, id);
            List<Object> args = new ArrayList<>(java.util.Arrays.asList(vals));
            args.add(id);
            args.add(co);
            jdbc.update("UPDATE customers SET name = ?, contact_person = ?, phone = ?, email = ?, gstin = ?, billing_address = ?, "
                    + "shipping_address = ?, city = ?, state = ?, payment_terms_days = ?, notes = ? WHERE id = ? AND company_id = ?", args.toArray());
        }
        final long cid = id;
        return customers().stream().filter(c -> ((Number) c.get("id")).longValue() == cid).findFirst().orElseThrow();
    }

    @Transactional
    public void archiveCustomer(long id) {
        long co = company();
        requireCustomer(co, id);
        if (exists("SELECT COUNT(*) FROM sales_orders WHERE company_id = ? AND customer_id = ? AND status IN ('DRAFT','CONFIRMED','PARTIAL')", co, id))
            throw new IllegalArgumentException("This customer has open orders — finish or cancel them first");
        jdbc.update("UPDATE customers SET status = 'ARCHIVED' WHERE id = ? AND company_id = ?", id, co);
    }

    // ==== orders: reading =======================================================================

    public Map<String, Object> overview(String status) {
        long co = company();
        String s = status == null || status.isBlank() ? "OPEN" : status.trim().toUpperCase();
        StringBuilder sql = new StringBuilder("SELECT o.id, o.so_number AS soNumber, o.status, o.order_date AS orderDate, o.due_date AS dueDate, "
                + "o.reference, o.total, o.created_at AS createdAt, o.shipped_at AS shippedAt, c.id AS customerId, c.name AS customer, "
                + "COALESCE(SUM(l.quantity), 0) AS units, COALESCE(SUM(l.shipped_qty), 0) AS shippedUnits, COUNT(l.id) AS lineCount "
                + "FROM sales_orders o JOIN customers c ON c.id = o.customer_id LEFT JOIN sales_order_lines l ON l.sales_order_id = o.id "
                + "WHERE o.company_id = ?");
        List<Object> args = new ArrayList<>(List.of(co));
        if ("OPEN".equals(s)) sql.append(" AND o.status IN ('CONFIRMED','PARTIAL')");
        else if (!"ALL".equals(s)) { sql.append(" AND o.status = ?"); args.add(s); }
        sql.append(" GROUP BY o.id ORDER BY o.status IN ('CONFIRMED','PARTIAL') DESC, o.due_date IS NULL, o.due_date, o.created_at DESC");
        List<Map<String, Object>> rows = DbTime.list(jdbc, sql.toString(), args.toArray());

        // pipeline + KPIs
        Map<String, Map<String, Object>> pipeline = new LinkedHashMap<>();
        for (String st : List.of("DRAFT", "PENDING", "CONFIRMED", "PARTIAL", "SHIPPED", "CLOSED", "CANCELLED")) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("count", 0);
            m.put("value", BigDecimal.ZERO);
            pipeline.put(st, m);
        }
        jdbc.query("SELECT status, COUNT(*), COALESCE(SUM(total),0) FROM sales_orders WHERE company_id = ? GROUP BY status", rs -> {
            Map<String, Object> m = pipeline.get(rs.getString(1));
            if (m != null) { m.put("count", rs.getInt(2)); m.put("value", rs.getBigDecimal(3)); }
        }, co);
        Map<String, Object> toShip = jdbc.queryForMap("SELECT COALESCE(SUM((l.quantity - l.shipped_qty) * l.line_total / NULLIF(l.quantity,0)), 0) AS value, "
                + "COALESCE(SUM(l.quantity - l.shipped_qty), 0) AS units FROM sales_order_lines l JOIN sales_orders o ON o.id = l.sales_order_id "
                + "WHERE o.company_id = ? AND o.status IN ('CONFIRMED','PARTIAL')", co);
        LocalDate today = LocalDate.now();
        Integer overdue = jdbc.queryForObject("SELECT COUNT(*) FROM sales_orders WHERE company_id = ? AND status IN ('CONFIRMED','PARTIAL') "
                + "AND due_date < ?", Integer.class, co, today);
        Integer dueWeek = jdbc.queryForObject("SELECT COUNT(*) FROM sales_orders WHERE company_id = ? AND status IN ('CONFIRMED','PARTIAL') "
                + "AND due_date >= ? AND due_date <= ?", Integer.class, co, today, today.plusDays(7));
        // shipped value per month (12 months) from shipments: line value × shipped share
        YearMonth first = YearMonth.now().minusMonths(11);
        Map<String, BigDecimal> shipped = new HashMap<>();
        Map<String, Integer> orders = new HashMap<>();
        jdbc.query("SELECT order_date, total FROM sales_orders WHERE company_id = ? AND status NOT IN ('DRAFT','CANCELLED') AND order_date >= ?", rs -> {
            LocalDate d = rs.getObject(1, LocalDate.class);
            if (d != null) {
                shipped.merge(YearMonth.from(d).toString(), nz(rs.getBigDecimal(2)), BigDecimal::add);
                orders.merge(YearMonth.from(d).toString(), 1, Integer::sum);
            }
        }, co, first.atDay(1));
        List<Map<String, Object>> months = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            String k = first.plusMonths(i).toString();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("month", k);
            m.put("value", shipped.getOrDefault(k, BigDecimal.ZERO));
            m.put("orders", orders.getOrDefault(k, 0));
            months.add(m);
        }
        Map<String, Object> kpi = new LinkedHashMap<>();
        kpi.put("open", num(pipeline.get("CONFIRMED").get("count")) + num(pipeline.get("PARTIAL").get("count")));
        kpi.put("toShipValue", ((BigDecimal) toShip.get("value")).setScale(2, RoundingMode.HALF_UP));
        kpi.put("toShipUnits", num(toShip.get("units")));
        kpi.put("overdue", overdue == null ? 0 : overdue);
        kpi.put("dueThisWeek", dueWeek == null ? 0 : dueWeek);
        kpi.put("drafts", pipeline.get("DRAFT").get("count"));
        BigDecimal thisMonth = shipped.getOrDefault(YearMonth.now().toString(), BigDecimal.ZERO);
        kpi.put("bookedThisMonth", thisMonth);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("kpi", kpi);
        out.put("pipeline", pipeline);
        out.put("months", months);
        out.put("topCustomers", DbTime.list(jdbc, "SELECT c.id, c.name, COALESCE(SUM(o.total),0) AS value, COUNT(o.id) AS orders FROM sales_orders o "
                + "JOIN customers c ON c.id = o.customer_id WHERE o.company_id = ? AND o.status NOT IN ('DRAFT','CANCELLED') "
                + "AND o.order_date >= ? GROUP BY c.id ORDER BY value DESC LIMIT 5", co, first.atDay(1)));
        out.put("orders", rows);
        return out;
    }

    public Map<String, Object> order(long id) {
        long co = company();
        List<Map<String, Object>> o = DbTime.list(jdbc, "SELECT o.*, c.name AS customer_name, c.code AS customer_code, c.gstin, c.phone, c.email, "
                + "c.shipping_address, c.billing_address, c.city FROM sales_orders o JOIN customers c ON c.id = o.customer_id "
                + "WHERE o.id = ? AND o.company_id = ?", id, co);
        if (o.isEmpty()) throw new ResourceNotFoundException("Sales order not found");
        Map<String, Object> r = o.get(0);
        Map<String, Object> out = new LinkedHashMap<>();
        for (String k : List.of("id", "so_number", "status", "order_date", "due_date", "reference", "notes", "subtotal", "discount",
                "tax_amount", "total", "created_by", "created_at", "confirmed_at", "shipped_at", "cancelled_at", "customer_id",
                "customer_name", "customer_code", "gstin", "phone", "email", "shipping_address", "billing_address", "city")) {
            out.put(camel(k), r.get(k));
        }
        List<Map<String, Object>> lines = new ArrayList<>();
        for (Map<String, Object> l : DbTime.list(jdbc, "SELECT l.*, c.component_name, c.item_code, c.unit, c.quantity AS on_hand, "
                + "r.quantity - r.fulfilled_qty AS reserved_left, r.status AS reservation_status, r.ref_no AS reservation_ref "
                + "FROM sales_order_lines l JOIN components c ON c.id = l.component_id "
                + "LEFT JOIN stock_reservations r ON r.id = l.reservation_id WHERE l.sales_order_id = ? AND l.company_id = ? "
                + "ORDER BY l.sort_order, l.id", id, co)) {
            Map<String, Object> m = new LinkedHashMap<>();
            long cid = ((Number) l.get("component_id")).longValue();
            int qty = num(l.get("quantity")), shippedQty = num(l.get("shipped_qty"));
            boolean active = "ACTIVE".equals(l.get("reservation_status"));
            int reserved = active ? num(l.get("reserved_left")) : 0;
            int free = num(reservations.availability(co, cid).get("free"));
            m.put("id", l.get("id"));
            m.put("componentId", cid);
            m.put("name", l.get("component_name"));
            m.put("itemCode", l.get("item_code"));
            m.put("unit", l.get("unit"));
            m.put("quantity", qty);
            m.put("shipped", shippedQty);
            m.put("reserved", reserved);
            m.put("reservationRef", l.get("reservation_ref"));
            m.put("onHand", num(l.get("on_hand")));
            m.put("free", free);
            m.put("canShip", Math.min(qty - shippedQty, reserved + free));
            m.put("backorder", Math.max(qty - shippedQty - reserved - free, 0));
            m.put("unitPrice", l.get("unit_price"));
            m.put("discountPct", l.get("discount_pct"));
            m.put("taxPercent", l.get("tax_percent"));
            m.put("lineTotal", l.get("line_total"));
            lines.add(m);
        }
        out.put("lines", lines);
        out.put("approval", "PENDING".equals(r.get("status")) && approvals != null ? approvals.pendingFor("SALES_ORDER", id) : null);
        out.put("shipments", DbTime.list(jdbc, "SELECT id, ship_no AS shipNo, carrier, tracking, note, units, shipped_by AS shippedBy, "
                + "shipped_at AS shippedAt FROM sales_shipments WHERE sales_order_id = ? AND company_id = ? ORDER BY shipped_at DESC", id, co));
        return out;
    }

    // ==== orders: changes =======================================================================

    @Transactional
    public Map<String, Object> create(OrderDraft d, String by) {
        long co = company();
        if (d.customerId() == null) throw new IllegalArgumentException("Choose a customer");
        requireCustomer(co, d.customerId());
        List<LineDraft> lines = cleanLines(d.lines());
        String no = nextNumber(co, "sales_orders", "so_number", "SO-", 4);
        jdbc.update("INSERT INTO sales_orders (company_id, so_number, customer_id, status, order_date, due_date, reference, notes, created_by, created_at) "
                + "VALUES (?,?,?,'DRAFT',?,?,?,?,?,?)", DbTime.args(co, no, d.customerId(), d.orderDate() != null ? d.orderDate() : LocalDate.now(),
                d.dueDate(), trim(d.reference(), 100), trim(d.notes(), 1000), by, LocalDateTime.now()));
        long id = jdbc.queryForObject("SELECT id FROM sales_orders WHERE company_id = ? AND so_number = ?", Long.class, co, no);
        writeLines(co, id, lines);
        if (Boolean.TRUE.equals(d.confirm())) return confirm(id, by);
        return order(id);
    }

    @Transactional
    public Map<String, Object> update(long id, OrderDraft d) {
        long co = company();
        Map<String, Object> o = order(id);
        if (!"DRAFT".equals(o.get("status"))) throw new IllegalArgumentException("Only draft orders can be changed");
        if (d.customerId() != null) requireCustomer(co, d.customerId());
        List<LineDraft> lines = cleanLines(d.lines());
        jdbc.update("UPDATE sales_orders SET customer_id = COALESCE(?, customer_id), order_date = COALESCE(?, order_date), due_date = ?, "
                + "reference = ?, notes = ? WHERE id = ? AND company_id = ?", d.customerId(), d.orderDate(), d.dueDate(),
                trim(d.reference(), 100), trim(d.notes(), 1000), id, co);
        jdbc.update("DELETE FROM sales_order_lines WHERE sales_order_id = ? AND company_id = ?", id, co);
        writeLines(co, id, lines);
        return order(id);
    }

    @Transactional
    public void deleteDraft(long id) {
        long co = company();
        Map<String, Object> o = order(id);
        if (!"DRAFT".equals(o.get("status"))) throw new IllegalArgumentException("Only draft orders can be deleted — cancel it instead");
        jdbc.update("DELETE FROM sales_orders WHERE id = ? AND company_id = ?", id, co);
    }

    /**
     * Confirms the order and reserves as much of each line as is free. When an approval rule
     * fires and the user may not decide it alone, the order waits as PENDING instead (F24).
     */
    @Transactional
    public Map<String, Object> confirm(long id, String by) {
        long co = company();
        Map<String, Object> o = order(id);
        if ("PENDING".equals(o.get("status"))) throw new IllegalArgumentException("This order is waiting for approval");
        if (!"DRAFT".equals(o.get("status"))) throw new IllegalArgumentException("This order is already " + lower(o.get("status")));
        if (approvals != null) {
            BigDecimal maxDisc = ((List<?>) o.get("lines")).stream().map(x -> (BigDecimal) ((Map<?, ?>) x).get("discountPct"))
                    .filter(java.util.Objects::nonNull).max(BigDecimal::compareTo).orElse(BigDecimal.ZERO);
            var v = approvals.evaluate("SALES_ORDER", (BigDecimal) o.get("total"), maxDisc, (String) o.get("createdBy"));
            if (v.needsApproval() && !v.userMayDecide()) {
                approvals.request("SALES_ORDER", id, (String) o.get("soNumber"),
                        "Confirm " + o.get("soNumber") + " for " + o.get("customerName"), (BigDecimal) o.get("total"), v, null, by);
                jdbc.update("UPDATE sales_orders SET status = 'PENDING' WHERE id = ? AND company_id = ?", id, co);
                return order(id);
            }
        }
        return confirmApproved(id, by);
    }

    /** Confirms without checking rules — after an approver said yes, or when none apply. */
    @Transactional
    public Map<String, Object> confirmApproved(long id, String by) {
        long co = company();
        jdbc.update("UPDATE sales_orders SET status = 'DRAFT' WHERE id = ? AND company_id = ? AND status = 'PENDING'", id, co);
        Map<String, Object> o = order(id);
        if (!"DRAFT".equals(o.get("status"))) throw new IllegalArgumentException("This order is already " + lower(o.get("status")));
        String who = (String) o.get("customerName");
        for (Object x : (List<?>) o.get("lines")) {
            Map<?, ?> l = (Map<?, ?>) x;
            int qty = num(l.get("quantity"));
            int free = num(l.get("free"));
            int hold = Math.min(qty, free);
            if (hold <= 0) continue;
            ReservationService.Reservation r = reservations.create(new ReservationService.Draft(((Number) l.get("componentId")).longValue(), hold,
                    who, (String) o.get("soNumber"), toDate(o.get("dueDate")), null, "Sales order " + o.get("soNumber")), by);
            jdbc.update("UPDATE sales_order_lines SET reservation_id = ? WHERE id = ? AND company_id = ?", r.id(), l.get("id"), co);
        }
        jdbc.update("UPDATE sales_orders SET status = 'CONFIRMED', confirmed_at = ? WHERE id = ? AND company_id = ?",
                DbTime.args(LocalDateTime.now(), id, co));
        return order(id);
    }

    /** Ships some or all of what is left. */
    @Transactional
    public Map<String, Object> ship(long id, Shipment s, String by) {
        long co = company();
        Map<String, Object> o = order(id);
        if (!OPEN.contains(o.get("status"))) throw new IllegalArgumentException("Confirm the order before shipping it");
        Map<Long, Map<?, ?>> byId = new HashMap<>();
        for (Object x : (List<?>) o.get("lines")) { Map<?, ?> l = (Map<?, ?>) x; byId.put(((Number) l.get("id")).longValue(), l); }
        List<ShipLine> picks = s == null || s.lines() == null || s.lines().isEmpty()
                ? byId.values().stream().map(l -> new ShipLine(((Number) l.get("id")).longValue(), num(l.get("canShip")))).toList()
                : s.lines();
        String shipNo = o.get("soNumber") + "-" + (count("SELECT COUNT(*) FROM sales_shipments WHERE sales_order_id = ?", id) + 1);
        int units = 0;
        for (ShipLine p : picks) {
            int q = p.quantity() == null ? 0 : p.quantity();
            if (q <= 0) continue;
            Map<?, ?> l = byId.get(p.lineId());
            if (l == null) throw new IllegalArgumentException("That line is not on this order");
            int left = num(l.get("quantity")) - num(l.get("shipped"));
            if (q > left) throw new IllegalArgumentException(l.get("name") + ": only " + left + " left to ship");
            if (q > num(l.get("canShip"))) throw new IllegalArgumentException(l.get("name") + ": only " + l.get("canShip")
                    + " can ship now (the rest is reserved for others or not in stock)");
            StockOutRequest out = new StockOutRequest();
            out.setComponentId(((Number) l.get("componentId")).longValue());
            out.setQuantity(q);
            out.setWarehouseId(s == null ? null : s.warehouseId());
            out.setRemarks("Sales order " + o.get("soNumber") + " to " + o.get("customerName") + " (" + shipNo + ")");
            transactions.stockOut(out, by);
            em.flush();
            Long resId = jdbc.queryForObject("SELECT reservation_id FROM sales_order_lines WHERE id = ?", Long.class, p.lineId());
            if (resId != null) reservations.consume(resId, q, by);
            jdbc.update("UPDATE sales_order_lines SET shipped_qty = shipped_qty + ? WHERE id = ? AND company_id = ?", q, p.lineId(), co);
            units += q;
        }
        if (units == 0) throw new IllegalArgumentException("Nothing to ship");
        jdbc.update("INSERT INTO sales_shipments (company_id, sales_order_id, ship_no, carrier, tracking, note, units, shipped_by, shipped_at) "
                + "VALUES (?,?,?,?,?,?,?,?,?)", DbTime.args(co, id, shipNo, s == null ? null : trim(s.carrier(), 100),
                s == null ? null : trim(s.tracking(), 100), s == null ? null : trim(s.note(), 500), units, by, LocalDateTime.now()));
        Integer left = jdbc.queryForObject("SELECT COALESCE(SUM(quantity - shipped_qty), 0) FROM sales_order_lines WHERE sales_order_id = ?", Integer.class, id);
        boolean done = left == null || left <= 0;
        jdbc.update("UPDATE sales_orders SET status = ?, shipped_at = ? WHERE id = ? AND company_id = ?",
                DbTime.args(done ? "SHIPPED" : "PARTIAL", done ? LocalDateTime.now() : null, id, co));
        em.flush();
        return order(id);
    }

    /** An approver said no: back to draft. */
    @Transactional
    public void rejectApproval(long id) {
        jdbc.update("UPDATE sales_orders SET status = 'DRAFT' WHERE id = ? AND company_id = ? AND status = 'PENDING'", id, company());
    }

    /** Ends the order: unshipped → CANCELLED, part-shipped → CLOSED. Releases what is still reserved. */
    @Transactional
    public Map<String, Object> cancel(long id, String by) {
        long co = company();
        Map<String, Object> o = order(id);
        String st = (String) o.get("status");
        if ("PENDING".equals(st)) {
            jdbc.update("UPDATE approval_requests SET status = 'WITHDRAWN', decided_by = ?, decided_at = ? WHERE company_id = ? "
                    + "AND doc_type = 'SALES_ORDER' AND doc_id = ? AND status = 'PENDING'", DbTime.args(by, LocalDateTime.now(), co, id));
            st = "DRAFT";
        }
        if (!"DRAFT".equals(st) && !OPEN.contains(st)) throw new IllegalArgumentException("This order is already " + lower(st));
        for (Long resId : jdbc.queryForList("SELECT l.reservation_id FROM sales_order_lines l JOIN stock_reservations r ON r.id = l.reservation_id "
                + "WHERE l.sales_order_id = ? AND r.status = 'ACTIVE'", Long.class, id)) {
            reservations.release(resId, by);
        }
        boolean anyShipped = ((List<?>) o.get("lines")).stream().anyMatch(x -> num(((Map<?, ?>) x).get("shipped")) > 0);
        jdbc.update("UPDATE sales_orders SET status = ?, cancelled_at = ? WHERE id = ? AND company_id = ?",
                DbTime.args(anyShipped ? "CLOSED" : "CANCELLED", LocalDateTime.now(), id, co));
        return order(id);
    }

    // ==== helpers ===============================================================================

    private void writeLines(long co, long orderId, List<LineDraft> lines) {
        BigDecimal subtotal = BigDecimal.ZERO, tax = BigDecimal.ZERO, discount = BigDecimal.ZERO;
        int i = 0;
        for (LineDraft l : lines) {
            if (!exists("SELECT COUNT(*) FROM components WHERE id = ? AND company_id = ?", l.componentId(), co))
                throw new ResourceNotFoundException("Item not found");
            BigDecimal price = nz(l.unitPrice());
            BigDecimal disc = nz(l.discountPct());
            BigDecimal taxPct = nz(l.taxPercent());
            if (price.signum() < 0 || disc.signum() < 0 || disc.compareTo(BigDecimal.valueOf(100)) > 0 || taxPct.signum() < 0)
                throw new IllegalArgumentException("Check the price, discount and tax");
            BigDecimal gross = price.multiply(BigDecimal.valueOf(l.quantity()));
            BigDecimal off = gross.multiply(disc).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            BigDecimal net = gross.subtract(off);
            BigDecimal t = net.multiply(taxPct).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            subtotal = subtotal.add(net);
            tax = tax.add(t);
            discount = discount.add(off);
            jdbc.update("INSERT INTO sales_order_lines (company_id, sales_order_id, component_id, quantity, unit_price, discount_pct, tax_percent, "
                    + "line_total, sort_order) VALUES (?,?,?,?,?,?,?,?,?)", co, orderId, l.componentId(), l.quantity(), price, disc, taxPct, net, i++);
        }
        jdbc.update("UPDATE sales_orders SET subtotal = ?, discount = ?, tax_amount = ?, total = ? WHERE id = ? AND company_id = ?",
                subtotal, discount, tax, subtotal.add(tax), orderId, co);
    }

    private static List<LineDraft> cleanLines(List<LineDraft> lines) {
        List<LineDraft> out = new ArrayList<>();
        if (lines != null) for (LineDraft l : lines) {
            if (l == null || l.componentId() == null) continue;
            if (l.quantity() == null || l.quantity() <= 0) throw new IllegalArgumentException("Every line needs a quantity above 0");
            out.add(l);
        }
        if (out.isEmpty()) throw new IllegalArgumentException("Add at least one item");
        return out;
    }

    private String nextNumber(long co, String table, String column, String prefix, int width) {
        Integer n = jdbc.queryForObject("SELECT COALESCE(MAX(CAST(SUBSTRING(" + column + ", " + (prefix.length() + 1) + ") AS UNSIGNED)), 0) FROM "
                + table + " WHERE company_id = ? AND " + column + " LIKE ?", Integer.class, co, prefix + "%");
        return prefix + String.format("%0" + width + "d", (n == null ? 0 : n) + 1);
    }

    private void requireCustomer(long co, long id) {
        if (!exists("SELECT COUNT(*) FROM customers WHERE id = ? AND company_id = ?", id, co)) throw new ResourceNotFoundException("Customer not found");
    }

    private boolean exists(String sql, Object... args) {
        Integer n = jdbc.queryForObject(sql, Integer.class, args);
        return n != null && n > 0;
    }

    private int count(String sql, Object... args) {
        Integer n = jdbc.queryForObject(sql, Integer.class, args);
        return n == null ? 0 : n;
    }

    private static LocalDate toDate(Object o) {
        if (o instanceof LocalDate d) return d;
        if (o instanceof java.sql.Date d) return d.toLocalDate();
        return null;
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

    private static String lower(Object o) {
        return String.valueOf(o).toLowerCase();
    }

    private static BigDecimal nz(BigDecimal b) {
        return b == null ? BigDecimal.ZERO : b;
    }

    private static int num(Object o) {
        return o instanceof Number n ? n.intValue() : 0;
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

    private static long company() {
        long co = TenantContext.current();
        if (co == TenantContext.NO_COMPANY) throw new IllegalStateException("No company");
        return co;
    }
}
