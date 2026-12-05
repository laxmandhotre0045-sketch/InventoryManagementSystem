package com.company.inventory.controller;

import java.time.OffsetDateTime;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.dto.response.InventoryActivityReport;
import com.company.inventory.service.impl.InventoryActivityService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@RequestMapping("/reports")
@Tag(name = "Reports", description = "Inventory reports")
public class ReportController {

    private final InventoryActivityService activityService;

    public ReportController(InventoryActivityService activityService) {
        this.activityService = activityService;
    }

    @Operation(summary = "Everything that happened in the inventory over a period (default: the last 30 days)")
    @GetMapping("/inventory-activity")
    public ResponseEntity<ApiResponse<InventoryActivityReport>> inventoryActivity(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime to) {
        return ResponseEntity.ok(ApiResponse.success("Inventory activity retrieved successfully",
                activityService.report(from, to)));
    }
}
