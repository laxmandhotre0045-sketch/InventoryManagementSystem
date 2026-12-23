package com.company.inventory.gst;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

/**
 * GST tax invoices, credit notes and customer payments (F26).
 *
 * <p>An invoice is raised from a sales order: shipped units for an order that has started
 * shipping, ordered units for a confirmed one (advance invoice). Seller, buyer, HSN and tax are
 * copied onto the invoice so it never changes afterwards. Same state → CGST + SGST, otherwise
 * IGST. The grand total is rounded to the rupee. A credit note reduces what the customer owes
 * on one invoice; payments are recorded against invoices until the balance is zero.</p>
 */
@Service
public class GstService {

    public static final String INVOICE = "INVOICE";
    public static final String CREDIT_NOTE = "CREDIT_NOTE";
    private static final Set<String> METHODS = Set.of("CASH", "BANK", "UPI", "CHEQUE", "CARD", "OTHER");
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final BigDecimal TWO_HUNDRED = BigDecimal.valueOf(200);

    public record LinePick(Long lineId, Integer quantity) {}
    public record InvoiceDraft(LocalDate invoiceDate, LocalDate dueDate, String notes, List<LinePick> lines) {}
    public record CreditDraft(LocalDate date, String reason, List<LinePick> lines) {}
    public record PaymentDraft(BigDecimal amount, LocalDate paidOn, String method, String reference, String note) {}

    private final JdbcTemplate jdbc;

    public GstService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // ==== seller profile ==========================================================================

    public Map<String, Object> seller() {
        long co = company();
        Map<String, String> s = new HashMap<>();
        for (Map<String, Object> r : jdbc.queryForList("SELECT setting_key, setting_value FROM app_settings WHERE company_id = ? AND setting_key IN "
                + "('company.name','company.address','company.taxNumber','company.state','company.email','company.phone','invoice.terms','invoice.bankDetails')", co)) {
            s.put((String) r.get("setting_key"), (String) r.get("setting_value"));
        }
        String gstin = blank(s.get("company.taxNumber"));
        String state = GstText.normaliseState(blank(s.get("company.state")));
        if (state == null) state = GstText.stateOfGstin(gstin);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("name", blank(s.get("company.name")));
        out.put("address", blank(s.get("company.address")));
        out.put("gstin", gstin);
        out.put("state", state);
        out.put("stateCode", GstText.stateCode(state));
        out.put("email", blank(s.get("company.email")));
        out.put("phone", blank(s.get("company.phone")));
        out.put("terms", blank(s.get("invoice.terms")));
        out.put("bankDetails", blank(s.get("invoice.bankDetails")));
        List<String> missing = new ArrayList<>();
        if (gstin == null) missing.add("GSTIN");
        else if (!GstText.looksLikeGstin(gstin)) missing.add("a valid GSTIN");
        if (state == null) missing.add("state");
        if (out.get("address") == null) missing.add("address");
        out.put("missing", missing);
        return out;
    }

    // ==== raising invoices ========================================================================

    /** What can still be invoiced on a sales order, line by line. */
    public Map<String, Object> invoiceable(long orderId) {
        long co = company();
        List<Map<String, Object>> o = jdbc.queryForList("SELECT o.id, o.so_number, o.status, c.id AS customer_id, c.name, c.gstin, c.state, "
                + "c.payment_terms_days FROM sales_orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ? AND o.company_id = ?", orderId, co);
        if (o.isEmpty()) throw new ResourceNotFoundException("Sales order not found");
        Map<String, Object> r = o.get(0);
        String status = (String) r.get("status");
        boolean byShipment = Set.of("PARTIAL", "SHIPPED", "CLOSED").contains(status);
        List<Map<String, Object>> lines = new ArrayList<>();
        for (Map<String, Object> l : jdbc.queryForList("SELECT l.id, l.component_id, l.quantity, l.shipped_qty, l.unit_price, l.discount_pct, l.tax_percent, "
                + "c.component_name, c.item_code, c.unit, (SELECT COALESCE(SUM(il.quantity), 0) FROM tax_invoice_lines il JOIN tax_invoices i ON i.id = il.invoice_id "
                + "WHERE il.sales_order_line_id = l.id AND i.doc_type = 'INVOICE' AND i.status = 'ISSUED') AS invoiced "
                + "FROM sales_order_lines l JOIN components c ON c.id = l.component_id WHERE l.sales_order_id = ? AND l.company_id = ? "
                + "ORDER BY l.sort_order, l.id", orderId, co)) {
            int limit = byShipment ? num(l.get("shipped_qty")) : num(l.get("quantity"));
            int invoiced = num(l.get("invoiced"));
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("lineId", l.get("id"));
            m.put("componentId", l.get("component_id"));
            m.put("name", l.get("component_name"));
            m.put("itemCode", l.get("item_code"));
            m.put("unit", l.get("unit"));
            m.put("hsn", hsnOf(co, ((Number) l.get("component_id")).longValue()));
            m.put("ordered", num(l.get("quantity")));
            m.put("shipped", num(l.get("shipped_qty")));
            m.put("invoiced", invoiced);
            m.put("available", Math.max(limit - invoiced, 0));
            m.put("unitPrice", l.get("unit_price"));
            m.put("discountPct", l.get("discount_pct"));
            m.put("taxPercent", l.get("tax_percent"));
            lines.add(m);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("orderId", orderId);
        out.put("soNumber", r.get("so_number"));
        out.put("status", status);
        out.put("basis", byShipment ? "SHIPPED" : "ORDERED");
        out.put("customerName", r.get("name"));
        out.put("customerGstin", r.get("gstin"));
        String buyerState = buyerState((String) r.get("state"), (String) r.get("gstin"));
        Map<String, Object> seller = seller();
        out.put("placeOfSupply", buyerState != null ? buyerState : seller.get("state"));
        out.put("supplyType", supplyType((String) seller.get("state"), buyerState));
        out.put("paymentTermsDays", r.get("payment_terms_days"));
        out.put("lines", lines);
        out.put("invoices", jdbc.queryForList("SELECT id, invoice_no AS invoiceNo, doc_type AS docType, status, total, invoice_date AS invoiceDate "
                + "FROM tax_invoices WHERE sales_order_id = ? AND company_id = ? ORDER BY id", orderId, co));
        out.put("seller", seller);
        return out;
    }

    @Transactional
    public Map<String, Object> invoiceOrder(long orderId, InvoiceDraft d, String by) {
        long co = company();
        Map<String, Object> inv = invoiceable(orderId);
        String status = (String) inv.get("status");
        if (Set.of("DRAFT", "PENDING", "CANCELLED").contains(status))
            throw new IllegalArgumentException("Confirm the sales order before invoicing it");
        Map<Long, Map<String, Object>> byId = new HashMap<>();
        for (Object x : (List<?>) inv.get("lines")) {
            @SuppressWarnings("unchecked") Map<String, Object> l = (Map<String, Object>) x;
            byId.put(((Number) l.get("lineId")).longValue(), l);
        }
        List<LinePick> picks = d == null || d.lines() == null || d.lines().isEmpty()
                ? byId.values().stream().map(l -> new LinePick(((Number) l.get("lineId")).longValue(), num(l.get("available")))).toList()
                : d.lines();

        Map<String, Object> seller = seller();
        Map<String, Object> cust = jdbc.queryForMap("SELECT c.* FROM customers c JOIN sales_orders o ON o.customer_id = c.id WHERE o.id = ?", orderId);
        String buyerState = buyerState((String) cust.get("state"), (String) cust.get("gstin"));
        String pos = buyerState != null ? buyerState : (String) seller.get("state");
        boolean inter = "INTER".equals(supplyType((String) seller.get("state"), buyerState));

        LocalDate date = d != null && d.invoiceDate() != null ? d.invoiceDate() : LocalDate.now();
        if (date.isAfter(LocalDate.now().plusDays(1))) throw new IllegalArgumentException("The invoice date cannot be in the future");
        Integer terms = cust.get("payment_terms_days") instanceof Number n ? n.intValue() : null;
        LocalDate due = d != null && d.dueDate() != null ? d.dueDate() : date.plusDays(terms != null ? terms : 30);
        if (due.isBefore(date)) throw new IllegalArgumentException("The due date is before the invoice date");

        List<Object[]> rows = new ArrayList<>();
        for (LinePick p : picks) {
            int q = p.quantity() == null ? 0 : p.quantity();
            if (q <= 0) continue;
            Map<String, Object> l = byId.get(p.lineId());
            if (l == null) throw new IllegalArgumentException("That line is not on this order");
            if (q > num(l.get("available")))
                throw new IllegalArgumentException(l.get("name") + ": only " + l.get("available") + " can be invoiced");
            String desc = l.get("name") + (l.get("itemCode") != null ? " (" + l.get("itemCode") + ")" : "");
            rows.add(new Object[]{l.get("componentId"), l.get("lineId"), null, desc, l.get("hsn"), l.get("unit"), q,
                    dec(l.get("unitPrice")), dec(l.get("discountPct")), dec(l.get("taxPercent"))});
        }
        if (rows.isEmpty()) throw new IllegalArgumentException("Nothing left to invoice on this order");

        String no = nextNumber(co, "INV/" + GstText.financialYear(date) + "/");
        long id = insertHeader(co, INVOICE, no, ((Number) cust.get("id")).longValue(), orderId, null, date, due, seller, cust, pos,
                inter, null, d == null ? null : trim(d.notes(), 1000), by);
        writeLines(co, id, rows, inter);
        return invoice(id);
    }

    /** A credit note against one invoice: returns, price corrections, short supply. */
    @Transactional
    public Map<String, Object> creditNote(long invoiceId, CreditDraft d, String by) {
        long co = company();
        Map<String, Object> inv = invoice(invoiceId);
        if (!INVOICE.equals(inv.get("docType"))) throw new IllegalArgumentException("Credit notes are raised against invoices");
        if ("CANCELLED".equals(inv.get("status"))) throw new IllegalArgumentException("This invoice is cancelled");
        String reason = trim(d == null ? null : d.reason(), 500);
        if (reason == null) throw new IllegalArgumentException("Say why the credit note is raised");
        if (d.lines() == null || d.lines().isEmpty()) throw new IllegalArgumentException("Choose what to credit");
        Map<Long, Map<?, ?>> byId = new HashMap<>();
        for (Object x : (List<?>) inv.get("lines")) { Map<?, ?> l = (Map<?, ?>) x; byId.put(((Number) l.get("id")).longValue(), l); }
        List<Object[]> rows = new ArrayList<>();
        for (LinePick p : d.lines()) {
            int q = p.quantity() == null ? 0 : p.quantity();
            if (q <= 0) continue;
            Map<?, ?> l = byId.get(p.lineId());
            if (l == null) throw new IllegalArgumentException("That line is not on this invoice");
            int left = num(l.get("quantity")) - num(l.get("credited"));
            if (q > left) throw new IllegalArgumentException(l.get("description") + ": only " + left + " can still be credited");
            rows.add(new Object[]{l.get("componentId"), null, l.get("id"), l.get("description"), l.get("hsn"), l.get("unit"), q,
                    dec(l.get("unitPrice")), dec(l.get("discountPct")), dec(l.get("gstRate"))});
        }
        if (rows.isEmpty()) throw new IllegalArgumentException("Choose what to credit");
        LocalDate date = d.date() != null ? d.date() : LocalDate.now();
        if (date.isBefore(toDate(inv.get("invoiceDate")))) throw new IllegalArgumentException("A credit note cannot be dated before its invoice");
        boolean inter = "INTER".equals(inv.get("supplyType"));
        Map<String, Object> seller = new HashMap<>();
        seller.put("name", inv.get("sellerName"));
        seller.put("gstin", inv.get("sellerGstin"));
        seller.put("state", inv.get("sellerState"));
        seller.put("address", inv.get("sellerAddress"));
        Map<String, Object> cust = new HashMap<>();
        cust.put("name", inv.get("buyerName"));
        cust.put("gstin", inv.get("buyerGstin"));
        cust.put("billing_address", inv.get("buyerAddress"));
        cust.put("shipping_address", inv.get("shipToAddress"));
        String no = nextNumber(co, "CN/" + GstText.financialYear(date) + "/");
        long id = insertHeader(co, CREDIT_NOTE, no, ((Number) inv.get("customerId")).longValue(),
                inv.get("salesOrderId") == null ? null : ((Number) inv.get("salesOrderId")).longValue(), invoiceId, date, null,
                seller, cust, (String) inv.get("placeOfSupply"), inter, reason, null, by);
        BigDecimal total = writeLines(co, id, rows, inter);
        BigDecimal balance = dec(inv.get("balance"));
        if (total.compareTo(balance) > 0)
            throw new IllegalArgumentException("The credit (" + total + ") is more than the invoice still owes (" + balance + ")");
        jdbc.update("UPDATE tax_invoices SET amount_credited = amount_credited + ? WHERE id = ? AND company_id = ?", total, invoiceId, co);
        return invoice(id);
    }

    @Transactional
    public Map<String, Object> recordPayment(long invoiceId, PaymentDraft d, String by) {
        long co = company();
        Map<String, Object> inv = invoice(invoiceId);
        if (!INVOICE.equals(inv.get("docType"))) throw new IllegalArgumentException("Payments are recorded against invoices");
        if ("CANCELLED".equals(inv.get("status"))) throw new IllegalArgumentException("This invoice is cancelled");
        BigDecimal amount = d == null || d.amount() == null ? null : d.amount().setScale(2, RoundingMode.HALF_UP);
        if (amount == null || amount.signum() <= 0) throw new IllegalArgumentException("Enter the amount received");
        BigDecimal balance = dec(inv.get("balance"));
        if (amount.compareTo(balance) > 0) throw new IllegalArgumentException("That is more than the balance of " + balance);
        String method = d.method() == null ? "BANK" : d.method().trim().toUpperCase(Locale.ROOT);
        if (!METHODS.contains(method)) throw new IllegalArgumentException("Pay by cash, bank, UPI, cheque, card or other");
        LocalDate on = d.paidOn() != null ? d.paidOn() : LocalDate.now();
        if (on.isAfter(LocalDate.now().plusDays(1))) throw new IllegalArgumentException("The payment date cannot be in the future");
        jdbc.update("INSERT INTO invoice_payments (company_id, invoice_id, amount, paid_on, method, reference, note, recorded_by, recorded_at) "
                + "VALUES (?,?,?,?,?,?,?,?,?)", DbTime.args(co, invoiceId, amount, on, method, trim(d.reference(), 100), trim(d.note(), 300),
                by, LocalDateTime.now()));
        jdbc.update("UPDATE tax_invoices SET amount_paid = amount_paid + ? WHERE id = ? AND company_id = ?", amount, invoiceId, co);
        return invoice(invoiceId);
    }

    @Transactional
    public Map<String, Object> deletePayment(long invoiceId, long paymentId) {
        long co = company();
        List<Map<String, Object>> p = jdbc.queryForList("SELECT amount FROM invoice_payments WHERE id = ? AND invoice_id = ? AND company_id = ?",
                paymentId, invoiceId, co);
        if (p.isEmpty()) throw new ResourceNotFoundException("Payment not found");
        jdbc.update("DELETE FROM invoice_payments WHERE id = ? AND company_id = ?", paymentId, co);
        jdbc.update("UPDATE tax_invoices SET amount_paid = amount_paid - ? WHERE id = ? AND company_id = ?", p.get(0).get("amount"), invoiceId, co);
        return invoice(invoiceId);
    }

    /** Cancels an invoice with no payments or credit notes, or a credit note (its credit is given back). */
    @Transactional
    public Map<String, Object> cancel(long id, String reason, String by) {
        long co = company();
        Map<String, Object> inv = invoice(id);
        if ("CANCELLED".equals(inv.get("status"))) throw new IllegalArgumentException("Already cancelled");
        String why = trim(reason, 300);
        if (why == null) throw new IllegalArgumentException("Say why it is cancelled");
        if (INVOICE.equals(inv.get("docType"))) {
            if (dec(inv.get("amountPaid")).signum() > 0) throw new IllegalArgumentException("Remove the payments first");
            if (dec(inv.get("amountCredited")).signum() > 0) throw new IllegalArgumentException("Cancel its credit notes first");
        } else {
            jdbc.update("UPDATE tax_invoices SET amount_credited = amount_credited - ? WHERE id = ? AND company_id = ?",
                    inv.get("total"), inv.get("againstInvoiceId"), co);
        }
        jdbc.update("UPDATE tax_invoices SET status = 'CANCELLED', cancelled_at = ?, cancel_reason = ? WHERE id = ? AND company_id = ?",
                DbTime.args(LocalDateTime.now(), why + " — " + by, id, co));
        return invoice(id);
    }

    // ==== reading ================================================================================

    public Map<String, Object> invoice(long id) {
        long co = company();
        List<Map<String, Object>> found = DbTime.list(jdbc, "SELECT * FROM tax_invoices WHERE id = ? AND company_id = ?", id, co);
        if (found.isEmpty()) throw new ResourceNotFoundException("Invoice not found");
        Map<String, Object> r = found.get(0);
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map.Entry<String, Object> e : r.entrySet()) if (!"company_id".equals(e.getKey())) out.put(camel(e.getKey()), e.getValue());
        out.put("docType", r.get("doc_type"));
        out.put("balance", balance(r));
        out.put("payStatus", payStatus(r));
        out.put("daysOverdue", daysOverdue(r));
        out.put("amountInWords", GstText.rupeesInWords(dec(r.get("total"))));
        out.put("sellerStateCode", GstText.stateCode((String) r.get("seller_state")));
        out.put("placeOfSupplyCode", GstText.stateCode((String) r.get("place_of_supply")));
        Map<String, Object> so = r.get("sales_order_id") == null ? null
                : jdbc.queryForList("SELECT so_number, reference FROM sales_orders WHERE id = ?", r.get("sales_order_id")).stream().findFirst().orElse(null);
        out.put("soNumber", so == null ? null : so.get("so_number"));
        out.put("customerRef", so == null ? null : so.get("reference"));
        if (r.get("against_invoice_id") != null) {
            out.put("againstInvoiceNo", jdbc.queryForObject("SELECT invoice_no FROM tax_invoices WHERE id = ?", String.class, r.get("against_invoice_id")));
        }
        List<Map<String, Object>> lines = new ArrayList<>();
        for (Map<String, Object> l : jdbc.queryForList("SELECT l.*, (SELECT COALESCE(SUM(cl.quantity), 0) FROM tax_invoice_lines cl "
                + "JOIN tax_invoices cn ON cn.id = cl.invoice_id WHERE cl.invoice_line_id = l.id AND cn.status = 'ISSUED') AS credited "
                + "FROM tax_invoice_lines l WHERE l.invoice_id = ? ORDER BY l.sort_order, l.id", id)) {
            Map<String, Object> m = new LinkedHashMap<>();
            for (Map.Entry<String, Object> e : l.entrySet()) if (!"company_id".equals(e.getKey())) m.put(camel(e.getKey()), e.getValue());
            lines.add(m);
        }
        out.put("lines", lines);
        // Tax summary by HSN and rate, as printed under the lines.
        Map<String, Map<String, Object>> sum = new TreeMap<>();
        for (Map<String, Object> l : lines) {
            String key = (l.get("hsn") == null ? "—" : l.get("hsn")) + "|" + dec(l.get("gstRate")).stripTrailingZeros().toPlainString();
            Map<String, Object> s = sum.computeIfAbsent(key, k -> {
                Map<String, Object> x = new LinkedHashMap<>();
                x.put("hsn", l.get("hsn"));
                x.put("rate", l.get("gstRate"));
                x.put("taxable", BigDecimal.ZERO); x.put("cgst", BigDecimal.ZERO); x.put("sgst", BigDecimal.ZERO); x.put("igst", BigDecimal.ZERO);
                return x;
            });
            for (String f : List.of("taxable", "cgst", "sgst", "igst")) {
                s.put(f, dec(s.get(f)).add(dec(l.get("taxable".equals(f) ? "taxableValue" : f))));
            }
        }
        out.put("taxSummary", new ArrayList<>(sum.values()));
        out.put("payments", DbTime.list(jdbc, "SELECT id, amount, paid_on AS paidOn, method, reference, note, recorded_by AS recordedBy, "
                + "recorded_at AS recordedAt FROM invoice_payments WHERE invoice_id = ? ORDER BY paid_on, id", id));
        out.put("creditNotes", jdbc.queryForList("SELECT id, invoice_no AS invoiceNo, invoice_date AS invoiceDate, total, status, reason "
                + "FROM tax_invoices WHERE against_invoice_id = ? AND company_id = ? ORDER BY id", id, co));
        Map<String, Object> seller = seller();
        out.put("terms", seller.get("terms"));
        out.put("bankDetails", seller.get("bankDetails"));
        out.put("sellerEmail", seller.get("email"));
        out.put("sellerPhone", seller.get("phone"));
        return out;
    }

    /** The invoices list with KPIs, ageing of what is owed and six months of invoiced vs collected. */
    public Map<String, Object> overview(String filter, String type) {
        long co = company();
        LocalDate today = LocalDate.now();
        String docType = CREDIT_NOTE.equalsIgnoreCase(type) ? CREDIT_NOTE : INVOICE;
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Map<String, Object> r : jdbc.queryForList("SELECT i.id, i.invoice_no, i.doc_type, i.status, i.invoice_date, i.due_date, i.buyer_name, "
                + "i.buyer_gstin, i.place_of_supply, i.supply_type, i.taxable_value, i.cgst, i.sgst, i.igst, i.total, i.amount_paid, "
                + "i.amount_credited, i.customer_id, o.so_number, a.invoice_no AS against_no FROM tax_invoices i "
                + "LEFT JOIN sales_orders o ON o.id = i.sales_order_id LEFT JOIN tax_invoices a ON a.id = i.against_invoice_id "
                + "WHERE i.company_id = ? AND i.doc_type = ? ORDER BY i.invoice_date DESC, i.id DESC LIMIT 1000", co, docType)) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", r.get("id"));
            m.put("invoiceNo", r.get("invoice_no"));
            m.put("docType", r.get("doc_type"));
            m.put("status", r.get("status"));
            m.put("invoiceDate", r.get("invoice_date"));
            m.put("dueDate", r.get("due_date"));
            m.put("customerId", r.get("customer_id"));
            m.put("customer", r.get("buyer_name"));
            m.put("gstin", r.get("buyer_gstin"));
            m.put("placeOfSupply", r.get("place_of_supply"));
            m.put("supplyType", r.get("supply_type"));
            m.put("taxable", r.get("taxable_value"));
            m.put("tax", dec(r.get("cgst")).add(dec(r.get("sgst"))).add(dec(r.get("igst"))));
            m.put("total", r.get("total"));
            m.put("paid", r.get("amount_paid"));
            m.put("credited", r.get("amount_credited"));
            m.put("balance", balance(r));
            m.put("payStatus", payStatus(r));
            m.put("daysOverdue", daysOverdue(r));
            m.put("soNumber", r.get("so_number"));
            m.put("againstNo", r.get("against_no"));
            rows.add(m);
        }
        String f = filter == null ? "ALL" : filter.trim().toUpperCase(Locale.ROOT);
        List<Map<String, Object>> shown = "ALL".equals(f) ? rows : rows.stream().filter(m -> switch (f) {
            case "UNPAID" -> Set.of("UNPAID", "PARTIAL", "OVERDUE").contains(m.get("payStatus"));
            default -> f.equals(m.get("payStatus"));
        }).toList();

        // KPIs from issued invoices.
        BigDecimal outstanding = BigDecimal.ZERO, overdue = BigDecimal.ZERO, monthInvoiced = BigDecimal.ZERO;
        int overdueCount = 0, unpaidCount = 0;
        BigDecimal[] ageing = {BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO};
        YearMonth thisMonth = YearMonth.from(today);
        Map<Long, Map<String, Object>> debtors = new LinkedHashMap<>();
        if (INVOICE.equals(docType)) for (Map<String, Object> m : rows) {
            if (!"ISSUED".equals(m.get("status"))) continue;
            LocalDate d = toDate(m.get("invoiceDate"));
            if (d != null && YearMonth.from(d).equals(thisMonth)) monthInvoiced = monthInvoiced.add(dec(m.get("total")));
            BigDecimal bal = dec(m.get("balance"));
            if (bal.signum() <= 0) continue;
            unpaidCount++;
            outstanding = outstanding.add(bal);
            int late = num(m.get("daysOverdue"));
            if (late > 0) { overdue = overdue.add(bal); overdueCount++; }
            int bucket = late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : late <= 90 ? 3 : 4;
            ageing[bucket] = ageing[bucket].add(bal);
            Map<String, Object> dbt = debtors.computeIfAbsent(((Number) m.get("customerId")).longValue(), k -> {
                Map<String, Object> x = new LinkedHashMap<>();
                x.put("customerId", k);
                x.put("name", m.get("customer"));
                x.put("owed", BigDecimal.ZERO);
                x.put("overdue", BigDecimal.ZERO);
                x.put("invoices", 0);
                return x;
            });
            dbt.put("owed", dec(dbt.get("owed")).add(bal));
            if (late > 0) dbt.put("overdue", dec(dbt.get("overdue")).add(bal));
            dbt.put("invoices", num(dbt.get("invoices")) + 1);
        }
        BigDecimal monthCollected = jdbc.queryForObject("SELECT COALESCE(SUM(p.amount), 0) FROM invoice_payments p WHERE p.company_id = ? AND p.paid_on >= ?",
                BigDecimal.class, co, thisMonth.atDay(1));
        Map<String, Object> kpi = new LinkedHashMap<>();
        kpi.put("outstanding", outstanding);
        kpi.put("unpaidCount", unpaidCount);
        kpi.put("overdue", overdue);
        kpi.put("overdueCount", overdueCount);
        kpi.put("invoicedThisMonth", monthInvoiced);
        kpi.put("collectedThisMonth", monthCollected);

        List<Map<String, Object>> months = new ArrayList<>();
        YearMonth first = thisMonth.minusMonths(5);
        Map<String, BigDecimal> inv = new HashMap<>(), col = new HashMap<>(), tax = new HashMap<>();
        for (Map<String, Object> r : jdbc.queryForList("SELECT DATE_FORMAT(invoice_date, '%Y-%m') AS m, SUM(CASE WHEN doc_type = 'INVOICE' THEN total ELSE -total END) AS v, "
                + "SUM(CASE WHEN doc_type = 'INVOICE' THEN 1 ELSE -1 END * (cgst + sgst + igst)) AS t FROM tax_invoices "
                + "WHERE company_id = ? AND status = 'ISSUED' AND invoice_date >= ? GROUP BY m", co, first.atDay(1))) {
            inv.put((String) r.get("m"), dec(r.get("v")));
            tax.put((String) r.get("m"), dec(r.get("t")));
        }
        for (Map<String, Object> r : jdbc.queryForList("SELECT DATE_FORMAT(paid_on, '%Y-%m') AS m, SUM(amount) AS v FROM invoice_payments "
                + "WHERE company_id = ? AND paid_on >= ? GROUP BY m", co, first.atDay(1))) col.put((String) r.get("m"), dec(r.get("v")));
        for (int i = 0; i < 6; i++) {
            String k = first.plusMonths(i).toString();
            months.add(Map.of("month", k, "invoiced", inv.getOrDefault(k, BigDecimal.ZERO), "collected", col.getOrDefault(k, BigDecimal.ZERO),
                    "gst", tax.getOrDefault(k, BigDecimal.ZERO)));
        }
        String[] labels = {"Not due", "1–30 days", "31–60 days", "61–90 days", "90+ days"};
        List<Map<String, Object>> age = new ArrayList<>();
        for (int i = 0; i < 5; i++) age.add(Map.of("bucket", labels[i], "amount", ageing[i]));

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("kpi", kpi);
        out.put("months", months);
        out.put("ageing", age);
        out.put("debtors", debtors.values().stream().sorted((a, b) -> dec(b.get("owed")).compareTo(dec(a.get("owed")))).limit(6).toList());
        out.put("invoices", shown);
        out.put("seller", seller());
        return out;
    }

    /** Orders that still have something to invoice. */
    public List<Map<String, Object>> toInvoice() {
        long co = company();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : jdbc.queryForList("SELECT o.id, o.so_number, o.status, o.order_date, c.name, "
                + "SUM(CASE WHEN o.status IN ('PARTIAL','SHIPPED','CLOSED') THEN l.shipped_qty ELSE l.quantity END) AS billable, "
                + "SUM((SELECT COALESCE(SUM(il.quantity), 0) FROM tax_invoice_lines il JOIN tax_invoices i ON i.id = il.invoice_id "
                + "WHERE il.sales_order_line_id = l.id AND i.doc_type = 'INVOICE' AND i.status = 'ISSUED')) AS invoiced, o.total "
                + "FROM sales_orders o JOIN customers c ON c.id = o.customer_id JOIN sales_order_lines l ON l.sales_order_id = o.id "
                + "WHERE o.company_id = ? AND o.status IN ('CONFIRMED','PARTIAL','SHIPPED','CLOSED') GROUP BY o.id "
                + "HAVING billable > invoiced ORDER BY o.order_date DESC LIMIT 200", co)) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("orderId", r.get("id"));
            m.put("soNumber", r.get("so_number"));
            m.put("status", r.get("status"));
            m.put("orderDate", r.get("order_date"));
            m.put("customer", r.get("name"));
            m.put("units", num(r.get("billable")) - num(r.get("invoiced")));
            m.put("total", r.get("total"));
            out.add(m);
        }
        return out;
    }

    /**
     * A month's GST in the shape of GSTR-1 / GSTR-3B: B2B invoices, B2C totals by rate and
     * place, credit notes, the HSN summary and the tax payable.
     */
    public Map<String, Object> returnSummary(String month) {
        long co = company();
        YearMonth ym;
        try {
            ym = month == null || month.isBlank() ? YearMonth.now() : YearMonth.parse(month.trim());
        } catch (Exception e) {
            throw new IllegalArgumentException("Month is YYYY-MM");
        }
        List<Map<String, Object>> docs = jdbc.queryForList("SELECT i.*, a.invoice_no AS against_no, a.invoice_date AS against_date FROM tax_invoices i "
                + "LEFT JOIN tax_invoices a ON a.id = i.against_invoice_id WHERE i.company_id = ? AND i.status = 'ISSUED' "
                + "AND i.invoice_date BETWEEN ? AND ? ORDER BY i.invoice_date, i.invoice_no", co, ym.atDay(1), ym.atEndOfMonth());
        List<Map<String, Object>> b2b = new ArrayList<>(), cdn = new ArrayList<>();
        Map<String, Map<String, Object>> b2c = new TreeMap<>();
        Map<String, BigDecimal> totals = new LinkedHashMap<>();
        for (String k : List.of("taxable", "cgst", "sgst", "igst", "total")) totals.put(k, BigDecimal.ZERO);
        int invoiceCount = 0;
        for (Map<String, Object> r : docs) {
            boolean credit = CREDIT_NOTE.equals(r.get("doc_type"));
            BigDecimal sign = credit ? BigDecimal.ONE.negate() : BigDecimal.ONE;
            totals.merge("taxable", dec(r.get("taxable_value")).multiply(sign), BigDecimal::add);
            totals.merge("cgst", dec(r.get("cgst")).multiply(sign), BigDecimal::add);
            totals.merge("sgst", dec(r.get("sgst")).multiply(sign), BigDecimal::add);
            totals.merge("igst", dec(r.get("igst")).multiply(sign), BigDecimal::add);
            totals.merge("total", dec(r.get("total")).multiply(sign), BigDecimal::add);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", r.get("id"));
            m.put("number", r.get("invoice_no"));
            m.put("date", r.get("invoice_date"));
            m.put("customer", r.get("buyer_name"));
            m.put("gstin", r.get("buyer_gstin"));
            m.put("placeOfSupply", r.get("place_of_supply"));
            m.put("posCode", GstText.stateCode((String) r.get("place_of_supply")));
            m.put("supplyType", r.get("supply_type"));
            m.put("taxable", r.get("taxable_value"));
            m.put("cgst", r.get("cgst"));
            m.put("sgst", r.get("sgst"));
            m.put("igst", r.get("igst"));
            m.put("total", r.get("total"));
            if (credit) {
                m.put("againstNo", r.get("against_no"));
                m.put("againstDate", r.get("against_date"));
                m.put("reason", r.get("reason"));
                cdn.add(m);
            } else if (r.get("buyer_gstin") != null && !((String) r.get("buyer_gstin")).isBlank()) {
                invoiceCount++;
                b2b.add(m);
            } else {
                invoiceCount++;
                // B2C: rolled up by place of supply and rate.
                for (Map<String, Object> l : jdbc.queryForList("SELECT gst_rate, SUM(taxable_value) AS t, SUM(cgst) AS c, SUM(sgst) AS s, SUM(igst) AS i "
                        + "FROM tax_invoice_lines WHERE invoice_id = ? GROUP BY gst_rate", r.get("id"))) {
                    String key = r.get("place_of_supply") + "|" + dec(l.get("gst_rate")).stripTrailingZeros().toPlainString();
                    Map<String, Object> g = b2c.computeIfAbsent(key, k -> {
                        Map<String, Object> x = new LinkedHashMap<>();
                        x.put("placeOfSupply", r.get("place_of_supply"));
                        x.put("posCode", GstText.stateCode((String) r.get("place_of_supply")));
                        x.put("rate", l.get("gst_rate"));
                        x.put("invoices", 0);
                        x.put("taxable", BigDecimal.ZERO); x.put("cgst", BigDecimal.ZERO); x.put("sgst", BigDecimal.ZERO); x.put("igst", BigDecimal.ZERO);
                        return x;
                    });
                    g.put("invoices", num(g.get("invoices")) + 1);
                    g.put("taxable", dec(g.get("taxable")).add(dec(l.get("t"))));
                    g.put("cgst", dec(g.get("cgst")).add(dec(l.get("c"))));
                    g.put("sgst", dec(g.get("sgst")).add(dec(l.get("s"))));
                    g.put("igst", dec(g.get("igst")).add(dec(l.get("i"))));
                }
            }
        }
        List<Map<String, Object>> hsn = new ArrayList<>();
        for (Map<String, Object> r : jdbc.queryForList("SELECT COALESCE(l.hsn, '') AS hsn, MAX(l.description) AS description, MAX(l.unit) AS unit, l.gst_rate, "
                + "SUM(CASE WHEN i.doc_type = 'INVOICE' THEN 1 ELSE -1 END * l.quantity) AS qty, "
                + "SUM(CASE WHEN i.doc_type = 'INVOICE' THEN 1 ELSE -1 END * l.taxable_value) AS taxable, "
                + "SUM(CASE WHEN i.doc_type = 'INVOICE' THEN 1 ELSE -1 END * l.cgst) AS cgst, "
                + "SUM(CASE WHEN i.doc_type = 'INVOICE' THEN 1 ELSE -1 END * l.sgst) AS sgst, "
                + "SUM(CASE WHEN i.doc_type = 'INVOICE' THEN 1 ELSE -1 END * l.igst) AS igst, "
                + "SUM(CASE WHEN i.doc_type = 'INVOICE' THEN 1 ELSE -1 END * l.total) AS total "
                + "FROM tax_invoice_lines l JOIN tax_invoices i ON i.id = l.invoice_id WHERE i.company_id = ? AND i.status = 'ISSUED' "
                + "AND i.invoice_date BETWEEN ? AND ? GROUP BY COALESCE(l.hsn, ''), l.gst_rate ORDER BY taxable DESC", co, ym.atDay(1), ym.atEndOfMonth())) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("hsn", ((String) r.get("hsn")).isEmpty() ? null : r.get("hsn"));
            m.put("description", r.get("description"));
            m.put("unit", r.get("unit"));
            m.put("rate", r.get("gst_rate"));
            m.put("quantity", num(r.get("qty")));
            for (String k : List.of("taxable", "cgst", "sgst", "igst", "total")) m.put(k, r.get(k));
            hsn.add(m);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("month", ym.toString());
        out.put("totals", totals);
        out.put("invoiceCount", invoiceCount);
        out.put("creditNoteCount", cdn.size());
        out.put("missingHsn", hsn.stream().filter(h -> h.get("hsn") == null).count());
        out.put("b2b", b2b);
        out.put("b2c", new ArrayList<>(b2c.values()));
        out.put("creditNotes", cdn);
        out.put("hsn", hsn);
        out.put("seller", seller());
        return out;
    }

    // ==== helpers ================================================================================

    private long insertHeader(long co, String type, String no, long customerId, Long orderId, Long againstId, LocalDate date, LocalDate due,
                              Map<String, Object> seller, Map<String, Object> cust, String pos, boolean inter, String reason, String notes, String by) {
        String buyerAddress = joinAddress((String) cust.get("billing_address"), (String) cust.get("city"), (String) cust.get("state"));
        jdbc.update("INSERT INTO tax_invoices (company_id, doc_type, invoice_no, customer_id, sales_order_id, against_invoice_id, invoice_date, due_date, "
                + "seller_name, seller_gstin, seller_state, seller_address, buyer_name, buyer_gstin, buyer_address, ship_to_address, place_of_supply, "
                + "supply_type, reason, notes, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                DbTime.args(co, type, no, customerId, orderId, againstId, date, due, seller.get("name"), seller.get("gstin"), seller.get("state"),
                        seller.get("address"), cust.get("name"), blank((String) cust.get("gstin")), buyerAddress,
                        blank((String) cust.get("shipping_address")), pos, inter ? "INTER" : "INTRA", reason, notes, by, LocalDateTime.now()));
        return jdbc.queryForObject("SELECT id FROM tax_invoices WHERE company_id = ? AND invoice_no = ?", Long.class, co, no);
    }

    /** Rows: componentId, soLineId, invoiceLineId, description, hsn, unit, qty, price, discount %, rate. Returns the rounded total. */
    private BigDecimal writeLines(long co, long invoiceId, List<Object[]> rows, boolean inter) {
        BigDecimal taxable = BigDecimal.ZERO, cgst = BigDecimal.ZERO, sgst = BigDecimal.ZERO, igst = BigDecimal.ZERO;
        int i = 0;
        for (Object[] r : rows) {
            int q = (Integer) r[6];
            BigDecimal price = (BigDecimal) r[7], disc = (BigDecimal) r[8], rate = (BigDecimal) r[9];
            BigDecimal gross = price.multiply(BigDecimal.valueOf(q));
            BigDecimal tv = gross.subtract(gross.multiply(disc).divide(HUNDRED, 2, RoundingMode.HALF_UP)).setScale(2, RoundingMode.HALF_UP);
            BigDecimal half = inter ? BigDecimal.ZERO : tv.multiply(rate).divide(TWO_HUNDRED, 2, RoundingMode.HALF_UP);
            BigDecimal ig = inter ? tv.multiply(rate).divide(HUNDRED, 2, RoundingMode.HALF_UP) : BigDecimal.ZERO;
            BigDecimal lt = tv.add(half).add(half).add(ig);
            jdbc.update("INSERT INTO tax_invoice_lines (company_id, invoice_id, component_id, sales_order_line_id, invoice_line_id, description, hsn, unit, "
                    + "quantity, unit_price, discount_pct, taxable_value, gst_rate, cgst, sgst, igst, total, sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    co, invoiceId, r[0], r[1], r[2], trim((String) r[3], 300), trim((String) r[4], 20), trim((String) r[5], 20), q, price, disc, tv, rate,
                    half, half, ig, lt, i++);
            taxable = taxable.add(tv);
            cgst = cgst.add(half);
            sgst = sgst.add(half);
            igst = igst.add(ig);
        }
        BigDecimal exact = taxable.add(cgst).add(sgst).add(igst);
        BigDecimal rounded = exact.setScale(0, RoundingMode.HALF_UP).setScale(2, RoundingMode.UNNECESSARY);
        jdbc.update("UPDATE tax_invoices SET taxable_value = ?, cgst = ?, sgst = ?, igst = ?, round_off = ?, total = ? WHERE id = ? AND company_id = ?",
                taxable, cgst, sgst, igst, rounded.subtract(exact), rounded, invoiceId, co);
        return rounded;
    }

    private String hsnOf(long co, long componentId) {
        List<String> v = jdbc.queryForList("SELECT spec_value FROM item_specifications WHERE company_id = ? AND item_type = 'COMPONENT' AND item_id = ? "
                + "AND LOWER(TRIM(spec_key)) IN ('hsn code','hsn','hsn/sac','sac','hsn / sac') AND spec_value IS NOT NULL ORDER BY sort_order LIMIT 1",
                String.class, co, componentId);
        return v.isEmpty() ? null : trim(v.get(0), 20);
    }

    private static String buyerState(String state, String gstin) {
        String s = GstText.normaliseState(state);
        return s != null ? s : GstText.stateOfGstin(gstin);
    }

    static String supplyType(String sellerState, String buyerState) {
        if (sellerState == null || buyerState == null) return "INTRA";
        return GstText.normaliseState(sellerState).equalsIgnoreCase(GstText.normaliseState(buyerState)) ? "INTRA" : "INTER";
    }

    private String nextNumber(long co, String prefix) {
        Integer n = jdbc.queryForObject("SELECT COALESCE(MAX(CAST(SUBSTRING(invoice_no, " + (prefix.length() + 1) + ") AS UNSIGNED)), 0) "
                + "FROM tax_invoices WHERE company_id = ? AND invoice_no LIKE ?", Integer.class, co, prefix + "%");
        return prefix + String.format("%04d", (n == null ? 0 : n) + 1);
    }

    private static BigDecimal balance(Map<String, Object> r) {
        if ("CANCELLED".equals(r.get("status")) || CREDIT_NOTE.equals(r.get("doc_type"))) return BigDecimal.ZERO;
        BigDecimal b = dec(r.get("total")).subtract(dec(r.get("amount_paid"))).subtract(dec(r.get("amount_credited")));
        return b.signum() < 0 ? BigDecimal.ZERO : b;
    }

    static String payStatus(Map<String, Object> r) {
        if ("CANCELLED".equals(r.get("status"))) return "CANCELLED";
        if (CREDIT_NOTE.equals(r.get("doc_type"))) return "CREDIT";
        if (balance(r).signum() <= 0) return "PAID";
        if (daysOverdue(r) > 0) return "OVERDUE";
        return dec(r.get("amount_paid")).signum() > 0 || dec(r.get("amount_credited")).signum() > 0 ? "PARTIAL" : "UNPAID";
    }

    private static int daysOverdue(Map<String, Object> r) {
        LocalDate due = toDate(r.get("due_date"));
        if (due == null || balance(r).signum() <= 0) return 0;
        long d = ChronoUnit.DAYS.between(due, LocalDate.now());
        return d > 0 ? (int) d : 0;
    }

    private static String joinAddress(String address, String city, String state) {
        List<String> parts = new ArrayList<>();
        for (String p : new String[]{address, city, state}) if (p != null && !p.isBlank()) parts.add(p.trim());
        return parts.isEmpty() ? null : trim(String.join(", ", parts), 500);
    }

    private static LocalDate toDate(Object o) {
        if (o instanceof LocalDate d) return d;
        if (o instanceof java.sql.Date d) return d.toLocalDate();
        return null;
    }

    private static String camel(String s) {
        StringBuilder b = new StringBuilder();
        boolean up = false;
        for (char ch : s.toCharArray()) {
            if (ch == '_') { up = true; continue; }
            b.append(up ? Character.toUpperCase(ch) : ch);
            up = false;
        }
        return b.toString();
    }

    private static BigDecimal dec(Object o) {
        if (o instanceof BigDecimal b) return b;
        if (o instanceof Number n) return new BigDecimal(n.toString());
        return BigDecimal.ZERO;
    }

    private static int num(Object o) {
        return o instanceof Number n ? n.intValue() : 0;
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static String trim(String s, int max) {
        if (s == null) return null;
        String t = s.trim();
        if (t.isEmpty()) return null;
        return t.length() > max ? t.substring(0, max) : t;
    }

    private static long company() {
        long co = TenantContext.current();
        if (co == TenantContext.NO_COMPANY) throw new IllegalStateException("No company");
        return co;
    }
}
