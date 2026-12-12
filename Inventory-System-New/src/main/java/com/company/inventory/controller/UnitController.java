package com.company.inventory.controller;

import java.util.List;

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

import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.units.UnitService;
import com.company.inventory.units.UnitService.Unit;
import com.company.inventory.units.UnitService.UnitInput;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@RequestMapping("/units")
@Tag(name = "Units of measure", description = "The company's units: pcs, m, kg, reel…")
public class UnitController {

    private final UnitService units;

    public UnitController(UnitService units) {
        this.units = units;
    }

    @Operation(summary = "All units with how many items use each")
    @GetMapping
    public ResponseEntity<ApiResponse<List<Unit>>> list() {
        return ResponseEntity.ok(ApiResponse.success("Units", units.list()));
    }

    @Operation(summary = "Add a unit")
    @PostMapping
    public ResponseEntity<ApiResponse<Unit>> create(@RequestBody UnitInput in) {
        return ResponseEntity.ok(ApiResponse.success("Unit added", units.create(in)));
    }

    @Operation(summary = "Rename or re-classify a unit (renames it on every item)")
    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<Unit>> update(@PathVariable long id, @RequestBody UnitInput in) {
        return ResponseEntity.ok(ApiResponse.success("Unit saved", units.update(id, in)));
    }

    @Operation(summary = "Delete a unit, moving its items to another unit")
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable long id, @RequestParam(required = false) String replaceWith) {
        units.delete(id, replaceWith);
        return ResponseEntity.ok(ApiResponse.success("Unit deleted", null));
    }
}
