package com.company.inventory.controller;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.request.StoragePlaceRequest;
import com.company.inventory.dto.request.StorageRackRequest;
import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.dto.response.RackLayoutResponse;
import com.company.inventory.entity.StorageRack;
import com.company.inventory.service.StorageRackService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

/**
 * Storage racks for the 3D view. Reading (list + layout) is open to every signed-in user,
 * like the components list; creating, editing and deleting racks is admin-only through
 * the catch-all rule in SecurityConfig.
 */
@RestController
@RequestMapping("/storage-racks")
@Validated
@Tag(name = "Storage Racks", description = "Rack geometry and the 3D storage layout")
public class StorageRackController {

    private final StorageRackService rackService;

    public StorageRackController(StorageRackService rackService) {
        this.rackService = rackService;
    }

    @Operation(summary = "3D layout: every rack with the components in each bin")
    @GetMapping("/layout")
    public ResponseEntity<ApiResponse<RackLayoutResponse>> getLayout() {
        return ResponseEntity.ok(ApiResponse.success("Layout retrieved successfully", rackService.getLayout()));
    }

    @Operation(summary = "List registered racks")
    @GetMapping
    public ResponseEntity<ApiResponse<List<StorageRack>>> getAll() {
        return ResponseEntity.ok(ApiResponse.success("Racks retrieved successfully", rackService.getAll()));
    }

    @Operation(summary = "Register a rack (size and floor position)")
    @PostMapping
    public ResponseEntity<ApiResponse<StorageRack>> create(@Valid @RequestBody StorageRackRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("Rack created successfully", rackService.create(request)));
    }

    @Operation(summary = "Update a rack")
    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<StorageRack>> update(@PathVariable Long id,
                                                           @Valid @RequestBody StorageRackRequest request) {
        return ResponseEntity.ok(ApiResponse.success("Rack updated successfully", rackService.update(id, request)));
    }

    @Operation(summary = "File a component in a drawer (Storage 3D: add / move a part here)")
    @PostMapping("/place")
    public ResponseEntity<ApiResponse<java.util.Map<String, Object>>> place(@Valid @RequestBody StoragePlaceRequest request) {
        var c = rackService.placeComponent(request.getComponentId(), request.getRackCode(), request.getShelf(), request.getBin());
        java.util.Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("componentId", c.getId());
        out.put("componentName", c.getComponentName());
        out.put("rackNo", c.getRackNo());
        out.put("shelfNo", c.getShelfNo());
        out.put("binNo", c.getBinNo());
        return ResponseEntity.ok(ApiResponse.success(c.getComponentName() + " filed in " + c.getRackNo()
                + "-S" + c.getShelfNo() + "-B" + c.getBinNo(), out));
    }

    @Operation(summary = "Delete a rack (components keep their Rack No)")
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable Long id) {
        rackService.delete(id);
        return ResponseEntity.ok(ApiResponse.success("Rack deleted successfully", null));
    }
}
