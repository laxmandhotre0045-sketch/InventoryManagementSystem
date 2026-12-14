package com.company.inventory.service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.PurchaseOrderDtos.Detail;
import com.company.inventory.dto.PurchaseOrderDtos.Line;
import com.company.inventory.dto.PurchaseOrderDtos.LineInput;
import com.company.inventory.dto.PurchaseOrderDtos.PoInput;
import com.company.inventory.dto.PurchaseOrderDtos.PoList;
import com.company.inventory.dto.PurchaseOrderDtos.Receipt;
import com.company.inventory.dto.PurchaseOrderDtos.ReceiveLine;
import com.company.inventory.dto.PurchaseOrderDtos.ReceiveRequest;
import com.company.inventory.dto.PurchaseOrderDtos.Stats;
import com.company.inventory.dto.PurchaseOrderDtos.Summary;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.InventoryTransaction;
import com.company.inventory.entity.PurchaseOrder;
import com.company.inventory.entity.PurchaseOrderLine;
import com.company.inventory.entity.PurchaseOrderStatus;
import com.company.inventory.entity.StockReason;
import com.company.inventory.entity.Supplier;
import com.company.inventory.entity.TransactionType;
import com.company.inventory.entity.Warehouse;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.InventoryTransactionRepository;
import com.company.inventory.repository.PurchaseOrderRepository;
import com.company.inventory.repository.SupplierRepository;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

/**
 * Purchase orders (F21): draft → approved → sent → partially received → received, or cancelled /
 * closed short. Receiving puts the goods into a location as "Purchase received" movements that
 * point back at the order.
 */
@Service
@Transactional(readOnly = true)
public class PurchaseOrderService {

    public static final String REFERENCE = "PURCHASE_ORDER";

    private final PurchaseOrderRepository orders;
    private final ComponentRepository components;
    private final SupplierRepository suppliers;
    private final InventoryTransactionRepository transactions;
    private final WarehouseService warehouses;
    private final JdbcTemplate jdbc;
    /** Approval rules (F24); optional so plain unit tests can build the service. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.company.inventory.approvals.ApprovalEngine approvals;

    public PurchaseOrderService(PurchaseOrderRepository orders, ComponentRepository components,
                                SupplierRepository suppliers, InventoryTransactionRepository transactions,
                                WarehouseService warehouses, JdbcTemplate jdbc) {
        this.orders = orders;
        this.components = components;
        this.suppliers = suppliers;
        this.transactions = transactions;
        this.warehouses = warehouses;
        this.jdbc = jdbc;
    }

    // ---- reading -----------------------------------------------------------------------------

    public PoList list(String status, Long supplierId, String q) {
        List<PurchaseOrder> all = orders.findAllByOrderByIdDesc();
        LocalDate today = LocalDate.now();
        Map<String, Long> byStatus = new LinkedHashMap<>();
        for (PurchaseOrderStatus s : PurchaseOrderStatus.values()) byStatus.put(s.name(), 0L);
        BigDecimal openValue = BigDecimal.ZERO;
        long overdue = 0;
        long dueThisWeek = 0;
        for (PurchaseOrder p : all) {
            byStatus.merge(p.getStatus().name(), 1L, Long::sum);
            if (p.getStatus().isOpen()) {
                openValue = openValue.add(openValue(p));
                if (p.getExpectedDate() != null) {
                    if (p.getExpectedDate().isBefore(today)) overdue++;
                    else if (!p.getExpectedDate().isAfter(today.plusDays(7))) dueThisWeek++;
                }
            }
        }
        String needle = q == null ? "" : q.trim().toLowerCase(Locale.ROOT);
        List<Summary> items = all.stream()
                .filter(p -> status == null || status.isBlank() || p.getStatus().name().equalsIgnoreCase(status)
                        || ("OPEN".equalsIgnoreCase(status) && p.getStatus().isOpen()))
                .filter(p -> supplierId == null || supplierId.equals(p.getSupplierId()))
                .filter(p -> needle.isEmpty() || matches(p, needle))
                .map(this::summary)
                .toList();
        return new PoList(items, new Stats(byStatus, openValue, overdue, dueThisWeek,
                byStatus.getOrDefault("DRAFT", 0L)));
    }

    public Detail get(Long id) {
        PurchaseOrder p = find(id);
        Supplier s = p.getSupplierId() == null ? null : suppliers.findById(p.getSupplierId()).orElse(null);
        String whName = p.getWarehouseId() == null ? null : nameOf(p.getWarehouseId());
        List<Line> lines = p.getLines().stream().map(PurchaseOrderService::line).toList();
        List<Receipt> receipts = jdbc.query("SELECT t.created_at, t.component_id, c.component_name, t.quantity, w.name, t.created_by "
                        + "FROM inventory_transactions t JOIN components c ON c.id = t.component_id "
                        + "LEFT JOIN warehouses w ON w.id = t.warehouse_id "
                        + "WHERE t.company_id = ? AND t.reference_type = ? AND t.reference_id = ? ORDER BY t.created_at, t.id",
                (rs, i) -> new Receipt(DbTime.read(rs, 1), rs.getLong(2), rs.getString(3), rs.getInt(4), rs.getString(5),
                        rs.getString(6)),
                TenantContext.current(), REFERENCE, id);
        return new Detail(summary(p), p.getNotes(), p.getSubtotal(), p.getTaxAmount(), p.getWarehouseId(), whName,
                p.getCreatedBy(), p.getApprovedBy(), p.getApprovedAt(), p.getSentAt(), p.getReceivedAt(), p.getClosedAt(),
                lines, receipts, s == null ? null : s.getEmail(), s == null ? null : s.getPhone(),
                s == null ? null : s.getAddress(), s == null ? null : s.getTaxNumber(),
                s == null ? null : s.getContactPerson());
    }

    // ---- writing -------------------------------------------------------------------------------

    @Transactional
    public PurchaseOrder create(PoInput in, String note) {
        int seq = orders.maxSeq() + 1;
        PurchaseOrder p = PurchaseOrder.builder()
                .seq(seq).poNumber(String.format("PO-%05d", seq))
                .status(PurchaseOrderStatus.DRAFT).orderDate(LocalDate.now())
                .createdBy(currentUser()).build();
        apply(p, in);
        if (note != null && (p.getNotes() == null || p.getNotes().isBlank())) p.setNotes(note);
        PurchaseOrder saved = orders.save(p);
        autoApprove(saved);
        return saved;
    }

    @Transactional
    public PurchaseOrder update(Long id, PoInput in) {
        PurchaseOrder p = find(id);
        requireStatus(p, "edited", PurchaseOrderStatus.DRAFT);
        apply(p, in);
        PurchaseOrder saved = orders.save(p);
        autoApprove(saved);
        return saved;
    }

    @Transactional
    public void delete(Long id) {
        PurchaseOrder p = find(id);
        requireStatus(p, "deleted", PurchaseOrderStatus.DRAFT);
        orders.delete(p);
    }

    @Transactional
    public PurchaseOrder approve(Long id) {
        PurchaseOrder p = find(id);
        requireStatus(p, "approved", PurchaseOrderStatus.DRAFT);
        if (approvals != null) {
            var v = approvals.evaluate("PURCHASE_ORDER", p.getTotal(), null, p.getCreatedBy());
            if (!v.userMayDecide()) throw new IllegalArgumentException(v.why());
        }
        p.setStatus(PurchaseOrderStatus.APPROVED);
        p.setApprovedBy(currentUser());
        p.setApprovedAt(LocalDateTime.now());
        return orders.save(p);
    }

    @Transactional
    public PurchaseOrder markSent(Long id) {
        PurchaseOrder p = find(id);
        requireStatus(p, "sent", PurchaseOrderStatus.APPROVED, PurchaseOrderStatus.SENT);
        p.setStatus(PurchaseOrderStatus.SENT);
        p.setSentAt(LocalDateTime.now());
        if (p.getOrderDate() == null) p.setOrderDate(LocalDate.now());
        return orders.save(p);
    }

    /** Cancels an order; one that has partly arrived is closed short instead. */
    @Transactional
    public PurchaseOrder cancel(Long id) {
        PurchaseOrder p = find(id);
        requireStatus(p, "cancelled", PurchaseOrderStatus.DRAFT, PurchaseOrderStatus.APPROVED,
                PurchaseOrderStatus.SENT, PurchaseOrderStatus.PARTIAL);
        p.setStatus(p.getStatus() == PurchaseOrderStatus.PARTIAL ? PurchaseOrderStatus.CLOSED : PurchaseOrderStatus.CANCELLED);
        p.setClosedAt(LocalDateTime.now());
        return orders.save(p);
    }

    /** Books a delivery: stock goes into the location, the order moves to partly / fully received. */
    @Transactional
    public PurchaseOrder receive(Long id, ReceiveRequest req) {
        PurchaseOrder p = find(id);
        if (!p.getStatus().canReceive()) {
            throw new IllegalArgumentException("Only approved or sent orders can be received (this one is "
                    + p.getStatus().name().toLowerCase(Locale.ROOT) + ")");
        }
        Warehouse location = warehouses.resolve(req.warehouseId() != null ? req.warehouseId() : p.getWarehouseId());
        Map<Long, PurchaseOrderLine> byId = new HashMap<>();
        p.getLines().forEach(l -> byId.put(l.getId(), l));
        String note = req.note() == null || req.note().isBlank() ? "" : " · " + req.note().trim();
        String user = currentUser();
        int units = 0;
        for (ReceiveLine r : req.lines()) {
            if (r.quantity() == 0) continue;
            PurchaseOrderLine l = byId.get(r.lineId());
            if (l == null) throw new IllegalArgumentException("That line is not on " + p.getPoNumber());
            if (r.quantity() > l.remaining()) {
                throw new IllegalArgumentException("Only " + l.remaining() + " of " + l.getComponent().getComponentName()
                        + " are still to come on " + p.getPoNumber());
            }
            ComponentItem c = l.getComponent();
            c.receiveStock(r.quantity());
            if (c.getUnitPrice() == null || c.getUnitPrice().signum() == 0) c.setUnitPrice(l.getUnitPrice());
            if (c.getPreferredSupplierId() == null && p.getSupplierId() != null) c.setPreferredSupplierId(p.getSupplierId());
            components.save(c);
            warehouses.shift(location, c, r.quantity());
            transactions.save(InventoryTransaction.builder().component(c)
                    .transactionType(TransactionType.STOCK_IN).quantity(r.quantity())
                    .reason(StockReason.PURCHASE.name()).referenceType(REFERENCE).referenceId(p.getId())
                    .warehouseId(location.getId()).unitCost(l.getUnitPrice())
                    .remarks("PO receipt: " + p.getPoNumber()
                            + (p.getSupplierName() == null ? "" : " · " + p.getSupplierName()) + note)
                    .createdBy(user).build());
            l.setReceivedQty(l.getReceivedQty() + r.quantity());
            units += r.quantity();
        }
        if (units == 0) throw new IllegalArgumentException("Enter how many arrived for at least one line");
        boolean complete = p.getLines().stream().allMatch(l -> l.remaining() == 0);
        p.setStatus(complete ? PurchaseOrderStatus.RECEIVED : PurchaseOrderStatus.PARTIAL);
        if (complete) p.setReceivedAt(LocalDateTime.now());
        return orders.save(p);
    }

    // ---- helpers ---------------------------------------------------------------------------------

    private void apply(PurchaseOrder p, PoInput in) {
        if (in.supplierId() != null) {
            Supplier s = suppliers.findById(in.supplierId())
                    .orElseThrow(() -> new ResourceNotFoundException("Supplier not found"));
            p.setSupplierId(s.getId());
            p.setSupplierName(s.getSupplierName());
        } else {
            p.setSupplierId(null);
            p.setSupplierName(in.supplierName() == null || in.supplierName().isBlank() ? null : in.supplierName().trim());
        }
        if (in.warehouseId() != null) warehouses.resolve(in.warehouseId());
        p.setWarehouseId(in.warehouseId());
        p.setExpectedDate(in.expectedDate());
        p.setNotes(in.notes() == null || in.notes().isBlank() ? null : in.notes().trim());

        // Same part twice = one line with the quantities added.
        Map<Long, LineInput> merged = new LinkedHashMap<>();
        for (LineInput l : in.lines()) {
            merged.merge(l.componentId(), l, (a, b) -> new LineInput(a.componentId(), a.quantity() + b.quantity(),
                    a.unitPrice() != null ? a.unitPrice() : b.unitPrice(), a.taxPercent() != null ? a.taxPercent() : b.taxPercent()));
        }
        p.getLines().clear();
        int order = 0;
        for (LineInput l : merged.values()) {
            ComponentItem c = components.findById(l.componentId())
                    .orElseThrow(() -> new ResourceNotFoundException("Component not found with id: " + l.componentId()));
            BigDecimal price = l.unitPrice() != null ? l.unitPrice() : c.getUnitPrice() != null ? c.getUnitPrice() : BigDecimal.ZERO;
            p.getLines().add(PurchaseOrderLine.builder().purchaseOrder(p).component(c).quantity(l.quantity())
                    .receivedQty(0).unitPrice(price.setScale(2, java.math.RoundingMode.HALF_UP))
                    .taxPercent(l.taxPercent() == null ? BigDecimal.ZERO : l.taxPercent())
                    .lineTotal(BigDecimal.ZERO).sortOrder(order++).build());
        }
        p.recalculate();
    }

    private PurchaseOrder find(Long id) {
        return orders.findById(id).orElseThrow(() -> new ResourceNotFoundException("Purchase order not found"));
    }

    private static void requireStatus(PurchaseOrder p, String action, PurchaseOrderStatus... allowed) {
        for (PurchaseOrderStatus s : allowed) if (p.getStatus() == s) return;
        throw new IllegalArgumentException(p.getPoNumber() + " is " + p.getStatus().name().toLowerCase(Locale.ROOT)
                + " and can no longer be " + action);
    }

    private static boolean matches(PurchaseOrder p, String needle) {
        if (p.getPoNumber().toLowerCase(Locale.ROOT).contains(needle)) return true;
        if (p.getSupplierName() != null && p.getSupplierName().toLowerCase(Locale.ROOT).contains(needle)) return true;
        return p.getLines().stream().anyMatch(l -> {
            ComponentItem c = l.getComponent();
            return (c.getComponentName() != null && c.getComponentName().toLowerCase(Locale.ROOT).contains(needle))
                    || (c.getItemCode() != null && c.getItemCode().toLowerCase(Locale.ROOT).contains(needle));
        });
    }

    private static BigDecimal openValue(PurchaseOrder p) {
        BigDecimal v = BigDecimal.ZERO;
        for (PurchaseOrderLine l : p.getLines()) {
            if (l.getQuantity() == 0) continue;
            v = v.add(l.getLineTotal().multiply(BigDecimal.valueOf(l.remaining()))
                    .divide(BigDecimal.valueOf(l.getQuantity()), 2, java.math.RoundingMode.HALF_UP));
        }
        return v;
    }

    Summary summary(PurchaseOrder p) {
        int units = p.getLines().stream().mapToInt(PurchaseOrderLine::getQuantity).sum();
        int received = p.getLines().stream().mapToInt(PurchaseOrderLine::getReceivedQty).sum();
        boolean overdue = p.getStatus().isOpen() && p.getExpectedDate() != null && p.getExpectedDate().isBefore(LocalDate.now());
        return new Summary(p.getId(), p.getPoNumber(), p.getSupplierId(), p.getSupplierName(), p.getStatus().name(),
                p.getOrderDate(), p.getExpectedDate(), p.getTotal(), p.getLines().size(), units, received, overdue,
                p.getCreatedAt());
    }

    private static Line line(PurchaseOrderLine l) {
        ComponentItem c = l.getComponent();
        return new Line(l.getId(), c.getId(), c.getComponentName(), c.getItemCode(), c.getUnit(), l.getQuantity(),
                l.getReceivedQty(), l.remaining(), l.getUnitPrice(), l.getTaxPercent(), l.getLineTotal(),
                c.getQuantity() == null ? 0 : c.getQuantity());
    }

    private String nameOf(Long warehouseId) {
        try {
            return warehouses.get(warehouseId).getName();
        } catch (ResourceNotFoundException e) {
            return null;
        }
    }

    /** Counts per status, used by the dashboard. */
    public Map<PurchaseOrderStatus, Long> countByStatus() {
        Map<PurchaseOrderStatus, Long> m = new EnumMap<>(PurchaseOrderStatus.class);
        orders.findAll().forEach(p -> m.merge(p.getStatus(), 1L, Long::sum));
        return m;
    }

    List<PurchaseOrder> createAll(List<PoInput> inputs, String note) {
        List<PurchaseOrder> out = new ArrayList<>();
        for (PoInput in : inputs) out.add(create(in, note));
        return out;
    }

    /** A draft whose total is within an "approve themselves" rule is approved straight away (F24). */
    private void autoApprove(PurchaseOrder p) {
        if (approvals == null || p.getStatus() != PurchaseOrderStatus.DRAFT) return;
        var rule = approvals.autoApproves("PURCHASE_ORDER", p.getTotal());
        if (rule == null) return;
        if (approvals.evaluate("PURCHASE_ORDER", p.getTotal(), null, p.getCreatedBy()).needsApproval()) return;
        p.setStatus(PurchaseOrderStatus.APPROVED);
        String by = "Auto-approved: " + rule.name();
        p.setApprovedBy(by.length() > 120 ? by.substring(0, 120) : by);
        p.setApprovedAt(LocalDateTime.now());
        orders.save(p);
    }

    private static String currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? "system" : auth.getName();
    }
}
