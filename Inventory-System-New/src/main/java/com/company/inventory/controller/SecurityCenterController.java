package com.company.inventory.controller;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.entity.AuditLog;
import com.company.inventory.repository.AuditLogRepository;
import com.company.inventory.securitycenter.SecurityPolicyService;
import com.company.inventory.securitycenter.SecurityPolicyService.Policy;
import com.company.inventory.service.AccountSecurityService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;

@RestController
@RequestMapping("/security-center")
@Tag(name = "Security center", description = "Company-wide security policy and health (owner)")
public class SecurityCenterController {

    private final SecurityPolicyService policies;
    private final AuditLogRepository audit;

    public SecurityCenterController(SecurityPolicyService policies, AuditLogRepository audit) {
        this.policies = policies;
        this.audit = audit;
    }

    @Operation(summary = "Security score, checklist, policy, team two-step status and recent sign-ins")
    @GetMapping
    public ResponseEntity<ApiResponse<Map<String, Object>>> overview(HttpServletRequest http) {
        return ResponseEntity.ok(ApiResponse.success("Security", policies.overview(AccountSecurityService.clientIp(http))));
    }

    @Operation(summary = "Save the company's security policy")
    @PutMapping("/policy")
    public ResponseEntity<ApiResponse<Map<String, Object>>> save(@RequestBody Policy in, Authentication auth, HttpServletRequest http) {
        String ip = AccountSecurityService.clientIp(http);
        Policy before = policies.current();
        Policy after = policies.save(in, ip, auth.getName());
        List<String> changes = new ArrayList<>();
        if (before.requireTwoFactor() != after.requireTwoFactor()) changes.add("two-step sign-in " + (after.requireTwoFactor() ? "required" : "optional"));
        if (before.minPasswordLength() != after.minPasswordLength()) changes.add("minimum password length " + before.minPasswordLength() + " → " + after.minPasswordLength());
        if (before.requireMixed() != after.requireMixed()) changes.add("mixed-case passwords " + (after.requireMixed() ? "on" : "off"));
        if (before.idleTimeoutMinutes() != after.idleTimeoutMinutes()) changes.add("idle sign-out " + label(before.idleTimeoutMinutes()) + " → " + label(after.idleTimeoutMinutes()));
        if (!before.allowedIps().equals(after.allowedIps())) changes.add("allowed networks: " + (after.allowedIps().isEmpty() ? "any" : String.join(", ", after.allowedIps())));
        if (!changes.isEmpty()) {
            audit.save(AuditLog.builder().user(auth.getName()).action("UPDATE").entityType("SecurityPolicy")
                    .entityLabel("Security policy").description("Security policy: " + String.join("; ", changes))
                    .timestamp(LocalDateTime.now()).ip(ip).build());
        }
        return ResponseEntity.ok(ApiResponse.success(changes.isEmpty() ? "No changes" : "Security policy saved", policies.overview(ip)));
    }

    private static String label(int minutes) {
        return minutes == 0 ? "off" : minutes + " min";
    }
}
