package com.company.inventory.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Date;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.AnalyticsDtos.Abc;
import com.company.inventory.dto.AnalyticsDtos.AbcClass;
import com.company.inventory.dto.AnalyticsDtos.AbcItem;
import com.company.inventory.dto.AnalyticsDtos.Analytics;
import com.company.inventory.dto.AnalyticsDtos.CategorySlice;
import com.company.inventory.dto.AnalyticsDtos.DeadItem;
import com.company.inventory.dto.AnalyticsDtos.NamedValue;
import com.company.inventory.dto.AnalyticsDtos.Summary;
import com.company.inventory.dto.AnalyticsDtos.TrendPoint;
import com.company.inventory.tenant.TenantContext;

/**
 * Inventory analytics over a period: valuation, movement trend, ABC classes, dead stock, spend.
 *
 * <p>Transfers between locations are not movements in or out of the business, so they are left
 * out everywhere. ABC ranks parts by consumption value (units issued × unit price); when nothing
 * has been issued in the period it falls back to stock value. A = top 80 % of value, B = next 15 %,
 * C = the rest.</p>
 */
@Service
@Transactional(readOnly = true)
public class AnalyticsService {

    private static final String NOT_TRANSFER = "COALESCE(t.reason,'') NOT IN ('TRANSFER_IN','TRANSFER_OUT')";
    private static final String TX_DATE = "COALESCE(t.transaction_date, DATE(t.created_at))";

    private final JdbcTemplate jdbc;

    public AnalyticsService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Analytics analytics(int requestedDays) {
        int days = Math.max(7, Math.min(requestedDays, 730));
        long company = TenantContext.current();
        LocalDate to = LocalDate.now();
        LocalDate from = to.minusDays(days - 1L);
        Date f = Date.valueOf(from);
        Date t = Date.valueOf(to);

        // ---- parts ------------------------------------------------------------------------------
        record Part(long id, String name, String code, String category, int qty, int min, BigDecimal price) {
            BigDecimal value() { return price.multiply(BigDecimal.valueOf(Math.max(qty, 0))); }
        }
        List<Part> parts = jdbc.query("SELECT c.id, c.component_name, c.item_code, COALESCE(cat.name,'Uncategorised'), "
                        + "COALESCE(c.quantity,0), COALESCE(c.minimum_quantity,0), COALESCE(c.unit_price,0) "
                        + "FROM components c LEFT JOIN component_categories cat ON cat.id = c.category_id "
                        + "WHERE c.company_id = ? AND c.status <> 'ARCHIVED'",
                (rs, i) -> new Part(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getInt(5),
                        rs.getInt(6), rs.getBigDecimal(7)), company);

        // ---- movements per part in the period ------------------------------------------------------
        Map<Long, long[]> moves = new HashMap<>(); // [in, out]
        jdbc.query("SELECT t.component_id, t.transaction_type, SUM(t.quantity) FROM inventory_transactions t "
                        + "WHERE t.company_id = ? AND " + NOT_TRANSFER + " AND " + TX_DATE + " BETWEEN ? AND ? "
                        + "GROUP BY t.component_id, t.transaction_type",
                rs -> {
                    long[] m = moves.computeIfAbsent(rs.getLong(1), k -> new long[2]);
                    m["STOCK_IN".equals(rs.getString(2)) ? 0 : 1] += rs.getLong(3);
                }, company, f, t);
        Map<Long, LocalDate> lastOut = new HashMap<>();
        jdbc.query("SELECT t.component_id, MAX(" + TX_DATE + ") FROM inventory_transactions t "
                        + "WHERE t.company_id = ? AND t.transaction_type = 'STOCK_OUT' AND " + NOT_TRANSFER
                        + " GROUP BY t.component_id",
                rs -> {
                    Date d = rs.getDate(2);
                    if (d != null) lastOut.put(rs.getLong(1), d.toLocalDate());
                }, company);

        long units = 0;
        long inUnits = 0;
        long outUnits = 0;
        long low = 0;
        long out = 0;
        BigDecimal stockValue = BigDecimal.ZERO;
        BigDecimal inValue = BigDecimal.ZERO;
        BigDecimal outValue = BigDecimal.ZERO;
        Map<String, CategoryAcc> cats = new LinkedHashMap<>();
        List<AbcItem> raw = new ArrayList<>();
        List<DeadItem> dead = new ArrayList<>();
        BigDecimal deadValue = BigDecimal.ZERO;
        for (Part p : parts) {
            long[] m = moves.getOrDefault(p.id(), new long[2]);
            units += Math.max(p.qty(), 0);
            stockValue = stockValue.add(p.value());
            inUnits += m[0];
            outUnits += m[1];
            inValue = inValue.add(p.price().multiply(BigDecimal.valueOf(m[0])));
            BigDecimal used = p.price().multiply(BigDecimal.valueOf(m[1]));
            outValue = outValue.add(used);
            if (p.qty() <= 0) out++;
            else if (p.min() > 0 && p.qty() <= p.min()) low++;
            cats.computeIfAbsent(p.category(), k -> new CategoryAcc()).add(p.qty(), p.value());
            raw.add(new AbcItem(p.id(), p.name(), p.code(), p.category(), p.qty(), m[1], p.price(), used, p.value(), 0, 0, null));
            if (p.qty() > 0 && m[1] == 0) {
                dead.add(new DeadItem(p.id(), p.name(), p.code(), p.category(), p.qty(), p.value(), lastOut.get(p.id())));
                deadValue = deadValue.add(p.value());
            }
        }

        // ---- ABC --------------------------------------------------------------------------------
        // Consumption ranking needs a handful of used parts to mean anything; otherwise rank by stock held.
        boolean byUsage = raw.stream().filter(a -> a.basis().signum() > 0).count() >= 5;
        List<AbcItem> ranked = raw.stream()
                .map(a -> byUsage ? a : withBasis(a, a.stockValue()))
                .filter(a -> a.basis().signum() > 0)
                .sorted(Comparator.comparing(AbcItem::basis).reversed())
                .toList();
        BigDecimal total = ranked.stream().map(AbcItem::basis).reduce(BigDecimal.ZERO, BigDecimal::add);
        List<AbcItem> abcItems = new ArrayList<>();
        double cum = 0;
        for (AbcItem a : ranked) {
            double share = total.signum() == 0 ? 0 : a.basis().doubleValue() / total.doubleValue();
            double before = cum;
            cum += share;
            String cls = before < 0.80 ? "A" : before < 0.95 ? "B" : "C";
            abcItems.add(new AbcItem(a.componentId(), a.componentName(), a.itemCode(), a.category(), a.onHand(), a.used(),
                    a.unitPrice(), a.basis(), a.stockValue(), round(share * 100), round(Math.min(cum, 1) * 100), cls));
        }
        List<AbcClass> classes = new ArrayList<>();
        for (String c : List.of("A", "B", "C")) {
            List<AbcItem> in = abcItems.stream().filter(a -> a.cls().equals(c)).toList();
            BigDecimal b = in.stream().map(AbcItem::basis).reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal sv = in.stream().map(AbcItem::stockValue).reduce(BigDecimal.ZERO, BigDecimal::add);
            classes.add(new AbcClass(c, in.size(), b, abcItems.isEmpty() ? 0 : round(100.0 * in.size() / abcItems.size()),
                    total.signum() == 0 ? 0 : round(100 * b.doubleValue() / total.doubleValue()), sv));
        }

        List<AbcItem> topConsumed = abcItems.stream().filter(a -> a.used() > 0).limit(10).toList();
        if (!byUsage) {
            topConsumed = raw.stream().filter(a -> a.used() > 0).sorted(Comparator.comparing(AbcItem::basis).reversed()).limit(10).toList();
        }
        dead.sort(Comparator.comparing(DeadItem::value).reversed());

        // ---- trend -------------------------------------------------------------------------------
        boolean weekly = days > 45;
        Map<LocalDate, long[]> buckets = new LinkedHashMap<>();
        Map<LocalDate, BigDecimal[]> bucketValues = new HashMap<>();
        LocalDate start = weekly ? from.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)) : from;
        for (LocalDate d = start; !d.isAfter(to); d = d.plusDays(weekly ? 7 : 1)) {
            buckets.put(d, new long[2]);
            bucketValues.put(d, new BigDecimal[] {BigDecimal.ZERO, BigDecimal.ZERO});
        }
        jdbc.query("SELECT " + TX_DATE + " AS d, t.transaction_type, SUM(t.quantity), "
                        + "SUM(t.quantity * COALESCE(t.unit_cost, c.unit_price, 0)) FROM inventory_transactions t "
                        + "JOIN components c ON c.id = t.component_id "
                        + "WHERE t.company_id = ? AND " + NOT_TRANSFER + " AND " + TX_DATE + " BETWEEN ? AND ? "
                        + "GROUP BY d, t.transaction_type",
                rs -> {
                    LocalDate d = rs.getDate(1).toLocalDate();
                    LocalDate key = weekly ? d.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)) : d;
                    long[] b = buckets.get(key);
                    if (b == null) return;
                    int i = "STOCK_IN".equals(rs.getString(2)) ? 0 : 1;
                    b[i] += rs.getLong(3);
                    BigDecimal v = rs.getBigDecimal(4);
                    BigDecimal[] bv = bucketValues.get(key);
                    bv[i] = bv[i].add(v == null ? BigDecimal.ZERO : v);
                }, company, f, t);
        List<TrendPoint> trend = buckets.entrySet().stream()
                .map(e -> new TrendPoint(e.getKey(), e.getValue()[0], e.getValue()[1],
                        money(bucketValues.get(e.getKey())[0]), money(bucketValues.get(e.getKey())[1])))
                .toList();

        // ---- spend --------------------------------------------------------------------------------
        List<NamedValue> supplierSpend = jdbc.query("SELECT COALESCE(NULLIF(TRIM(p.supplier_name),''),'Unknown'), "
                        + "SUM(COALESCE(p.total_amount,0)), COUNT(*) FROM purchases p "
                        + "WHERE p.company_id = ? AND p.purchase_date BETWEEN ? AND ? GROUP BY 1 ORDER BY 2 DESC LIMIT 8",
                (rs, i) -> new NamedValue(rs.getString(1), money(rs.getBigDecimal(2)), rs.getLong(3)), company, f, t);
        BigDecimal spend = BigDecimal.ZERO;
        long purchases = 0;
        for (Map<String, Object> r : jdbc.queryForList("SELECT SUM(COALESCE(total_amount,0)) s, COUNT(*) n FROM purchases "
                + "WHERE company_id = ? AND purchase_date BETWEEN ? AND ?", company, f, t)) {
            spend = r.get("s") == null ? BigDecimal.ZERO : new BigDecimal(r.get("s").toString());
            purchases = ((Number) r.get("n")).longValue();
        }
        YearMonth firstMonth = YearMonth.from(to).minusMonths(11);
        Map<String, NamedValue> months = new LinkedHashMap<>();
        DateTimeFormatter mf = DateTimeFormatter.ofPattern("MMM yy");
        for (int i = 0; i < 12; i++) {
            YearMonth ym = firstMonth.plusMonths(i);
            months.put(ym.toString(), new NamedValue(ym.format(mf), BigDecimal.ZERO, 0));
        }
        jdbc.query("SELECT DATE_FORMAT(purchase_date,'%Y-%m'), SUM(COALESCE(total_amount,0)), COUNT(*) FROM purchases "
                        + "WHERE company_id = ? AND purchase_date >= ? GROUP BY 1",
                rs -> {
                    NamedValue m = months.get(rs.getString(1));
                    if (m != null) months.put(rs.getString(1), new NamedValue(m.name(), money(rs.getBigDecimal(2)), rs.getLong(3)));
                }, company, Date.valueOf(firstMonth.atDay(1)));

        List<NamedValue> reasons = jdbc.query("SELECT COALESCE(t.reason,'OTHER'), SUM(t.quantity), COUNT(*) "
                        + "FROM inventory_transactions t WHERE t.company_id = ? AND t.transaction_type = 'STOCK_OUT' AND "
                        + NOT_TRANSFER + " AND " + TX_DATE + " BETWEEN ? AND ? GROUP BY 1 ORDER BY 2 DESC",
                (rs, i) -> new NamedValue(rs.getString(1), BigDecimal.valueOf(rs.getLong(2)), rs.getLong(3)), company, f, t);

        // ---- summary ------------------------------------------------------------------------------
        double turnover = stockValue.signum() == 0 ? 0
                : round(outValue.doubleValue() * (365.0 / days) / stockValue.doubleValue());
        Double cover = outValue.signum() == 0 ? null
                : round(stockValue.doubleValue() / (outValue.doubleValue() / days));
        if (cover != null && cover > 3650) cover = null; // more than ten years: not a useful number
        Summary summary = new Summary(parts.size(), units, money(stockValue), inUnits, money(inValue), outUnits,
                money(outValue), money(spend), purchases, turnover, cover, dead.size(), money(deadValue), low, out);

        List<CategorySlice> categories = cats.entrySet().stream()
                .map(e -> new CategorySlice(e.getKey(), e.getValue().parts, e.getValue().units, money(e.getValue().value)))
                .sorted(Comparator.comparing(CategorySlice::value).reversed())
                .toList();

        return new Analytics(days, from, to, weekly ? "WEEK" : "DAY", summary, trend, categories,
                new Abc(byUsage ? "CONSUMPTION" : "STOCK_VALUE", classes, abcItems), topConsumed,
                dead.stream().limit(25).toList(), supplierSpend, new ArrayList<>(months.values()), reasons);
    }

    private static final class CategoryAcc {
        long parts;
        long units;
        BigDecimal value = BigDecimal.ZERO;

        void add(int qty, BigDecimal v) {
            parts++;
            units += Math.max(qty, 0);
            value = value.add(v);
        }
    }

    private static AbcItem withBasis(AbcItem a, BigDecimal basis) {
        return new AbcItem(a.componentId(), a.componentName(), a.itemCode(), a.category(), a.onHand(), a.used(),
                a.unitPrice(), basis, a.stockValue(), 0, 0, null);
    }

    private static BigDecimal money(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v.setScale(2, RoundingMode.HALF_UP);
    }

    private static double round(double v) {
        return Math.round(v * 100.0) / 100.0;
    }
}
