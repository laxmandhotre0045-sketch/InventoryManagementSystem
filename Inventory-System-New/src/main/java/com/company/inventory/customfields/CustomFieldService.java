package com.company.inventory.customfields;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.billing.BillingService;
import com.company.inventory.billing.Metric;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

/**
 * Company-defined extra fields on items and suppliers (F8).
 *
 * <p>Definitions live in {@code custom_fields}; values in {@code custom_field_values}, one row
 * per (field, record), stored as text and validated against the field's type on the way in.
 * A blank value removes the row, so "not filled in" and "deleted" look the same.
 */
@Service
public class CustomFieldService {

    public static final Set<String> ENTITIES = Set.of("ITEM", "SUPPLIER");
    public static final Set<String> TYPES = Set.of("TEXT", "LONG_TEXT", "NUMBER", "DATE", "DROPDOWN", "CHECKBOX", "URL", "EMAIL");
    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");
    private static final Pattern URL = Pattern.compile("^https?://\\S+$", Pattern.CASE_INSENSITIVE);
    private static final int MAX_OPTIONS = 50;

    public record Field(Long id, String entityType, String key, String label, String type, List<String> options,
                        boolean required, boolean showInList, String helpText, int sortOrder, long filled) {}

    public record FieldInput(String entityType, String label, String type, List<String> options,
                             Boolean required, Boolean showInList, String helpText) {}

    private final JdbcTemplate jdbc;
    private final BillingService billing;

    public CustomFieldService(JdbcTemplate jdbc, BillingService billing) {
        this.jdbc = jdbc;
        this.billing = billing;
    }

    // ---- definitions ---------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<Field> list(String entityType) {
        String entity = entity(entityType);
        return jdbc.query("SELECT f.*, (SELECT COUNT(*) FROM custom_field_values v WHERE v.field_id = f.id) AS filled "
                + "FROM custom_fields f WHERE f.company_id = ? AND f.entity_type = ? ORDER BY f.sort_order, f.id",
                (rs, i) -> new Field(rs.getLong("id"), rs.getString("entity_type"), rs.getString("field_key"), rs.getString("label"),
                        rs.getString("field_type"), splitOptions(rs.getString("options")), rs.getBoolean("required"),
                        rs.getBoolean("show_in_list"), rs.getString("help_text"), rs.getInt("sort_order"), rs.getLong("filled")),
                TenantContext.current(), entity);
    }

    @Transactional
    public Field create(FieldInput in, String user) {
        String entity = entity(in.entityType());
        billing.requireRoom(Metric.CUSTOM_FIELDS, 1);
        String label = label(in.label());
        String type = type(in.type());
        List<String> options = options(type, in.options());
        long company = TenantContext.current();
        if (list(entity).stream().anyMatch(f -> f.label().equalsIgnoreCase(label))) {
            throw new IllegalArgumentException("There is already a field called \"" + label + "\"");
        }
        String key = uniqueKey(company, entity, label);
        Integer next = jdbc.queryForObject("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM custom_fields WHERE company_id = ? AND entity_type = ?",
                Integer.class, company, entity);
        LocalDateTime now = LocalDateTime.now();
        jdbc.update("INSERT INTO custom_fields (company_id, entity_type, field_key, label, field_type, options, required, show_in_list, "
                + "help_text, sort_order, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                DbTime.args(company, entity, key, label, type, joinOptions(options), Boolean.TRUE.equals(in.required()),
                        Boolean.TRUE.equals(in.showInList()), help(in.helpText()), next == null ? 1 : next, user, now, now));
        return list(entity).stream().filter(f -> f.key().equals(key)).findFirst().orElseThrow();
    }

    /** Label, options, flags and help can change; the type and key stay, so stored values stay valid. */
    @Transactional
    public Field update(Long id, FieldInput in) {
        Field existing = require(id);
        String label = label(in.label());
        if (list(existing.entityType()).stream().anyMatch(f -> !f.id().equals(id) && f.label().equalsIgnoreCase(label))) {
            throw new IllegalArgumentException("There is already a field called \"" + label + "\"");
        }
        List<String> options = options(existing.type(), in.options());
        if ("DROPDOWN".equals(existing.type())) {
            Long orphaned = jdbc.queryForObject("SELECT COUNT(*) FROM custom_field_values WHERE field_id = ? AND value NOT IN ("
                    + options.stream().map(o -> "?").collect(Collectors.joining(",")) + ")",
                    Long.class, concat(id, options));
            if (orphaned != null && orphaned > 0) {
                throw new IllegalArgumentException(orphaned + " record(s) use a choice you removed. Change them first, or keep that choice.");
            }
        }
        jdbc.update("UPDATE custom_fields SET label = ?, options = ?, required = ?, show_in_list = ?, help_text = ?, updated_at = ? "
                + "WHERE id = ? AND company_id = ?",
                DbTime.args(label, joinOptions(options), Boolean.TRUE.equals(in.required()), Boolean.TRUE.equals(in.showInList()),
                        help(in.helpText()), LocalDateTime.now(), id, TenantContext.current()));
        return require(id);
    }

    /** Deletes the field and every value stored in it; returns how many values went. */
    @Transactional
    public long delete(Long id) {
        Field f = require(id);
        jdbc.update("DELETE FROM custom_field_values WHERE field_id = ? AND company_id = ?", id, TenantContext.current());
        jdbc.update("DELETE FROM custom_fields WHERE id = ? AND company_id = ?", id, TenantContext.current());
        return f.filled();
    }

    @Transactional
    public List<Field> reorder(String entityType, List<Long> ids) {
        String entity = entity(entityType);
        int i = 1;
        for (Long id : ids) {
            jdbc.update("UPDATE custom_fields SET sort_order = ? WHERE id = ? AND company_id = ? AND entity_type = ?",
                    i++, id, TenantContext.current(), entity);
        }
        return list(entity);
    }

    // ---- values --------------------------------------------------------------------------------

    /** Values for one record, keyed by field key. */
    @Transactional(readOnly = true)
    public Map<String, String> valuesOf(String entityType, Long entityId) {
        return valuesFor(entityType, List.of(entityId)).getOrDefault(entityId, Map.of());
    }

    /** Values for many records: record id → (field key → value). */
    @Transactional(readOnly = true)
    public Map<Long, Map<String, String>> valuesFor(String entityType, Collection<Long> ids) {
        String entity = entity(entityType);
        Map<Long, Map<String, String>> out = new HashMap<>();
        if (ids == null || ids.isEmpty()) return out;
        List<Long> list = new ArrayList<>(ids);
        for (int from = 0; from < list.size(); from += 500) {
            List<Long> chunk = list.subList(from, Math.min(list.size(), from + 500));
            Object[] args = new Object[chunk.size() + 2];
            args[0] = TenantContext.current();
            args[1] = entity;
            for (int i = 0; i < chunk.size(); i++) args[i + 2] = chunk.get(i);
            jdbc.query("SELECT v.entity_id, f.field_key, v.value FROM custom_field_values v JOIN custom_fields f ON f.id = v.field_id "
                    + "WHERE v.company_id = ? AND f.entity_type = ? AND v.entity_id IN ("
                    + chunk.stream().map(x -> "?").collect(Collectors.joining(",")) + ")",
                    rs -> { out.computeIfAbsent(rs.getLong(1), k -> new LinkedHashMap<>()).put(rs.getString(2), rs.getString(3)); }, args);
        }
        return out;
    }

    /**
     * Saves the given values for one record. Keys not in the map are left alone; a blank value
     * clears the field. Required fields must end up filled when {@code creating}, or whenever
     * they are sent.
     */
    @Transactional
    public Map<String, String> save(String entityType, Long entityId, Map<String, String> values, boolean creating) {
        if (values == null) return valuesOf(entityType, entityId);
        String entity = entity(entityType);
        long company = TenantContext.current();
        Map<String, Field> byKey = list(entity).stream().collect(Collectors.toMap(Field::key, f -> f, (a, b) -> a, LinkedHashMap::new));
        for (String key : values.keySet()) {
            if (!byKey.containsKey(key)) throw new IllegalArgumentException("Unknown field \"" + key + "\"");
        }
        List<String> missing = new ArrayList<>();
        for (Field f : byKey.values()) {
            boolean sent = values.containsKey(f.key());
            String raw = sent ? values.get(f.key()) : null;
            String clean = raw == null ? "" : raw.trim();
            if (f.required() && clean.isEmpty() && (creating || sent)) {
                missing.add(f.label());
                continue;
            }
            if (!sent) continue;
            if (clean.isEmpty() || ("CHECKBOX".equals(f.type()) && "false".equalsIgnoreCase(clean) && !f.required())) {
                jdbc.update("DELETE FROM custom_field_values WHERE field_id = ? AND entity_id = ? AND company_id = ?", f.id(), entityId, company);
            } else {
                String stored = validate(f, clean);
                jdbc.update("INSERT INTO custom_field_values (field_id, entity_id, company_id, value) VALUES (?, ?, ?, ?) "
                        + "ON DUPLICATE KEY UPDATE value = VALUES(value)", f.id(), entityId, company, stored);
            }
        }
        if (!missing.isEmpty()) throw new IllegalArgumentException("Please fill in: " + String.join(", ", missing));
        return valuesOf(entity, entityId);
    }

    /** Checks a value against its field's type and returns it in stored form. */
    public static String validate(Field f, String v) {
        switch (f.type()) {
            case "NUMBER" -> {
                try {
                    return new BigDecimal(v.replace(",", "")).stripTrailingZeros().toPlainString();
                } catch (NumberFormatException e) {
                    throw new IllegalArgumentException(f.label() + " must be a number");
                }
            }
            case "DATE" -> {
                try {
                    return LocalDate.parse(v.length() > 10 ? v.substring(0, 10) : v).toString();
                } catch (DateTimeParseException e) {
                    throw new IllegalArgumentException(f.label() + " must be a date (YYYY-MM-DD)");
                }
            }
            case "DROPDOWN" -> {
                return f.options().stream().filter(o -> o.equalsIgnoreCase(v)).findFirst()
                        .orElseThrow(() -> new IllegalArgumentException(f.label() + " must be one of: " + String.join(", ", f.options())));
            }
            case "CHECKBOX" -> {
                String b = v.toLowerCase(Locale.ROOT);
                if (Set.of("true", "yes", "y", "1").contains(b)) return "true";
                if (Set.of("false", "no", "n", "0").contains(b)) return "false";
                throw new IllegalArgumentException(f.label() + " must be yes or no");
            }
            case "URL" -> {
                String u = v.matches("(?i)^https?://.*") ? v : "https://" + v;
                if (!URL.matcher(u).matches()) throw new IllegalArgumentException(f.label() + " must be a web link");
                if (u.length() > 500) throw new IllegalArgumentException(f.label() + " is too long");
                return u;
            }
            case "EMAIL" -> {
                if (!EMAIL.matcher(v).matches()) throw new IllegalArgumentException(f.label() + " must be an email address");
                return v.toLowerCase(Locale.ROOT);
            }
            case "LONG_TEXT" -> {
                if (v.length() > 4000) throw new IllegalArgumentException(f.label() + " can be at most 4,000 characters");
                return v;
            }
            default -> {
                if (v.length() > 500) throw new IllegalArgumentException(f.label() + " can be at most 500 characters");
                return v;
            }
        }
    }

    // ---- helpers -------------------------------------------------------------------------------

    private Field require(Long id) {
        List<Field> found = jdbc.query("SELECT entity_type FROM custom_fields WHERE id = ? AND company_id = ?",
                (rs, i) -> rs.getString(1), id, TenantContext.current()).stream()
                .flatMap(e -> list(e).stream().filter(f -> f.id().equals(id))).toList();
        if (found.isEmpty()) throw new ResourceNotFoundException("Custom field not found");
        return found.get(0);
    }

    private static String entity(String e) {
        String v = e == null ? "" : e.trim().toUpperCase(Locale.ROOT);
        if (!ENTITIES.contains(v)) throw new IllegalArgumentException("Custom fields are available for ITEM or SUPPLIER");
        return v;
    }

    private static String type(String t) {
        String v = t == null ? "" : t.trim().toUpperCase(Locale.ROOT);
        if (!TYPES.contains(v)) throw new IllegalArgumentException("Choose a field type");
        return v;
    }

    private static String label(String l) {
        String v = l == null ? "" : l.trim().replaceAll("\\s+", " ");
        if (v.isEmpty()) throw new IllegalArgumentException("Give the field a name");
        if (v.length() > 80) throw new IllegalArgumentException("Field names can be at most 80 characters");
        return v;
    }

    private static String help(String h) {
        if (h == null || h.isBlank()) return null;
        String v = h.trim();
        return v.length() > 160 ? v.substring(0, 160) : v;
    }

    private static List<String> options(String type, List<String> raw) {
        if (!"DROPDOWN".equals(type)) return List.of();
        List<String> out = new ArrayList<>();
        for (String o : raw == null ? List.<String>of() : raw) {
            String v = o == null ? "" : o.trim();
            if (v.isEmpty() || out.stream().anyMatch(x -> x.equalsIgnoreCase(v))) continue;
            if (v.length() > 80) throw new IllegalArgumentException("Choices can be at most 80 characters");
            out.add(v);
        }
        if (out.size() < 2) throw new IllegalArgumentException("A dropdown needs at least two choices");
        if (out.size() > MAX_OPTIONS) throw new IllegalArgumentException("A dropdown can have at most " + MAX_OPTIONS + " choices");
        return out;
    }

    private static List<String> splitOptions(String s) {
        return s == null || s.isBlank() ? List.of() : Arrays.stream(s.split("\n")).filter(x -> !x.isBlank()).toList();
    }

    private static String joinOptions(List<String> o) {
        return o.isEmpty() ? null : String.join("\n", o);
    }

    private String uniqueKey(long company, String entity, String label) {
        String base = label.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "_").replaceAll("^_+|_+$", "");
        if (base.isEmpty()) base = "field";
        if (base.length() > 50) base = base.substring(0, 50);
        String key = base;
        int n = 2;
        while (Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT COUNT(*) > 0 FROM custom_fields WHERE company_id = ? AND entity_type = ? AND field_key = ?",
                Boolean.class, company, entity, key))) {
            key = base + "_" + n++;
        }
        return key;
    }

    private static Object[] concat(Object first, List<String> rest) {
        Object[] a = new Object[rest.size() + 1];
        a[0] = first;
        for (int i = 0; i < rest.size(); i++) a[i + 1] = rest.get(i);
        return a;
    }
}
