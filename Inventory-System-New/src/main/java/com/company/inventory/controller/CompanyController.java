package com.company.inventory.controller;

import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.dto.response.CompanyResponse;
import com.company.inventory.service.CompanyService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@RequestMapping("/company")
@Tag(name = "Company", description = "The signed-in user's company")
public class CompanyController {

    private final CompanyService companyService;

    public CompanyController(CompanyService companyService) {
        this.companyService = companyService;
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
