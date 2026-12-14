package com.company.inventory.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.suppliers.SupplierInsightsService;
import com.company.inventory.suppliers.SupplierInsightsService.Contact;
import com.company.inventory.suppliers.SupplierInsightsService.Terms;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@RequestMapping("/suppliers")
@Tag(name = "Supplier insights", description = "Scorecards, price lists, spend, terms and contacts (F22)")
public class SupplierInsightsController {

    private final SupplierInsightsService insights;

    public SupplierInsightsController(SupplierInsightsService insights) {
        this.insights = insights;
    }

    @Operation(summary = "Score, on-time %, fill rate, spend for every supplier")
    @GetMapping("/scorecards")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> scorecards() {
        return ResponseEntity.ok(ApiResponse.success("Scorecards", insights.scorecards()));
    }

    @Operation(summary = "Everything about one supplier: score, spend, price list, orders, invoices, returns, contacts")
    @GetMapping("/{id}/profile")
    public ResponseEntity<ApiResponse<Map<String, Object>>> profile(@PathVariable long id) {
        return ResponseEntity.ok(ApiResponse.success("Supplier", insights.profile(id)));
    }

    @PutMapping("/{id}/terms")
    public ResponseEntity<ApiResponse<Map<String, Object>>> terms(@PathVariable long id, @RequestBody Terms t) {
        return ResponseEntity.ok(ApiResponse.success("Saved", insights.saveTerms(id, t)));
    }

    @PostMapping("/{id}/contacts")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> addContact(@PathVariable long id, @RequestBody Contact c) {
        return ResponseEntity.ok(ApiResponse.success("Contact added", insights.addContact(id, c)));
    }

    @PutMapping("/{id}/contacts/{contactId}")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> updateContact(@PathVariable long id, @PathVariable long contactId,
                                                                                @RequestBody Contact c) {
        return ResponseEntity.ok(ApiResponse.success("Contact saved", insights.updateContact(id, contactId, c)));
    }

    @DeleteMapping("/{id}/contacts/{contactId}")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> deleteContact(@PathVariable long id, @PathVariable long contactId) {
        return ResponseEntity.ok(ApiResponse.success("Contact removed", insights.deleteContact(id, contactId)));
    }
}
