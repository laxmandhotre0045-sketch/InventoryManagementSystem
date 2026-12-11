package com.company.inventory.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.OnboardingDtos.CompleteRequest;
import com.company.inventory.dto.OnboardingDtos.Industry;
import com.company.inventory.dto.OnboardingDtos.Result;
import com.company.inventory.service.OnboardingService;

import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

/** Setup wizard for a new company (F2). Finishing or skipping needs Settings: Manage. */
@RestController
@RequestMapping("/onboarding")
@Tag(name = "Onboarding", description = "First-time company setup wizard")
public class OnboardingController {

    private final OnboardingService service;

    public OnboardingController(OnboardingService service) {
        this.service = service;
    }

    @GetMapping("/industries")
    public List<Industry> industries() {
        return service.industries();
    }

    @PostMapping("/complete")
    public Result complete(@Valid @RequestBody CompleteRequest req) {
        return service.complete(req);
    }

    @PostMapping("/skip")
    public ResponseEntity<Map<String, String>> skip() {
        service.skip();
        return ResponseEntity.ok(Map.of("message", "Setup skipped"));
    }
}
