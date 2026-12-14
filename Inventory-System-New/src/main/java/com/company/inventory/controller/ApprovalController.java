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
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.approvals.ApprovalEngine;
import com.company.inventory.approvals.ApprovalEngine.Rule;
import com.company.inventory.approvals.ApprovalEngine.RuleDraft;
import com.company.inventory.approvals.ApprovalService;
import com.company.inventory.dto.response.ApiResponse;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@RequestMapping("/approvals")
@Tag(name = "Approvals", description = "Approval rules and the approvals inbox (F24)")
public class ApprovalController {

    public record Decision(Boolean approve, String comment) {}

    private final ApprovalService approvals;
    private final ApprovalEngine engine;

    public ApprovalController(ApprovalService approvals, ApprovalEngine engine) {
        this.approvals = approvals;
        this.engine = engine;
    }

    @Operation(summary = "Waiting for a decision, recent decisions, rules")
    @GetMapping
    public ResponseEntity<ApiResponse<Map<String, Object>>> inbox() {
        return ResponseEntity.ok(ApiResponse.success("Approvals", approvals.inbox()));
    }

    @PostMapping("/{id}/decide")
    public ResponseEntity<ApiResponse<Map<String, Object>>> decide(@PathVariable long id, @RequestBody Decision d, Authentication auth) {
        boolean yes = Boolean.TRUE.equals(d.approve());
        return ResponseEntity.ok(ApiResponse.success(yes ? "Approved" : "Rejected", approvals.decide(id, yes, d.comment(), auth.getName())));
    }

    @PostMapping("/purchase-orders/{id}/approve")
    public ResponseEntity<ApiResponse<Map<String, Object>>> approvePo(@PathVariable long id) {
        return ResponseEntity.ok(ApiResponse.success("Approved", approvals.approvePurchaseOrder(id)));
    }

    @GetMapping("/rules")
    public ResponseEntity<ApiResponse<List<Rule>>> rules() {
        return ResponseEntity.ok(ApiResponse.success("Rules", engine.rules()));
    }

    @PostMapping("/rules")
    public ResponseEntity<ApiResponse<Rule>> addRule(@RequestBody RuleDraft d, Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Rule added", engine.save(null, d, auth.getName())));
    }

    @PutMapping("/rules/{id}")
    public ResponseEntity<ApiResponse<Rule>> saveRule(@PathVariable long id, @RequestBody RuleDraft d, Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Rule saved", engine.save(id, d, auth.getName())));
    }

    @DeleteMapping("/rules/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteRule(@PathVariable long id) {
        engine.delete(id);
        return ResponseEntity.ok(ApiResponse.success("Rule removed", null));
    }
}
