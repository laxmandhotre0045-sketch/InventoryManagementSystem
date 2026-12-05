package com.company.inventory.controller;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.request.UseComponentRequest;
import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.dto.response.UsedComponentsResponse;
import com.company.inventory.service.impl.UsedComponentsService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/used-components")
@Tag(name = "Used components", description = "Components used, broken or taken out for another reason")
public class UsedComponentsController {

    private final UsedComponentsService service;

    public UsedComponentsController(UsedComponentsService service) {
        this.service = service;
    }

    @Operation(summary = "Everything used, newest first — one project's, or all projects' plus general stock")
    @GetMapping
    public ResponseEntity<ApiResponse<UsedComponentsResponse>> list(@RequestParam(required = false) Long projectId) {
        return ResponseEntity.ok(ApiResponse.success("Used components retrieved successfully", service.list(projectId)));
    }

    @Operation(summary = "Record units as used, broken or other — stock goes down")
    @PostMapping
    public ResponseEntity<ApiResponse<UsedComponentsResponse.Entry>> record(@Valid @RequestBody UseComponentRequest request,
                                                                            Authentication authentication) {
        String username = authentication != null ? authentication.getName() : "SYSTEM";
        UsedComponentsResponse.Entry e = service.record(request, username);
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success(
                e.getQuantity() + " × " + e.getComponentName() + " recorded as " + e.getReasonLabel().toLowerCase()
                        + " — " + e.getInStockNow() + " left in stock", e));
    }
}
