package com.company.inventory.approvals;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.approvals.ApprovalEngine.Rule;
import com.company.inventory.approvals.ApprovalEngine.Verdict;
import com.company.inventory.dto.StockLedgerDtos.AdjustRequest;
import com.company.inventory.dto.StockLedgerDtos.AdjustResult;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.sales.SalesService;
import com.company.inventory.service.PurchaseOrderService;
import com.company.inventory.service.StockLedgerService;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * The approvals inbox (F24): requests waiting for a decision, draft purchase orders waiting to be
 * approved, the decision history, and carrying out what was approved.
 */
@Service
public class ApprovalService {

    private final JdbcTemplate jdbc;
    private final ApprovalEngine engine;
    private final SalesService sales;
    private final StockLedgerService ledger;
    private final PurchaseOrderService purchaseOrders;
    private final ObjectMapper json;

    public ApprovalService(JdbcTemplate jdbc, ApprovalEngine engine, SalesService sales, StockLedgerService ledger,
                           PurchaseOrderService purchaseOrders, ObjectMapper json) {
        this.jdbc = jdbc;
        this.engine = engine;
        this.sales = sales;
        this.ledger = ledger;
        this.purchaseOrders = purchaseOrders;
        this.json = json;
    }

    public Map<String, Object> inbox() {
        long co = company();
        String me = ApprovalEngine.currentUser();
        List<Map<String, Object>> pending = new ArrayList<>();
        for (Map<String, Object> r : DbTime.list(jdbc, "SELECT * FROM approval_requests WHERE company_id = ? AND status = 'PENDING' "
                + "ORDER BY requested_at", co)) {
            Map<String, Object> m = row(r);
            List<Rule> rules = engine.rulesById((String) r.get("rule_ids"));
            String why = null;
            try { engine.requireMayDecide(rules, (String) r.get("requested_by")); } catch (IllegalArgumentException e) { why = e.getMessage(); }
            m.put("canDecide", why == null);
            m.put("blockedBecause", why);
            m.put("mine", me != null && me.equalsIgnoreCase((String) r.get("requested_by")));
            pending.add(m);
        }
        // draft purchase orders: the approve button lives on the PO page; listed here too
        for (Map<String, Object> p : DbTime.list(jdbc, "SELECT id, po_number, supplier_name, total, created_by, created_at FROM purchase_orders "
                + "WHERE company_id = ? AND status = 'DRAFT' ORDER BY created_at", co)) {
            Verdict v = engine.evaluate("PURCHASE_ORDER", (BigDecimal) p.get("total"), null, (String) p.get("created_by"));
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", "po-" + p.get("id"));
            m.put("docType", "PURCHASE_ORDER");
            m.put("docId", p.get("id"));
            m.put("docRef", p.get("po_number"));
            m.put("title", "Approve " + p.get("po_number") + (p.get("supplier_name") != null ? " to " + p.get("supplier_name") : ""));
            m.put("amount", p.get("total"));
            m.put("reason", v.needsApproval() ? v.rules().stream().map(Rule::name).reduce((a, b) -> a + "; " + b).orElse("") : "Draft purchase order");
            m.put("requestedBy", p.get("created_by"));
            m.put("requestedAt", p.get("created_at"));
            m.put("status", "PENDING");
            m.put("canDecide", v.userMayDecide());
            m.put("blockedBecause", v.why());
            m.put("mine", me != null && me.equalsIgnoreCase((String) p.get("created_by")));
            pending.add(m);
        }
        List<Map<String, Object>> history = new ArrayList<>();
        for (Map<String, Object> r : DbTime.list(jdbc, "SELECT * FROM approval_requests WHERE company_id = ? AND status <> 'PENDING' "
                + "ORDER BY decided_at DESC LIMIT 50", co)) history.add(row(r));
        Map<String, Object> stats = jdbc.queryForMap("SELECT SUM(status = 'APPROVED') AS approved, SUM(status = 'REJECTED') AS rejected, "
                + "AVG(CASE WHEN decided_at IS NOT NULL AND status IN ('APPROVED','REJECTED') THEN TIMESTAMPDIFF(MINUTE, requested_at, decided_at) END) AS avgMinutes "
                + "FROM approval_requests WHERE company_id = ? AND requested_at >= ?", co, LocalDateTime.now().minusDays(30));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("pending", pending);
        out.put("history", history);
        out.put("stats", stats);
        out.put("rules", engine.rules());
        out.put("roles", jdbc.queryForList("SELECT name FROM access_roles WHERE company_id = ? ORDER BY name", String.class, co));
        return out;
    }

    /** Approve or reject a request; approving carries out the held action as the approver. */
    @Transactional
    public Map<String, Object> decide(long id, boolean approve, String comment, String by) {
        long co = company();
        List<Map<String, Object>> rows = DbTime.list(jdbc, "SELECT * FROM approval_requests WHERE id = ? AND company_id = ?", id, co);
        if (rows.isEmpty()) throw new ResourceNotFoundException("Request not found");
        Map<String, Object> r = rows.get(0);
        if (!"PENDING".equals(r.get("status"))) throw new IllegalArgumentException("Already " + String.valueOf(r.get("status")).toLowerCase());
        engine.requireMayDecide(engine.rulesById((String) r.get("rule_ids")), (String) r.get("requested_by"));
        String type = (String) r.get("doc_type");
        Long docId = r.get("doc_id") == null ? null : ((Number) r.get("doc_id")).longValue();
        String result = null;
        if (approve) {
            switch (type) {
                case "SALES_ORDER" -> {
                    sales.confirmApproved(docId, by);
                    result = "Order confirmed and stock reserved";
                }
                case "STOCK_ADJUSTMENT" -> {
                    try {
                        AdjustRequest a = json.readValue((String) r.get("payload"), AdjustRequest.class);
                        String note = (a.note() == null || a.note().isBlank() ? "" : a.note() + " · ") + "asked by " + r.get("requested_by");
                        AdjustResult res = ledger.adjust(new AdjustRequest(a.componentId(), a.mode(), a.quantity(), a.reason(), note, a.warehouseId()));
                        result = "Stock adjusted: " + res.before() + " → " + res.after();
                    } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
                        throw new IllegalStateException("The held adjustment could not be read", e);
                    }
                }
                default -> throw new IllegalArgumentException("Unknown request");
            }
        } else if ("SALES_ORDER".equals(type)) {
            sales.rejectApproval(docId);
        }
        jdbc.update("UPDATE approval_requests SET status = ?, decided_by = ?, decided_at = ?, comment = ? WHERE id = ? AND company_id = ?",
                DbTime.args(approve ? "APPROVED" : "REJECTED", by, LocalDateTime.now(), comment == null ? null : comment.trim(), id, co));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("status", approve ? "APPROVED" : "REJECTED");
        out.put("result", result);
        return out;
    }

    /** Approves a draft purchase order from the inbox (same checks as the PO page). */
    @Transactional
    public Map<String, Object> approvePurchaseOrder(long id) {
        var p = purchaseOrders.approve(id);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("status", "APPROVED");
        out.put("result", p.getPoNumber() + " approved");
        return out;
    }

    /** Stock adjustment: done at once, or held for approval. Returns the result or {pending: true}. */
    @Transactional
    public Object adjust(AdjustRequest a, String by) {
        Object[] p = ledger.preview(a);
        int change = (Integer) p[0];
        BigDecimal value = ((BigDecimal) p[1]).multiply(BigDecimal.valueOf(Math.abs(change)));
        Verdict v = engine.evaluate("STOCK_ADJUSTMENT", value, null, by);
        if (!v.needsApproval() || v.userMayDecide()) return ledger.adjust(a);
        try {
            long id = engine.request("STOCK_ADJUSTMENT", a.componentId(), String.valueOf(p[2]),
                    "Adjust " + p[2] + ": " + p[3] + " → " + p[4] + " (" + (change > 0 ? "+" : "") + change + ")", value, v,
                    json.writeValueAsString(a), by);
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("pending", true);
            out.put("requestId", id);
            out.put("message", "Sent for approval — " + v.rules().get(0).name());
            return out;
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Map<String, Object> row(Map<String, Object> r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.get("id"));
        m.put("docType", r.get("doc_type"));
        m.put("docId", r.get("doc_id"));
        m.put("docRef", r.get("doc_ref"));
        m.put("title", r.get("title"));
        m.put("amount", r.get("amount"));
        m.put("reason", r.get("reason"));
        m.put("status", r.get("status"));
        m.put("requestedBy", r.get("requested_by"));
        m.put("requestedAt", r.get("requested_at"));
        m.put("decidedBy", r.get("decided_by"));
        m.put("decidedAt", r.get("decided_at"));
        m.put("comment", r.get("comment"));
        return m;
    }

    private static long company() {
        long co = TenantContext.current();
        if (co == TenantContext.NO_COMPANY) throw new IllegalStateException("No company");
        return co;
    }
}
