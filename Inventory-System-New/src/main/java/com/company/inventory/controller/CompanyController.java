package com.company.inventory.controller;

import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.dto.response.CompanyResponse;
import com.company.inventory.service.CompanyLogoService;
import com.company.inventory.service.CompanyService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@RequestMapping("/company")
@Tag(name = "Company", description = "The signed-in user's company")
public class CompanyController {

    private final CompanyService companyService;
    private final CompanyLogoService logoService;

    public CompanyController(CompanyService companyService, CompanyLogoService logoService) {
        this.companyService = companyService;
        this.logoService = logoService;
    }

    @Operation(summary = "The company's logo as a data URL (null when none is set)")
    @GetMapping("/logo")
    public ResponseEntity<ApiResponse<Map<String, Object>>> logo() {
        return ResponseEntity.ok(ApiResponse.success("Logo", CompanyLogoService.describe(logoService.get())));
    }

    @Operation(summary = "Upload the company's logo (PNG, JPG, WebP or SVG, up to 512 KB)")
    @PutMapping(value = "/logo", consumes = "multipart/form-data")
    public ResponseEntity<ApiResponse<Map<String, Object>>> uploadLogo(@RequestParam("file") MultipartFile file,
                                                                       Authentication authentication) {
        return ResponseEntity.ok(ApiResponse.success("Logo updated",
                CompanyLogoService.describe(logoService.save(file, authentication.getName()))));
    }

    @Operation(summary = "Remove the company's logo")
    @DeleteMapping("/logo")
    public ResponseEntity<ApiResponse<Void>> removeLogo() {
        logoService.remove();
        return ResponseEntity.ok(ApiResponse.success("Logo removed", null));
    }

    @Operation(summary = "The signed-in user's company")
    @GetMapping
    public ResponseEntity<ApiResponse<CompanyResponse>> current() {
        return ResponseEntity.ok(ApiResponse.success("Company retrieved", companyService.current()));
    }

    @Operation(summary = "Rename the company (admin)")
    @PutMapping
    public ResponseEntity<ApiResponse<CompanyResponse>> rename(@RequestBody Map<String, String> body,
                                                               Authentication authentication) {
        return ResponseEntity.ok(ApiResponse.success("Company updated",
                companyService.rename(body.get("name"), authentication.getName())));
    }
}
