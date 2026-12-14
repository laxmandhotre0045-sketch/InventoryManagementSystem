package com.company.inventory.approvals;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.entity.User;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.UserRepository;
import com.company.inventory.security.PermissionResolver;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

/**
 * Approval rules (F24): when does a document need an OK, and who may give it.
 *
 * <p>Conditions: AMOUNT_ABOVE (order total), DISCOUNT_ABOVE (highest line discount %),
 * VALUE_ABOVE (stock adjustment value at cost), AUTO_BELOW (purchase orders at or under the
 * limit approve themselves). A rule names the role that may approve (empty = anyone holding the
 * usual permission); the Owner may always approve. "Not by the requester" stops people
 * approving their own documents.</p>
 */
@Service
public class ApprovalEngine {

    public static final Set<String> DOC_TYPES = Set.of("PURCHASE_ORDER", "SALES_ORDER", "STOCK_ADJUSTMENT");
    public static final Set<String> CONDITIONS = Set.of("AMOUNT_ABOVE", "DISCOUNT_ABOVE", "VALUE_ABOVE", "AUTO_BELOW");

    public record Rule(Long id, String name, String docType, String condition, BigDecimal threshold, String approverRole,
                       boolean noSelfApproval, boolean active) {}

    public record RuleDraft(String name, String docType, String condition, BigDecimal threshold, String approverRole,
                            Boolean noSelfApproval, Boolean active) {}

    /** What a document needs: the rules that fire, and whether the current user may decide them alone. */
    public record Verdict(List<Rule> rules, boolean userMayDecide, String why) {
        public boolean needsApproval() { return !rules.isEmpty(); }
    }

    private final JdbcTemplate jdbc;
    private final UserRepository users;
    private final PermissionResolver roles;

    public ApprovalEngine(JdbcTemplate jdbc, UserRepository users, PermissionResolver roles) {
        this.jdbc = jdbc;
        this.users = users;
        this.roles = roles;
    }

    // ---- rules ---------------------------------------------------------------------------------

    public List<Rule> rules() {
        return jdbc.query("SELECT * FROM approval_rules WHERE company_id = ? ORDER BY doc_type, threshold", (rs, i) -> new Rule(
                rs.getLong("id"), rs.getString("name"), rs.getString("doc_type"), rs.getString("condition_type"),
                rs.getBigDecimal("threshold"), rs.getString("approver_role"), rs.getBoolean("no_self_approval"),
                rs.getBoolean("active")), company());
    }

    @Transactional
    public Rule save(Long id, RuleDraft d, String by) {
        long co = company();
        if (d.docType() == null || !DOC_TYPES.contains(d.docType())) throw new IllegalArgumentException("Choose what the rule is for");
        if (d.condition() == null || !CONDITIONS.contains(d.condition())) throw new IllegalArgumentException("Choose when the rule applies");
        boolean ok = switch (d.docType()) {
            case "PURCHASE_ORDER" -> Set.of("AMOUNT_ABOVE", "AUTO_BELOW").contains(d.condition());
            case "SALES_ORDER" -> Set.of("AMOUNT_ABOVE", "DISCOUNT_ABOVE").contains(d.condition());
            default -> "VALUE_ABOVE".equals(d.condition());
        };
        if (!ok) throw new IllegalArgumentException("That condition doesn't apply to this kind of document");
        BigDecimal t = d.threshold() == null ? BigDecimal.ZERO : d.threshold();
        if (t.signum() < 0) throw new IllegalArgumentException("The limit can't be negative");
        if ("DISCOUNT_ABOVE".equals(d.condition()) && t.compareTo(BigDecimal.valueOf(100)) > 0)
            throw new IllegalArgumentException("A discount limit is 0 to 100%");
        String role = d.approverRole() == null || d.approverRole().isBlank() ? null : d.approverRole().trim();
        if (role != null && !PermissionResolver.OWNER_ROLE_NAME.equalsIgnoreCase(role)) {
            Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM access_roles WHERE company_id = ? AND name = ?", Integer.class, co, role);
            if (n == null || n == 0) throw new IllegalArgumentException("There is no role called '" + role + "'");
        }
        String name = d.name() == null || d.name().isBlank() ? describe(d.docType(), d.condition(), t) : d.name().trim();
        if (name.length() > 120) name = name.substring(0, 120);
        boolean self = d.noSelfApproval() == null || d.noSelfApproval();
        boolean active = d.active() == null || d.active();
        if (id == null) {
            jdbc.update("INSERT INTO approval_rules (company_id, name, doc_type, condition_type, threshold, approver_role, no_self_approval, active, "
                    + "created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
                    DbTime.args(co, name, d.docType(), d.condition(), t, role, self, active, by, LocalDateTime.now()));
            id = jdbc.queryForObject("SELECT MAX(id) FROM approval_rules WHERE company_id = ?", Long.class, co);
        } else {
            int n = jdbc.update("UPDATE approval_rules SET name = ?, doc_type = ?, condition_type = ?, threshold = ?, approver_role = ?, "
                    + "no_self_approval = ?, active = ? WHERE id = ? AND company_id = ?", name, d.docType(), d.condition(), t, role, self, active, id, co);
            if (n == 0) throw new ResourceNotFoundException("Rule not found");
        }
        final long rid = id;
        return rules().stream().filter(r -> r.id() == rid).findFirst().orElseThrow();
    }

    @Transactional
    public void delete(long id) {
        jdbc.update("DELETE FROM approval_rules WHERE id = ? AND company_id = ?", id, company());
    }

    // ---- evaluation ----------------------------------------------------------------------------

    /**
     * Which rules fire for a document, and may {@code user} (who raised it if {@code requester}
     * equals user) decide it alone.
     */
    public Verdict evaluate(String docType, BigDecimal amount, BigDecimal discountPct, String requester) {
        List<Rule> fired = new ArrayList<>();
        for (Rule r : rules()) {
            if (!r.active() || !r.docType().equals(docType)) continue;
            BigDecimal v = switch (r.condition()) {
                case "AMOUNT_ABOVE", "VALUE_ABOVE" -> amount;
                case "DISCOUNT_ABOVE" -> discountPct;
                default -> null;
            };
            if (v != null && v.compareTo(r.threshold()) > 0) fired.add(r);
        }
        if (fired.isEmpty()) return new Verdict(fired, true, null);
        String me = currentUser();
        String why = null;
        for (Rule r : fired) {
            String no = whyNot(r, me, requester);
            if (no != null) { why = no; break; }
        }
        return new Verdict(fired, why == null, why == null ? null : why);
    }

    /** For purchase orders: does an AUTO_BELOW rule let this total approve itself? */
    public Rule autoApproves(String docType, BigDecimal amount) {
        for (Rule r : rules()) {
            if (r.active() && r.docType().equals(docType) && "AUTO_BELOW".equals(r.condition()) && amount != null
                    && amount.compareTo(r.threshold()) <= 0) return r;
        }
        return null;
    }

    /** Throws when the current user may not approve a document that fires {@code rules}. */
    public void requireMayDecide(List<Rule> rules, String requester) {
        String me = currentUser();
        for (Rule r : rules) {
            String no = whyNot(r, me, requester);
            if (no != null) throw new IllegalArgumentException(no);
        }
    }

    public List<Rule> rulesById(String csv) {
        if (csv == null || csv.isBlank()) return List.of();
        Set<Long> ids = java.util.Arrays.stream(csv.split(",")).map(String::trim).filter(s -> !s.isEmpty()).map(Long::valueOf).collect(Collectors.toSet());
        return rules().stream().filter(r -> ids.contains(r.id())).toList();
    }

    private String whyNot(Rule r, String me, String requester) {
        if (r.noSelfApproval() && me != null && me.equalsIgnoreCase(requester))
            return "“" + r.name() + "” — someone other than the requester must approve";
        User u = me == null ? null : users.findByEmail(me).orElse(null);
        if (u == null) return "Sign in to approve";
        if (r.approverRole() == null) {
            com.company.inventory.entity.Permission need = switch (r.docType()) {
                case "PURCHASE_ORDER" -> com.company.inventory.entity.Permission.PURCHASES_APPROVE;
                case "SALES_ORDER" -> com.company.inventory.entity.Permission.SALES_EDIT;
                default -> com.company.inventory.entity.Permission.STOCK_ADJUST;
            };
            if (!roles.effective(u).contains(need)) return "“" + r.name() + "” — needs someone who can " + need.getModule().toLowerCase() + " (" + need.getAction().toLowerCase() + ")";
        } else {
            String mine = roles.roleName(u);
            boolean owner = PermissionResolver.OWNER_ROLE_NAME.equalsIgnoreCase(mine);
            if (!owner && !r.approverRole().equalsIgnoreCase(mine))
                return "“" + r.name() + "” — needs approval by " + r.approverRole();
        }
        return null;
    }

    // ---- requests ------------------------------------------------------------------------------

    @Transactional
    public long request(String docType, Long docId, String ref, String title, BigDecimal amount, Verdict v, String payload, String by) {
        long co = company();
        String reason = v.rules().stream().map(Rule::name).collect(Collectors.joining("; "));
        String ids = v.rules().stream().map(r -> String.valueOf(r.id())).collect(Collectors.joining(","));
        jdbc.update("INSERT INTO approval_requests (company_id, doc_type, doc_id, doc_ref, title, amount, reason, rule_ids, payload, status, "
                + "requested_by, requested_at) VALUES (?,?,?,?,?,?,?,?,?, 'PENDING', ?, ?)",
                DbTime.args(co, docType, docId, ref, title.length() > 250 ? title.substring(0, 250) : title, amount,
                        reason.length() > 300 ? reason.substring(0, 300) : reason, ids, payload, by, LocalDateTime.now()));
        return jdbc.queryForObject("SELECT MAX(id) FROM approval_requests WHERE company_id = ?", Long.class, co);
    }

    public Map<String, Object> pendingFor(String docType, long docId) {
        List<Map<String, Object>> r = DbTime.list(jdbc, "SELECT id, reason, requested_by AS requestedBy, requested_at AS requestedAt "
                + "FROM approval_requests WHERE company_id = ? AND doc_type = ? AND doc_id = ? AND status = 'PENDING'", company(), docType, docId);
        return r.isEmpty() ? null : r.get(0);
    }

    public static String describe(String docType, String condition, BigDecimal t) {
        String doc = switch (docType) {
            case "PURCHASE_ORDER" -> "Purchase orders";
            case "SALES_ORDER" -> "Sales orders";
            default -> "Stock adjustments";
        };
        String lim = t.stripTrailingZeros().toPlainString();
        return switch (condition) {
            case "AMOUNT_ABOVE" -> doc + " over ₹" + lim;
            case "DISCOUNT_ABOVE" -> doc + " with a discount over " + lim + "%";
            case "VALUE_ABOVE" -> doc + " worth over ₹" + lim;
            default -> doc + " up to ₹" + lim + " approve themselves";
        };
    }

    public static String currentUser() {
        Authentication a = SecurityContextHolder.getContext().getAuthentication();
        return a == null ? null : a.getName();
    }

    private static long company() {
        long co = TenantContext.current();
        if (co == TenantContext.NO_COMPANY) throw new IllegalStateException("No company");
        return co;
    }
}
