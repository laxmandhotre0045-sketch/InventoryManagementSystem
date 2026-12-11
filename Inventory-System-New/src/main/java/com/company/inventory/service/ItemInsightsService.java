package com.company.inventory.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Date;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.ItemInsightsDtos.DayPoint;
import com.company.inventory.dto.ItemInsightsDtos.Insights;
import com.company.inventory.dto.ItemInsightsDtos.OpenOrder;
import com.company.inventory.dto.ItemInsightsDtos.PurchaseRow;
import com.company.inventory.dto.ItemInsightsDtos.ReasonSlice;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.StockReason;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.SupplierRepository;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

/**
 * The numbers behind one item's page (U4): 90 days of daily in / out / balance, how fast it
 * is used and when it runs out, where it was bought and at what price, open purchase orders,
 * when it was last counted, and how many were returned, scrapped or reported faulty.
 *
 * <p>Usage counts real issues only: transfers between locations, returns to suppliers and
 * count corrections are not "used".</p>
 */
@Service
@Transactional(readOnly = true)
public class ItemInsightsService {

    private static final int DAYS = 90;
    private static final String TX_DATE = "COALESCE(t.transaction_date, DATE(t.created_at))";
    private static final List<String> NOT_USAGE = List.of("TRANSFER_IN", "TRANSFER_OUT", "RETURN_SUPPLIER", "ADJUST_COUNT",
            "IMPORT", "EDIT", "PURCHASE_REMOVED");

    private final ComponentRepository components;
    private final SupplierRepository suppliers;
    private final JdbcTemplate jdbc;

    public ItemInsightsService(ComponentRepository components, SupplierRepository suppliers, JdbcTemplate jdbc) {
        this.components = components;
        this.suppliers = suppliers;
        this.jdbc = jdbc;
    }

    public Insights insights(Long id) {
        ComponentItem c = components.findById(id).orElseThrow(() -> new ResourceNotFoundException("Component not found with id: " + id));
        long company = TenantContext.current();
        int onHand = c.getQuantity() == null ? 0 : c.getQuantity();
        LocalDate today = LocalDate.now();
        LocalDate from = today.minusDays(DAYS - 1L);

        // ---- daily movements -----------------------------------------------------------------
        Map<LocalDate, int[]> byDay = new HashMap<>(); // [in, out, net incl. transfers]
        Map<String, Integer> outByReason = new LinkedHashMap<>();
        jdbc.query("SELECT " + TX_DATE + " AS d, t.transaction_type, COALESCE(t.reason, '') AS reason, SUM(t.quantity) AS q "
                        + "FROM inventory_transactions t WHERE t.company_id = ? AND t.component_id = ? AND " + TX_DATE + " >= ? "
                        + "GROUP BY 1, 2, 3",
                rs -> {
                    LocalDate d = rs.getDate("d").toLocalDate();
                    boolean in = "STOCK_IN".equals(rs.getString("transaction_type"));
                    String reason = rs.getString("reason");
                    int q = rs.getInt("q");
                    int[] a = byDay.computeIfAbsent(d, k -> new int[3]);
                    a[2] += in ? q : -q;
                    if (reason.startsWith("TRANSFER_")) return;
                    a[in ? 0 : 1] += q;
                    if (!in && !NOT_USAGE.contains(reason)) outByReason.merge(reason.isEmpty() ? "MANUAL_OUT" : reason, q, Integer::sum);
                }, company, id, Date.valueOf(from));
        List<DayPoint> daily = new ArrayList<>();
        int balance = onHand;
        // walk back from today: balance at the end of day d = today's stock minus later net movements
        List<DayPoint> reversed = new ArrayList<>();
        for (LocalDate d = today; !d.isBefore(from); d = d.minusDays(1)) {
            int[] a = byDay.getOrDefault(d, new int[3]);
            reversed.add(new DayPoint(d, a[0], a[1], Math.max(balance, 0)));
            balance -= a[2];
        }
        for (int i = reversed.size() - 1; i >= 0; i--) daily.add(reversed.get(i));

        int used = outByReason.values().stream().mapToInt(Integer::intValue).sum();
        double perDay = Math.round(used * 100.0 / DAYS) / 100.0;
        Integer cover = perDay > 0 ? (int) Math.floor(onHand / perDay) : null;
        List<ReasonSlice> usage = outByReason.entrySet().stream()
                .map(e -> {
                    StockReason r = StockReason.parse(e.getKey());
                    return new ReasonSlice(e.getKey(), r == null ? e.getKey() : r.getLabel(), e.getValue());
                })
                .sorted((a, b) -> b.units() - a.units()).toList();

        LocalDate lastIn = date("SELECT MAX(" + TX_DATE + ") FROM inventory_transactions t WHERE t.company_id = ? AND t.component_id = ? "
                + "AND t.transaction_type = 'STOCK_IN' AND COALESCE(t.reason,'') NOT LIKE 'TRANSFER%'", company, id);
        LocalDate lastOut = date("SELECT MAX(" + TX_DATE + ") FROM inventory_transactions t WHERE t.company_id = ? AND t.component_id = ? "
                + "AND t.transaction_type = 'STOCK_OUT' AND COALESCE(t.reason,'') NOT LIKE 'TRANSFER%'", company, id);
        List<LocalDateTime> counted = jdbc.query("SELECT MAX(s.posted_at) FROM stock_count_lines l JOIN stock_counts s ON s.id = l.stock_count_id "
                        + "WHERE l.company_id = ? AND l.component_id = ? AND s.status = 'POSTED' AND l.counted_qty IS NOT NULL",
                (rs, i) -> DbTime.read(rs, 1), company, id);

        // ---- purchases -----------------------------------------------------------------------
        List<PurchaseRow> purchases = jdbc.query("SELECT p.id, COALESCE(p.purchase_date, DATE(p.created_at)) AS d, p.invoice_number, "
                        + "COALESCE(s.supplier_name, p.supplier_name) AS supplier, pi.quantity, pi.unit_price "
                        + "FROM purchase_items pi JOIN purchases p ON p.id = pi.purchase_id LEFT JOIN suppliers s ON s.id = p.supplier_id "
                        + "WHERE p.company_id = ? AND pi.component_id = ? ORDER BY d DESC, p.id DESC LIMIT 25",
                (rs, i) -> new PurchaseRow(rs.getLong(1), rs.getDate(2) == null ? null : rs.getDate(2).toLocalDate(), rs.getString(3),
                        rs.getString(4), rs.getInt(5), rs.getBigDecimal(6)),
                company, id);
        // goods received against purchase orders count as purchases too
        List<PurchaseRow> received = jdbc.query("SELECT DATE(COALESCE(o.received_at, o.updated_at, o.created_at)) AS d, o.po_number, "
                        + "o.supplier_name, l.received_qty, l.unit_price FROM purchase_order_lines l "
                        + "JOIN purchase_orders o ON o.id = l.purchase_order_id "
                        + "WHERE l.company_id = ? AND l.component_id = ? AND l.received_qty > 0",
                (rs, i) -> new PurchaseRow(null, rs.getDate(1) == null ? null : rs.getDate(1).toLocalDate(), rs.getString(2),
                        rs.getString(3), rs.getInt(4), rs.getBigDecimal(5)),
                company, id);
        if (!received.isEmpty()) {
            List<PurchaseRow> all = new ArrayList<>(purchases);
            all.addAll(received);
            all.sort((a, b) -> {
                if (a.date() == null) return 1;
                if (b.date() == null) return -1;
                return b.date().compareTo(a.date());
            });
            purchases = all.size() > 25 ? all.subList(0, 25) : all;
        }
        BigDecimal lastPrice = purchases.isEmpty() ? c.getUnitPrice() : purchases.get(0).unitPrice();
        Double change = null;
        if (purchases.size() > 1 && purchases.get(1).unitPrice() != null && purchases.get(1).unitPrice().signum() > 0
                && purchases.get(0).unitPrice() != null) {
            change = Math.round(1000.0 * (purchases.get(0).unitPrice().doubleValue() / purchases.get(1).unitPrice().doubleValue() - 1)) / 10.0;
        }
        BigDecimal avg = null;
        long qty = purchases.stream().mapToLong(PurchaseRow::quantity).sum();
        if (qty > 0) {
            BigDecimal spend = purchases.stream().filter(p -> p.unitPrice() != null)
                    .map(p -> p.unitPrice().multiply(BigDecimal.valueOf(p.quantity()))).reduce(BigDecimal.ZERO, BigDecimal::add);
            avg = spend.divide(BigDecimal.valueOf(qty), 2, RoundingMode.HALF_UP);
        }

        List<OpenOrder> open = jdbc.query("SELECT o.id, o.po_number, o.supplier_name, o.status, l.quantity, l.received_qty, o.expected_date "
                        + "FROM purchase_order_lines l JOIN purchase_orders o ON o.id = l.purchase_order_id "
                        + "WHERE l.company_id = ? AND l.component_id = ? AND o.status IN ('DRAFT','APPROVED','SENT','PARTIAL') ORDER BY o.id DESC",
                (rs, i) -> new OpenOrder(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getInt(5), rs.getInt(6),
                        rs.getDate(7) == null ? null : rs.getDate(7).toLocalDate()),
                company, id);
        int onOrder = open.stream().filter(o -> !"DRAFT".equals(o.status())).mapToInt(o -> Math.max(o.ordered() - o.received(), 0)).sum();

        int faults = count("SELECT COUNT(*) FROM fault_reports WHERE company_id = ? AND component_id = ?", company, id);
        int returned = count("SELECT COALESCE(SUM(l.quantity),0) FROM stock_return_lines l JOIN stock_returns r ON r.id = l.stock_return_id "
                + "WHERE l.company_id = ? AND l.component_id = ? AND r.kind = 'SUPPLIER'", company, id);
        int scrapped = count("SELECT COALESCE(SUM(l.quantity),0) FROM stock_return_lines l JOIN stock_returns r ON r.id = l.stock_return_id "
                + "WHERE l.company_id = ? AND l.component_id = ? AND r.kind = 'SCRAP'", company, id);

        String preferred = c.getPreferredSupplierId() == null ? null
                : suppliers.findById(c.getPreferredSupplierId()).map(s -> s.getSupplierName()).orElse(null);
        BigDecimal value = c.getUnitPrice() == null ? null : c.getUnitPrice().multiply(BigDecimal.valueOf(onHand)).setScale(2, RoundingMode.HALF_UP);
        return new Insights(c.getId(), onHand, value, used, perDay, cover, cover == null ? null : today.plusDays(cover), lastIn, lastOut,
                counted.isEmpty() ? null : counted.get(0), lastPrice, avg, change, onOrder, preferred, faults, returned, scrapped,
                daily, usage, purchases, open, c.getMaxQuantity(), c.getReorderQty(), c.getLeadTimeDays());
    }

    private LocalDate date(String sql, Object... args) {
        List<LocalDate> r = jdbc.query(sql, (rs, i) -> rs.getDate(1) == null ? null : rs.getDate(1).toLocalDate(), args);
        return r.isEmpty() ? null : r.get(0);
    }

    private int count(String sql, Object... args) {
        Integer n = jdbc.queryForObject(sql, Integer.class, args);
        return n == null ? 0 : n;
    }
}
