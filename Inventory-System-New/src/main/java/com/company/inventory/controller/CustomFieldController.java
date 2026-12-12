package com.company.inventory.controller;

import java.util.Arrays;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.customfields.CustomFieldService;
import com.company.inventory.customfields.CustomFieldService.Field;
import com.company.inventory.customfields.CustomFieldService.FieldInput;
import com.company.inventory.dto.response.ApiResponse;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@RequestMapping("/custom-fields")
@Tag(name = "Custom fields", description = "Company-defined extra fields on items and suppliers")
public class CustomFieldController {

    private final CustomFieldService fields;

    public CustomFieldController(CustomFieldService fields) {
        this.fields = fields;
    }

    @Operation(summary = "Field definitions for ITEM or SUPPLIER, in display order")
    @GetMapping
    public ResponseEntity<ApiResponse<List<Field>>> list(@RequestParam String entity) {
        return ResponseEntity.ok(ApiResponse.success("Custom fields", fields.list(entity)));
    }

    @Operation(summary = "Add a field (admin)")
    @PostMapping
    public ResponseEntity<ApiResponse<Field>> create(@RequestBody FieldInput in, Authentication auth) {
        return ResponseEntity.ok(ApiResponse.success("Field added", fields.create(in, auth.getName())));
    }

    @Operation(summary = "Rename a field or change its choices and flags (admin)")
    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<Field>> update(@PathVariable Long id, @RequestBody FieldInput in) {
        return ResponseEntity.ok(ApiResponse.success("Field updated", fields.update(id, in)));
    }

    @Operation(summary = "Delete a field and its stored values (admin)")
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Map<String, Long>>> delete(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("Field deleted", Map.of("valuesRemoved", fields.delete(id))));
    }

    @Operation(summary = "Set the display order (admin)")
    @PutMapping("/order")
    public ResponseEntity<ApiResponse<List<Field>>> reorder(@RequestParam String entity, @RequestBody List<Long> ids) {
        return ResponseEntity.ok(ApiResponse.success("Order saved", fields.reorder(entity, ids)));
    }

    @Operation(summary = "Values for several records: id → (field key → value)")
    @GetMapping("/values")
    public ResponseEntity<ApiResponse<Map<Long, Map<String, String>>>> values(@RequestParam String entity, @RequestParam String ids) {
        List<Long> list = Arrays.stream(ids.split(",")).map(String::trim).filter(s -> s.matches("\\d+")).map(Long::valueOf).limit(2000).toList();
        return ResponseEntity.ok(ApiResponse.success("Values", fields.valuesFor(entity, list)));
    }
}
