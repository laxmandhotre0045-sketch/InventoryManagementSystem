package com.company.inventory.controller;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.StockReturnDtos.CreateRequest;
import com.company.inventory.dto.StockReturnDtos.Detail;
import com.company.inventory.dto.StockReturnDtos.Overview;
import com.company.inventory.dto.StockReturnDtos.SettleRequest;
import com.company.inventory.dto.StockReturnDtos.SupplierHint;
import com.company.inventory.service.StockReturnService;

import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

/** Returns to supplier and scrap (F25). Reading needs Components: View; the rest needs Stock: Adjust. */
@RestController
@RequestMapping("/stock-returns")
@Tag(name = "Returns & scrap", description = "Return parts to suppliers, track credits and replacements, write off scrap")
public class StockReturnController {

    private final StockReturnService service;

    public StockReturnController(StockReturnService service) {
        this.service = service;
    }

    @GetMapping
    public Overview overview() {
        return service.overview();
    }

    @GetMapping("/hint")
    public SupplierHint hint(@RequestParam Long componentId, @RequestParam(required = false) Long warehouseId) {
        return service.hint(componentId, warehouseId);
    }

    @GetMapping("/{id}")
    public Detail get(@PathVariable Long id) {
        return service.get(id);
    }

    @PostMapping
    public Detail create(@Valid @RequestBody CreateRequest req) {
        return service.create(req);
    }

    @PostMapping("/{id}/settle")
    public Detail settle(@PathVariable Long id, @Valid @RequestBody SettleRequest req) {
        return service.settle(id, req);
    }
}
