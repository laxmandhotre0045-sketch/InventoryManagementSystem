package com.company.inventory.controller;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.ItemInsightsDtos.Insights;
import com.company.inventory.service.ItemInsightsService;

import io.swagger.v3.oas.annotations.tags.Tag;

/** Numbers for the item page (U4). Covered by the Components: View rule for GET /components/**. */
@RestController
@Tag(name = "Components")
public class ItemInsightsController {

    private final ItemInsightsService service;

    public ItemInsightsController(ItemInsightsService service) {
        this.service = service;
    }

    @GetMapping("/components/{id}/insights")
    public Insights insights(@PathVariable Long id) {
        return service.insights(id);
    }
}
