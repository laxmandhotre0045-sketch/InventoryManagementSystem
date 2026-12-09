package com.company.inventory.controller;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.ScanDtos.AssignRequest;
import com.company.inventory.dto.ScanDtos.ScanResult;
import com.company.inventory.service.ScanService;

import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

/** Barcode / QR scanning. Lookup needs Components: View; attaching a barcode needs Components: Edit. */
@RestController
@RequestMapping("/scan")
@Tag(name = "Scanning", description = "Resolve a scanned barcode, item code or label link to a part")
public class ScanController {

    private final ScanService scans;

    public ScanController(ScanService scans) {
        this.scans = scans;
    }

    @GetMapping
    public ScanResult lookup(@RequestParam String code) {
        return scans.lookup(code);
    }

    @PostMapping("/assign")
    public ScanResult assign(@Valid @RequestBody AssignRequest req) {
        return scans.assign(req.componentId(), req.barcode());
    }
}
