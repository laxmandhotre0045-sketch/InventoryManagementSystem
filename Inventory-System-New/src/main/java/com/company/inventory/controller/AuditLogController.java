package com.company.inventory.controller;

import com.company.inventory.util.DbTime;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.company.inventory.tenant.TenantContext;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

/** Audit log (F10). Needs the Audit log: View permission (SecurityConfig). */
@RestController
@RequestMapping("/audit-logs")
@Tag(name = "Audit log", description = "Who created, changed or deleted what, and when")
public class AuditLogController {

    public record Change(String field, String from, String to) {
    }

    public record Entry(Long id, LocalDateTime at, String user, String action, String entityType, Long entityId,
                        String entityLabel, String description, List<Change> changes, String ip) {
    }

    public record EntryPage(List<Entry> items, long total, int page, int size) {
    }

    public record Facets(List<String> users, List<String> entityTypes, List<String> actions) {
    }

    private static final int MAX_PAGE = 200;

    private final JdbcTemplate jdbc;
    private final ObjectMapper json = new ObjectMapper();

    public AuditLogController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Operation(summary = "Audit entries, newest first")
    @GetMapping
    public ResponseEntity<EntryPage> list(@RequestParam(required = false) String entityType,
                                          @RequestParam(required = false) Long entityId,
                                          @RequestParam(required = false) String user,
                                          @RequestParam(required = false) String action,
                                          @RequestParam(required = false) String q,
                                          @RequestParam(required = false) String from,
                                          @RequestParam(required = false) String to,
                                          @RequestParam(defaultValue = "0") int page,
                                          @RequestParam(defaultValue = "50") int size) {
        int limit = Math.max(1, Math.min(size, MAX_PAGE));
        int offset = Math.max(0, page) * limit;
        StringBuilder where = new StringBuilder("company_id = ?");
        List<Object> args = new ArrayList<>(List.of(TenantContext.current()));
        if (notBlank(entityType)) {
            where.append(" AND entity_type = ?");
            args.add(entityType.trim());
        }
        if (entityId != null) {
            where.append(" AND entity_id = ?");
            args.add(entityId);
        }
        if (notBlank(user)) {
            where.append(" AND `user` = ?");
            args.add(user.trim());
        }
        if (notBlank(action)) {
            where.append(" AND action = ?");
            args.add(action.trim());
        }
        if (notBlank(q)) {
            String like = "%" + q.trim().replace("%", "\\%").replace("_", "\\_") + "%";
            where.append(" AND (entity_label LIKE ? OR description LIKE ? OR changes LIKE ? OR `user` LIKE ?)");
            args.addAll(List.of(like, like, like, like));
        }
        LocalDateTime start = parse(from, false);
        LocalDateTime end = parse(to, true);
        if (start != null) {
            where.append(" AND `timestamp` >= ?");
            args.add(start);
        }
        if (end != null) {
            where.append(" AND `timestamp` < ?");
            args.add(end);
        }

        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE " + where, Long.class, DbTime.args(args));
        List<Object> pageArgs = new ArrayList<>(args);
        pageArgs.add(limit);
        pageArgs.add(offset);
        List<Entry> items = jdbc.query("SELECT id, `timestamp`, `user`, action, entity_type, entity_id, entity_label, "
                        + "description, changes, ip FROM audit_logs WHERE " + where
                        + " ORDER BY `timestamp` DESC, id DESC LIMIT ? OFFSET ?",
                (rs, i) -> {
                    Number eid = (Number) rs.getObject("entity_id");
                    String description = rs.getString("description");
                    return new Entry(rs.getLong("id"), DbTime.read(rs, "timestamp"),
                            rs.getString("user"), rs.getString("action"), rs.getString("entity_type"),
                            eid == null ? null : eid.longValue(), rs.getString("entity_label"),
                            // Purchase-bin entries keep a compressed snapshot in the description.
                            description != null && description.length() > 600 ? description.substring(0, 600) + "…" : description,
                            changes(rs.getString("changes")), rs.getString("ip"));
                }, DbTime.args(pageArgs));
        return ResponseEntity.ok(new EntryPage(items, total == null ? 0 : total, Math.max(0, page), limit));
    }

    @Operation(summary = "Choices for the filters: people, record types and actions seen so far")
    @GetMapping("/facets")
    public ResponseEntity<Facets> facets() {
        long company = TenantContext.current();
        return ResponseEntity.ok(new Facets(
                distinct("`user`", company), distinct("entity_type", company), distinct("action", company)));
    }

    private List<String> distinct(String column, long company) {
        return jdbc.queryForList("SELECT DISTINCT " + column + " FROM audit_logs WHERE company_id = ? AND "
                + column + " IS NOT NULL ORDER BY 1 LIMIT 300", String.class, company);
    }

    private List<Change> changes(String raw) {
        if (raw == null || raw.isBlank()) return Collections.emptyList();
        try {
            List<Map<String, String>> list = json.readValue(raw, new TypeReference<>() { });
            return list.stream().map(m -> new Change(m.get("field"), m.get("from"), m.get("to"))).toList();
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }

    private static LocalDateTime parse(String value, boolean endOfDay) {
        if (!notBlank(value)) return null;
        String v = value.trim();
        try {
            if (v.length() == 10) {
                LocalDate d = LocalDate.parse(v);
                return endOfDay ? d.plusDays(1).atStartOfDay() : d.atStartOfDay();
            }
            return LocalDateTime.parse(v.length() > 19 ? v.substring(0, 19) : v);
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("Dates must look like 2026-12-31");
        }
    }
}
