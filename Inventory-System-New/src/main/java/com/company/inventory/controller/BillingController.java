package com.company.inventory.controller;

import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.billing.BillingService;
import com.company.inventory.dto.response.ApiResponse;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@RequestMapping("/billing")
@Tag(name = "Billing", description = "Plan, usage, limits and invoices for the signed-in company")
public class BillingController {

    private final BillingService billing;

    public BillingController(BillingService billing) {
        this.billing = billing;
    }

    @Operation(summary = "Current plan, usage against limits, the plan catalogue and invoices")
    @GetMapping
    public ResponseEntity<ApiResponse<Map<String, Object>>> overview() {
        return ResponseEntity.ok(ApiResponse.success("Billing", billing.overview()));
    }

    @Operation(summary = "Change plan (test mode: records a paid invoice, charges nothing)")
    @PostMapping("/checkout")
    public ResponseEntity<ApiResponse<Map<String, Object>>> checkout(@RequestBody Map<String, String> body,
                                                                     Authentication authentication) {
        Map<String, Object> result = billing.checkout(body.get("plan"), body.get("cycle"), authentication.getName());
        return ResponseEntity.ok(ApiResponse.success("Plan updated", result));
    }

    @Operation(summary = "Cancel at the end of the paid period (a trial ends now)")
    @PostMapping("/cancel")
    public ResponseEntity<ApiResponse<Map<String, Object>>> cancel() {
        billing.cancel();
        return ResponseEntity.ok(ApiResponse.success("Plan cancelled", billing.overview()));
    }

    @Operation(summary = "Undo a cancellation before the period ends")
    @PostMapping("/resume")
    public ResponseEntity<ApiResponse<Map<String, Object>>> resume() {
        billing.resume();
        return ResponseEntity.ok(ApiResponse.success("Plan resumed", billing.overview()));
    }
}
