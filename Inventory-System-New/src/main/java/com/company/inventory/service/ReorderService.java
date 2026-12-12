package com.company.inventory.service;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.PurchaseOrderDtos.LineInput;
import com.company.inventory.dto.PurchaseOrderDtos.PoInput;
import com.company.inventory.dto.PurchaseOrderDtos.Summary;
import com.company.inventory.dto.ReorderDtos.CreateOrders;
import com.company.inventory.dto.ReorderDtos.OrderLine;
import com.company.inventory.dto.ReorderDtos.Overview;
import com.company.inventory.dto.ReorderDtos.RuleRequest;
import com.company.inventory.dto.ReorderDtos.Suggestion;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.PurchaseOrder;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.SupplierRepository;
import com.company.inventory.tenant.TenantContext;

/**
 * Reorder planning (F15) with a simple run-out forecast (F29).
 *
 * <p>For every part: how fast it is used (real issues over the last 90 days — picks, project
 * issues, consumption, manual stock-outs; not adjustments or transfers), how many days the stock
 * lasts at that rate, what is already on order, and how much to order now.</p>
 *
 * <p>A part needs ordering when stock plus what's on order is at or below its minimum, or when it
 * will run out within the supplier's lead time and nothing is on order. The suggested quantity
 * fills up to the part's maximum; without one, it orders the fixed reorder quantity; without that,
 * enough for the lead time plus 30 days of use (at least twice the minimum).</p>
 */
@Service
@Transactional(readOnly = true)
public class ReorderService {

    static final int WINDOW_DAYS = 90;
    static final int DEFAULT_LEAD_DAYS = 7;

    private final JdbcTemplate jdbc;
    private final ComponentRepository components;
    private final SupplierRepository suppliers;
    private final PurchaseOrderService purchaseOrders;

    public ReorderService(JdbcTemplate jdbc, ComponentRepository components, SupplierRepository suppliers,
                          PurchaseOrderService purchaseOrders) {
        this.jdbc = jdbc;
        this.components = components;
        this.suppliers = suppliers;
        this.purchaseOrders = purchaseOrders;
    }

    public Overview overview() {
        long company = TenantContext.current();
        Timestamp since = Timestamp.valueOf(LocalDateTime.now().minusDays(WINDOW_DAYS));
        String sql = "SELECT c.id, c.component_name, c.item_code, c.unit, COALESCE(c.quantity,0) AS qty, "
                + "COALESCE(c.minimum_quantity,0) AS minq, c.max_quantity, c.reorder_qty, c.lead_time_days, "
                + "c.preferred_supplier_id, c.unit_price, c.purchase_unit, c.purchase_factor, cat.name AS category, "
                + "COALESCE(u.used,0) AS used, COALESCE(o.open_qty,0) AS on_order, COALESCE(o.draft_qty,0) AS in_draft, "
                + "(SELECT p.supplier_id FROM purchase_items pi JOIN purchases p ON p.id = pi.purchase_id "
                + "  WHERE pi.component_id = c.id AND p.supplier_id IS NOT NULL ORDER BY p.purchase_date DESC, p.id DESC LIMIT 1) AS last_supplier, "
                + "(SELECT l.unit_price FROM purchase_order_lines l WHERE l.component_id = c.id ORDER BY l.id DESC LIMIT 1) AS last_po_price, "
                + "(SELECT pi.unit_price FROM purchase_items pi WHERE pi.component_id = c.id ORDER BY pi.id DESC LIMIT 1) AS last_buy_price "
                + "FROM components c LEFT JOIN component_categories cat ON cat.id = c.category_id "
                + "LEFT JOIN (SELECT component_id, SUM(quantity) AS used FROM inventory_transactions "
                + "  WHERE company_id = ? AND transaction_type = 'STOCK_OUT' AND created_at >= ? "
                + "  AND reason IN ('PICK','PROJECT_ISSUE','USED','MANUAL_OUT') GROUP BY component_id) u ON u.component_id = c.id "
                + "LEFT JOIN (SELECT l.component_id, "
                + "  SUM(CASE WHEN po.status IN ('APPROVED','SENT','PARTIAL') THEN l.quantity - l.received_qty ELSE 0 END) AS open_qty, "
                + "  SUM(CASE WHEN po.status = 'DRAFT' THEN l.quantity ELSE 0 END) AS draft_qty "
                + "  FROM purchase_order_lines l JOIN purchase_orders po ON po.id = l.purchase_order_id "
                + "  WHERE l.company_id = ? GROUP BY l.component_id) o ON o.component_id = c.id "
                + "WHERE c.company_id = ? AND c.status <> 'ARCHIVED' ORDER BY c.component_name";

        Map<Long, String> supplierNames = new LinkedHashMap<>();
        suppliers.findAll().forEach(s -> supplierNames.put(s.getId(), s.getSupplierName()));

        List<Suggestion> items = new ArrayList<>();
        jdbc.query(sql, rs -> {
            int qty = rs.getInt("qty");
            int min = rs.getInt("minq");
            Integer max = (Integer) rs.getObject("max_quantity");
            Integer fixed = (Integer) rs.getObject("reorder_qty");
            Integer leadRaw = (Integer) rs.getObject("lead_time_days");
            int used = rs.getInt("used");
            int onOrder = rs.getInt("on_order");
            int inDraft = rs.getInt("in_draft");
            if (min <= 0 && used <= 0 && max == null && fixed == null) return; // nothing to plan
            int lead = leadRaw == null ? DEFAULT_LEAD_DAYS : leadRaw;
            double daily = used / (double) WINDOW_DAYS;
            Double daysLeft = daily > 0 ? Math.max(0, qty) / daily : null;

            Plan raw = plan(qty, min, max, fixed, lead, daily, daysLeft, onOrder);
            Integer pack = (Integer) rs.getObject("purchase_factor");
            String packUnit = rs.getString("purchase_unit");
            Plan plan = new Plan(raw.risk(), raw.needsOrder(), roundToPack(raw.suggested(), pack));

            Number pref = (Number) rs.getObject("preferred_supplier_id");
            Number last = (Number) rs.getObject("last_supplier");
            Long supplierId = pref != null ? Long.valueOf(pref.longValue()) : last != null ? Long.valueOf(last.longValue()) : null;
            BigDecimal price = firstNonNull(rs.getBigDecimal("last_po_price"), rs.getBigDecimal("last_buy_price"),
                    rs.getBigDecimal("unit_price"));
            items.add(new Suggestion(rs.getLong("id"), rs.getString("component_name"), rs.getString("item_code"),
                    rs.getString("category"), rs.getString("unit"), qty, min, max, fixed, leadRaw, onOrder, inDraft, used,
                    Math.round(daily * 100.0) / 100.0, daysLeft == null ? null : Math.round(daysLeft * 10.0) / 10.0,
                    plan.risk, plan.needsOrder, plan.suggested, supplierId,
                    supplierId == null ? null : supplierNames.get(supplierId), price,
                    price == null ? null : price.multiply(BigDecimal.valueOf(plan.suggested)),
                    pack != null && pack > 1 ? packUnit : null, pack != null && pack > 1 ? pack : null));
        }, company, since, company, company);

        items.sort(Comparator.comparingInt((Suggestion s) -> riskOrder(s.risk()))
                .thenComparing(s -> s.daysLeft() == null ? Double.MAX_VALUE : s.daysLeft())
                .thenComparing(Suggestion::componentName, String.CASE_INSENSITIVE_ORDER));
        long out = items.stream().filter(s -> "OUT".equals(s.risk())).count();
        long critical = items.stream().filter(s -> "CRITICAL".equals(s.risk())).count();
        long low = items.stream().filter(s -> "LOW".equals(s.risk())).count();
        long ok = items.stream().filter(s -> "OK".equals(s.risk())).count();
        long needs = items.stream().filter(Suggestion::needsOrder).count();
        BigDecimal value = items.stream().filter(Suggestion::needsOrder).map(Suggestion::value)
                .filter(v -> v != null).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new Overview(items, out, critical, low, ok, needs, value);
    }

    record Plan(String risk, boolean needsOrder, int suggested) {
    }

    /** Items bought in packs (F12) are suggested in whole packs: 7000 pcs of a 5000-reel → 10000. */
    static int roundToPack(int qty, Integer pack) {
        if (qty <= 0 || pack == null || pack <= 1) return qty;
        return (int) Math.min(Integer.MAX_VALUE, ((long) qty + pack - 1) / pack * pack);
    }

    /** The reorder rule, kept pure so it can be tested on its own. */
    static Plan plan(int qty, int min, Integer max, Integer fixed, int lead, double daily, Double daysLeft, int onOrder) {
        boolean belowMin = qty + onOrder <= min && (min > 0 || qty <= 0);
        boolean runsOutSoon = daysLeft != null && daysLeft <= lead && onOrder == 0;
        boolean needs = (belowMin || runsOutSoon) && (min > 0 || daily > 0 || max != null || fixed != null);
        String risk;
        if (qty <= 0) risk = "OUT";
        else if ((daysLeft != null && daysLeft <= lead) || (min > 0 && qty <= Math.max(1, min / 2))) risk = "CRITICAL";
        else if (qty <= min || (daysLeft != null && daysLeft <= lead + 14)) risk = "LOW";
        else risk = "OK";

        int suggested = 0;
        if (needs) {
            int target;
            if (max != null && max > 0) target = max;
            else if (fixed != null && fixed > 0) target = qty + onOrder + fixed;
            else target = Math.max(min * 2, (int) Math.ceil(daily * (lead + 30)));
            suggested = Math.max(target - qty - onOrder, 0);
            if (suggested == 0) suggested = Math.max(1, min);
        }
        return new Plan(risk, needs, suggested);
    }

    @Transactional
    public Suggestion updateRule(Long componentId, RuleRequest r) {
        ComponentItem c = components.findById(componentId)
                .orElseThrow(() -> new ResourceNotFoundException("Component not found with id: " + componentId));
        if (r.maxQuantity() != null && r.minimumQuantity() != null && r.maxQuantity() > 0
                && r.maxQuantity() < r.minimumQuantity()) {
            throw new IllegalArgumentException("The maximum must be at least the minimum");
        }
        if (r.preferredSupplierId() != null && suppliers.findById(r.preferredSupplierId()).isEmpty()) {
            throw new ResourceNotFoundException("Supplier not found");
        }
        if (r.minimumQuantity() != null) c.setMinimumQuantity(r.minimumQuantity());
        c.setMaxQuantity(r.maxQuantity() == null || r.maxQuantity() == 0 ? null : r.maxQuantity());
        c.setReorderQty(r.reorderQty());
        c.setPreferredSupplierId(r.preferredSupplierId());
        c.setLeadTimeDays(r.leadTimeDays());
        components.save(c);
        components.flush();
        return overview().items().stream().filter(s -> s.componentId().equals(componentId)).findFirst().orElse(null);
    }

    /** Draft purchase orders from the chosen suggestions: one per supplier. */
    @Transactional
    public List<Summary> createOrders(CreateOrders req) {
        Map<String, List<OrderLine>> bySupplier = new LinkedHashMap<>();
        for (OrderLine l : req.lines()) {
            bySupplier.computeIfAbsent(l.supplierId() == null ? "none" : l.supplierId().toString(), k -> new ArrayList<>()).add(l);
        }
        List<PoInput> inputs = new ArrayList<>();
        for (List<OrderLine> group : bySupplier.values()) {
            Long supplierId = group.get(0).supplierId();
            inputs.add(new PoInput(supplierId, null, null, null, null,
                    group.stream().map(l -> new LineInput(l.componentId(), l.quantity(), l.unitPrice(), null)).toList()));
        }
        List<PurchaseOrder> created = purchaseOrders.createAll(inputs, "Created from the reorder planner");
        return created.stream().map(purchaseOrders::summary).toList();
    }

    private static int riskOrder(String risk) {
        return switch (risk) {
            case "OUT" -> 0;
            case "CRITICAL" -> 1;
            case "LOW" -> 2;
            default -> 3;
        };
    }

    @SafeVarargs
    private static <T> T firstNonNull(T... values) {
        for (T v : values) if (v != null) return v;
        return null;
    }
}
