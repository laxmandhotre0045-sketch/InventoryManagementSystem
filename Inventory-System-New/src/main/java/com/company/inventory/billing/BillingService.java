package com.company.inventory.billing;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.entity.Company;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.modules.AppModule;
import com.company.inventory.repository.CompanyRepository;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

/**
 * Plans, limits, usage and invoices for the current company (F7).
 *
 * <p>Payments run in <b>test mode</b>: checkout records a paid invoice and switches the plan
 * without charging anything. A real gateway (Razorpay / Stripe) replaces {@link #checkout} only;
 * limits, trials and invoices stay as they are.
 *
 * <p>Plan state is settled lazily whenever it is read: an expired trial, or a cancelled plan
 * whose paid period has ended, falls back to Free; an unpaid renewal gets seven days' grace.
 */
@Service
public class BillingService {

    public static final boolean TEST_MODE = true;
    private static final Duration GRACE = Duration.ofDays(7);

    private final CompanyRepository companies;
    private final JdbcTemplate jdbc;

    public BillingService(CompanyRepository companies, JdbcTemplate jdbc) {
        this.companies = companies;
        this.jdbc = jdbc;
    }

    // ---- plan state ----------------------------------------------------------------------------

    @Transactional
    public Company company() {
        Company c = companies.findById(TenantContext.current())
                .orElseThrow(() -> new ResourceNotFoundException("Company not found"));
        settle(c);
        return c;
    }

    @Transactional
    public Plan currentPlan() {
        return Plan.of(company().getPlan());
    }

    /** Applies expiries; saves only when something changed. */
    private void settle(Company c) {
        LocalDateTime now = LocalDateTime.now();
        String status = c.getPlanStatus() == null ? "ACTIVE" : c.getPlanStatus();
        boolean changed = false;
        if ("TRIAL".equals(status) && c.getTrialEndsAt() != null && c.getTrialEndsAt().isBefore(now)) {
            toFree(c);
            changed = true;
        } else if ("CANCELED".equals(status) && c.getCurrentPeriodEnd() != null && c.getCurrentPeriodEnd().isBefore(now)) {
            toFree(c);
            changed = true;
        } else if ("ACTIVE".equals(status) && c.getCurrentPeriodEnd() != null && c.getCurrentPeriodEnd().isBefore(now)) {
            c.setPlanStatus("PAST_DUE");
            changed = true;
        } else if ("PAST_DUE".equals(status) && c.getCurrentPeriodEnd() != null
                && c.getCurrentPeriodEnd().plus(GRACE).isBefore(now)) {
            toFree(c);
            changed = true;
        }
        if (changed) companies.save(c);
    }

    private static void toFree(Company c) {
        c.setPlan(Plan.FREE.name());
        c.setPlanStatus("ACTIVE");
        c.setBillingCycle(null);
        c.setTrialEndsAt(null);
        c.setCurrentPeriodEnd(null);
    }

    // ---- usage & limits ------------------------------------------------------------------------

    public long used(Metric metric) {
        long company = TenantContext.current();
        Long n = switch (metric) {
            case USERS -> jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE company_id = ? AND active = 1", Long.class, company);
            case ITEMS -> jdbc.queryForObject(
                    "SELECT COUNT(*) FROM components WHERE company_id = ? AND (status IS NULL OR status <> 'ARCHIVED')", Long.class, company);
            case LOCATIONS -> jdbc.queryForObject("SELECT COUNT(*) FROM warehouses WHERE company_id = ? AND active = 1", Long.class, company);
            case CUSTOM_FIELDS -> jdbc.queryForObject("SELECT COUNT(*) FROM custom_fields WHERE company_id = ?", Long.class, company);
            case AI_READS -> jdbc.query("SELECT used FROM usage_counters WHERE company_id = ? AND metric = ? AND period = ?",
                    rs -> rs.next() ? rs.getLong(1) : 0L, company, metric.name(), YearMonth.now().toString());
        };
        return n == null ? 0 : n;
    }

    /** Throws {@link PlanLimitException} if adding {@code adding} more would pass the plan's limit. */
    @Transactional
    public void requireRoom(Metric metric, long adding) {
        requireRoom(metric, adding, -1);
    }

    /** As {@link #requireRoom(Metric, long)}, with the count taken before the additions were written. */
    @Transactional
    public void requireRoom(Metric metric, long adding, long usedBefore) {
        if (adding <= 0) return;
        Plan plan = currentPlan();
        int limit = plan.limit(metric);
        if (limit < 0) return;
        long used = usedBefore >= 0 ? usedBefore : used(metric);
        if (used + adding <= limit) return;
        String upgrade = " Upgrade your plan in Settings → Plan & billing to add more.";
        String message = adding == 1
                ? "Your " + plan.label() + " plan includes up to " + String.format(Locale.ROOT, "%,d", limit) + " " + metric.noun()
                    + " and you have " + String.format(Locale.ROOT, "%,d", used) + "." + upgrade
                : "This would add " + String.format(Locale.ROOT, "%,d", adding) + " " + metric.noun() + ", but your " + plan.label()
                    + " plan allows " + String.format(Locale.ROOT, "%,d", limit) + " and you have " + String.format(Locale.ROOT, "%,d", used) + "." + upgrade;
        throw new PlanLimitException(metric, limit, plan.name(), message);
    }

    /** Counts one use of a monthly metric (e.g. an AI invoice read). */
    public void record(Metric metric) {
        jdbc.update("INSERT INTO usage_counters (company_id, metric, period, used) VALUES (?, ?, ?, 1) "
                + "ON DUPLICATE KEY UPDATE used = used + 1", TenantContext.current(), metric.name(), YearMonth.now().toString());
    }

    @Transactional
    public boolean moduleInPlan(AppModule module) {
        return currentPlan().includes(module);
    }

    // ---- checkout / cancel ----------------------------------------------------------------------

    @Transactional
    public Map<String, Object> checkout(String planName, String cycleName, String user) {
        Plan plan = Plan.of(planName);
        if (plan == Plan.FREE) throw new IllegalArgumentException("To move to Free, cancel your plan instead");
        String cycle = "YEARLY".equalsIgnoreCase(cycleName) ? "YEARLY" : "MONTHLY";
        Company c = company();

        // Moving down: everything in use must fit the smaller plan first.
        List<String> over = new ArrayList<>();
        for (Metric m : List.of(Metric.USERS, Metric.ITEMS, Metric.LOCATIONS)) {
            int limit = plan.limit(m);
            long used = used(m);
            if (limit >= 0 && used > limit) over.add(String.format(Locale.ROOT, "%,d %s (limit %,d)", used, m.noun(), limit));
        }
        if (!over.isEmpty()) {
            throw new IllegalArgumentException("Your company uses more than the " + plan.label() + " plan allows: "
                    + String.join(", ", over) + ". Remove some first, or choose a bigger plan.");
        }

        LocalDateTime start = LocalDateTime.now();
        LocalDateTime end = "YEARLY".equals(cycle) ? start.plusYears(1) : start.plusMonths(1);
        BigDecimal amount = BigDecimal.valueOf("YEARLY".equals(cycle) ? plan.yearlyPrice() : plan.monthlyPrice()).setScale(2, RoundingMode.HALF_UP);
        BigDecimal tax = amount.multiply(BigDecimal.valueOf(Plan.GST_PERCENT)).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        BigDecimal total = amount.add(tax);
        Long seq = jdbc.queryForObject("SELECT COUNT(*) + 1 FROM billing_invoices", Long.class);
        String number = String.format(Locale.ROOT, "SV-%d-%05d", start.getYear(), seq == null ? 1 : seq);
        String ref = (TEST_MODE ? "TEST-" : "") + UUID.randomUUID().toString().substring(0, 12).toUpperCase(Locale.ROOT);

        jdbc.update("INSERT INTO billing_invoices (company_id, number, plan, billing_cycle, amount, tax_percent, tax_amount, total, currency, "
                + "status, period_start, period_end, payment_ref, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'INR', 'PAID', ?, ?, ?, ?, ?)",
                DbTime.args(c.getId(), number, plan.name(), cycle, amount, BigDecimal.valueOf(Plan.GST_PERCENT), tax, total,
                        start, end, ref, user, start));

        c.setPlan(plan.name());
        c.setPlanStatus("ACTIVE");
        c.setBillingCycle(cycle);
        c.setTrialEndsAt(null);
        c.setCurrentPeriodEnd(end);
        companies.save(c);
        return Map.of("invoiceNumber", number, "plan", plan.name(), "total", total, "periodEnd", end.toString());
    }

    /** Paid plans run to the end of the period; a trial ends straight away. */
    @Transactional
    public void cancel() {
        Company c = company();
        if ("TRIAL".equals(c.getPlanStatus()) || c.getCurrentPeriodEnd() == null) {
            if (Plan.of(c.getPlan()) == Plan.FREE) throw new IllegalArgumentException("You are already on the Free plan");
            for (Metric m : List.of(Metric.USERS, Metric.ITEMS, Metric.LOCATIONS)) {
                int limit = Plan.FREE.limit(m);
                if (used(m) > limit) {
                    throw new IllegalArgumentException(String.format(Locale.ROOT,
                            "The Free plan allows %,d %s and you have %,d. Remove some first, or pick a paid plan.", limit, m.noun(), used(m)));
                }
            }
            toFree(c);
        } else {
            c.setPlanStatus("CANCELED");
        }
        companies.save(c);
    }

    @Transactional
    public void resume() {
        Company c = company();
        if (!"CANCELED".equals(c.getPlanStatus())) throw new IllegalArgumentException("There is no cancellation to undo");
        c.setPlanStatus("ACTIVE");
        companies.save(c);
    }

    // ---- overview ------------------------------------------------------------------------------

    @Transactional
    public Map<String, Object> overview() {
        Company c = company();
        Plan plan = Plan.of(c.getPlan());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("plan", plan.name());
        out.put("planLabel", plan.label());
        out.put("status", c.getPlanStatus());
        out.put("cycle", c.getBillingCycle());
        out.put("trialEndsAt", c.getTrialEndsAt() == null ? null : c.getTrialEndsAt().toString());
        out.put("periodEnd", c.getCurrentPeriodEnd() == null ? null : c.getCurrentPeriodEnd().toString());
        LocalDateTime until = "TRIAL".equals(c.getPlanStatus()) ? c.getTrialEndsAt() : c.getCurrentPeriodEnd();
        out.put("daysLeft", until == null ? null : Math.max(0, Duration.between(LocalDateTime.now(), until).toHours() + 23) / 24);
        out.put("excludedModules", plan.excluded().stream().map(Enum::name).toList());
        out.put("testMode", TEST_MODE);
        out.put("gstPercent", Plan.GST_PERCENT);

        Map<String, Object> usage = new LinkedHashMap<>();
        for (Metric m : Metric.values()) usage.put(m.name(), Map.of("used", used(m), "limit", plan.limit(m)));
        out.put("usage", usage);

        List<Map<String, Object>> plans = new ArrayList<>();
        for (Plan p : Plan.values()) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("key", p.name());
            row.put("label", p.label());
            row.put("monthly", p.monthlyPrice());
            row.put("yearly", p.yearlyPrice());
            Map<String, Integer> limits = new LinkedHashMap<>();
            for (Metric m : Metric.values()) limits.put(m.name(), p.limit(m));
            row.put("limits", limits);
            row.put("excludedModules", p.excluded().stream().map(Enum::name).toList());
            plans.add(row);
        }
        out.put("plans", plans);

        out.put("invoices", jdbc.query("SELECT id, number, plan, billing_cycle, amount, tax_percent, tax_amount, total, currency, status, "
                + "period_start, period_end, payment_ref, created_by, created_at FROM billing_invoices WHERE company_id = ? ORDER BY created_at DESC, id DESC",
                (rs, i) -> {
                    Map<String, Object> inv = new LinkedHashMap<>();
                    inv.put("id", rs.getLong("id"));
                    inv.put("number", rs.getString("number"));
                    inv.put("plan", rs.getString("plan"));
                    inv.put("planLabel", Plan.of(rs.getString("plan")).label());
                    inv.put("cycle", rs.getString("billing_cycle"));
                    inv.put("amount", rs.getBigDecimal("amount"));
                    inv.put("taxPercent", rs.getBigDecimal("tax_percent"));
                    inv.put("taxAmount", rs.getBigDecimal("tax_amount"));
                    inv.put("total", rs.getBigDecimal("total"));
                    inv.put("currency", rs.getString("currency"));
                    inv.put("status", rs.getString("status"));
                    inv.put("periodStart", String.valueOf(DbTime.read(rs, "period_start")));
                    inv.put("periodEnd", String.valueOf(DbTime.read(rs, "period_end")));
                    inv.put("paymentRef", rs.getString("payment_ref"));
                    inv.put("createdBy", rs.getString("created_by"));
                    inv.put("createdAt", String.valueOf(DbTime.read(rs, "created_at")));
                    return inv;
                }, c.getId()));
        return out;
    }
}
