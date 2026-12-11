package com.company.inventory.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.StockReturnDtos.CreateRequest;
import com.company.inventory.dto.StockReturnDtos.Detail;
import com.company.inventory.dto.StockReturnDtos.Line;
import com.company.inventory.dto.StockReturnDtos.LineRequest;
import com.company.inventory.dto.StockReturnDtos.MonthPoint;
import com.company.inventory.dto.StockReturnDtos.Option;
import com.company.inventory.dto.StockReturnDtos.Overview;
import com.company.inventory.dto.StockReturnDtos.ReasonSlice;
import com.company.inventory.dto.StockReturnDtos.SettleRequest;
import com.company.inventory.dto.StockReturnDtos.Summary;
import com.company.inventory.dto.StockReturnDtos.SupplierHint;
import com.company.inventory.dto.StockReturnDtos.SupplierSlice;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.InventoryTransaction;
import com.company.inventory.entity.StockReason;
import com.company.inventory.entity.StockReturn;
import com.company.inventory.entity.Supplier;
import com.company.inventory.entity.TransactionType;
import com.company.inventory.entity.Warehouse;
import com.company.inventory.exception.InsufficientStockException;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.InventoryTransactionRepository;
import com.company.inventory.repository.StockReturnRepository;
import com.company.inventory.repository.SupplierRepository;
import com.company.inventory.tenant.TenantContext;

/**
 * Returns to supplier and scrap write-offs (F25).
 *
 * <p>Creating a document takes its parts out of stock straight away, as normal ledger
 * movements (reason {@code RETURN_SUPPLIER} or {@code SCRAP}, reference {@code STOCK_RETURN}).
 * A supplier return then stays SENT until it is settled: CREDITED (a credit note, no stock
 * change), REPLACED (replacement parts come back in) or REJECTED (the same parts come back).
 * Scrap is final. Documents are never deleted — they are part of the stock history.</p>
 */
@Service
@Transactional(readOnly = true)
public class StockReturnService {

    public static final String REFERENCE = "STOCK_RETURN";
    static final String SUPPLIER = "SUPPLIER";
    static final String SCRAP = "SCRAP";
    static final String SENT = "SENT";
    static final String CREDITED = "CREDITED";
    static final String REPLACED = "REPLACED";
    static final String REJECTED = "REJECTED";
    static final String SCRAPPED = "SCRAPPED";

    /** Why parts are returned or scrapped. */
    public static final Map<String, String> REASONS = new LinkedHashMap<>();
    static {
        REASONS.put("DEFECTIVE", "Faulty / defective");
        REASONS.put("DAMAGED", "Damaged");
        REASONS.put("EXPIRED", "Expired / shelf life");
        REASONS.put("OBSOLETE", "Obsolete / no longer used");
        REASONS.put("WRONG_ITEM", "Wrong item supplied");
        REASONS.put("EXCESS", "Excess / over-supplied");
        REASONS.put("OTHER", "Other");
    }

    private final StockReturnRepository returns;
    private final ComponentRepository components;
    private final SupplierRepository suppliers;
    private final InventoryTransactionRepository transactions;
    private final WarehouseService warehouses;
    private final JdbcTemplate jdbc;

    public StockReturnService(StockReturnRepository returns, ComponentRepository components, SupplierRepository suppliers,
                              InventoryTransactionRepository transactions, WarehouseService warehouses, JdbcTemplate jdbc) {
        this.returns = returns;
        this.components = components;
        this.suppliers = suppliers;
        this.transactions = transactions;
        this.warehouses = warehouses;
        this.jdbc = jdbc;
    }

    // ---- reading -----------------------------------------------------------------------------

    public Overview overview() {
        Map<Long, List<Line>> allLines = allLines();
        List<Summary> items = returns.findAllByOrderByIdDesc().stream()
                .map(r -> summary(r, allLines.getOrDefault(r.getId(), List.of()))).toList();

        LocalDateTime monthStart = LocalDate.now().withDayOfMonth(1).atStartOfDay();
        BigDecimal scrapMonth = BigDecimal.ZERO, scrapTotal = BigDecimal.ZERO, openValue = BigDecimal.ZERO;
        BigDecimal credited = BigDecimal.ZERO, settledValue = BigDecimal.ZERO, recovered = BigDecimal.ZERO;
        long open = 0;
        Map<String, int[]> reasonUnits = new LinkedHashMap<>();
        Map<String, BigDecimal> reasonValue = new LinkedHashMap<>();
        Map<String, SupplierSlice> bySupplier = new LinkedHashMap<>();
        TreeMap<YearMonth, BigDecimal[]> months = new TreeMap<>();
        YearMonth now = YearMonth.now();
        for (int i = 5; i >= 0; i--) months.put(now.minusMonths(i), new BigDecimal[] {BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO});

        for (Summary s : items) {
            reasonUnits.computeIfAbsent(s.reason(), k -> new int[1])[0] += s.units();
            reasonValue.merge(s.reason(), s.value(), BigDecimal::add);
            BigDecimal[] m = s.createdAt() == null ? null : months.get(YearMonth.from(s.createdAt()));
            if (SCRAP.equals(s.kind())) {
                scrapTotal = scrapTotal.add(s.value());
                if (s.createdAt() != null && !s.createdAt().isBefore(monthStart)) scrapMonth = scrapMonth.add(s.value());
                if (m != null) m[0] = m[0].add(s.value());
                continue;
            }
            if (m != null) m[1] = m[1].add(s.value());
            BigDecimal credit = s.creditAmount() == null ? BigDecimal.ZERO : s.creditAmount();
            if (SENT.equals(s.status())) {
                open++;
                openValue = openValue.add(s.value());
            } else {
                settledValue = settledValue.add(s.value());
                // a replacement or a rejected return gives the value back as stock
                recovered = recovered.add(CREDITED.equals(s.status()) ? credit : s.value());
            }
            if (CREDITED.equals(s.status())) {
                credited = credited.add(credit);
                BigDecimal[] cm = s.settledAt() == null ? null : months.get(YearMonth.from(s.settledAt()));
                if (cm != null) cm[2] = cm[2].add(credit);
            }
            String name = s.supplierName() == null ? "Unknown supplier" : s.supplierName();
            SupplierSlice prev = bySupplier.getOrDefault(name, new SupplierSlice(name, 0, 0, BigDecimal.ZERO, BigDecimal.ZERO));
            bySupplier.put(name, new SupplierSlice(name, prev.open() + (SENT.equals(s.status()) ? 1 : 0), prev.units() + s.units(),
                    prev.value().add(s.value()), prev.credited().add(CREDITED.equals(s.status()) ? credit : BigDecimal.ZERO)));
        }

        List<ReasonSlice> reasons = reasonUnits.entrySet().stream()
                .map(e -> new ReasonSlice(e.getKey(), REASONS.getOrDefault(e.getKey(), e.getKey()), e.getValue()[0],
                        money(reasonValue.get(e.getKey()))))
                .sorted((a, b) -> b.value().compareTo(a.value())).toList();
        DateTimeFormatter fmt = DateTimeFormatter.ofPattern("MMM yy");
        List<MonthPoint> trend = months.entrySet().stream()
                .map(e -> new MonthPoint(e.getKey().format(fmt), money(e.getValue()[0]), money(e.getValue()[1]), money(e.getValue()[2])))
                .toList();
        List<SupplierSlice> supplierList = bySupplier.values().stream()
                .sorted((a, b) -> b.value().compareTo(a.value())).limit(8).toList();
        double recovery = settledValue.signum() == 0 ? 0
                : Math.round(1000.0 * recovered.doubleValue() / settledValue.doubleValue()) / 10.0;
        List<Option> options = REASONS.entrySet().stream().map(e -> new Option(e.getKey(), e.getValue())).toList();
        return new Overview(items, money(scrapMonth), money(scrapTotal), open, money(openValue), money(credited),
                Math.min(recovery, 100.0), reasons, trend, supplierList, options);
    }

    public Detail get(Long id) {
        StockReturn r = find(id);
        List<Line> lines = lines(r.getId());
        return new Detail(summary(r, lines), r.getNotes(), r.getSettleNote(), lines);
    }

    /** Where a part was last bought (supplier, invoice, price) and how many are here now. */
    public SupplierHint hint(Long componentId, Long warehouseId) {
        ComponentItem c = components.findById(componentId).orElseThrow(() -> new ResourceNotFoundException("Part not found"));
        int available = warehouses.available(warehouses.resolve(warehouseId), c);
        List<SupplierHint> rows = jdbc.query("SELECT p.supplier_id, COALESCE(s.supplier_name, p.supplier_name) AS name, "
                        + "p.invoice_number, pi.unit_price FROM purchase_items pi JOIN purchases p ON p.id = pi.purchase_id "
                        + "LEFT JOIN suppliers s ON s.id = p.supplier_id "
                        + "WHERE pi.component_id = ? AND p.company_id = ? ORDER BY p.id DESC LIMIT 1",
                (rs, i) -> new SupplierHint(componentId, (Long) rs.getObject("supplier_id"), rs.getString("name"),
                        rs.getString("invoice_number"), rs.getBigDecimal("unit_price"), available),
                componentId, TenantContext.current());
        if (!rows.isEmpty()) return rows.get(0);
        return new SupplierHint(componentId, c.getPreferredSupplierId(), null, null, c.getUnitPrice(), available);
    }

    // ---- writing -----------------------------------------------------------------------------

    @Transactional
    public Detail create(CreateRequest req) {
        String kind = req.kind().trim().toUpperCase();
        if (!SUPPLIER.equals(kind) && !SCRAP.equals(kind)) throw new IllegalArgumentException("Kind must be SUPPLIER or SCRAP");
        String reason = req.reason().trim().toUpperCase();
        if (!REASONS.containsKey(reason)) throw new IllegalArgumentException("Unknown reason: " + req.reason());
        Warehouse location = warehouses.resolve(req.warehouseId());

        Long supplierId = null;
        String supplierName = null;
        if (SUPPLIER.equals(kind)) {
            if (req.supplierId() != null) {
                Supplier s = suppliers.findById(req.supplierId()).orElseThrow(() -> new ResourceNotFoundException("Supplier not found"));
                supplierId = s.getId();
                supplierName = s.getSupplierName();
            } else if (req.supplierName() != null && !req.supplierName().isBlank()) {
                supplierName = req.supplierName().trim();
            } else {
                throw new IllegalArgumentException("Choose the supplier the parts go back to");
            }
        }

        // the same part may appear twice; check the total against what is on the shelf
        Map<Long, Integer> wanted = new LinkedHashMap<>();
        for (LineRequest l : req.lines()) wanted.merge(l.componentId(), l.quantity(), Integer::sum);
        Map<Long, ComponentItem> locked = components.lockAllById(wanted.keySet()).stream()
                .collect(Collectors.toMap(ComponentItem::getId, c -> c));
        for (Map.Entry<Long, Integer> e : wanted.entrySet()) {
            ComponentItem c = locked.get(e.getKey());
            if (c == null) throw new ResourceNotFoundException("Part not found: " + e.getKey());
            int here = warehouses.available(location, c);
            if (here < e.getValue()) {
                throw new InsufficientStockException("Only " + Math.max(here, 0) + " of " + c.getComponentName() + " at "
                        + location.getName() + ", can't take " + e.getValue());
            }
        }

        int seq = returns.maxSeq() + 1;
        String prefix = SCRAP.equals(kind) ? "SCR-" : "RTV-";
        StockReturn r = returns.save(StockReturn.builder()
                .seq(seq).returnNumber(prefix + String.format("%05d", seq)).kind(kind)
                .status(SCRAP.equals(kind) ? SCRAPPED : SENT).reason(reason).warehouseId(location.getId())
                .supplierId(supplierId).supplierName(supplierName).reference(blankToNull(req.reference()))
                .notes(blankToNull(req.notes())).createdBy(currentUser()).build());

        StockReason ledgerReason = SCRAP.equals(kind) ? StockReason.SCRAP : StockReason.RETURN_SUPPLIER;
        String what = SCRAP.equals(kind) ? "Scrapped " : "Returned to " + supplierName + " ";
        long company = TenantContext.current();
        for (LineRequest l : req.lines()) {
            ComponentItem c = locked.get(l.componentId());
            BigDecimal price = c.getUnitPrice();
            if (price == null && SUPPLIER.equals(kind)) price = hint(c.getId(), location.getId()).unitPrice();
            jdbc.update("INSERT INTO stock_return_lines (company_id, stock_return_id, component_id, quantity, unit_price, note) "
                    + "VALUES (?,?,?,?,?,?)", company, r.getId(), c.getId(), l.quantity(), price, blankToNull(l.note()));
            move(c, location, -l.quantity(), ledgerReason, r,
                    what + r.getReturnNumber() + " (" + REASONS.get(reason) + ")" + (l.note() == null || l.note().isBlank() ? "" : ": " + l.note().trim()));
        }
        return get(r.getId());
    }

    @Transactional
    public Detail settle(Long id, SettleRequest req) {
        StockReturn r = find(id);
        if (!SUPPLIER.equals(r.getKind())) throw new IllegalArgumentException("Scrap is final and can't be settled");
        if (!SENT.equals(r.getStatus())) throw new IllegalArgumentException("This return is already " + r.getStatus().toLowerCase());
        String outcome = req.outcome().trim().toUpperCase();
        List<Line> lines = lines(r.getId());
        switch (outcome) {
            case CREDITED -> {
                BigDecimal value = lines.stream().map(l -> l.value() == null ? BigDecimal.ZERO : l.value()).reduce(BigDecimal.ZERO, BigDecimal::add);
                r.setCreditAmount(money(req.creditAmount() != null ? req.creditAmount() : value));
            }
            case REPLACED, REJECTED -> {
                Warehouse location = backTo(r.getWarehouseId());
                StockReason why = REPLACED.equals(outcome) ? StockReason.RETURN_REPLACEMENT : StockReason.RETURN_REJECTED;
                String text = (REPLACED.equals(outcome) ? "Replacement from " : "Return rejected by ") + r.getSupplierName() + " "
                        + r.getReturnNumber();
                Map<Long, ComponentItem> locked = components.lockAllById(lines.stream().map(Line::componentId).toList()).stream()
                        .collect(Collectors.toMap(ComponentItem::getId, c -> c));
                for (Line l : lines) move(locked.get(l.componentId()), location, l.quantity(), why, r, text);
            }
            default -> throw new IllegalArgumentException("Outcome must be CREDITED, REPLACED or REJECTED");
        }
        r.setStatus(outcome);
        r.setSettleNote(blankToNull(req.note()));
        r.setSettledBy(currentUser());
        r.setSettledAt(LocalDateTime.now());
        returns.save(r);
        return get(id);
    }

    // ---- helpers -----------------------------------------------------------------------------

    private void move(ComponentItem c, Warehouse location, int delta, StockReason reason, StockReturn r, String remarks) {
        int total = c.getQuantity() == null ? 0 : c.getQuantity();
        c.setQuantity(total + delta);
        components.save(c);
        warehouses.shift(location, c, delta);
        transactions.save(InventoryTransaction.builder()
                .component(c)
                .transactionType(delta > 0 ? TransactionType.STOCK_IN : TransactionType.STOCK_OUT)
                .quantity(Math.abs(delta))
                .warehouseId(location.getId())
                .reason(reason.name())
                .referenceType(REFERENCE)
                .referenceId(r.getId())
                .remarks(remarks.length() > 1000 ? remarks.substring(0, 1000) : remarks)
                .createdBy(currentUser())
                .build());
    }

    /** Parts come back to where they left from, or the default location if that one is switched off. */
    private Warehouse backTo(Long warehouseId) {
        try {
            return warehouses.resolve(warehouseId);
        } catch (RuntimeException e) {
            return warehouses.resolve(null);
        }
    }

    private Summary summary(StockReturn r, List<Line> lines) {
        int units = lines.stream().mapToInt(Line::quantity).sum();
        BigDecimal value = lines.stream().map(l -> l.value() == null ? BigDecimal.ZERO : l.value()).reduce(BigDecimal.ZERO, BigDecimal::add);
        String preview = lines.stream().limit(3).map(l -> l.quantity() + " × " + l.componentName()).collect(Collectors.joining(", "))
                + (lines.size() > 3 ? " +" + (lines.size() - 3) + " more" : "");
        String whName = null;
        if (r.getWarehouseId() != null) {
            try {
                whName = warehouses.get(r.getWarehouseId()).getName();
            } catch (RuntimeException e) {
                whName = null;
            }
        }
        return new Summary(r.getId(), r.getReturnNumber(), r.getKind(), r.getStatus(), r.getReason(),
                REASONS.getOrDefault(r.getReason(), r.getReason()), r.getWarehouseId(), whName, r.getSupplierId(),
                r.getSupplierName(), r.getReference(), lines.size(), units, money(value), r.getCreditAmount(), r.getCreatedBy(),
                r.getCreatedAt(), r.getSettledBy(), r.getSettledAt(), preview);
    }

    private static final String LINE_SQL = "SELECT l.id, l.stock_return_id, l.component_id, c.component_name, c.item_code, "
            + "cat.name AS category, c.unit, l.quantity, l.unit_price, l.note FROM stock_return_lines l "
            + "JOIN components c ON c.id = l.component_id LEFT JOIN component_categories cat ON cat.id = c.category_id "
            + "WHERE l.company_id = ? ";

    private List<Line> lines(Long returnId) {
        return jdbc.query(LINE_SQL + "AND l.stock_return_id = ? ORDER BY l.id", (rs, i) -> line(rs), TenantContext.current(), returnId);
    }

    private Map<Long, List<Line>> allLines() {
        Map<Long, List<Line>> out = new LinkedHashMap<>();
        jdbc.query(LINE_SQL + "ORDER BY l.id", rs -> {
            out.computeIfAbsent(rs.getLong("stock_return_id"), k -> new ArrayList<>()).add(line(rs));
        }, TenantContext.current());
        return out;
    }

    private static Line line(java.sql.ResultSet rs) throws java.sql.SQLException {
        int qty = rs.getInt("quantity");
        BigDecimal price = rs.getBigDecimal("unit_price");
        return new Line(rs.getLong("id"), rs.getLong("component_id"), rs.getString("component_name"), rs.getString("item_code"),
                rs.getString("category"), rs.getString("unit"), qty, price,
                price == null ? null : money(price.multiply(BigDecimal.valueOf(qty))), rs.getString("note"));
    }

    private StockReturn find(Long id) {
        return returns.findById(id).orElseThrow(() -> new ResourceNotFoundException("Return not found"));
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static BigDecimal money(BigDecimal v) {
        return (v == null ? BigDecimal.ZERO : v).setScale(2, RoundingMode.HALF_UP);
    }

    private static String currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? "system" : auth.getName();
    }
}
