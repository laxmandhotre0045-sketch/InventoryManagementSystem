package com.company.inventory.backup;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

/**
 * Takes automatic backups for companies that switched them on (Settings &gt; Backup), and
 * removes automatic ones past the retention period. Checks every 15 minutes; a company is due
 * when its newest automatic backup is older than its chosen frequency.
 */
@Configuration
@EnableScheduling
public class BackupScheduler {

    private static final Logger log = LoggerFactory.getLogger(BackupScheduler.class);

    private final JdbcTemplate jdbc;
    private final BackupService backups;
    private final boolean enabled;

    public BackupScheduler(JdbcTemplate jdbc, BackupService backups, @Value("${app.backup.scheduler-enabled:true}") boolean enabled) {
        this.jdbc = jdbc;
        this.backups = backups;
        this.enabled = enabled;
    }

    /** Backup settings per company: autoBackup, frequency, retentionDays. */
    public Map<String, String> settings(long companyId) {
        Map<String, String> out = new HashMap<>(Map.of("backup.autoBackup", "false", "backup.frequency", "weekly", "backup.retentionDays", "30"));
        jdbc.query("SELECT setting_key, setting_value FROM app_settings WHERE company_id = ? AND setting_key LIKE 'backup.%'",
                rs -> { out.put(rs.getString(1), rs.getString(2)); }, companyId);
        return out;
    }

    /** When the next automatic backup is due, or null when they are off. */
    public LocalDateTime nextDue(long companyId) {
        Map<String, String> s = settings(companyId);
        if (!"true".equalsIgnoreCase(s.get("backup.autoBackup"))) return null;
        LocalDateTime last = lastAuto(companyId);
        return last == null ? LocalDateTime.now() : last.plus(BackupService.period(s.get("backup.frequency")));
    }

    private LocalDateTime lastAuto(long companyId) {
        List<LocalDateTime> r = jdbc.query("SELECT MAX(created_at) AS t FROM company_backups WHERE company_id = ? AND kind = 'AUTO'",
                (rs, i) -> DbTime.read(rs, "t"), companyId);
        return r.isEmpty() ? null : r.get(0);
    }

    @Scheduled(initialDelayString = "${app.backup.initial-delay-ms:120000}", fixedDelayString = "${app.backup.check-every-ms:900000}")
    public void run() {
        if (!enabled) return;
        List<Long> companies = jdbc.queryForList(
                "SELECT DISTINCT company_id FROM app_settings WHERE setting_key = 'backup.autoBackup' AND setting_value = 'true'", Long.class);
        for (Long companyId : companies) {
            try {
                TenantContext.runAs(companyId, () -> {
                    LocalDateTime due = nextDue(companyId);
                    if (due != null && !due.isAfter(LocalDateTime.now())) {
                        backups.create(companyId, "AUTO", "Scheduled backup", "system");
                    }
                    int days = parse(settings(companyId).get("backup.retentionDays"), 30);
                    int removed = backups.prune(companyId, days);
                    if (removed > 0) log.info("Removed {} old automatic backups for company {}", removed, companyId);
                });
            } catch (RuntimeException e) {
                log.warn("Automatic backup failed for company {}: {}", companyId, e.getMessage());
            }
        }
    }

    private static int parse(String s, int fallback) {
        try { return Integer.parseInt(s.trim()); } catch (RuntimeException e) { return fallback; }
    }
}
