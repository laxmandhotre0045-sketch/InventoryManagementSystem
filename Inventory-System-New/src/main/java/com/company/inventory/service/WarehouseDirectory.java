package com.company.inventory.service;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import com.company.inventory.tenant.TenantContext;

import jakarta.annotation.PostConstruct;

/**
 * Knows each company's default location. Uses plain JDBC with an explicit company id, so it
 * works from any thread and from inside a Hibernate flush ({@code InventoryTransaction}'s
 * {@code @PrePersist} asks it where a movement without a location happened).
 */
@Component
public class WarehouseDirectory {

    private static volatile WarehouseDirectory instance;

    private final JdbcTemplate jdbc;
    private final Map<Long, Long> defaults = new ConcurrentHashMap<>();

    public WarehouseDirectory(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @PostConstruct
    void register() {
        instance = this;
    }

    /** Default location of the current company, or null when the app is not fully started. */
    public static Long defaultForCurrentCompany() {
        WarehouseDirectory d = instance;
        long company = TenantContext.current();
        return d == null || company <= 0 ? null : d.defaultId(company);
    }

    /** The company's default location, creating "Main store" if it has none yet. */
    public long defaultId(long company) {
        return defaults.computeIfAbsent(company, this::loadOrCreate);
    }

    /** Call after the default location changes. */
    public void forget(long company) {
        defaults.remove(company);
    }

    private Long loadOrCreate(Long company) {
        List<Long> ids = jdbc.queryForList(
                "SELECT id FROM warehouses WHERE company_id = ? AND is_default = b'1' ORDER BY id LIMIT 1",
                Long.class, company);
        if (!ids.isEmpty()) return ids.get(0);
        Timestamp now = Timestamp.valueOf(LocalDateTime.now());
        List<Long> main = jdbc.queryForList("SELECT id FROM warehouses WHERE company_id = ? AND code = 'MAIN'",
                Long.class, company);
        if (!main.isEmpty()) {
            jdbc.update("UPDATE warehouses SET is_default = b'1', active = b'1', updated_at = ? WHERE id = ?",
                    now, main.get(0));
            return main.get(0);
        }
        jdbc.update("INSERT INTO warehouses (company_id, name, code, is_default, active, created_at, updated_at) "
                + "VALUES (?, 'Main store', 'MAIN', b'1', b'1', ?, ?)", company, now, now);
        return jdbc.queryForObject("SELECT id FROM warehouses WHERE company_id = ? AND code = 'MAIN'",
                Long.class, company);
    }
}
