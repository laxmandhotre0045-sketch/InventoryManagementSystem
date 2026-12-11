package com.company.inventory.service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

/**
 * The company's own logo (F5). Stored as bytes in {@code company_logos}, one row per company,
 * and served back as a data URL so the browser can show it without an authenticated image
 * request. Only PNG, JPEG, WebP and SVG are accepted, checked by content rather than by name.
 */
@Service
public class CompanyLogoService {

    public static final int MAX_BYTES = 512 * 1024;

    public record Logo(String dataUrl, String contentType, int size, LocalDateTime updatedAt) {}

    private final JdbcTemplate jdbc;

    public CompanyLogoService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public Logo get() {
        List<Logo> rows = jdbc.query(
                "SELECT content, content_type, updated_at FROM company_logos WHERE company_id = ?",
                (rs, i) -> {
                    byte[] bytes = rs.getBytes("content");
                    String type = rs.getString("content_type");
                    return new Logo("data:" + type + ";base64," + Base64.getEncoder().encodeToString(bytes),
                            type, bytes.length, DbTime.read(rs, "updated_at"));
                },
                TenantContext.current());
        return rows.isEmpty() ? null : rows.get(0);
    }

    @Transactional
    public Logo save(MultipartFile file, String user) {
        if (file == null || file.isEmpty()) throw new IllegalArgumentException("Choose an image file");
        if (file.getSize() > MAX_BYTES) throw new IllegalArgumentException("The logo must be 512 KB or smaller");
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new IllegalArgumentException("Could not read the file");
        }
        String type = sniff(bytes);
        if (type == null) throw new IllegalArgumentException("Use a PNG, JPG, WebP or SVG image");
        long company = TenantContext.current();
        jdbc.update("DELETE FROM company_logos WHERE company_id = ?", company);
        jdbc.update("INSERT INTO company_logos (company_id, content, content_type, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)",
                DbTime.args(company, bytes, type, user, LocalDateTime.now()));
        return get();
    }

    @Transactional
    public void remove() {
        jdbc.update("DELETE FROM company_logos WHERE company_id = ?", TenantContext.current());
    }

    /** The image type from its first bytes; null when it is not an accepted image. */
    static String sniff(byte[] b) {
        if (b.length >= 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') return "image/png";
        if (b.length >= 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) return "image/jpeg";
        if (b.length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
                && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') return "image/webp";
        String head = new String(b, 0, Math.min(b.length, 1024), StandardCharsets.UTF_8).trim().toLowerCase(Locale.ROOT);
        if (head.startsWith("﻿")) head = head.substring(1);
        if ((head.startsWith("<?xml") || head.startsWith("<svg")) && head.contains("<svg")) return "image/svg+xml";
        return null;
    }

    public static Map<String, Object> describe(Logo logo) {
        return logo == null ? null : Map.of("dataUrl", logo.dataUrl(), "contentType", logo.contentType(),
                "size", logo.size(), "updatedAt", String.valueOf(logo.updatedAt()));
    }
}
