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
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.StockCountDtos.CountList;
import com.company.inventory.dto.StockCountDtos.CreateRequest;
import com.company.inventory.dto.StockCountDtos.Detail;
import com.company.inventory.dto.StockCountDtos.PostResult;
import com.company.inventory.dto.StockCountDtos.ScanRequest;
import com.company.inventory.dto.StockCountDtos.ScanResponse;
import com.company.inventory.dto.StockCountDtos.Summary;
import com.company.inventory.dto.StockCountDtos.UpdateLines;
import com.company.inventory.service.StockCountService;

import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

/** Stock counts (F16). Reading needs Components: View; counting and posting need Stock: Adjust. */
@RestController
@RequestMapping("/stock-counts")
@Tag(name = "Stock counts", description = "Cycle counts: count sheets, scanning, variance review and posting")
public class StockCountController {

    private final StockCountService service;

    public StockCountController(StockCountService service) {
        this.service = service;
    }

    @GetMapping
    public CountList list() {
        return service.list();
    }

    @GetMapping("/{id}")
    public Detail get(@PathVariable Long id) {
        return service.get(id);
    }

    @PostMapping
    public Detail create(@Valid @RequestBody CreateRequest req) {
        return service.create(req);
    }

    @PutMapping("/{id}/lines")
    public Detail updateLines(@PathVariable Long id, @Valid @RequestBody UpdateLines req) {
        return service.updateLines(id, req.lines());
    }

    @PostMapping("/{id}/scan")
    public ScanResponse scan(@PathVariable Long id, @Valid @RequestBody ScanRequest req) {
        return service.scan(id, req);
    }

    @PostMapping("/{id}/post")
    public PostResult post(@PathVariable Long id) {
        return service.post(id);
    }

    @PostMapping("/{id}/cancel")
    public Summary cancel(@PathVariable Long id) {
        return service.cancel(id);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, String>> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.ok(Map.of("message", "Stock count deleted"));
    }
}
