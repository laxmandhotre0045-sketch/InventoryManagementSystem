package com.company.inventory.controller;

import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.PurchaseOrderDtos.Detail;
import com.company.inventory.dto.PurchaseOrderDtos.PoInput;
import com.company.inventory.dto.PurchaseOrderDtos.PoList;
import com.company.inventory.dto.PurchaseOrderDtos.ReceiveRequest;
import com.company.inventory.service.PurchaseOrderService;

import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

/**
 * Purchase orders (F21): draft → approved → sent → partly / fully received → closed.
 * Reading needs Purchases: View, approving needs Purchases: Approve, everything else Purchases: Edit.
 */
@RestController
@RequestMapping("/purchase-orders")
@Tag(name = "Purchase orders", description = "Orders to suppliers, approval and receiving against the order")
public class PurchaseOrderController {

    private final PurchaseOrderService service;

    public PurchaseOrderController(PurchaseOrderService service) {
        this.service = service;
    }

    @GetMapping
    public PoList list(@RequestParam(required = false) String status, @RequestParam(required = false) Long supplierId,
                       @RequestParam(required = false) String q) {
        return service.list(status, supplierId, q);
    }

    @GetMapping("/{id}")
    public Detail get(@PathVariable Long id) {
        return service.get(id);
    }

    @PostMapping
    public Detail create(@Valid @RequestBody PoInput in) {
        return service.get(service.create(in, null).getId());
    }

    @PutMapping("/{id}")
    public Detail update(@PathVariable Long id, @Valid @RequestBody PoInput in) {
        return service.get(service.update(id, in).getId());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, String>> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.ok(Map.of("message", "Purchase order deleted"));
    }

    @PostMapping("/{id}/approve")
    public Detail approve(@PathVariable Long id) {
        return service.get(service.approve(id).getId());
    }

    @PostMapping("/{id}/send")
    public Detail send(@PathVariable Long id) {
        return service.get(service.markSent(id).getId());
    }

    @PostMapping("/{id}/cancel")
    public Detail cancel(@PathVariable Long id) {
        return service.get(service.cancel(id).getId());
    }

    @PostMapping("/{id}/receive")
    public Detail receive(@PathVariable Long id, @Valid @RequestBody ReceiveRequest req) {
        return service.get(service.receive(id, req).getId());
    }
}
