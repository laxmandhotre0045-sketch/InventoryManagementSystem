package com.company.inventory.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.StringJoiner;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.StockCountDtos.CountList;
import com.company.inventory.dto.StockCountDtos.CreateRequest;
import com.company.inventory.dto.StockCountDtos.Detail;
import com.company.inventory.dto.StockCountDtos.Line;
import com.company.inventory.dto.StockCountDtos.LineUpdate;
import com.company.inventory.dto.StockCountDtos.PostResult;
import com.company.inventory.dto.StockCountDtos.ScanRequest;
import com.company.inventory.dto.StockCountDtos.ScanResponse;
import com.company.inventory.dto.StockCountDtos.Summary;
import com.company.inventory.dto.StockCountDtos.Totals;
import com.company.inventory.dto.ScanDtos.ScanResult;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.InventoryTransaction;
import com.company.inventory.entity.StockCount;
import com.company.inventory.entity.StockReason;
import com.company.inventory.entity.TransactionType;
import com.company.inventory.entity.Warehouse;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.InventoryTransactionRepository;
import com.company.inventory.repository.StockCountRepository;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

/**
 * Stock counts (F16): freeze what the system expects at a location, let people enter or scan
 * what they find, then post the differences as stock-count corrections in the ledger.
 *
 * <p>Posting applies {@code counted − expected} to the current stock, so movements made while
 * the count was in progress are kept rather than overwritten.</p>
 */
@Service
@Transactional(readOnly = true)
public class StockCountService {

    public static final String REFERENCE = "STOCK_COUNT";
    static final String OPEN = "OPEN";
    static final String POSTED = "POSTED";
    static final String CANCELLED = "CANCELLED";

    private final StockCountRepository counts;
    private final ComponentRepository components;
    private final InventoryTransactionRepository transactions;
    private final WarehouseService warehouses;
    private final ScanService scanner;
    private final AnalyticsService analytics;
    private final JdbcTemplate jdbc;

    public StockCountService(StockCountRepository counts, ComponentRepository components,
                             InventoryTransactionRepository transactions, WarehouseService warehouses, ScanService scanner,
                             AnalyticsService analytics, JdbcTemplate jdbc) {
        this.counts = counts;
        this.components = components;
        this.transactions = transactions;
        this.warehouses = warehouses;
        this.scanner = scanner;
        this.analytics = analytics;
        this.jdbc = jdbc;
    }

    // ---- reading -----------------------------------------------------------------------------

    public CountList list() {
        List<Summary> items = counts.findAllByOrderByIdDesc().stream().map(this::summary).toList();
        LocalDateTime monthStart = LocalDate.now().withDayOfMonth(1).atStartOfDay();
        long open = items.stream().filter(s -> OPEN.equals(s.status())).count();
        List<Summary> posted = items.stream().filter(s -> POSTED.equals(s.status())).toList();
        long thisMonth = posted.stream().filter(s -> s.postedAt() != null && !s.postedAt().isBefore(monthStart)).count();
        double accuracy = posted.isEmpty() ? 0
                : round(posted.stream().mapToDouble(s -> s.totals().accuracy()).average().orElse(0));
        BigDecimal adjusted = posted.stream().map(s -> s.totals().absValue()).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new CountList(items, open, thisMonth, accuracy, adjusted);
    }

    public Detail get(Long id) {
        StockCount sc = find(id);
        return new Detail(summary(sc), sc.getNotes(), lines(sc));
    }

    // ---- writing -----------------------------------------------------------------------------

    @Transactional
    public Detail create(CreateRequest req) {
        Warehouse location = warehouses.resolve(req.warehouseId());
        Set<Long> abc = null;
        String cls = req.abcClass() == null || req.abcClass().isBlank() ? null : req.abcClass().trim().toUpperCase();
        if (cls != null) {
            if (!List.of("A", "B", "C").contains(cls)) throw new IllegalArgumentException("ABC class must be A, B or C");
            abc = new HashSet<>();
            for (var item : analytics.analytics(90).abc().items()) {
                if (cls.equals(item.cls())) abc.add(item.componentId());
            }
        }
        Set<Long> chosen = req.componentIds() == null || req.componentIds().isEmpty() ? null : new HashSet<>(req.componentIds());
        boolean onlyInStock = Boolean.TRUE.equals(req.onlyInStock());

        List<ComponentItem> parts = new ArrayList<>();
        String categoryName = null;
        for (ComponentItem c : components.findAll()) {
            if ("ARCHIVED".equalsIgnoreCase(String.valueOf(c.getStatus()))) continue;
            if (req.categoryId() != null && (c.getCategory() == null || !req.categoryId().equals(c.getCategory().getId()))) continue;
            if (abc != null && !abc.contains(c.getId())) continue;
            if (chosen != null && !chosen.contains(c.getId())) continue;
            if (req.categoryId() != null && c.getCategory() != null) categoryName = c.getCategory().getName();
            parts.add(c);
        }
        Map<Long, Integer> expected = new HashMap<>();
        for (ComponentItem c : parts) expected.put(c.getId(), warehouses.available(location, c));
        if (onlyInStock) parts.removeIf(c -> expected.get(c.getId()) <= 0);
        if (parts.isEmpty()) throw new IllegalArgumentException("No parts match — widen the selection");

        int seq = counts.maxSeq() + 1;
        StringJoiner scope = new StringJoiner(" · ");
        if (categoryName != null) scope.add("Category: " + categoryName);
        if (cls != null) scope.add("Class " + cls);
        if (chosen != null) scope.add("Chosen parts");
        if (onlyInStock) scope.add("In stock only");
        StockCount sc = counts.save(StockCount.builder()
                .seq(seq).countNumber(String.format("SC-%05d", seq)).name(req.name().trim()).status(OPEN)
                .warehouseId(location.getId()).scope(scope.length() == 0 ? "All parts" : scope.toString())
                .blind(Boolean.TRUE.equals(req.blind())).notes(req.notes()).createdBy(currentUser()).build());
        long company = TenantContext.current();
        jdbc.batchUpdate("INSERT INTO stock_count_lines (company_id, stock_count_id, component_id, expected_qty) VALUES (?,?,?,?)",
                parts.stream().map(c -> new Object[] {company, sc.getId(), c.getId(), expected.get(c.getId())}).toList());
        return get(sc.getId());
    }

    @Transactional
    public Detail updateLines(Long id, List<LineUpdate> updates) {
        StockCount sc = requireOpen(id);
        Timestamp now = Timestamp.valueOf(LocalDateTime.now());
        String user = currentUser();
        for (LineUpdate u : updates) {
            int n = jdbc.update("UPDATE stock_count_lines SET counted_qty = ?, note = ?, counted_by = ?, counted_at = ? "
                            + "WHERE stock_count_id = ? AND component_id = ? AND company_id = ?",
                    u.counted(), blankToNull(u.note()), u.counted() == null ? null : user, u.counted() == null ? null : now,
                    sc.getId(), u.componentId(), TenantContext.current());
            if (n == 0) throw new ResourceNotFoundException("That part is not on this count");
        }
        touch(sc);
        return get(id);
    }

    /** A scanner hit: finds the part by link, barcode or item code; adds it if it wasn't expected here. */
    @Transactional
    public ScanResponse scan(Long id, ScanRequest req) {
        StockCount sc = requireOpen(id);
        ScanResult hit = scanner.lookup(req.code());
        if (hit.part() == null) throw new ResourceNotFoundException("No part matches \"" + req.code().trim() + "\"");
        Long componentId = hit.part().id();
        int qty = req.quantity() == null ? 1 : req.quantity();
        if (qty < 0) throw new IllegalArgumentException("Quantity cannot be negative");
        boolean set = "SET".equalsIgnoreCase(req.mode());
        long company = TenantContext.current();
        boolean added = false;
        Integer current = jdbc.query("SELECT counted_qty FROM stock_count_lines WHERE stock_count_id = ? AND component_id = ? AND company_id = ?",
                rs -> rs.next() ? Integer.valueOf(rs.getObject(1) == null ? -1 : rs.getInt(1)) : null, sc.getId(), componentId, company);
        if (current == null) {
            ComponentItem c = components.findById(componentId).orElseThrow();
            int expected = warehouses.available(warehouses.resolve(sc.getWarehouseId()), c);
            jdbc.update("INSERT INTO stock_count_lines (company_id, stock_count_id, component_id, expected_qty) VALUES (?,?,?,?)",
                    company, sc.getId(), componentId, expected);
            current = -1;
            added = true;
        }
        int next = set ? qty : Math.max(current, 0) + qty;
        jdbc.update("UPDATE stock_count_lines SET counted_qty = ?, counted_by = ?, counted_at = ? "
                        + "WHERE stock_count_id = ? AND component_id = ? AND company_id = ?",
                next, currentUser(), Timestamp.valueOf(LocalDateTime.now()), sc.getId(), componentId, company);
        touch(sc);
        Line line = lines(sc).stream().filter(l -> l.componentId().equals(componentId)).findFirst().orElseThrow();
        String msg = (added ? "Not on the sheet — added. " : "") + line.componentName() + ": " + next + " counted";
        return new ScanResponse(line, added, msg);
    }

    @Transactional
    public PostResult post(Long id) {
        StockCount sc = requireOpen(id);
        Warehouse location = warehouses.resolve(sc.getWarehouseId());
        List<Line> lines = linesRaw(sc);
        if (lines.stream().noneMatch(l -> l.counted() != null)) throw new IllegalArgumentException("Nothing has been counted yet");
        int adjusted = 0;
        int netUnits = 0;
        BigDecimal netValue = BigDecimal.ZERO;
        String user = currentUser();
        for (Line l : lines) {
            if (l.counted() == null || l.variance() == null || l.variance() == 0) continue;
            ComponentItem c = components.findById(l.componentId()).orElseThrow();
            int before = warehouses.available(location, c);
            int change = l.variance();
            if (before + change < 0) change = -before; // stock moved out meanwhile; never go negative
            if (change == 0) continue;
            int total = c.getQuantity() == null ? 0 : c.getQuantity();
            c.setQuantity(total + change);
            components.save(c);
            warehouses.shift(location, c, change);
            transactions.save(InventoryTransaction.builder()
                    .component(c)
                    .transactionType(change > 0 ? TransactionType.STOCK_IN : TransactionType.STOCK_OUT)
                    .quantity(Math.abs(change))
                    .warehouseId(location.getId())
                    .reason(StockReason.ADJUST_COUNT.name())
                    .referenceType(REFERENCE)
                    .referenceId(sc.getId())
                    .remarks(StockReason.ADJUST_COUNT.getLabel() + " " + sc.getCountNumber() + ": expected " + l.expected()
                            + ", counted " + l.counted())
                    .createdBy(user)
                    .build());
            adjusted++;
            netUnits += change;
            if (l.unitPrice() != null) netValue = netValue.add(l.unitPrice().multiply(BigDecimal.valueOf(change)));
        }
        sc.setStatus(POSTED);
        sc.setPostedBy(user);
        sc.setPostedAt(LocalDateTime.now());
        counts.save(sc);
        return new PostResult(summary(sc), adjusted, netUnits, netValue.setScale(2, RoundingMode.HALF_UP));
    }

    @Transactional
    public Summary cancel(Long id) {
        StockCount sc = requireOpen(id);
        sc.setStatus(CANCELLED);
        counts.save(sc);
        return summary(sc);
    }

    @Transactional
    public void delete(Long id) {
        StockCount sc = find(id);
        if (POSTED.equals(sc.getStatus())) throw new IllegalArgumentException("A posted count is part of the stock history and can't be deleted");
        counts.delete(sc);
    }

    // ---- helpers -----------------------------------------------------------------------------

    private List<Line> lines(StockCount sc) {
        List<Line> raw = linesRaw(sc);
        if (!(Boolean.TRUE.equals(sc.getBlind()) && OPEN.equals(sc.getStatus()))) return raw;
        return raw.stream().map(l -> new Line(l.id(), l.componentId(), l.componentName(), l.itemCode(), l.barcode(),
                l.category(), l.unit(), l.rack(), null, l.counted(), null, l.unitPrice(), null, l.countedBy(),
                l.countedAt(), l.note())).toList();
    }

    private List<Line> linesRaw(StockCount sc) {
        return jdbc.query("SELECT l.id, l.component_id, c.component_name, c.item_code, c.barcode, cat.name AS category, c.unit, "
                        + "c.rack_no, c.shelf_no, c.bin_no, l.expected_qty, l.counted_qty, c.unit_price, l.counted_by, l.counted_at, l.note "
                        + "FROM stock_count_lines l JOIN components c ON c.id = l.component_id "
                        + "LEFT JOIN component_categories cat ON cat.id = c.category_id "
                        + "WHERE l.stock_count_id = ? AND l.company_id = ? ORDER BY c.rack_no IS NULL, c.rack_no, c.shelf_no, c.bin_no, c.component_name",
                (rs, i) -> {
                    int expected = rs.getInt("expected_qty");
                    Integer counted = (Integer) rs.getObject("counted_qty");
                    Integer variance = counted == null ? null : counted - expected;
                    BigDecimal price = rs.getBigDecimal("unit_price");
                    String rack = rs.getString("rack_no");
                    if (rack != null) {
                        Object shelf = rs.getObject("shelf_no");
                        Object bin = rs.getObject("bin_no");
                        rack = rack + (shelf != null ? " · S" + shelf : "") + (bin != null ? "-B" + bin : "");
                    }
                    return new Line(rs.getLong("id"), rs.getLong("component_id"), rs.getString("component_name"),
                            rs.getString("item_code"), rs.getString("barcode"), rs.getString("category"), rs.getString("unit"),
                            rack, expected, counted, variance, price,
                            variance == null || price == null ? null : price.multiply(BigDecimal.valueOf(variance)),
                            rs.getString("counted_by"), DbTime.read(rs, "counted_at"), rs.getString("note"));
                }, sc.getId(), TenantContext.current());
    }

    Summary summary(StockCount sc) {
        List<Line> lines = linesRaw(sc);
        int counted = 0, matched = 0, over = 0, shortCount = 0, netUnits = 0;
        BigDecimal netValue = BigDecimal.ZERO;
        BigDecimal absValue = BigDecimal.ZERO;
        for (Line l : lines) {
            if (l.counted() == null) continue;
            counted++;
            int v = l.variance();
            if (v == 0) matched++;
            else if (v > 0) over++;
            else shortCount++;
            netUnits += v;
            if (l.varianceValue() != null) {
                netValue = netValue.add(l.varianceValue());
                absValue = absValue.add(l.varianceValue().abs());
            }
        }
        boolean hide = Boolean.TRUE.equals(sc.getBlind()) && OPEN.equals(sc.getStatus());
        Totals t = new Totals(lines.size(), counted, hide ? 0 : matched, hide ? 0 : over, hide ? 0 : shortCount,
                hide ? 0 : netUnits, hide ? BigDecimal.ZERO : money(netValue), hide ? BigDecimal.ZERO : money(absValue),
                hide || counted == 0 ? 0 : round(100.0 * matched / counted),
                lines.isEmpty() ? 0 : round(100.0 * counted / lines.size()));
        String whName = null;
        if (sc.getWarehouseId() != null) {
            try {
                whName = warehouses.get(sc.getWarehouseId()).getName();
            } catch (RuntimeException e) {
                whName = null;
            }
        }
        return new Summary(sc.getId(), sc.getCountNumber(), sc.getName(), sc.getStatus(), sc.getWarehouseId(), whName,
                sc.getScope(), Boolean.TRUE.equals(sc.getBlind()), sc.getCreatedBy(), sc.getCreatedAt(), sc.getPostedBy(),
                sc.getPostedAt(), t);
    }

    private StockCount find(Long id) {
        return counts.findById(id).orElseThrow(() -> new ResourceNotFoundException("Stock count not found"));
    }

    private StockCount requireOpen(Long id) {
        StockCount sc = find(id);
        if (!OPEN.equals(sc.getStatus())) throw new IllegalArgumentException("This count is " + sc.getStatus().toLowerCase() + " and can't be changed");
        return sc;
    }

    private void touch(StockCount sc) {
        sc.setUpdatedAt(LocalDateTime.now());
        counts.save(sc);
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static BigDecimal money(BigDecimal v) {
        return v.setScale(2, RoundingMode.HALF_UP);
    }

    private static double round(double v) {
        return Math.round(v * 10.0) / 10.0;
    }

    private static String currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? "system" : auth.getName();
    }
}
