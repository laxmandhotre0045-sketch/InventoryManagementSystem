package com.company.inventory.controller;

import java.io.IOException;
import java.util.List;
import java.util.Locale;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.company.inventory.dataio.DataExportService;
import com.company.inventory.dataio.DataImportService;
import com.company.inventory.dto.DataIoDtos.FieldDef;
import com.company.inventory.dto.DataIoDtos.Preview;
import com.company.inventory.dto.DataIoDtos.RunRequest;
import com.company.inventory.dto.DataIoDtos.RunResult;
import com.company.inventory.entity.Permission;

import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;

/**
 * Excel / CSV import and export (F20). The permission depends on what is imported:
 * items need Components: Edit, suppliers Suppliers: Edit, stock levels Stock: Adjust.
 * Exports need the matching View permission.
 */
@RestController
@RequestMapping("/data")
@Tag(name = "Import / export", description = "Excel and CSV import with column mapping and a dry run; Excel export and templates")
public class DataIoController {

    private static final MediaType XLSX = MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    private final DataImportService importer;
    private final DataExportService exporter;

    public DataIoController(DataImportService importer, DataExportService exporter) {
        this.importer = importer;
        this.exporter = exporter;
    }

    @GetMapping("/fields/{type}")
    public List<FieldDef> fields(@PathVariable String type) {
        return DataImportService.fields(type);
    }

    @PostMapping(value = "/import/preview", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Preview preview(@RequestParam("type") String type, @RequestParam("file") MultipartFile file) throws IOException {
        require(editPermission(type));
        return importer.preview(type, file.getBytes(), file.getOriginalFilename());
    }

    @PostMapping("/import/run")
    public RunResult run(@Valid @RequestBody RunRequest req) {
        require(editPermission(req.type()));
        return importer.run(req);
    }

    @GetMapping("/export/{type}")
    public ResponseEntity<byte[]> export(@PathVariable String type) {
        require(viewPermission(type));
        return file(exporter.export(type), DataExportService.fileName(type, false));
    }

    @GetMapping("/template/{type}")
    public ResponseEntity<byte[]> template(@PathVariable String type) {
        DataImportService.fields(type); // validates the type
        return file(exporter.template(type), DataExportService.fileName(type, true));
    }

    private static ResponseEntity<byte[]> file(byte[] body, String name) {
        return ResponseEntity.ok()
                .contentType(XLSX)
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + name + "\"")
                .body(body);
    }

    private static Permission editPermission(String type) {
        return switch (norm(type)) {
            case DataImportService.ITEMS -> Permission.COMPONENTS_EDIT;
            case DataImportService.SUPPLIERS -> Permission.SUPPLIERS_EDIT;
            case DataImportService.STOCK -> Permission.STOCK_ADJUST;
            default -> throw new IllegalArgumentException("Type must be ITEMS, SUPPLIERS or STOCK");
        };
    }

    private static Permission viewPermission(String type) {
        return switch (norm(type)) {
            case DataImportService.ITEMS, DataImportService.STOCK -> Permission.COMPONENTS_VIEW;
            case DataImportService.SUPPLIERS -> Permission.SUPPLIERS_VIEW;
            default -> throw new IllegalArgumentException("Type must be ITEMS, SUPPLIERS or STOCK");
        };
    }

    private static String norm(String type) {
        return type == null ? "" : type.trim().toUpperCase(Locale.ROOT);
    }

    private static void require(Permission p) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean ok = auth != null && auth.getAuthorities().stream().map(GrantedAuthority::getAuthority)
                .anyMatch(a -> a.equals(p.authority()));
        if (!ok) throw new AccessDeniedException("You need the " + p.name() + " permission");
    }
}
