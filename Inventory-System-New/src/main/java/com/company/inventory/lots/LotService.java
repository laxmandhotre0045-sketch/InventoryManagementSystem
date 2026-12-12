package com.company.inventory.lots;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.InventoryTransaction;
import com.company.inventory.entity.TransactionType;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.lots.LotContext.Directive;
import com.company.inventory.lots.LotContext.Incoming;
import com.company.inventory.lots.LotContext.Pick;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

/**
 * Batches, serial numbers and expiry dates (F13).
 *
 * <p>Lots hold the labelled part of an item's stock; whatever is not in a lot is "no batch
 * recorded". Movements reach {@link #onMovement} from {@link LotListener}: incoming stock goes
 * into the lots named in {@link LotContext} (or stays unlabelled), outgoing stock comes from the
 * chosen lots and then first-expiry-first (FEFO) from the rest. Quarantined lots are never
 * picked automatically. Transfers between locations don't touch lots.
 */
@Service
public class LotService {

    public static final Set<String> TRACKING = Set.of("NONE", "BATCH", "SERIAL");
    private static final Set<String> SKIP_REASONS = Set.of("TRANSFER_IN", "TRANSFER_OUT");
    public static final int SOON_DAYS = 30;

    public record Lot(Long id, Long componentId, String componentName, String itemCode, String unit, String tracking,
                      String lotNo, LocalDate expiryDate, LocalDate manufacturedDate, int quantity, int receivedQty,
                      String status, String note, Long daysLeft, BigDecimal value, LocalDateTime createdAt) {}

    public record Move(Long id, String lotNo, int quantity, String kind, String reason, String by, LocalDateTime at) {}

    private final JdbcTemplate jdbc;

    public LotService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // ---- movements -----------------------------------------------------------------------------

    void onMovement(InventoryTransaction tx, Long txId) {
        ComponentItem c = tx.getComponent();
        if (c == null || tx.getQuantity() == null || tx.getQuantity() <= 0) return;
        if (tx.getReason() != null && SKIP_REASONS.contains(tx.getReason())) return;
        Directive d = LotContext.current();
        boolean tracked = !"NONE".equals(nz(c.getTracking(), "NONE")) || Boolean.TRUE.equals(c.getTrackExpiry());
        if (!tracked && d == null) return;
        long co = tx.getCompanyId() != null ? tx.getCompanyId() : TenantContext.current();
        String by = tx.getCreatedBy();
        if (tx.getTransactionType() == TransactionType.STOCK_IN) {
            if (d == null || d.incoming() == null) return; // arrives unlabelled
            int total = d.incoming().stream().mapToInt(Incoming::quantity).sum();
            if (total > tx.getQuantity()) throw new IllegalArgumentException("The batches add up to more than the quantity received");
            for (Incoming in : d.incoming()) addToLot(co, c, in, txId, "IN", tx.getReason(), by);
        } else {
            int left = tx.getQuantity();
            if (d != null && d.picks() != null) {
                for (Pick p : d.picks()) {
                    if (p.quantity() <= 0) continue;
                    left -= take(co, c.getId(), p.lotId(), p.quantity(), txId, tx.getReason(), by, true);
                }
                if (left < 0) throw new IllegalArgumentException("The batches chosen add up to more than the quantity going out");
            }
            if (left > 0) fefo(co, c.getId(), left, txId, tx.getReason(), by);
        }
    }

    private void addToLot(long co, ComponentItem c, Incoming in, Long txId, String kind, String reason, String by) {
        String lotNo = clean(in.lotNo());
        if (lotNo == null) throw new IllegalArgumentException("Every batch needs a number");
        if (in.quantity() <= 0) throw new IllegalArgumentException("Batch " + lotNo + ": quantity must be above 0");
        boolean serial = "SERIAL".equals(c.getTracking());
        if (serial && in.quantity() != 1) throw new IllegalArgumentException("Serial numbers are one unit each (" + lotNo + ")");
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT id, quantity FROM stock_lots WHERE company_id = ? AND component_id = ? AND lot_no = ?",
                co, c.getId(), lotNo);
        long lotId;
        if (rows.isEmpty()) {
            jdbc.update("INSERT INTO stock_lots (company_id, component_id, lot_no, expiry_date, manufactured_date, quantity, received_qty, status, created_by, created_at) "
                    + "VALUES (?,?,?,?,?,?,?,'ACTIVE',?,?)", DbTime.args(co, c.getId(), lotNo, in.expiryDate(), in.manufacturedDate(),
                    in.quantity(), in.quantity(), by, LocalDateTime.now()));
            lotId = jdbc.queryForObject("SELECT id FROM stock_lots WHERE company_id = ? AND component_id = ? AND lot_no = ?", Long.class, co, c.getId(), lotNo);
        } else {
            lotId = ((Number) rows.get(0).get("id")).longValue();
            int have = ((Number) rows.get(0).get("quantity")).intValue();
            if (serial && have > 0) throw new IllegalArgumentException("Serial number " + lotNo + " is already in stock");
            jdbc.update("UPDATE stock_lots SET quantity = quantity + ?, received_qty = received_qty + ?, "
                    + "expiry_date = COALESCE(?, expiry_date), manufactured_date = COALESCE(?, manufactured_date) WHERE id = ?",
                    in.quantity(), in.quantity(), in.expiryDate(), in.manufacturedDate(), lotId);
        }
        move(co, lotId, txId, in.quantity(), kind, reason, by);
    }

    /** Takes up to {@code qty} from one lot; returns how much it took. */
    private int take(long co, long componentId, Long lotId, int qty, Long txId, String reason, String by, boolean strict) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT lot_no, quantity FROM stock_lots WHERE id = ? AND company_id = ? AND component_id = ?",
                lotId, co, componentId);
        if (rows.isEmpty()) throw new IllegalArgumentException("That batch doesn't belong to this item");
        int have = ((Number) rows.get(0).get("quantity")).intValue();
        if (strict && have < qty) throw new IllegalArgumentException("Batch " + rows.get(0).get("lot_no") + " has only " + have + " left");
        int n = Math.min(have, qty);
        if (n <= 0) return 0;
        jdbc.update("UPDATE stock_lots SET quantity = quantity - ? WHERE id = ?", n, lotId);
        move(co, lotId, txId, -n, "OUT", reason, by);
        return n;
    }

    /** First-expiry-first; lots without an expiry go last, oldest first. */
    private void fefo(long co, long componentId, int qty, Long txId, String reason, String by) {
        List<Long> ids = jdbc.queryForList("SELECT id FROM stock_lots WHERE company_id = ? AND component_id = ? AND quantity > 0 AND status = 'ACTIVE' "
                + "ORDER BY expiry_date IS NULL, expiry_date, created_at, id", Long.class, co, componentId);
        int left = qty;
        for (Long id : ids) {
            if (left <= 0) break;
            left -= take(co, componentId, id, left, txId, reason, by, false);
        }
    }

    private void move(long co, long lotId, Long txId, int qty, String kind, String reason, String by) {
        jdbc.update("INSERT INTO stock_lot_moves (company_id, lot_id, transaction_id, quantity, kind, reason, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)",
                DbTime.args(co, lotId, txId, qty, kind, reason, by, LocalDateTime.now()));
    }

    /**
     * Checks batch details before the stock movement is made, so problems come back as clear
     * messages instead of failing inside the save.
     */
    public void precheck(long componentId, List<Incoming> incoming, List<Pick> picks) {
        long co = company();
        ComponentItem c = item(co, componentId);
        boolean serial = "SERIAL".equals(c.getTracking());
        Set<String> seen = new java.util.HashSet<>();
        for (Incoming in : incoming == null ? List.<Incoming>of() : incoming) {
            String no = clean(in.lotNo());
            if (no == null) throw new IllegalArgumentException(serial ? "Every unit needs a serial number" : "Every batch needs a number");
            if (in.quantity() <= 0) throw new IllegalArgumentException("Batch " + no + ": quantity must be above 0");
            if (!seen.add(no.toLowerCase())) throw new IllegalArgumentException(no + " is entered twice");
            if (serial) {
                if (in.quantity() != 1) throw new IllegalArgumentException("Serial numbers are one unit each (" + no + ")");
                Integer have = jdbc.queryForObject("SELECT COALESCE(SUM(quantity),0) FROM stock_lots WHERE company_id = ? AND component_id = ? AND lot_no = ?",
                        Integer.class, co, componentId, no);
                if (have != null && have > 0) throw new IllegalArgumentException("Serial number " + no + " is already in stock");
            }
        }
        for (Pick p : picks == null ? List.<Pick>of() : picks) {
            if (p.quantity() <= 0) continue;
            Lot l = lot(co, p.lotId());
            if (l.componentId() != componentId) throw new IllegalArgumentException("That batch doesn't belong to this item");
            if (l.quantity() < p.quantity()) throw new IllegalArgumentException("Batch " + l.lotNo() + " has only " + l.quantity() + " left");
        }
    }

    // ---- labelling and editing -----------------------------------------------------------------

    /** Puts a batch / serial label on stock that has none yet; no stock moves. */
    @Transactional
    public void label(long componentId, List<Incoming> lots, String by) {
        long co = company();
        ComponentItem c = item(co, componentId);
        precheck(componentId, lots, null);
        int free = unassigned(co, componentId);
        int want = lots.stream().mapToInt(Incoming::quantity).sum();
        if (want > free) throw new IllegalArgumentException("Only " + free + " in stock without a batch; you entered " + want);
        for (Incoming in : lots) addToLot(co, c, in, null, "LABEL", null, by);
    }

    @Transactional
    public Lot update(long lotId, String lotNo, LocalDate expiry, LocalDate mfg, String status, String note, String by) {
        long co = company();
        Lot l = lot(co, lotId);
        String no = clean(lotNo) == null ? l.lotNo() : clean(lotNo);
        String st = status == null ? l.status() : status.toUpperCase();
        if (!Set.of("ACTIVE", "QUARANTINE").contains(st)) throw new IllegalArgumentException("Status must be ACTIVE or QUARANTINE");
        if (!no.equals(l.lotNo())) {
            Integer dup = jdbc.queryForObject("SELECT COUNT(*) FROM stock_lots WHERE company_id = ? AND component_id = ? AND lot_no = ? AND id <> ?",
                    Integer.class, co, l.componentId(), no, lotId);
            if (dup != null && dup > 0) throw new IllegalArgumentException("This item already has a batch " + no);
        }
        jdbc.update("UPDATE stock_lots SET lot_no = ?, expiry_date = ?, manufactured_date = ?, status = ?, note = ? WHERE id = ? AND company_id = ?",
                no, expiry, mfg, st, note == null ? null : note.trim(), lotId, co);
        move(co, lotId, null, 0, "EDIT", null, by);
        return lot(co, lotId);
    }

    // ---- reading -------------------------------------------------------------------------------

    public Map<String, Object> forItem(long componentId) {
        long co = company();
        ComponentItem c = item(co, componentId);
        List<Lot> lots = jdbc.query(LOT_SQL + " WHERE l.company_id = ? AND l.component_id = ? ORDER BY l.quantity = 0, l.expiry_date IS NULL, l.expiry_date, l.created_at",
                (rs, i) -> map(rs), co, componentId);
        List<Move> moves = jdbc.query("SELECT m.id, l.lot_no, m.quantity, m.kind, m.reason, m.created_by, m.created_at FROM stock_lot_moves m "
                + "JOIN stock_lots l ON l.id = m.lot_id WHERE m.company_id = ? AND l.component_id = ? ORDER BY m.id DESC LIMIT 40",
                (rs, i) -> new Move(rs.getLong(1), rs.getString(2), rs.getInt(3), rs.getString(4), rs.getString(5), rs.getString(6),
                        DbTime.read(rs, 7)), co, componentId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("componentId", componentId);
        out.put("tracking", nz(c.getTracking(), "NONE"));
        out.put("trackExpiry", Boolean.TRUE.equals(c.getTrackExpiry()));
        out.put("quantity", c.getQuantity());
        out.put("unassigned", unassigned(co, componentId));
        out.put("lots", lots);
        out.put("moves", moves);
        return out;
    }

    public Map<String, Object> overview() {
        long co = company();
        LocalDate today = LocalDate.now();
        List<Lot> lots = jdbc.query(LOT_SQL + " WHERE l.company_id = ? AND l.quantity > 0 AND c.status <> 'ARCHIVED' "
                + "ORDER BY l.expiry_date IS NULL, l.expiry_date, c.component_name LIMIT 500", (rs, i) -> map(rs), co);
        int expiredQty = 0, soonQty = 0, expiredLots = 0, soonLots = 0;
        BigDecimal expiredValue = BigDecimal.ZERO, soonValue = BigDecimal.ZERO;
        Map<String, Map<String, Object>> months = new LinkedHashMap<>();
        YearMonth first = YearMonth.from(today);
        for (int i = 0; i < 12; i++) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("month", first.plusMonths(i).toString());
            m.put("quantity", 0);
            m.put("lots", 0);
            m.put("value", BigDecimal.ZERO);
            months.put(first.plusMonths(i).toString(), m);
        }
        for (Lot l : lots) {
            if (l.expiryDate() == null) continue;
            BigDecimal v = l.value() == null ? BigDecimal.ZERO : l.value();
            if (l.expiryDate().isBefore(today)) {
                expiredQty += l.quantity(); expiredLots++; expiredValue = expiredValue.add(v);
            } else if (!l.expiryDate().isAfter(today.plusDays(SOON_DAYS))) {
                soonQty += l.quantity(); soonLots++; soonValue = soonValue.add(v);
            }
            Map<String, Object> m = months.get(YearMonth.from(l.expiryDate()).toString());
            if (m != null && !l.expiryDate().isBefore(today)) {
                m.put("quantity", (int) m.get("quantity") + l.quantity());
                m.put("lots", (int) m.get("lots") + 1);
                m.put("value", ((BigDecimal) m.get("value")).add(v));
            }
        }
        List<Map<String, Object>> items = jdbc.queryForList("SELECT c.id, c.component_name AS name, c.item_code AS itemCode, c.unit, c.tracking, "
                + "c.track_expiry AS trackExpiry, c.quantity, COALESCE(SUM(l.quantity),0) AS inLots, COUNT(CASE WHEN l.quantity > 0 THEN 1 END) AS lots "
                + "FROM components c LEFT JOIN stock_lots l ON l.component_id = c.id AND l.company_id = c.company_id "
                + "WHERE c.company_id = ? AND c.status <> 'ARCHIVED' AND (c.tracking <> 'NONE' OR c.track_expiry = 1) "
                + "GROUP BY c.id, c.component_name, c.item_code, c.unit, c.tracking, c.track_expiry, c.quantity ORDER BY c.component_name", co);
        long unassigned = items.stream().mapToLong(m -> Math.max(0, ((Number) m.get("quantity")).longValue() - ((Number) m.get("inLots")).longValue())).sum();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("trackedItems", items.size());
        out.put("activeLots", lots.size());
        out.put("unitsInLots", lots.stream().mapToInt(Lot::quantity).sum());
        out.put("unassigned", unassigned);
        out.put("expired", Map.of("lots", expiredLots, "quantity", expiredQty, "value", expiredValue));
        out.put("expiringSoon", Map.of("lots", soonLots, "quantity", soonQty, "value", soonValue, "days", SOON_DAYS));
        out.put("months", new ArrayList<>(months.values()));
        out.put("lots", lots);
        out.put("items", items);
        return out;
    }

    /** Finds a serial or batch number across all items. */
    public List<Map<String, Object>> find(String q) {
        long co = company();
        String term = clean(q);
        if (term == null) return List.of();
        List<Lot> lots = jdbc.query(LOT_SQL + " WHERE l.company_id = ? AND l.lot_no LIKE ? ORDER BY l.lot_no = ? DESC, l.created_at DESC LIMIT 20",
                (rs, i) -> map(rs), co, "%" + term.replace("%", "\\%") + "%", term);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Lot l : lots) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("lot", l);
            m.put("moves", jdbc.query("SELECT m.id, l.lot_no, m.quantity, m.kind, m.reason, m.created_by, m.created_at FROM stock_lot_moves m "
                    + "JOIN stock_lots l ON l.id = m.lot_id WHERE m.lot_id = ? ORDER BY m.id DESC LIMIT 20",
                    (rs, i) -> new Move(rs.getLong(1), rs.getString(2), rs.getInt(3), rs.getString(4), rs.getString(5), rs.getString(6),
                            DbTime.read(rs, 7)), l.id()));
            out.add(m);
        }
        return out;
    }

    public Lot lot(long co, long id) {
        return jdbc.query(LOT_SQL + " WHERE l.company_id = ? AND l.id = ?", (rs, i) -> map(rs), co, id).stream().findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Batch not found"));
    }

    public int unassigned(long co, long componentId) {
        Integer n = jdbc.queryForObject("SELECT GREATEST(0, c.quantity - COALESCE((SELECT SUM(l.quantity) FROM stock_lots l "
                + "WHERE l.component_id = c.id AND l.company_id = c.company_id), 0)) FROM components c WHERE c.id = ? AND c.company_id = ?",
                Integer.class, componentId, co);
        return n == null ? 0 : n;
    }

    private ComponentItem item(long co, long componentId) {
        List<ComponentItem> r = jdbc.query("SELECT id, tracking, track_expiry, quantity FROM components WHERE id = ? AND company_id = ?", (rs, i) -> {
            ComponentItem c = new ComponentItem();
            c.setId(rs.getLong(1));
            c.setTracking(rs.getString(2));
            c.setTrackExpiry(rs.getBoolean(3));
            c.setQuantity(rs.getInt(4));
            return c;
        }, componentId, co);
        if (r.isEmpty()) throw new ResourceNotFoundException("Component not found");
        return r.get(0);
    }

    private static final String LOT_SQL = "SELECT l.*, c.component_name, c.item_code, c.unit, c.tracking, c.unit_price FROM stock_lots l "
            + "JOIN components c ON c.id = l.component_id";

    private static Lot map(ResultSet rs) throws SQLException {
        java.sql.Date exp = rs.getDate("expiry_date");
        java.sql.Date mfg = rs.getDate("manufactured_date");
        LocalDate expiry = exp == null ? null : exp.toLocalDate();
        BigDecimal price = rs.getBigDecimal("unit_price");
        int qty = rs.getInt("quantity");
        return new Lot(rs.getLong("id"), rs.getLong("component_id"), rs.getString("component_name"), rs.getString("item_code"),
                rs.getString("unit"), rs.getString("tracking"), rs.getString("lot_no"), expiry, mfg == null ? null : mfg.toLocalDate(),
                qty, rs.getInt("received_qty"), rs.getString("status"), rs.getString("note"),
                expiry == null ? null : ChronoUnit.DAYS.between(LocalDate.now(), expiry),
                price == null ? null : price.multiply(BigDecimal.valueOf(qty)), DbTime.read(rs, "created_at"));
    }

    static String clean(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : (t.length() > 80 ? t.substring(0, 80) : t);
    }

    private static String nz(String s, String d) {
        return s == null ? d : s;
    }

    public long company() {
        long co = TenantContext.current();
        if (co == TenantContext.NO_COMPANY) throw new IllegalStateException("No company");
        return co;
    }
}
