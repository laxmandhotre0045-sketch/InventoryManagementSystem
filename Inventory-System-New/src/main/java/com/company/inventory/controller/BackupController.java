package com.company.inventory.controller;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.company.inventory.backup.BackupScheduler;
import com.company.inventory.backup.BackupService;
import com.company.inventory.backup.BackupService.Backup;
import com.company.inventory.backup.BackupService.Verification;
import com.company.inventory.dto.response.ApiResponse;
import com.company.inventory.entity.AuditLog;
import com.company.inventory.repository.AuditLogRepository;
import com.company.inventory.service.AccountSecurityService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;

@RestController
@RequestMapping("/backups")
@Tag(name = "Backups", description = "Company backups: create, download, verify, restore")
public class BackupController {

    private final BackupService backups;
    private final BackupScheduler scheduler;
    private final AuditLogRepository audit;

    public BackupController(BackupService backups, BackupScheduler scheduler, AuditLogRepository audit) {
        this.backups = backups;
        this.scheduler = scheduler;
        this.audit = audit;
    }

    @Operation(summary = "Backups, schedule and what a backup would contain")
    @GetMapping
    public ResponseEntity<ApiResponse<Map<String, Object>>> overview() {
        long co = backups.currentCompany();
        List<Backup> list = backups.list(co);
        Map<String, Long> live = backups.liveCounts(co);
        Map<String, String> s = scheduler.settings(co);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("backups", list);
        out.put("autoBackup", "true".equalsIgnoreCase(s.get("backup.autoBackup")));
        out.put("frequency", s.get("backup.frequency"));
        out.put("retentionDays", s.get("backup.retentionDays"));
        out.put("nextAutoAt", scheduler.nextDue(co));
        out.put("lastBackupAt", list.isEmpty() ? null : list.get(0).createdAt());
        out.put("totalBytes", list.stream().mapToLong(Backup::sizeBytes).sum());
        out.put("liveTables", live);
        out.put("liveRows", live.values().stream().mapToLong(Long::longValue).sum());
        return ResponseEntity.ok(ApiResponse.success("Backups", out));
    }

    @Operation(summary = "Take a backup now")
    @PostMapping
    public ResponseEntity<ApiResponse<Backup>> create(@RequestBody(required = false) Map<String, String> body, Authentication auth, HttpServletRequest http) {
        long co = backups.currentCompany();
        Backup b = backups.create(co, "MANUAL", body == null ? null : body.get("note"), auth.getName());
        log(auth, http, "CREATE", b, "Backup taken: " + b.rowCount() + " records in " + b.tableCount() + " tables");
        return ResponseEntity.ok(ApiResponse.success("Backup ready", b));
    }

    @Operation(summary = "Download a backup file")
    @GetMapping("/{id}/download")
    public ResponseEntity<Resource> download(@PathVariable long id, Authentication auth, HttpServletRequest http) {
        long co = backups.currentCompany();
        Backup b = backups.get(co, id);
        Path p = backups.file(co, b);
        if (!Files.exists(p)) throw new IllegalArgumentException("The backup file is missing from the server");
        log(auth, http, "DOWNLOAD", b, "Backup downloaded");
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + b.fileName() + "\"")
                .contentType(MediaType.parseMediaType("application/zip"))
                .body(new FileSystemResource(p));
    }

    @Operation(summary = "Check a backup is complete and readable")
    @PostMapping("/{id}/verify")
    public ResponseEntity<ApiResponse<Verification>> verify(@PathVariable long id) {
        Verification v = backups.verify(backups.currentCompany(), id);
        return ResponseEntity.ok(ApiResponse.success(v.message(), v));
    }

    @Operation(summary = "Replace the company's data with a backup (a safety backup is taken first)")
    @PostMapping("/{id}/restore")
    public ResponseEntity<ApiResponse<Map<String, Object>>> restore(@PathVariable long id, @RequestBody Map<String, String> body,
                                                                     Authentication auth, HttpServletRequest http) {
        long co = backups.currentCompany();
        if (body == null || !"RESTORE".equals(body.get("confirm"))) {
            throw new IllegalArgumentException("Type RESTORE to confirm");
        }
        Backup b = backups.get(co, id);
        Map<String, Object> result = backups.restore(co, id, auth.getName());
        log(auth, http, "RESTORE", b, "Data restored from the backup of " + b.createdAt().toLocalDate() + " (" + result.get("rows") + " records)");
        return ResponseEntity.ok(ApiResponse.success("Restored", result));
    }

    @Operation(summary = "Upload a downloaded backup file so it can be restored")
    @PostMapping("/upload")
    public ResponseEntity<ApiResponse<Backup>> upload(@RequestParam("file") MultipartFile file, Authentication auth, HttpServletRequest http) throws IOException {
        Backup b = backups.upload(backups.currentCompany(), file.getInputStream(), auth.getName());
        log(auth, http, "UPLOAD", b, "Backup file uploaded");
        return ResponseEntity.ok(ApiResponse.success("Backup uploaded", b));
    }

    @Operation(summary = "Delete a backup")
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable long id, Authentication auth, HttpServletRequest http) {
        long co = backups.currentCompany();
        Backup b = backups.get(co, id);
        backups.delete(co, id);
        log(auth, http, "DELETE", b, "Backup deleted");
        return ResponseEntity.ok(ApiResponse.success("Deleted", null));
    }

    private void log(Authentication auth, HttpServletRequest http, String action, Backup b, String text) {
        audit.save(AuditLog.builder().user(auth.getName()).action(action).entityType("Backup").entityId(b.id())
                .entityLabel(b.fileName()).description(text).timestamp(LocalDateTime.now())
                .ip(AccountSecurityService.clientIp(http)).build());
    }
}
