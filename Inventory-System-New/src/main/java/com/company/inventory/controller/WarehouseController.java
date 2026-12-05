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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.WarehouseDtos.Location;
import com.company.inventory.dto.WarehouseDtos.LocationRequest;
import com.company.inventory.dto.WarehouseDtos.LocationStock;
import com.company.inventory.dto.WarehouseDtos.PartLocation;
import com.company.inventory.dto.WarehouseDtos.TransferRequest;
import com.company.inventory.dto.WarehouseDtos.TransferResult;
import com.company.inventory.service.WarehouseService;

import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

/**
 * Locations (F11). Reading needs Components: View, transfers need Stock: Adjust, creating and
 * editing locations needs Storage: Edit (SecurityConfig).
 */
@RestController
@RequestMapping("/warehouses")
@Tag(name = "Locations", description = "Warehouses / stores, stock per location and transfers")
public class WarehouseController {

    private final WarehouseService service;

    public WarehouseController(WarehouseService service) {
        this.service = service;
    }

    @GetMapping
    public List<Location> list() {
        return service.list();
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(@Valid @RequestBody LocationRequest req) {
        var w = service.create(req);
        return ResponseEntity.status(201).body(Map.of("id", w.getId(), "message", w.getName() + " added"));
    }

    @PutMapping("/{id}")
    public Map<String, Object> update(@PathVariable Long id, @Valid @RequestBody LocationRequest req) {
        var w = service.update(id, req);
        return Map.of("id", w.getId(), "message", w.getName() + " saved");
    }

    @DeleteMapping("/{id}")
    public Map<String, String> delete(@PathVariable Long id) {
        return Map.of("message", service.delete(id));
    }

    @PostMapping("/{id}/default")
    public Map<String, String> makeDefault(@PathVariable Long id) {
        service.makeDefault(id);
        return Map.of("message", "Default location changed");
    }

    @GetMapping("/{id}/stock")
    public List<LocationStock> stock(@PathVariable Long id, @RequestParam(required = false) String q) {
        return service.stock(id, q);
    }

    @GetMapping("/by-component/{componentId}")
    public List<PartLocation> partLocations(@PathVariable Long componentId) {
        return service.partLocations(componentId);
    }

    @PostMapping("/transfers")
    public TransferResult transfer(@Valid @RequestBody TransferRequest req) {
        return service.transfer(req);
    }
}
