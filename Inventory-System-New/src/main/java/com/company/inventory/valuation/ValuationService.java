package com.company.inventory.valuation;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

/**
 * Stock valuation (F19): what the stock is worth under FIFO, weighted average and latest
 * price, the cost of goods issued, how old the stock is, and how its value moved.
 *
 * <p>Works from the stock ledger. Every movement carries the unit cost at the time it moved;
 * receipts open a cost layer, issues use up layers oldest-first (FIFO) and move the running
 * average. Stock that is on the shelf but older than the ledger becomes an opening layer at
 * the item's current price, so today's quantities always match the shelf. Transfers between
 * locations don't change the value and are skipped.</p>
 */
@Service
public class ValuationService {

    public static final Set<String> METHODS = Set.of("FIFO", "AVERAGE", "LATEST");
    private static final Set<String> SKIP = Set.of("TRANSFER_IN", "TRANSFER_OUT");
    private static final int[] AGE_EDGES = {30, 90, 180, 365};
    private static final String[] AGE_LABELS = {"0–30 days", "31–90 days", "91–180 days", "181–365 days", "Over a year"};

    private final JdbcTemplate jdbc;

    public ValuationService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private record Move(long componentId, boolean in, int qty, BigDecimal cost, LocalDateTime at, String reason) {}

    private static final class Layer {
        int qty;
        final BigDecimal cost;
        final LocalDateTime at;
        Layer(int qty, BigDecimal cost, LocalDateTime at) { this.qty = qty; this.cost = cost; this.at = at; }
    }

    /** Running state of one item. */
    static final class Book {
        final Deque<Layer> layers = new ArrayDeque<>();
        int qty;
        BigDecimal avg = BigDecimal.ZERO;   // weighted average unit cost
        BigDecimal avgValue = BigDecimal.ZERO;
        BigDecimal lastCost;

        void in(int q, BigDecimal cost, LocalDateTime at) {
            layers.addLast(new Layer(q, cost, at));
            avgValue = avgValue.add(cost.multiply(BigDecimal.valueOf(q)));
            qty += q;
            avg = qty > 0 ? avgValue.divide(BigDecimal.valueOf(qty), 6, RoundingMode.HALF_UP) : cost;
            lastCost = cost;
        }

        /** Returns {fifoCost, avgCost} of what went out. */
        BigDecimal[] out(int q) {
            BigDecimal fifo = BigDecimal.ZERO;
            int left = q;
            while (left > 0 && !layers.isEmpty()) {
                Layer l = layers.peekFirst();
                int take = Math.min(left, l.qty);
                fifo = fifo.add(l.cost.multiply(BigDecimal.valueOf(take)));
                l.qty -= take;
                left -= take;
                if (l.qty == 0) layers.pollFirst();
            }
            int taken = Math.min(q, Math.max(qty, 0));
            BigDecimal avgCost = avg.multiply(BigDecimal.valueOf(taken));
            qty -= q;
            if (qty <= 0) { qty = Math.max(qty, 0); avgValue = BigDecimal.ZERO; }
            else avgValue = avgValue.subtract(avgCost).max(BigDecimal.ZERO);
            return new BigDecimal[] {fifo, avgCost};
        }

        BigDecimal fifoValue() {
            BigDecimal v = BigDecimal.ZERO;
            for (Layer l : layers) v = v.add(l.cost.multiply(BigDecimal.valueOf(l.qty)));
            return v;
        }
    }

    private record Item(long id, String code, String name, String category, String unit, int qty, BigDecimal price) {}

    /** Whole-company valuation. {@code days} is the period for cost of goods issued. */
    public Map<String, Object> overview(String method, int days) {
        long co = company();
        String m = method == null || !METHODS.contains(method.toUpperCase()) ? "FIFO" : method.toUpperCase();
        Map<Long, Item> items = items(co, null);
        List<Move> moves = moves(co, null);
        Map<Long, Integer> opening = openingGaps(items, moves);

        LocalDateTime now = LocalDateTime.now();
        LocalDateTime periodStart = now.minusDays(days);
        YearMonth first = YearMonth.now().minusMonths(11);
        Map<Long, Book> books = new HashMap<>();
        LocalDateTime start = moves.isEmpty() ? now : moves.get(0).at();
        for (Map.Entry<Long, Integer> e : opening.entrySet()) {
            Item it = items.get(e.getKey());
            books.computeIfAbsent(e.getKey(), k -> new Book()).in(e.getValue(), price(it), start.minusSeconds(1));
        }

        BigDecimal cogsFifo = BigDecimal.ZERO, cogsAvg = BigDecimal.ZERO, receivedValue = BigDecimal.ZERO;
        int issued = 0;
        List<Map<String, Object>> trend = new ArrayList<>();
        YearMonth cursor = first;
        int i = 0;
        while (!cursor.isAfter(YearMonth.now())) {
            LocalDateTime end = cursor.plusMonths(1).atDay(1).atStartOfDay();
            for (; i < moves.size() && moves.get(i).at().isBefore(end); i++) {
                Move mv = moves.get(i);
                Book b = books.computeIfAbsent(mv.componentId(), k -> new Book());
                BigDecimal cost = mv.cost() != null ? mv.cost() : price(items.get(mv.componentId()));
                if (mv.in()) {
                    b.in(mv.qty(), cost, mv.at());
                    if (!mv.at().isBefore(periodStart)) receivedValue = receivedValue.add(cost.multiply(BigDecimal.valueOf(mv.qty())));
                } else {
                    BigDecimal[] c = b.out(mv.qty());
                    if (!mv.at().isBefore(periodStart)) {
                        cogsFifo = cogsFifo.add(c[0]);
                        cogsAvg = cogsAvg.add(c[1]);
                        issued += mv.qty();
                    }
                }
            }
            BigDecimal f = BigDecimal.ZERO, a = BigDecimal.ZERO;
            for (Book b : books.values()) { f = f.add(b.fifoValue()); a = a.add(b.avgValue); }
            Map<String, Object> t = new LinkedHashMap<>();
            t.put("month", cursor.toString());
            t.put("fifo", money(f));
            t.put("average", money(a));
            trend.add(t);
            cursor = cursor.plusMonths(1);
        }

        // ---- per item ----
        List<Map<String, Object>> rows = new ArrayList<>();
        BigDecimal tFifo = BigDecimal.ZERO, tAvg = BigDecimal.ZERO, tLatest = BigDecimal.ZERO;
        int units = 0;
        BigDecimal[] aging = new BigDecimal[AGE_LABELS.length];
        int[] agingUnits = new int[AGE_LABELS.length];
        for (int k = 0; k < aging.length; k++) aging[k] = BigDecimal.ZERO;
        Map<String, BigDecimal> byCategory = new LinkedHashMap<>();
        for (Item it : items.values()) {
            Book b = books.getOrDefault(it.id(), new Book());
            reconcile(b, it);
            BigDecimal fifo = b.fifoValue();
            BigDecimal avg = b.qty > 0 ? b.avgValue : BigDecimal.ZERO;
            BigDecimal latest = price(it).multiply(BigDecimal.valueOf(it.qty()));
            if (it.qty() <= 0 && fifo.signum() == 0) continue;
            tFifo = tFifo.add(fifo); tAvg = tAvg.add(avg); tLatest = tLatest.add(latest);
            units += it.qty();
            LocalDateTime oldest = null;
            for (Layer l : b.layers) {
                long age = ChronoUnit.DAYS.between(l.at.toLocalDate(), LocalDate.now());
                int bucket = bucket(age);
                aging[bucket] = aging[bucket].add(l.cost.multiply(BigDecimal.valueOf(l.qty)));
                agingUnits[bucket] += l.qty;
                if (oldest == null || l.at.isBefore(oldest)) oldest = l.at;
            }
            BigDecimal chosen = "FIFO".equals(m) ? fifo : "AVERAGE".equals(m) ? avg : latest;
            byCategory.merge(it.category() == null ? "Uncategorised" : it.category(), chosen, BigDecimal::add);
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("id", it.id());
            r.put("itemCode", it.code());
            r.put("name", it.name());
            r.put("category", it.category());
            r.put("unit", it.unit());
            r.put("quantity", it.qty());
            r.put("fifo", money(fifo));
            r.put("average", money(avg));
            r.put("latest", money(latest));
            r.put("value", money(chosen));
            r.put("avgCost", money(b.qty > 0 ? b.avg : price(it)));
            r.put("lastCost", money(b.lastCost != null ? b.lastCost : price(it)));
            r.put("price", money(price(it)));
            r.put("layers", b.layers.size());
            r.put("oldestDays", oldest == null ? null : ChronoUnit.DAYS.between(oldest.toLocalDate(), LocalDate.now()));
            rows.add(r);
        }
        rows.sort(Comparator.comparing((Map<String, Object> r) -> (BigDecimal) r.get("value")).reversed());

        // the current month's trend point equals today's reconciled totals
        if (!trend.isEmpty()) {
            Map<String, Object> last = trend.get(trend.size() - 1);
            last.put("fifo", money(tFifo));
            last.put("average", money(tAvg));
        }
        List<Map<String, Object>> ages = new ArrayList<>();
        for (int k = 0; k < AGE_LABELS.length; k++) {
            Map<String, Object> a = new LinkedHashMap<>();
            a.put("label", AGE_LABELS[k]);
            a.put("value", money(aging[k]));
            a.put("units", agingUnits[k]);
            ages.add(a);
        }
        List<Map<String, Object>> cats = new ArrayList<>();
        byCategory.entrySet().stream().sorted(Map.Entry.<String, BigDecimal>comparingByValue().reversed()).forEach(e -> {
            Map<String, Object> c = new LinkedHashMap<>();
            c.put("name", e.getKey());
            c.put("value", money(e.getValue()));
            cats.add(c);
        });

        Map<String, Object> totals = new LinkedHashMap<>();
        totals.put("FIFO", money(tFifo));
        totals.put("AVERAGE", money(tAvg));
        totals.put("LATEST", money(tLatest));
        totals.put("units", units);
        totals.put("items", rows.size());
        Map<String, Object> period = new LinkedHashMap<>();
        period.put("days", days);
        period.put("cogsFifo", money(cogsFifo));
        period.put("cogsAverage", money(cogsAvg));
        period.put("unitsIssued", issued);
        period.put("receivedValue", money(receivedValue));
        BigDecimal avgStock = "AVERAGE".equals(m) ? tAvg : tFifo;
        BigDecimal cogs = "AVERAGE".equals(m) ? cogsAvg : cogsFifo;
        // turnover: issues at cost over the period ÷ stock value now, annualised
        period.put("turnover", avgStock.signum() == 0 ? 0
                : cogs.multiply(BigDecimal.valueOf(365.0 / Math.max(days, 1))).divide(avgStock, 2, RoundingMode.HALF_UP));
        period.put("daysOfStock", cogs.signum() == 0 ? null
                : avgStock.multiply(BigDecimal.valueOf(days)).divide(cogs, 0, RoundingMode.HALF_UP));

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("method", m);
        out.put("totals", totals);
        out.put("period", period);
        out.put("trend", trend);
        out.put("aging", ages);
        out.put("categories", cats);
        out.put("items", rows);
        out.put("openingItems", opening.size());
        return out;
    }

    /** One item: its FIFO cost layers and every movement with the running average. */
    public Map<String, Object> item(long componentId) {
        long co = company();
        Map<Long, Item> items = items(co, componentId);
        Item it = items.get(componentId);
        if (it == null) throw new ResourceNotFoundException("Item not found");
        List<Move> moves = moves(co, componentId);
        Map<Long, Integer> opening = openingGaps(items, moves);
        Book b = new Book();
        List<Map<String, Object>> history = new ArrayList<>();
        LocalDateTime start = moves.isEmpty() ? LocalDateTime.now() : moves.get(0).at();
        if (opening.containsKey(componentId)) {
            int q = opening.get(componentId);
            b.in(q, price(it), start.minusSeconds(1));
            history.add(step("Opening stock (before the ledger)", q, price(it), null, b, start.minusSeconds(1)));
        }
        for (Move mv : moves) {
            BigDecimal cost = mv.cost() != null ? mv.cost() : price(it);
            if (mv.in()) {
                b.in(mv.qty(), cost, mv.at());
                history.add(step(mv.reason(), mv.qty(), cost, null, b, mv.at()));
            } else {
                BigDecimal[] c = b.out(mv.qty());
                history.add(step(mv.reason(), -mv.qty(), null, c, b, mv.at()));
            }
        }
        reconcile(b, it);
        List<Map<String, Object>> layers = new ArrayList<>();
        for (Layer l : b.layers) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("quantity", l.qty);
            m.put("cost", money(l.cost));
            m.put("value", money(l.cost.multiply(BigDecimal.valueOf(l.qty))));
            m.put("at", l.at);
            m.put("ageDays", ChronoUnit.DAYS.between(l.at.toLocalDate(), LocalDate.now()));
            layers.add(m);
        }
        java.util.Collections.reverse(history);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", it.id());
        out.put("name", it.name());
        out.put("itemCode", it.code());
        out.put("unit", it.unit());
        out.put("quantity", it.qty());
        out.put("fifo", money(b.fifoValue()));
        out.put("average", money(b.qty > 0 ? b.avgValue : BigDecimal.ZERO));
        out.put("latest", money(price(it).multiply(BigDecimal.valueOf(it.qty()))));
        out.put("avgCost", money(b.qty > 0 ? b.avg : price(it)));
        out.put("layers", layers);
        out.put("history", history.size() > 60 ? history.subList(0, 60) : history);
        return out;
    }

    // ---- helpers -------------------------------------------------------------------------------

    private Map<String, Object> step(String what, int qty, BigDecimal cost, BigDecimal[] outCost, Book b, LocalDateTime at) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("at", at);
        m.put("reason", what);
        m.put("quantity", qty);
        m.put("unitCost", cost == null ? null : money(cost));
        m.put("fifoCost", outCost == null ? null : money(outCost[0]));
        m.put("avgCostOut", outCost == null ? null : money(outCost[1]));
        m.put("balance", b.qty);
        m.put("avgAfter", money(b.avg));
        m.put("fifoValue", money(b.fifoValue()));
        return m;
    }

    /** Makes the book's quantity equal to the shelf (oldest layers trimmed, or a top-up at the current price). */
    private static void reconcile(Book b, Item it) {
        int layerQty = b.layers.stream().mapToInt(l -> l.qty).sum();
        int diff = it.qty() - layerQty;
        if (diff > 0) {
            b.layers.addFirst(new Layer(diff, price(it), LocalDateTime.now()));
        } else if (diff < 0) {
            int cut = -diff;
            while (cut > 0 && !b.layers.isEmpty()) {
                Layer l = b.layers.peekFirst();
                int t = Math.min(cut, l.qty);
                l.qty -= t;
                cut -= t;
                if (l.qty == 0) b.layers.pollFirst();
            }
        }
        if (b.qty != it.qty()) {
            b.qty = Math.max(it.qty(), 0);
            if (b.avg.signum() == 0) b.avg = price(it);
            b.avgValue = b.avg.multiply(BigDecimal.valueOf(b.qty));
        }
    }

    /** Units on the shelf that the ledger doesn't explain (stock from before the ledger). */
    private static Map<Long, Integer> openingGaps(Map<Long, Item> items, List<Move> moves) {
        Map<Long, Integer> net = new HashMap<>();
        for (Move m : moves) net.merge(m.componentId(), m.in() ? m.qty() : -m.qty(), Integer::sum);
        Map<Long, Integer> out = new HashMap<>();
        for (Item it : items.values()) {
            int gap = it.qty() - net.getOrDefault(it.id(), 0);
            if (gap > 0) out.put(it.id(), gap);
        }
        return out;
    }

    private Map<Long, Item> items(long co, Long only) {
        Map<Long, Item> out = new LinkedHashMap<>();
        String sql = "SELECT c.id, c.item_code, c.component_name, c.unit, c.quantity, c.unit_price, cat.name AS category "
                + "FROM components c LEFT JOIN component_categories cat ON cat.id = c.category_id "
                + "WHERE c.company_id = ? AND c.status <> 'ARCHIVED'" + (only != null ? " AND c.id = ?" : "");
        Object[] args = only != null ? new Object[] {co, only} : new Object[] {co};
        jdbc.query(sql, rs -> {
            out.put(rs.getLong("id"), new Item(rs.getLong("id"), rs.getString("item_code"), rs.getString("component_name"),
                    rs.getString("category"), rs.getString("unit"), rs.getInt("quantity"), rs.getBigDecimal("unit_price")));
        }, args);
        return out;
    }

    private List<Move> moves(long co, Long only) {
        List<Move> out = new ArrayList<>();
        String sql = "SELECT t.component_id, t.transaction_type, t.quantity, t.unit_cost, t.created_at, t.reason "
                + "FROM inventory_transactions t JOIN components c ON c.id = t.component_id "
                + "WHERE t.company_id = ? AND c.status <> 'ARCHIVED'" + (only != null ? " AND t.component_id = ?" : "")
                + " ORDER BY t.created_at, t.id";
        Object[] args = only != null ? new Object[] {co, only} : new Object[] {co};
        jdbc.query(sql, rs -> {
            String reason = rs.getString("reason");
            if (reason != null && SKIP.contains(reason)) return;
            int q = rs.getInt("quantity");
            if (q <= 0) return;
            LocalDateTime at = DbTime.read(rs, "created_at");
            out.add(new Move(rs.getLong("component_id"), "STOCK_IN".equals(rs.getString("transaction_type")), q,
                    rs.getBigDecimal("unit_cost"), at == null ? LocalDateTime.now() : at, reason));
        }, args);
        return out;
    }

    private static BigDecimal price(Item it) {
        return it == null || it.price() == null ? BigDecimal.ZERO : it.price();
    }

    private static int bucket(long age) {
        for (int k = 0; k < AGE_EDGES.length; k++) if (age <= AGE_EDGES[k]) return k;
        return AGE_EDGES.length;
    }

    private static BigDecimal money(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v.setScale(2, RoundingMode.HALF_UP);
    }

    private static long company() {
        long co = TenantContext.current();
        if (co == TenantContext.NO_COMPANY) throw new IllegalStateException("No company");
        return co;
    }
}
