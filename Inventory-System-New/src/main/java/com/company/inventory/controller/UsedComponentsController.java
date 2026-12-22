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
import com.company.inventory.service.impl.BomUsageService;
import com.company.inventory.dto.request.BomUsageRequest;
import com.company.inventory.dto.response.BomCheckResponse;
import org.springframework.web.multipart.MultipartFile;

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

    @org.springframework.beans.factory.annotation.Autowired
    private BomUsageService bomUsage;

    @Operation(summary = "Read a BOM (Excel / CSV, or a photo / PDF by OCR) and match every line to inventory — nothing changes")
    @PostMapping(value = "/bom/extract", consumes = "multipart/form-data")
    public ResponseEntity<ApiResponse<BomCheckResponse>> extractBom(@RequestParam("file") MultipartFile file,
                                                                    @RequestParam(value = "boards", defaultValue = "1") int boards)
            throws java.io.IOException {
        BomCheckResponse r = bomUsage.extract(file, boards);
        return ResponseEntity.ok(ApiResponse.success(r.getTotalLines() + " BOM line(s) read — check them before marking as used", r));
    }

    @Operation(summary = "Mark the verified BOM lines as used — all or nothing, stock goes down")
    @PostMapping("/bom")
    public ResponseEntity<ApiResponse<java.util.Map<String, Object>>> recordBom(@Valid @RequestBody BomUsageRequest request,
                                                                                 Authentication authentication) {
        String username = authentication != null ? authentication.getName() : "SYSTEM";
        java.util.Map<String, Object> out = bomUsage.record(request, username);
        boolean replayed = Boolean.TRUE.equals(out.get("replayed"));
        return ResponseEntity.status(replayed ? HttpStatus.OK : HttpStatus.CREATED).body(ApiResponse.success(replayed
                ? out.get("batchNumber") + " was already recorded"
                : out.get("batchNumber") + ": " + out.get("lineCount") + " line(s), " + out.get("totalQuantity") + " pcs marked as used", out));
    }
}
