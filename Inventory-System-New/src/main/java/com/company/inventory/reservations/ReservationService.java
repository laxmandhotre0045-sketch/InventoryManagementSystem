package com.company.inventory.reservations;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.jdbc.core.JdbcTemplate;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.request.StockOutRequest;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.service.InventoryTransactionService;
import com.company.inventory.service.impl.ProjectStockService;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

/**
 * Stock reservations (F14): units set aside for a customer, order or job.
 *
 * <p>A reservation does not move stock. It lowers what is <em>free to use</em>
 * (on hand − held for projects − held by reservations). Delivering it is a normal stock-out
 * tagged {@code RESERVATION}; it can be delivered in parts. A hold with a "hold until" date
 * that has passed turns EXPIRED the next time anyone looks, and frees its units.</p>
 */
@Service
public class ReservationService {

    public static final Set<String> STATUSES = Set.of("ACTIVE", "FULFILLED", "RELEASED", "EXPIRED");

    public record Reservation(Long id, String refNo, Long componentId, String componentName, String itemCode, String unit,
                              int quantity, int fulfilledQty, int remaining, String reservedFor, String reference,
                              LocalDate neededBy, LocalDate holdUntil, String status, String note, String createdBy,
                              LocalDateTime createdAt, String closedBy, LocalDateTime closedAt,
                              int onHand, BigDecimal unitPrice, BigDecimal value, Long daysToNeed, boolean atRisk) {}

    public record Draft(Long componentId, Integer quantity, String reservedFor, String reference,
                        LocalDate neededBy, LocalDate holdUntil, String note) {}

    private final JdbcTemplate jdbc;
    private final ProjectStockService projects;
    private final InventoryTransactionService transactions;
    @PersistenceContext
    private EntityManager em;

    public ReservationService(JdbcTemplate jdbc, ProjectStockService projects, InventoryTransactionService transactions) {
        this.jdbc = jdbc;
        this.projects = projects;
        this.transactions = transactions;
    }

    // ---- reading -------------------------------------------------------------------------------

    /** All reservations with a given status (or every one for "ALL"), plus KPIs. */
    @Transactional
    public Map<String, Object> overview(String status) {
        long co = company();
        expire(co);
        String s = status == null || status.isBlank() ? "ACTIVE" : status.trim().toUpperCase();
        List<Reservation> rows = query(co, "ALL".equals(s) ? null : s, null);
        List<Reservation> active = "ACTIVE".equals(s) ? rows : query(co, "ACTIVE", null);

        LocalDate today = LocalDate.now();
        int units = 0, dueWeek = 0, overdue = 0, shortCount = 0;
        BigDecimal value = BigDecimal.ZERO;
        Set<Long> items = new java.util.HashSet<>();
        for (Reservation r : active) {
            units += r.remaining();
            value = value.add(r.value());
            items.add(r.componentId());
            if (r.neededBy() != null && r.neededBy().isBefore(today)) overdue++;
            else if (r.neededBy() != null && !r.neededBy().isAfter(today.plusDays(7))) dueWeek++;
            if (r.atRisk()) shortCount++;
        }
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (Map<String, Object> m : DbTime.list(jdbc, 
                "SELECT status, COUNT(*) n FROM stock_reservations WHERE company_id = ? GROUP BY status", co)) {
            counts.put((String) m.get("status"), ((Number) m.get("n")).intValue());
        }
        // deliveries per week, last 8 weeks
        List<Map<String, Object>> weeks = new ArrayList<>();
        LocalDate start = today.minusWeeks(7).with(java.time.DayOfWeek.MONDAY);
        Map<LocalDate, Integer> made = new HashMap<>(), delivered = new HashMap<>();
        jdbc.query("SELECT created_at FROM stock_reservations WHERE company_id = ? AND created_at >= ?", rs -> {
            LocalDateTime at = DbTime.read(rs, "created_at");
            if (at != null) made.merge(at.toLocalDate().with(java.time.DayOfWeek.MONDAY), 1, Integer::sum);
        }, DbTime.args(co, start.atStartOfDay()));
        jdbc.query("SELECT t.quantity, t.created_at FROM inventory_transactions t WHERE t.company_id = ? "
                + "AND t.reason = 'RESERVATION' AND t.created_at >= ?", rs -> {
            LocalDateTime at = DbTime.read(rs, "created_at");
            if (at != null) delivered.merge(at.toLocalDate().with(java.time.DayOfWeek.MONDAY), rs.getInt("quantity"), Integer::sum);
        }, DbTime.args(co, start.atStartOfDay()));
        for (int i = 0; i < 8; i++) {
            LocalDate w = start.plusWeeks(i);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("week", w);
            m.put("created", made.getOrDefault(w, 0));
            m.put("delivered", delivered.getOrDefault(w, 0));
            weeks.add(m);
        }

        Map<String, Object> kpi = new LinkedHashMap<>();
        kpi.put("active", active.size());
        kpi.put("unitsHeld", units);
        kpi.put("valueHeld", value);
        kpi.put("items", items.size());
        kpi.put("dueThisWeek", dueWeek);
        kpi.put("overdue", overdue);
        kpi.put("short", shortCount);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("kpi", kpi);
        out.put("counts", counts);
        out.put("weeks", weeks);
        out.put("reservations", rows);
        return out;
    }

    /** One item: on hand, held for projects, held by reservations, free — and its reservations. */
    @Transactional
    public Map<String, Object> forItem(long componentId) {
        long co = company();
        expire(co);
        Map<String, Object> out = availability(co, componentId);
        out.put("reservations", query(co, null, componentId));
        return out;
    }

    public Map<String, Object> availability(long co, long componentId) {
        List<Map<String, Object>> c = DbTime.list(jdbc, 
                "SELECT quantity, unit FROM components WHERE id = ? AND company_id = ?", componentId, co);
        if (c.isEmpty()) throw new ResourceNotFoundException("Item not found");
        int onHand = num(c.get(0).get("quantity"));
        int forProjects = projects.reservedForProjects(componentId);
        int held = heldFor(co, componentId, null);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("onHand", onHand);
        out.put("forProjects", forProjects);
        out.put("held", held);
        out.put("free", Math.max(onHand - forProjects - held, 0));
        out.put("unit", c.get(0).get("unit"));
        return out;
    }

    /** Units still held by active reservations of one item (optionally leaving one out). */
    public int heldFor(long co, long componentId, Long except) {
        Integer n = jdbc.queryForObject("SELECT COALESCE(SUM(quantity - fulfilled_qty), 0) FROM stock_reservations "
                + "WHERE company_id = ? AND component_id = ? AND status = 'ACTIVE' AND id <> ?",
                Integer.class, co, componentId, except == null ? -1L : except);
        return n == null ? 0 : n;
    }

    /** Units held per item, for lists that show "free to use". */
    public Map<Long, Integer> heldByItem(long co) {
        Map<Long, Integer> out = new HashMap<>();
        jdbc.query("SELECT component_id, SUM(quantity - fulfilled_qty) n FROM stock_reservations "
                + "WHERE company_id = ? AND status = 'ACTIVE' GROUP BY component_id",
                rs -> { out.put(rs.getLong(1), rs.getInt(2)); }, co);
        return out;
    }

    public Reservation get(long id) {
        long co = company();
        List<Reservation> r = query(co, null, null, id);
        if (r.isEmpty()) throw new ResourceNotFoundException("Reservation not found");
        return r.get(0);
    }

    // ---- changes -------------------------------------------------------------------------------

    @Transactional
    public Reservation create(Draft d, String by) {
        long co = company();
        if (d.componentId() == null) throw new IllegalArgumentException("Choose an item");
        int qty = d.quantity() == null ? 0 : d.quantity();
        if (qty <= 0) throw new IllegalArgumentException("Quantity must be above 0");
        String who = clean(d.reservedFor(), 150);
        if (who == null) throw new IllegalArgumentException("Say who the stock is for");
        checkDates(d.neededBy(), d.holdUntil());
        expire(co);
        Map<String, Object> a = availability(co, d.componentId());
        int free = num(a.get("free"));
        if (qty > free) {
            throw new IllegalArgumentException("Only " + free + " " + a.get("unit") + " free to reserve ("
                    + a.get("onHand") + " on hand, " + a.get("held") + " already reserved"
                    + (num(a.get("forProjects")) > 0 ? ", " + a.get("forProjects") + " for projects" : "") + ")");
        }
        String ref = nextRef(co);
        jdbc.update("INSERT INTO stock_reservations (company_id, ref_no, component_id, quantity, fulfilled_qty, reserved_for, "
                + "reference, needed_by, hold_until, status, note, created_by, created_at) VALUES (?,?,?,?,0,?,?,?,?, 'ACTIVE', ?,?,?)",
                DbTime.args(co, ref, d.componentId(), qty, who, clean(d.reference(), 100), d.neededBy(), d.holdUntil(),
                        clean(d.note(), 500), by, LocalDateTime.now()));
        Long id = jdbc.queryForObject("SELECT id FROM stock_reservations WHERE company_id = ? AND ref_no = ?", Long.class, co, ref);
        return get(id);
    }

    @Transactional
    public Reservation update(long id, Draft d, String by) {
        long co = company();
        Reservation r = get(id);
        if (!"ACTIVE".equals(r.status())) throw new IllegalArgumentException("Only active reservations can be changed");
        int qty = d.quantity() == null ? r.quantity() : d.quantity();
        if (qty <= r.fulfilledQty()) throw new IllegalArgumentException(
                "Quantity must stay above the " + r.fulfilledQty() + " already delivered");
        if (qty > r.quantity()) {
            Map<String, Object> a = availability(co, r.componentId());
            int extra = qty - r.quantity();
            if (extra > num(a.get("free"))) throw new IllegalArgumentException("Only " + a.get("free") + " more free to reserve");
        }
        String who = d.reservedFor() == null ? r.reservedFor() : clean(d.reservedFor(), 150);
        if (who == null) throw new IllegalArgumentException("Say who the stock is for");
        LocalDate need = d.neededBy() != null ? d.neededBy() : r.neededBy();
        LocalDate hold = d.holdUntil() != null ? d.holdUntil() : r.holdUntil();
        checkDates(need, hold);
        jdbc.update("UPDATE stock_reservations SET quantity = ?, reserved_for = ?, reference = ?, needed_by = ?, hold_until = ?, "
                + "note = ? WHERE id = ? AND company_id = ?",
                qty, who, d.reference() == null ? r.reference() : clean(d.reference(), 100), need, hold,
                d.note() == null ? r.note() : clean(d.note(), 500), id, co);
        return get(id);
    }

    /** Delivers some or all of what is left: a stock-out tagged RESERVATION. */
    @Transactional
    public Reservation fulfil(long id, Integer quantity, Long warehouseId, String by) {
        long co = company();
        Reservation r = get(id);
        if (!"ACTIVE".equals(r.status())) throw new IllegalArgumentException("This reservation is " + r.status().toLowerCase());
        int qty = quantity == null ? r.remaining() : quantity;
        if (qty <= 0) throw new IllegalArgumentException("Quantity must be above 0");
        if (qty > r.remaining()) throw new IllegalArgumentException("Only " + r.remaining() + " left to deliver");
        if (qty > r.onHand()) throw new IllegalArgumentException("Only " + r.onHand() + " in stock right now");
        StockOutRequest out = new StockOutRequest();
        out.setComponentId(r.componentId());
        out.setQuantity(qty);
        out.setWarehouseId(warehouseId);
        out.setRemarks("Reservation " + r.refNo() + " for " + r.reservedFor()
                + (r.reference() != null ? " (" + r.reference() + ")" : ""));
        transactions.stockOut(out, by);
        em.flush(); // so the JDBC read below sees the new on-hand figure
        boolean done = r.fulfilledQty() + qty >= r.quantity();
        jdbc.update("UPDATE stock_reservations SET fulfilled_qty = fulfilled_qty + ?, status = ?, closed_by = ?, closed_at = ? "
                + "WHERE id = ? AND company_id = ?",
                DbTime.args(qty, done ? "FULFILLED" : "ACTIVE", done ? by : null, done ? LocalDateTime.now() : null, id, co));
        return get(id);
    }

    /**
     * Marks units of a reservation as delivered by someone else's stock movement (a sales
     * order shipment moves the stock itself, tagged SALE). Returns how many were taken.
     */
    @Transactional
    public int consume(long id, int quantity, String by) {
        long co = company();
        Reservation r = get(id);
        if (!"ACTIVE".equals(r.status()) || quantity <= 0) return 0;
        int take = Math.min(quantity, r.remaining());
        boolean done = r.fulfilledQty() + take >= r.quantity();
        jdbc.update("UPDATE stock_reservations SET fulfilled_qty = fulfilled_qty + ?, status = ?, closed_by = ?, closed_at = ? "
                + "WHERE id = ? AND company_id = ?",
                DbTime.args(take, done ? "FULFILLED" : "ACTIVE", done ? by : null, done ? LocalDateTime.now() : null, id, co));
        return take;
    }

    /** Lets the units go without delivering them. */
    @Transactional
    public Reservation release(long id, String by) {
        long co = company();
        Reservation r = get(id);
        if (!"ACTIVE".equals(r.status())) throw new IllegalArgumentException("This reservation is already " + r.status().toLowerCase());
        jdbc.update("UPDATE stock_reservations SET status = 'RELEASED', closed_by = ?, closed_at = ? WHERE id = ? AND company_id = ?",
                DbTime.args(by, LocalDateTime.now(), id, co));
        return get(id);
    }

    /** Brings back a released or expired hold, if the stock is still free. */
    @Transactional
    public Reservation reopen(long id, LocalDate holdUntil, String by) {
        long co = company();
        Reservation r = get(id);
        if (!"RELEASED".equals(r.status()) && !"EXPIRED".equals(r.status()))
            throw new IllegalArgumentException("Only released or expired reservations can be reopened");
        LocalDate hold = holdUntil;
        if (hold == null && r.holdUntil() != null && r.holdUntil().isBefore(LocalDate.now())) hold = LocalDate.now().plusDays(7);
        if (hold == null) hold = r.holdUntil();
        checkDates(null, hold);
        int free = num(availability(co, r.componentId()).get("free"));
        if (r.remaining() > free) throw new IllegalArgumentException("Only " + free + " free now — reduce the quantity first");
        jdbc.update("UPDATE stock_reservations SET status = 'ACTIVE', hold_until = ?, closed_by = NULL, closed_at = NULL "
                + "WHERE id = ? AND company_id = ?", hold, id, co);
        return get(id);
    }

    /** Turns holds whose date has passed into EXPIRED. */
    public int expire(long co) {
        return jdbc.update("UPDATE stock_reservations SET status = 'EXPIRED', closed_by = 'system', closed_at = ? "
                + "WHERE company_id = ? AND status = 'ACTIVE' AND hold_until IS NOT NULL AND hold_until < ?",
                DbTime.args(LocalDateTime.now(), co, LocalDate.now()));
    }

    // ---- helpers -------------------------------------------------------------------------------

    private List<Reservation> query(long co, String status, Long componentId) {
        return query(co, status, componentId, null);
    }

    private List<Reservation> query(long co, String status, Long componentId, Long id) {
        StringBuilder sql = new StringBuilder("SELECT r.*, c.component_name AS name, c.item_code, c.unit, c.quantity AS on_hand, c.unit_price "
                + "FROM stock_reservations r JOIN components c ON c.id = r.component_id WHERE r.company_id = ?");
        List<Object> args = new ArrayList<>(List.of(co));
        if (status != null) { sql.append(" AND r.status = ?"); args.add(status); }
        if (componentId != null) { sql.append(" AND r.component_id = ?"); args.add(componentId); }
        if (id != null) { sql.append(" AND r.id = ?"); args.add(id); }
        sql.append(" ORDER BY r.status = 'ACTIVE' DESC, r.needed_by IS NULL, r.needed_by, r.created_at DESC");
        List<Reservation> rows = jdbc.query(sql.toString(), this::map, args.toArray());
        // "short": an item whose active holds can't all be met from what is on hand
        Map<Long, Integer> held = new HashMap<>();
        for (Reservation r : rows) if ("ACTIVE".equals(r.status())) held.merge(r.componentId(), 0, Integer::sum);
        for (Long cid : held.keySet()) held.put(cid, heldFor(co, cid, null) + projects.reservedForProjects(cid));
        List<Reservation> out = new ArrayList<>(rows.size());
        for (Reservation r : rows) {
            boolean s = "ACTIVE".equals(r.status()) && held.getOrDefault(r.componentId(), 0) > r.onHand();
            out.add(new Reservation(r.id(), r.refNo(), r.componentId(), r.componentName(), r.itemCode(), r.unit(), r.quantity(),
                    r.fulfilledQty(), r.remaining(), r.reservedFor(), r.reference(), r.neededBy(), r.holdUntil(), r.status(),
                    r.note(), r.createdBy(), r.createdAt(), r.closedBy(), r.closedAt(), r.onHand(), r.unitPrice(), r.value(),
                    r.daysToNeed(), s));
        }
        return out;
    }

    private Reservation map(ResultSet rs, int i) throws SQLException {
        int qty = rs.getInt("quantity");
        int done = rs.getInt("fulfilled_qty");
        int remaining = Math.max(qty - done, 0);
        BigDecimal price = rs.getBigDecimal("unit_price");
        if (price == null) price = BigDecimal.ZERO;
        LocalDate need = rs.getObject("needed_by", LocalDate.class);
        LocalDate hold = rs.getObject("hold_until", LocalDate.class);
        return new Reservation(rs.getLong("id"), rs.getString("ref_no"), rs.getLong("component_id"), rs.getString("name"),
                rs.getString("item_code"), rs.getString("unit"), qty, done, remaining, rs.getString("reserved_for"),
                rs.getString("reference"), need, hold, rs.getString("status"), rs.getString("note"),
                rs.getString("created_by"), DbTime.read(rs, "created_at"), rs.getString("closed_by"),
                DbTime.read(rs, "closed_at"), rs.getInt("on_hand"), price, price.multiply(BigDecimal.valueOf(remaining)),
                need == null ? null : ChronoUnit.DAYS.between(LocalDate.now(), need), false);
    }

    private String nextRef(long co) {
        Integer n = jdbc.queryForObject("SELECT COALESCE(MAX(CAST(SUBSTRING(ref_no, 5) AS UNSIGNED)), 0) FROM stock_reservations "
                + "WHERE company_id = ? AND ref_no LIKE 'RSV-%'", Integer.class, co);
        return String.format("RSV-%04d", (n == null ? 0 : n) + 1);
    }

    private static void checkDates(LocalDate need, LocalDate hold) {
        if (hold != null && hold.isBefore(LocalDate.now())) throw new IllegalArgumentException("'Hold until' can't be in the past");
    }

    private static String clean(String s, int max) {
        if (s == null) return null;
        String t = s.trim();
        if (t.isEmpty()) return null;
        return t.length() > max ? t.substring(0, max) : t;
    }

    private static int num(Object o) {
        return o instanceof Number n ? n.intValue() : 0;
    }

    public long company() {
        long co = TenantContext.current();
        if (co == TenantContext.NO_COMPANY) throw new IllegalStateException("No company");
        return co;
    }
}
