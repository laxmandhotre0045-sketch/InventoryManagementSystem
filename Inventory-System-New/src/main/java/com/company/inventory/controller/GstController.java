package com.company.inventory.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.gst.GstService;
import com.company.inventory.gst.GstService.CreditDraft;
import com.company.inventory.gst.GstService.InvoiceDraft;
import com.company.inventory.gst.GstService.PaymentDraft;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@Tag(name = "GST invoices", description = "Tax invoices from sales orders, credit notes, payments and the monthly GST summary (F26)")
public class GstController {

    private final GstService gst;

    public GstController(GstService gst) {
        this.gst = gst;
    }

    @Operation(summary = "Invoices (filter ALL, UNPAID, OVERDUE, PAID, CANCELLED; type INVOICE or CREDIT_NOTE) with KPIs and ageing")
    @GetMapping("/invoices")
    public ResponseEntity<ApiResponse<Map<String, Object>>> list(@RequestParam(required = false) String filter,
                                                                 @RequestParam(required = false) String type) {
        return ResponseEntity.ok(ApiResponse.success("Invoices", gst.overview(filter, type)));
    }

    @GetMapping("/invoices/{id}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> get(@PathVariable long id) {
        return ResponseEntity.ok(ApiResponse.success("Invoice", gst.invoice(id)));
    }

    @Operation(summary = "Sales orders with units still to invoice")
    @GetMapping("/invoices/to-invoice")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> toInvoice() {
        return ResponseEntity.ok(ApiResponse.success("To invoice", gst.toInvoice()));
    }

    @Operation(summary = "What can still be invoiced on a sales order")
    @GetMapping("/invoices/from-order/{orderId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> invoiceable(@PathVariable long orderId) {
        return ResponseEntity.ok(ApiResponse.success("Invoiceable", gst.invoiceable(orderId)));
    }

    @Operation(summary = "Raise a tax invoice from a sales order (empty lines = everything that can be invoiced)")
    @PostMapping("/invoices/from-order/{orderId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> invoiceOrder(@PathVariable long orderId, @RequestBody(required = false) InvoiceDraft d,
                                                                         Authentication auth) {
        Map<String, Object> inv = gst.invoiceOrder(orderId, d, auth.getName());
        return ResponseEntity.ok(ApiResponse.success("Invoice " + inv.get("invoiceNo") + " raised", inv));
    }

    @PostMapping("/invoices/{id}/credit-note")
    public ResponseEntity<ApiResponse<Map<String, Object>>> creditNote(@PathVariable long id, @RequestBody CreditDraft d, Authentication auth) {
        Map<String, Object> cn = gst.creditNote(id, d, auth.getName());
        return ResponseEntity.ok(ApiResponse.success("Credit note " + cn.get("invoiceNo") + " raised", cn));
    }

    @PostMapping("/invoices/{id}/payments")
    public ResponseEntity<ApiResponse<Map<String, Object>>> pay(@PathVariable long id, @RequestBody PaymentDraft d, Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Payment recorded", gst.recordPayment(id, d, auth.getName())));
    }

    @DeleteMapping("/invoices/{id}/payments/{paymentId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> unpay(@PathVariable long id, @PathVariable long paymentId) {
        return ResponseEntity.ok(ApiResponse.success("Payment removed", gst.deletePayment(id, paymentId)));
    }

    @PostMapping("/invoices/{id}/cancel")
    public ResponseEntity<ApiResponse<Map<String, Object>>> cancel(@PathVariable long id, @RequestBody(required = false) Map<String, String> body,
                                                                   Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Cancelled", gst.cancel(id, body == null ? null : body.get("reason"), auth.getName())));
    }

    @Operation(summary = "Month's GST summary: B2B, B2C, credit notes, HSN summary (month = YYYY-MM)")
    @GetMapping("/gst/summary")
    public ResponseEntity<ApiResponse<Map<String, Object>>> summary(@RequestParam(required = false) String month) {
        return ResponseEntity.ok(ApiResponse.success("GST summary", gst.returnSummary(month)));
    }

    @GetMapping("/gst/seller")
    public ResponseEntity<ApiResponse<Map<String, Object>>> seller() {
        return ResponseEntity.ok(ApiResponse.success("Seller", gst.seller()));
    }
}
