package com.company.inventory.service;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.WarehouseDtos.Location;
import com.company.inventory.dto.WarehouseDtos.LocationRequest;
import com.company.inventory.dto.WarehouseDtos.LocationStock;
import com.company.inventory.dto.WarehouseDtos.PartLocation;
import com.company.inventory.dto.WarehouseDtos.TransferLine;
import com.company.inventory.dto.WarehouseDtos.TransferRequest;
import com.company.inventory.dto.WarehouseDtos.TransferResult;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.InventoryTransaction;
import com.company.inventory.entity.StockReason;
import com.company.inventory.entity.TransactionType;
import com.company.inventory.entity.Warehouse;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.InventoryTransactionRepository;
import com.company.inventory.repository.WarehouseRepository;
import com.company.inventory.tenant.TenantContext;

/**
 * Locations and the stock at each (F11).
 *
 * <p>A part's total lives in {@code components.quantity}. {@code stock_levels} holds the
 * quantity at every location except the default one, whose stock is the total minus the
 * rest. Code that moves stock at a specific location changes the total AND calls
 * {@link #shift}; code that does not know about locations only changes the total, which
 * lands in the default location automatically.</p>
 */
@Service
@Transactional(readOnly = true)
public class WarehouseService {

    private final JdbcTemplate jdbc;
    private final WarehouseRepository repository;
    private final WarehouseDirectory directory;

    /** Plan limits (F7); null only in unit tests that build this class by hand. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.company.inventory.billing.BillingService billing;
    private final ComponentRepository componentRepository;
    private final InventoryTransactionRepository transactionRepository;

    public WarehouseService(JdbcTemplate jdbc, WarehouseRepository repository, WarehouseDirectory directory,
                            ComponentRepository componentRepository,
                            InventoryTransactionRepository transactionRepository) {
        this.jdbc = jdbc;
        this.repository = repository;
        this.directory = directory;
        this.componentRepository = componentRepository;
        this.transactionRepository = transactionRepository;
    }

    // ---- locations ------------------------------------------------------------------------------

    public List<Location> list() {
        long company = TenantContext.current();
        long defaultId = directory.defaultId(company);
        Map<Long, long[]> stats = new HashMap<>();
        Map<Long, BigDecimal> values = new HashMap<>();
        // Explicit locations.
        jdbc.query("SELECT s.warehouse_id, SUM(CASE WHEN s.quantity > 0 THEN 1 ELSE 0 END) AS items, "
                        + "SUM(s.quantity) AS units, SUM(s.quantity * COALESCE(c.unit_price, 0)) AS val "
                        + "FROM stock_levels s JOIN components c ON c.id = s.component_id "
                        + "WHERE s.company_id = ? AND c.status <> 'ARCHIVED' GROUP BY s.warehouse_id",
                rs -> {
                    stats.put(rs.getLong(1), new long[] {rs.getLong(2), rs.getLong(3)});
                    values.put(rs.getLong(1), rs.getBigDecimal(4));
                }, company);
        // The default location: total minus everything placed elsewhere.
        jdbc.query("SELECT SUM(CASE WHEN q > 0 THEN 1 ELSE 0 END), COALESCE(SUM(q), 0), COALESCE(SUM(q * p), 0) FROM ("
                        + "SELECT COALESCE(c.quantity, 0) - COALESCE(s.q, 0) AS q, COALESCE(c.unit_price, 0) AS p "
                        + "FROM components c LEFT JOIN (SELECT component_id, SUM(quantity) AS q FROM stock_levels "
                        + "WHERE company_id = ? GROUP BY component_id) s ON s.component_id = c.id "
                        + "WHERE c.company_id = ? AND c.status <> 'ARCHIVED') x",
                rs -> {
                    stats.put(defaultId, new long[] {rs.getLong(1), rs.getLong(2)});
                    values.put(defaultId, rs.getBigDecimal(3));
                }, company, company);
        List<Long> withHistory = jdbc.queryForList("SELECT DISTINCT warehouse_id FROM inventory_transactions "
                + "WHERE company_id = ? AND warehouse_id IS NOT NULL", Long.class, company);

        List<Location> out = new ArrayList<>();
        for (Warehouse w : repository.findAllByOrderByIsDefaultDescNameAsc()) {
            long[] s = stats.getOrDefault(w.getId(), new long[] {0, 0});
            out.add(new Location(w.getId(), w.getName(), w.getCode(), w.getAddress(), w.isDefaultLocation(),
                    w.isActiveLocation(), (int) s[0], s[1], values.getOrDefault(w.getId(), BigDecimal.ZERO),
                    withHistory.contains(w.getId())));
        }
        return out;
    }

    @Transactional
    public Warehouse create(LocationRequest req) {
        if (billing != null) billing.requireRoom(com.company.inventory.billing.Metric.LOCATIONS, 1);
        directory.defaultId(TenantContext.current()); // make sure the main store exists first
        String code = normaliseCode(req.code());
        if (repository.existsByCodeIgnoreCase(code)) {
            throw new IllegalArgumentException("Another location already uses the code " + code);
        }
        return repository.save(Warehouse.builder().name(req.name().trim()).code(code)
                .address(blankToNull(req.address())).isDefault(false).active(true).build());
    }

    @Transactional
    public Warehouse update(Long id, LocationRequest req) {
        Warehouse w = get(id);
        String code = normaliseCode(req.code());
        if (repository.existsByCodeIgnoreCaseAndIdNot(code, id)) {
            throw new IllegalArgumentException("Another location already uses the code " + code);
        }
        w.setName(req.name().trim());
        w.setCode(code);
        w.setAddress(blankToNull(req.address()));
        if (req.active() != null && req.active() != w.isActiveLocation()) {
            if (!req.active()) {
                if (w.isDefaultLocation()) {
                    throw new IllegalArgumentException("The default location cannot be switched off. Make another location the default first.");
                }
                int held = heldAt(w.getId());
                if (held != 0) {
                    throw new IllegalArgumentException(w.getName() + " still holds " + held + " units. Transfer them out first.");
                }
            }
            w.setActive(req.active());
        }
        return repository.save(w);
    }

    /** Deletes an unused location; one with history is switched off instead so the ledger keeps its name. */
    @Transactional
    public String delete(Long id) {
        Warehouse w = get(id);
        if (w.isDefaultLocation()) {
            throw new IllegalArgumentException("The default location cannot be removed. Make another location the default first.");
        }
        int held = heldAt(id);
        if (held != 0) {
            throw new IllegalArgumentException(w.getName() + " still holds " + held + " units. Transfer them out first.");
        }
        Long used = jdbc.queryForObject("SELECT COUNT(*) FROM inventory_transactions WHERE company_id = ? AND warehouse_id = ?",
                Long.class, TenantContext.current(), id);
        if (used != null && used > 0) {
            w.setActive(false);
            repository.save(w);
            return w.getName() + " has stock history, so it was switched off instead of deleted";
        }
        repository.delete(w);
        return w.getName() + " deleted";
    }

    /**
     * Makes another location the default. The old default's stock is written out explicitly and
     * the new default's explicit rows are dropped (its stock becomes "total minus the rest").
     */
    @Transactional
    public void makeDefault(Long id) {
        long company = TenantContext.current();
        Warehouse target = get(id);
        if (!target.isActiveLocation()) {
            throw new IllegalArgumentException("Switch " + target.getName() + " on before making it the default");
        }
        long oldId = directory.defaultId(company);
        if (oldId == id) return;
        Timestamp now = Timestamp.valueOf(LocalDateTime.now());
        jdbc.update("INSERT INTO stock_levels (company_id, warehouse_id, component_id, quantity, updated_at) "
                + "SELECT c.company_id, ?, c.id, COALESCE(c.quantity, 0) - COALESCE(s.q, 0), ? FROM components c "
                + "LEFT JOIN (SELECT component_id, SUM(quantity) AS q FROM stock_levels WHERE company_id = ? "
                + "GROUP BY component_id) s ON s.component_id = c.id "
                + "WHERE c.company_id = ? AND COALESCE(c.quantity, 0) - COALESCE(s.q, 0) <> 0",
                oldId, now, company, company);
        jdbc.update("DELETE FROM stock_levels WHERE company_id = ? AND warehouse_id = ?", company, id);
        jdbc.update("UPDATE warehouses SET is_default = CASE WHEN id = ? THEN b'1' ELSE b'0' END, updated_at = ? "
                + "WHERE company_id = ?", id, now, company);
        directory.forget(company);
    }

    // ---- stock ------------------------------------------------------------------------------------

    /** Parts held at one location (non-zero only). */
    public List<LocationStock> stock(Long warehouseId, String q) {
        Warehouse w = get(warehouseId);
        long company = TenantContext.current();
        List<Object> args = new ArrayList<>();
        String qtyExpr;
        String join;
        if (w.isDefaultLocation()) {
            qtyExpr = "COALESCE(c.quantity, 0) - COALESCE(s.q, 0)";
            join = "LEFT JOIN (SELECT component_id, SUM(quantity) AS q FROM stock_levels WHERE company_id = ? "
                    + "GROUP BY component_id) s ON s.component_id = c.id";
            args.add(company);
        } else {
            qtyExpr = "COALESCE(s.quantity, 0)";
            join = "JOIN stock_levels s ON s.component_id = c.id AND s.warehouse_id = ?";
            args.add(warehouseId);
        }
        String sql = "SELECT c.id, c.component_name, c.item_code, c.unit, c.unit_price, c.quantity, c.rack_no, c.location, "
                + qtyExpr + " AS here FROM components c " + join + " WHERE c.company_id = ? AND c.status <> 'ARCHIVED' AND "
                + qtyExpr + " <> 0";
        args.add(company);
        if (q != null && !q.isBlank()) {
            String like = "%" + q.trim().replace("%", "\\%").replace("_", "\\_") + "%";
            sql += " AND (c.component_name LIKE ? OR c.item_code LIKE ?)";
            args.add(like);
            args.add(like);
        }
        sql += " ORDER BY c.component_name";
        boolean main = w.isDefaultLocation();
        return jdbc.query(sql, (rs, i) -> {
            int here = rs.getInt("here");
            BigDecimal price = rs.getBigDecimal("unit_price");
            return new LocationStock(rs.getLong("id"), rs.getString("component_name"), rs.getString("item_code"),
                    rs.getString("unit"), here, rs.getInt("quantity"), price,
                    price == null ? null : price.multiply(BigDecimal.valueOf(here)),
                    main ? rs.getString("rack_no") : null, main ? rs.getString("location") : null);
        }, args.toArray());
    }

    /** Quantity of one part at every location (active ones, plus any inactive one still holding it). */
    public List<PartLocation> partLocations(Long componentId) {
        ComponentItem c = componentRepository.findById(componentId)
                .orElseThrow(() -> new ResourceNotFoundException("Component not found with id: " + componentId));
        Map<Long, Integer> explicit = new HashMap<>();
        jdbc.query("SELECT warehouse_id, quantity FROM stock_levels WHERE company_id = ? AND component_id = ?",
                rs -> {
                    explicit.put(rs.getLong(1), rs.getInt(2));
                }, TenantContext.current(), componentId);
        int elsewhere = explicit.values().stream().mapToInt(Integer::intValue).sum();
        int total = c.getQuantity() == null ? 0 : c.getQuantity();
        List<PartLocation> out = new ArrayList<>();
        for (Warehouse w : repository.findAllByOrderByIsDefaultDescNameAsc()) {
            int qty = w.isDefaultLocation() ? total - elsewhere : explicit.getOrDefault(w.getId(), 0);
            if (!w.isActiveLocation() && qty == 0) continue;
            out.add(new PartLocation(w.getId(), w.getName(), w.getCode(), w.isDefaultLocation(), w.isActiveLocation(), qty));
        }
        return out;
    }

    /** Stock of one part at one location. */
    public int available(Warehouse w, ComponentItem c) {
        long company = TenantContext.current();
        if (w.isDefaultLocation()) {
            Integer elsewhere = jdbc.queryForObject("SELECT COALESCE(SUM(quantity), 0) FROM stock_levels "
                    + "WHERE company_id = ? AND component_id = ?", Integer.class, company, c.getId());
            return (c.getQuantity() == null ? 0 : c.getQuantity()) - (elsewhere == null ? 0 : elsewhere);
        }
        List<Integer> q = jdbc.queryForList("SELECT quantity FROM stock_levels WHERE company_id = ? AND warehouse_id = ? "
                + "AND component_id = ?", Integer.class, company, w.getId(), c.getId());
        return q.isEmpty() ? 0 : q.get(0);
    }

    /**
     * Records that {@code delta} units arrived at (positive) or left (negative) a location. The
     * caller changes the part's total itself. Nothing to store for the default location.
     */
    @Transactional
    public void shift(Warehouse w, ComponentItem c, int delta) {
        if (delta == 0 || w.isDefaultLocation()) return;
        jdbc.update("INSERT INTO stock_levels (company_id, warehouse_id, component_id, quantity, updated_at) "
                        + "VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity), "
                        + "updated_at = VALUES(updated_at)",
                TenantContext.current(), w.getId(), c.getId(), delta, Timestamp.valueOf(LocalDateTime.now()));
    }

    /**
     * The location a stock movement happens at: the given one (must be switched on), or the
     * default location when none is given.
     */
    public Warehouse resolve(Long warehouseId) {
        Long id = warehouseId != null ? warehouseId : directory.defaultId(TenantContext.current());
        Warehouse w = get(id);
        if (!w.isActiveLocation()) {
            throw new IllegalArgumentException(w.getName() + " is switched off");
        }
        return w;
    }

    // ---- transfers --------------------------------------------------------------------------------

    @Transactional
    public TransferResult transfer(TransferRequest req) {
        if (req.fromWarehouseId().equals(req.toWarehouseId())) {
            throw new IllegalArgumentException("Choose two different locations");
        }
        Warehouse from = resolve(req.fromWarehouseId());
        Warehouse to = resolve(req.toWarehouseId());
        String note = req.note() == null ? "" : req.note().trim();
        String user = currentUser();
        Map<Long, Integer> merged = new HashMap<>();
        for (TransferLine l : req.lines()) merged.merge(l.componentId(), l.quantity(), Integer::sum);

        int units = 0;
        for (Map.Entry<Long, Integer> line : merged.entrySet()) {
            ComponentItem c = componentRepository.findById(line.getKey())
                    .orElseThrow(() -> new ResourceNotFoundException("Component not found with id: " + line.getKey()));
            int qty = line.getValue();
            int have = available(from, c);
            if (have < qty) {
                throw new IllegalArgumentException("Only " + Math.max(have, 0) + " of " + c.getComponentName()
                        + " at " + from.getName() + "; cannot move " + qty);
            }
            shift(from, c, -qty);
            shift(to, c, qty);
            String remarks = "Transfer " + from.getName() + " → " + to.getName() + (note.isEmpty() ? "" : " · " + note);
            transactionRepository.save(InventoryTransaction.builder().component(c)
                    .transactionType(TransactionType.STOCK_OUT).quantity(qty)
                    .reason(StockReason.TRANSFER_OUT.name()).referenceType("TRANSFER").referenceId(to.getId())
                    .warehouseId(from.getId()).remarks(remarks).createdBy(user).build());
            transactionRepository.save(InventoryTransaction.builder().component(c)
                    .transactionType(TransactionType.STOCK_IN).quantity(qty)
                    .reason(StockReason.TRANSFER_IN.name()).referenceType("TRANSFER").referenceId(from.getId())
                    .warehouseId(to.getId()).remarks(remarks).createdBy(user).build());
            units += qty;
        }
        return new TransferResult(from.getName(), to.getName(), merged.size(), units);
    }

    // ---- helpers ------------------------------------------------------------------------------------

    public Warehouse get(Long id) {
        return repository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Location not found"));
    }

    private int heldAt(Long warehouseId) {
        Integer held = jdbc.queryForObject("SELECT COALESCE(SUM(quantity), 0) FROM stock_levels "
                + "WHERE company_id = ? AND warehouse_id = ?", Integer.class, TenantContext.current(), warehouseId);
        return held == null ? 0 : held;
    }

    private static String normaliseCode(String code) {
        String c = code == null ? "" : code.trim().toUpperCase(Locale.ROOT).replaceAll("\\s+", "-");
        if (c.isEmpty()) throw new IllegalArgumentException("Give the location a short code");
        return c;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static String currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? "system" : auth.getName();
    }
}
