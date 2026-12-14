package com.company.inventory.controller;

import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.valuation.ValuationService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@RequestMapping("/valuation")
@Tag(name = "Stock valuation", description = "FIFO, weighted average and latest-price valuation, COGS, ageing (F19)")
public class ValuationController {

    private final ValuationService valuation;

    public ValuationController(ValuationService valuation) {
        this.valuation = valuation;
    }

    @Operation(summary = "Stock value by method, cost of goods issued over the last N days, ageing, trend, per item")
    @GetMapping
    public ResponseEntity<ApiResponse<Map<String, Object>>> overview(@RequestParam(defaultValue = "FIFO") String method,
                                                                     @RequestParam(defaultValue = "90") int days) {
        int d = Math.max(1, Math.min(days, 730));
        return ResponseEntity.ok(ApiResponse.success("Valuation", valuation.overview(method, d)));
    }

    @Operation(summary = "One item's FIFO cost layers and movement-by-movement cost history")
    @GetMapping("/item/{componentId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> item(@PathVariable long componentId) {
        return ResponseEntity.ok(ApiResponse.success("Valuation", valuation.item(componentId)));
    }
}
