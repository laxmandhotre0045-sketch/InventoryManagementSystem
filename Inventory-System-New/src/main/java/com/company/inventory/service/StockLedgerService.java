package com.company.inventory.service;

import com.company.inventory.util.DbTime;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.StockLedgerDtos.AdjustRequest;
import com.company.inventory.dto.StockLedgerDtos.AdjustResult;
import com.company.inventory.dto.StockLedgerDtos.ItemSummary;
import com.company.inventory.dto.StockLedgerDtos.Movement;
import com.company.inventory.dto.StockLedgerDtos.MovementPage;
import com.company.inventory.dto.StockLedgerDtos.ReasonOption;
import com.company.inventory.dto.StockLedgerDtos.Summary;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.InventoryTransaction;
import com.company.inventory.entity.StockReason;
import com.company.inventory.entity.TransactionType;
import com.company.inventory.entity.Warehouse;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.InventoryTransactionRepository;
import com.company.inventory.tenant.TenantContext;

/**
 * The stock ledger (F9): every movement of every part with the reason, who did it, the
 * value, and the balance right after it; per-item opening/in/out/closing for any period;
 * and stock adjustments (counts, damage, loss...).
 *
 * <p>Balances are worked out backwards from the part's current quantity, so the newest
 * "balance after" always equals what is on the shelf, even for history recorded before
 * every change went through the ledger.</p>
 */
@Service
@Transactional(readOnly = true)
public class StockLedgerService {

    /** When the movement happened; very old rows only have a date. */
    private static final String AT = "COALESCE(t.created_at, TIMESTAMP(t.transaction_date))";
    private static final String SIGNED = "CASE WHEN t.transaction_type = 'STOCK_IN' THEN t.quantity ELSE -t.quantity END";
    private static final int MAX_PAGE = 500;

    private final JdbcTemplate jdbc;
    private final ComponentRepository componentRepository;
    private final InventoryTransactionRepository transactionRepository;
    private final WarehouseService warehouses;

    public StockLedgerService(JdbcTemplate jdbc, ComponentRepository componentRepository,
                              InventoryTransactionRepository transactionRepository, WarehouseService warehouses) {
        this.warehouses = warehouses;
        this.jdbc = jdbc;
        this.componentRepository = componentRepository;
        this.transactionRepository = transactionRepository;
    }

    public List<ReasonOption> reasons() {
        return Arrays.stream(StockReason.values())
                .map(r -> new ReasonOption(r.name(), r.getLabel(), r.isAdjustment()))
                .toList();
    }

    // ---- movements ------------------------------------------------------------------------

    public MovementPage movements(Long componentId, Long warehouseId, LocalDateTime from, LocalDateTime to,
                                  String direction, String reason, String q, int page, int size) {
        int limit = Math.max(1, Math.min(size, MAX_PAGE));
        int offset = Math.max(0, page) * limit;
        long company = TenantContext.current();

        List<Object> inner = new ArrayList<>(List.of(company));
        StringBuilder innerWhere = new StringBuilder("t.company_id = ?");
        if (componentId != null) {
            innerWhere.append(" AND t.component_id = ?");
            inner.add(componentId);
        }
        // At one location the running balance is that location's stock, not the part's total.
        String current = "COALESCE(c.quantity, 0)";
        if (warehouseId != null) {
            Warehouse w = warehouses.get(warehouseId);
            innerWhere.append(" AND t.warehouse_id = ?");
            inner.add(warehouseId);
            current = w.isDefaultLocation()
                    ? "(COALESCE(c.quantity, 0) - COALESCE((SELECT SUM(sl.quantity) FROM stock_levels sl "
                            + "WHERE sl.company_id = c.company_id AND sl.component_id = c.id), 0))"
                    : "COALESCE((SELECT sl.quantity FROM stock_levels sl WHERE sl.warehouse_id = " + w.getId()
                            + " AND sl.component_id = c.id), 0)";
        }

        List<Object> outer = new ArrayList<>();
        StringBuilder where = new StringBuilder("1 = 1");
        if (from != null) {
            where.append(" AND x.at >= ?");
            outer.add(from);
        }
        if (to != null) {
            where.append(" AND x.at < ?");
            outer.add(to);
        }
        if ("IN".equalsIgnoreCase(direction) || "OUT".equalsIgnoreCase(direction)) {
            where.append(" AND x.transaction_type = ?");
            outer.add("IN".equalsIgnoreCase(direction) ? "STOCK_IN" : "STOCK_OUT");
        }
        if ("ADJUSTMENTS".equalsIgnoreCase(reason)) {
            where.append(" AND (x.reason LIKE 'ADJUST\\_%' OR x.reason = 'EDIT')");
        } else if ("TRANSFERS".equalsIgnoreCase(reason)) {
            where.append(" AND x.reason LIKE 'TRANSFER\\_%'");
        } else if (StockReason.parse(reason) != null) {
            where.append(" AND x.reason = ?");
            outer.add(StockReason.parse(reason).name());
        }
        if (q != null && !q.isBlank()) {
            String like = "%" + q.trim().replace("%", "\\%").replace("_", "\\_") + "%";
            where.append(" AND (x.component_name LIKE ? OR x.item_code LIKE ? OR x.remarks LIKE ? OR x.created_by LIKE ?)");
            outer.addAll(List.of(like, like, like, like));
        }

        String base = "SELECT t.id, " + AT + " AS at, t.transaction_type, t.quantity, t.reason, t.remarks, "
                + "t.created_by, t.reference_type, t.reference_id, t.unit_cost, "
                + "c.id AS cid, c.component_name, c.item_code, c.unit, t.warehouse_id, w.name AS warehouse_name, "
                + current + " - COALESCE(SUM(" + SIGNED + ") OVER (PARTITION BY t.component_id "
                + "ORDER BY " + AT + " DESC, t.id DESC ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS balance_after "
                + "FROM inventory_transactions t JOIN components c ON c.id = t.component_id "
                + "LEFT JOIN warehouses w ON w.id = t.warehouse_id "
                + "WHERE " + innerWhere;

        List<Object> args = new ArrayList<>(inner);
        args.addAll(outer);
        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM (" + base + ") x WHERE " + where, Long.class, DbTime.args(args));

        List<Object> pageArgs = new ArrayList<>(args);
        pageArgs.add(limit);
        pageArgs.add(offset);
        List<Movement> items = jdbc.query("SELECT * FROM (" + base + ") x WHERE " + where
                + " ORDER BY x.at DESC, x.id DESC LIMIT ? OFFSET ?", (rs, i) -> movement(rs), DbTime.args(pageArgs));
        return new MovementPage(items, total == null ? 0 : total, Math.max(0, page), limit);
    }

    // ---- period summary ---------------------------------------------------------------------

    /** Opening, in, out, adjustments and closing per item for [from, to). */
    public Summary summary(LocalDateTime from, LocalDateTime to, String q) {
        LocalDateTime end = to != null ? to : LocalDateTime.now().plusSeconds(1);
        LocalDateTime start = from != null ? from : end.minusDays(30);
        if (!start.isBefore(end)) {
            throw new IllegalArgumentException("The start of the period must be before its end");
        }
        List<Object> args = new ArrayList<>();
        LocalDateTime s = start;
        LocalDateTime e = end;
        String inPeriod = AT + " >= ? AND " + AT + " < ?";
        String sql = "SELECT c.id, c.component_name, c.item_code, c.unit, c.unit_price, COALESCE(c.quantity, 0) AS cur, "
                + "COALESCE(SUM(CASE WHEN " + AT + " >= ? THEN " + SIGNED + " END), 0) AS after_end, "
                + "COALESCE(SUM(CASE WHEN " + inPeriod + " AND t.transaction_type = 'STOCK_IN' "
                + "AND NOT (t.reason LIKE 'ADJUST\\_%' OR t.reason = 'EDIT' OR t.reason LIKE 'TRANSFER\\_%') THEN t.quantity END), 0) AS qin, "
                + "COALESCE(SUM(CASE WHEN " + inPeriod + " AND t.transaction_type = 'STOCK_OUT' "
                + "AND NOT (t.reason LIKE 'ADJUST\\_%' OR t.reason = 'EDIT' OR t.reason LIKE 'TRANSFER\\_%') THEN t.quantity END), 0) AS qout, "
                + "COALESCE(SUM(CASE WHEN " + inPeriod + " AND (t.reason LIKE 'ADJUST\\_%' OR t.reason = 'EDIT') "
                + "THEN " + SIGNED + " END), 0) AS adj "
                + "FROM components c LEFT JOIN inventory_transactions t ON t.component_id = c.id AND t.company_id = c.company_id "
                + "WHERE c.company_id = ?";
        args.add(e);
        args.addAll(List.of(s, e, s, e, s, e));
        args.add(TenantContext.current());
        if (q != null && !q.isBlank()) {
            String like = "%" + q.trim().replace("%", "\\%").replace("_", "\\_") + "%";
            sql += " AND (c.component_name LIKE ? OR c.item_code LIKE ?)";
            args.add(like);
            args.add(like);
        }
        sql += " GROUP BY c.id, c.component_name, c.item_code, c.unit, c.unit_price, c.quantity ORDER BY c.component_name";

        List<ItemSummary> items = new ArrayList<>();
        jdbc.query(sql, rs -> {
            int closing = rs.getInt("cur") - rs.getInt("after_end");
            int in = rs.getInt("qin");
            int out = rs.getInt("qout");
            int adj = rs.getInt("adj");
            int opening = closing - in + out - adj;
            if (opening == 0 && in == 0 && out == 0 && adj == 0 && closing == 0) return;
            BigDecimal price = rs.getBigDecimal("unit_price");
            items.add(new ItemSummary(rs.getLong("id"), rs.getString("component_name"), rs.getString("item_code"),
                    rs.getString("unit"), opening, in, out, adj, closing, price,
                    price == null ? null : price.multiply(BigDecimal.valueOf(closing))));
        }, DbTime.args(args));

        int totalIn = items.stream().mapToInt(ItemSummary::in).sum();
        int totalOut = items.stream().mapToInt(ItemSummary::out).sum();
        int totalAdj = items.stream().mapToInt(ItemSummary::adjustments).sum();
        BigDecimal value = items.stream().map(ItemSummary::closingValue).filter(v -> v != null)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return new Summary(start, end, items, totalIn, totalOut, totalAdj, value);
    }

    // ---- adjustments ---------------------------------------------------------------------------

    /** What an adjustment would change, without changing anything: {change, unit price} (F24). */
    @Transactional(readOnly = true)
    public Object[] preview(AdjustRequest request) {
        ComponentItem c = componentRepository.findById(request.componentId())
                .orElseThrow(() -> new ResourceNotFoundException("Component not found with id: " + request.componentId()));
        Warehouse location = warehouses.resolve(request.warehouseId());
        int before = warehouses.available(location, c);
        int after = "SET".equalsIgnoreCase(request.mode()) ? request.quantity() : before + request.quantity();
        if (!StockReason.isManualAdjustment(StockReason.parse(request.reason())))
            throw new IllegalArgumentException("Choose why the stock is being adjusted");
        if (after < 0) throw new IllegalArgumentException("Only " + before + " in stock; the adjustment would make it negative");
        if (after == before) throw new IllegalArgumentException("The quantity is already " + before + "; nothing to adjust");
        return new Object[] {after - before, c.getUnitPrice() == null ? BigDecimal.ZERO : c.getUnitPrice(), c.getComponentName(), before, after};
    }

    @Transactional
    public AdjustResult adjust(AdjustRequest request) {
        StockReason reason = StockReason.parse(request.reason());
        if (!StockReason.isManualAdjustment(reason)) {
            throw new IllegalArgumentException("Choose why the stock is being adjusted");
        }
        ComponentItem c = componentRepository.findById(request.componentId())
                .orElseThrow(() -> new ResourceNotFoundException("Component not found with id: " + request.componentId()));
        Warehouse location = warehouses.resolve(request.warehouseId());
        int total = c.getQuantity() == null ? 0 : c.getQuantity();
        int before = warehouses.available(location, c);
        int after;
        if ("SET".equalsIgnoreCase(request.mode())) {
            if (request.quantity() < 0) throw new IllegalArgumentException("The counted quantity cannot be negative");
            after = request.quantity();
        } else if ("DELTA".equalsIgnoreCase(request.mode())) {
            after = Math.addExact(before, request.quantity());
        } else {
            throw new IllegalArgumentException("Mode must be SET or DELTA");
        }
        if (after < 0) {
            throw new IllegalArgumentException("Only " + before + " in stock; the adjustment would make it negative");
        }
        int change = after - before;
        if (change == 0) {
            throw new IllegalArgumentException("The quantity is already " + before + "; nothing to adjust");
        }
        c.setQuantity(total + change);
        componentRepository.save(c);
        warehouses.shift(location, c, change);

        String note = request.note() == null ? "" : request.note().trim();
        InventoryTransaction tx = transactionRepository.save(InventoryTransaction.builder()
                .component(c)
                .transactionType(change > 0 ? TransactionType.STOCK_IN : TransactionType.STOCK_OUT)
                .quantity(Math.abs(change))
                .warehouseId(location.getId())
                .reason(reason.name())
                .remarks(reason.getLabel() + ": " + before + " → " + after + (note.isEmpty() ? "" : " · " + note))
                .createdBy(currentUser())
                .build());

        Movement m = new Movement(tx.getId(), tx.getCreatedAt(), c.getId(), c.getComponentName(), c.getItemCode(),
                c.getUnit(), change > 0 ? "IN" : "OUT", Math.abs(change), after, reason.name(), reason.getLabel(),
                true, tx.getRemarks(), tx.getCreatedBy(), null, null, tx.getUnitCost(),
                tx.getUnitCost() == null ? null : tx.getUnitCost().multiply(BigDecimal.valueOf(Math.abs(change))),
                location.getId(), location.getName());
        return new AdjustResult(c.getId(), before, after, change, m);
    }

    // ---- helpers -------------------------------------------------------------------------------

    private static Movement movement(ResultSet rs) throws SQLException {
        StockReason reason = StockReason.parse(rs.getString("reason"));
        int qty = rs.getInt("quantity");
        BigDecimal cost = rs.getBigDecimal("unit_cost");
        LocalDateTime at = DbTime.read(rs, "at");
        Number refId = (Number) rs.getObject("reference_id");
        return new Movement(rs.getLong("id"), at, rs.getLong("cid"),
                rs.getString("component_name"), rs.getString("item_code"), rs.getString("unit"),
                "STOCK_IN".equals(rs.getString("transaction_type")) ? "IN" : "OUT", qty, rs.getInt("balance_after"),
                reason == null ? null : reason.name(), reason == null ? "Movement" : reason.getLabel(),
                reason != null && reason.isAdjustment(), rs.getString("remarks"), rs.getString("created_by"),
                rs.getString("reference_type"), refId == null ? null : refId.longValue(), cost,
                cost == null ? null : cost.multiply(BigDecimal.valueOf(qty)),
                warehouseId(rs), rs.getString("warehouse_name"));
    }

    private static Long warehouseId(ResultSet rs) throws SQLException {
        Number n = (Number) rs.getObject("warehouse_id");
        return n == null ? null : n.longValue();
    }

    private static String currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? "system" : auth.getName();
    }
}
