package com.company.inventory.controller;

import java.util.List;
import java.util.Map;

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

import com.company.inventory.dto.request.FaultCloseRequest;
import com.company.inventory.dto.request.FaultReportRequest;
import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.dto.response.FaultReportResponse;
import com.company.inventory.dto.response.FaultSummaryResponse;
import com.company.inventory.dto.response.PagedResponse;
import com.company.inventory.service.FaultReportService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

/**
 * Faulty parts / equipment and their replacements. Reading needs Components, Equipment or
 * Reports view; writing needs a right that changes stock or equipment (see SecurityConfig,
 * and the finer checks in {@link FaultReportService}).
 */
@RestController
@RequestMapping("/faults")
@Validated
@Tag(name = "Faults", description = "Report faulty parts and equipment, take replacements, close them out")
public class FaultReportController {

    private final FaultReportService service;

    public FaultReportController(FaultReportService service) {
        this.service = service;
    }

    @Operation(summary = "Report a faulty part or piece of equipment, optionally taking a replacement at once")
    @PostMapping
    public ResponseEntity<ApiResponse<FaultReportResponse>> report(@Valid @RequestBody FaultReportRequest request,
                                                                   Authentication authentication) {
        FaultReportResponse f = service.report(request, user(authentication));
        String msg = f.isReplayed() ? "Already reported"
                : f.getReplacementName() != null ? f.getFaultNumber() + " reported · replacement taken"
                : f.getFaultNumber() + " reported";
        return ResponseEntity.status(f.isReplayed() ? HttpStatus.OK : HttpStatus.CREATED).body(ApiResponse.success(msg, f));
    }

    @Operation(summary = "Take the replacement for an open report")
    @PostMapping("/{id}/replace")
    public ResponseEntity<ApiResponse<FaultReportResponse>> replace(@PathVariable Long id,
                                                                    @Valid @RequestBody FaultReportRequest.Replacement request,
                                                                    Authentication authentication) {
        FaultReportResponse f = service.replace(id, request, user(authentication));
        return ResponseEntity.ok(ApiResponse.success(f.getFaultNumber() + " · replacement taken", f));
    }

    @Operation(summary = "Close a report: what happened to the faulty item")
    @PostMapping("/{id}/close")
    public ResponseEntity<ApiResponse<FaultReportResponse>> close(@PathVariable Long id,
                                                                  @Valid @RequestBody FaultCloseRequest request,
                                                                  Authentication authentication) {
        FaultReportResponse f = service.close(id, request, user(authentication));
        return ResponseEntity.ok(ApiResponse.success(f.getFaultNumber() + " closed", f));
    }

    @Operation(summary = "Reports, newest first. componentId / equipmentId match the faulty item or its replacement")
    @GetMapping
    public ResponseEntity<ApiResponse<PagedResponse<FaultReportResponse>>> list(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String itemType,
            @RequestParam(required = false) Long componentId,
            @RequestParam(required = false) Long equipmentId,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {
        return ResponseEntity.ok(ApiResponse.success("Fault reports",
                service.list(status, itemType, componentId, equipmentId, q, page, size)));
    }

    @Operation(summary = "Counts, the last 30 days, most-reported items and the latest reports")
    @GetMapping("/summary")
    public ResponseEntity<ApiResponse<FaultSummaryResponse>> summary() {
        return ResponseEntity.ok(ApiResponse.success("Fault summary", service.summary()));
    }

    @Operation(summary = "What can happen to a faulty item: [{ code, label }]")
    @GetMapping("/resolutions")
    public ResponseEntity<ApiResponse<List<Map<String, String>>>> resolutions() {
        List<Map<String, String>> out = FaultReportService.RESOLUTIONS.entrySet().stream()
                .map(e -> Map.of("code", e.getKey(), "label", e.getValue())).toList();
        return ResponseEntity.ok(ApiResponse.success("Resolutions", out));
    }

    @Operation(summary = "One report")
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<FaultReportResponse>> get(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("Fault report", service.get(id)));
    }

    private static String user(Authentication a) {
        return a != null ? a.getName() : "SYSTEM";
    }
}
