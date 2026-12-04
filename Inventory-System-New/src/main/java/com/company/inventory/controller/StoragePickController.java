package com.company.inventory.controller;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.request.StoragePickRequest;
import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.dto.response.PagedResponse;
import com.company.inventory.dto.response.StoragePickResponse;
import com.company.inventory.service.StoragePickService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

/**
 * Picks from the Storage 3D pick list. Confirming needs STOCK_ADJUST (it takes parts out
 * of stock); reading the history needs STORAGE_VIEW — see SecurityConfig.
 */
@RestController
@RequestMapping("/storage-picks")
@Validated
@Tag(name = "Storage Picks", description = "Confirm picks (stock out) and see who took what")
public class StoragePickController {

    private final StoragePickService pickService;

    public StoragePickController(StoragePickService pickService) {
        this.pickService = pickService;
    }

    @Operation(summary = "Confirm a pick: take every line out of stock, all or nothing")
    @PostMapping
    public ResponseEntity<ApiResponse<StoragePickResponse>> confirm(@Valid @RequestBody StoragePickRequest request,
                                                                    Authentication authentication) {
        String username = authentication != null ? authentication.getName() : "SYSTEM";
        StoragePickResponse pick = pickService.confirm(request, username);
        // A replay of an already-confirmed request is not a new resource.
        HttpStatus status = pick.isReplayed() ? HttpStatus.OK : HttpStatus.CREATED;
        return ResponseEntity.status(status).body(ApiResponse.success(
                pick.isReplayed() ? "Pick already confirmed" : "Pick confirmed: stock updated", pick));
    }

    @Operation(summary = "Pick history, newest first; filter by component to see who took a part")
    @GetMapping
    public ResponseEntity<ApiResponse<PagedResponse<StoragePickResponse>>> history(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) Long componentId) {
        return ResponseEntity.ok(ApiResponse.success("Picks retrieved", pickService.history(page, size, componentId)));
    }

    @Operation(summary = "One pick with all its lines")
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<StoragePickResponse>> get(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("Pick retrieved", pickService.get(id)));
    }
}
