package com.company.inventory.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.sales.SalesService;
import com.company.inventory.sales.SalesService.CustomerDraft;
import com.company.inventory.sales.SalesService.OrderDraft;
import com.company.inventory.sales.SalesService.Shipment;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@Tag(name = "Sales", description = "Customers and sales orders: confirm reserves stock, ship takes it out (F23)")
public class SalesController {

    private final SalesService sales;

    public SalesController(SalesService sales) {
        this.sales = sales;
    }

    // ---- customers ----
    @GetMapping("/customers")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> customers() {
        return ResponseEntity.ok(ApiResponse.success("Customers", sales.customers()));
    }

    @PostMapping("/customers")
    public ResponseEntity<ApiResponse<Map<String, Object>>> addCustomer(@RequestBody CustomerDraft d, Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Customer added", sales.saveCustomer(null, d, auth.getName())));
    }

    @PutMapping("/customers/{id}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> saveCustomer(@PathVariable long id, @RequestBody CustomerDraft d, Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Customer saved", sales.saveCustomer(id, d, auth.getName())));
    }

    @DeleteMapping("/customers/{id}")
    public ResponseEntity<ApiResponse<Void>> archiveCustomer(@PathVariable long id) {
        sales.archiveCustomer(id);
        return ResponseEntity.ok(ApiResponse.success("Customer archived", null));
    }

    // ---- orders ----
    @Operation(summary = "Orders (status OPEN, DRAFT, CONFIRMED, PARTIAL, SHIPPED, CLOSED, CANCELLED or ALL) with KPIs and pipeline")
    @GetMapping("/sales-orders")
    public ResponseEntity<ApiResponse<Map<String, Object>>> list(@RequestParam(required = false) String status) {
        return ResponseEntity.ok(ApiResponse.success("Sales orders", sales.overview(status)));
    }

    @GetMapping("/sales-orders/{id}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> get(@PathVariable long id) {
        return ResponseEntity.ok(ApiResponse.success("Sales order", sales.order(id)));
    }

    @PostMapping("/sales-orders")
    public ResponseEntity<ApiResponse<Map<String, Object>>> create(@RequestBody OrderDraft d, Authentication auth) {
        Map<String, Object> o = sales.create(d, auth.getName());
        return ResponseEntity.ok(ApiResponse.success("Created " + o.get("soNumber"), o));
    }

    @PutMapping("/sales-orders/{id}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> update(@PathVariable long id, @RequestBody OrderDraft d) {
        return ResponseEntity.ok(ApiResponse.success("Saved", sales.update(id, d)));
    }

    @DeleteMapping("/sales-orders/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable long id) {
        sales.deleteDraft(id);
        return ResponseEntity.ok(ApiResponse.success("Draft deleted", null));
    }

    @Operation(summary = "Confirm: reserves as much of each line as is free")
    @PostMapping("/sales-orders/{id}/confirm")
    public ResponseEntity<ApiResponse<Map<String, Object>>> confirm(@PathVariable long id, Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Confirmed", sales.confirm(id, auth.getName())));
    }

    @Operation(summary = "Ship some or all lines (empty body = everything that can ship)")
    @PostMapping("/sales-orders/{id}/ship")
    public ResponseEntity<ApiResponse<Map<String, Object>>> ship(@PathVariable long id, @RequestBody(required = false) Shipment s, Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Shipped", sales.ship(id, s, auth.getName())));
    }

    @Operation(summary = "Cancel (nothing shipped) or close (part shipped); releases the reservations")
    @PostMapping("/sales-orders/{id}/cancel")
    public ResponseEntity<ApiResponse<Map<String, Object>>> cancel(@PathVariable long id, Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Order ended", sales.cancel(id, auth.getName())));
    }
}
