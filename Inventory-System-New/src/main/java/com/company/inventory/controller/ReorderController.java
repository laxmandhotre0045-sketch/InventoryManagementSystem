package com.company.inventory.controller;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.PurchaseOrderDtos.Summary;
import com.company.inventory.dto.ReorderDtos.CreateOrders;
import com.company.inventory.dto.ReorderDtos.Overview;
import com.company.inventory.dto.ReorderDtos.RuleRequest;
import com.company.inventory.dto.ReorderDtos.Suggestion;
import com.company.inventory.service.ReorderService;

import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

/** Reorder planner (F15 + F29 run-out forecast). */
@RestController
@RequestMapping("/reorder")
@Tag(name = "Reorder planner", description = "What to order, when, and from whom")
public class ReorderController {

    private final ReorderService service;

    public ReorderController(ReorderService service) {
        this.service = service;
    }

    @GetMapping
    public Overview overview() {
        return service.overview();
    }

    @PutMapping("/rules/{componentId}")
    public Suggestion updateRule(@PathVariable Long componentId, @Valid @RequestBody RuleRequest r) {
        return service.updateRule(componentId, r);
    }

    @PostMapping("/create-pos")
    public List<Summary> createOrders(@Valid @RequestBody CreateOrders req) {
        return service.createOrders(req);
    }
}
