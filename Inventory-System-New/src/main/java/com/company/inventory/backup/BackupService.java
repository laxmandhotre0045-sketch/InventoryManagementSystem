package com.company.inventory.backup;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Types;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.stereotype.Service;

import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;
import com.fasterxml.jackson.core.JsonEncoding;
import com.fasterxml.jackson.core.JsonFactory;
import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Per-company backups (E5).
 *
 * <p>A backup is a zip holding {@code manifest.json} plus one {@code data/<table>.json} per
 * company table ({@code {"columns":[..],"rows":[[..],..]}}). Tables are discovered from the
 * schema (every table with a {@code company_id} column), so new features are covered without
 * touching this class. Values keep their raw database form, so a restore writes back exactly
 * what was read.
 *
 * <p>Left out on purpose: user accounts (password hashes and two-step secrets must never sit
 * in a downloadable file), sign-in history, and billing records (owned by the platform).
 * Restore also leaves roles, the security policy and the audit log as they are: restoring
 * must not lock people out, weaken security or erase the record of the restore itself.
 */
@Service
public class BackupService {

    private static final Logger log = LoggerFactory.getLogger(BackupService.class);
    public static final String FORMAT = "sensovibe-company-backup";
    public static final int VERSION = 1;
    private static final Set<String> NOT_BACKED_UP = Set.of(
            "users", "login_events", "billing_invoices", "usage_counters", "company_backups", "password_reset_tokens");
    private static final Set<String> NOT_RESTORED = Set.of("access_roles", "company_security_policies", "audit_logs");
    /** Join table without its own company_id: it belongs to the company through projects. */
    private static final String PROJECT_TEAM = "project_team_members";
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss");

    public record Backup(Long id, String fileName, String kind, String note, long sizeBytes, int tableCount, long rowCount,
                         String sha256, String createdBy, LocalDateTime createdAt, LocalDateTime restoredAt) {}

    public record Verification(boolean ok, String message, int tables, long rows, Map<String, Long> rowsByTable) {}

    private final JdbcTemplate jdbc;
    private final ObjectMapper json = new ObjectMapper();
    private final Path root;

    public BackupService(JdbcTemplate jdbc, @Value("${app.backup.dir:company-backups}") String dir) {
        this.jdbc = jdbc;
        this.root = Paths.get(dir).toAbsolutePath().normalize();
    }

    // ---- listing -------------------------------------------------------------------------------

    public List<Backup> list(long companyId) {
        return jdbc.query("SELECT * FROM company_backups WHERE company_id = ? ORDER BY created_at DESC, id DESC",
                (rs, i) -> map(rs), companyId);
    }

    public Backup get(long companyId, long id) {
        return jdbc.query("SELECT * FROM company_backups WHERE company_id = ? AND id = ?", (rs, i) -> map(rs), companyId, id)
                .stream().findFirst().orElseThrow(() -> new ResourceNotFoundException("Backup not found"));
    }

    public Path file(long companyId, Backup b) {
        Path p = dir(companyId).resolve(b.fileName()).normalize();
        if (!p.startsWith(dir(companyId))) throw new IllegalStateException("Bad backup path");
        return p;
    }

    /** Live row counts per table, so the page can show what a backup would contain. */
    public Map<String, Long> liveCounts(long companyId) {
        Map<String, Long> out = new LinkedHashMap<>();
        for (String t : tables()) out.put(t, count(t, companyId));
        return out;
    }

    // ---- creating ------------------------------------------------------------------------------

    public Backup create(long companyId, String kind, String note, String by) {
        String companyName = jdbc.query("SELECT name FROM companies WHERE id = ?", (rs, i) -> rs.getString(1), companyId)
                .stream().findFirst().orElse("Company " + companyId);
        LocalDateTime now = LocalDateTime.now();
        String name = "backup-" + now.format(STAMP) + "-" + kind.toLowerCase() + "-" + Long.toString(System.nanoTime() % 100000, 36) + ".zip";
        Path target = dir(companyId).resolve(name);
        Map<String, Long> counts = new LinkedHashMap<>();
        try {
            Files.createDirectories(target.getParent());
            Path tmp = target.resolveSibling(name + ".part");
            try (OutputStream fos = Files.newOutputStream(tmp); ZipOutputStream zip = new ZipOutputStream(fos)) {
                for (String table : tables()) {
                    zip.putNextEntry(new ZipEntry("data/" + table + ".json"));
                    counts.put(table, writeTable(zip, table, companyId));
                    zip.closeEntry();
                }
                zip.putNextEntry(new ZipEntry("manifest.json"));
                Map<String, Object> manifest = new LinkedHashMap<>();
                manifest.put("format", FORMAT);
                manifest.put("version", VERSION);
                manifest.put("companyId", companyId);
                manifest.put("companyName", companyName);
                manifest.put("createdAt", now.toString());
                manifest.put("createdBy", by);
                manifest.put("kind", kind);
                manifest.put("schemaVersion", schemaVersion());
                manifest.put("tables", counts);
                zip.write(json.writerWithDefaultPrettyPrinter().writeValueAsBytes(manifest));
                zip.closeEntry();
            }
            Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException e) {
            throw new IllegalStateException("Could not write the backup file: " + e.getMessage(), e);
        }
        long rows = counts.values().stream().mapToLong(Long::longValue).sum();
        String sha = sha256(target);
        long size = sizeOf(target);
        jdbc.update("INSERT INTO company_backups (company_id, file_name, kind, note, size_bytes, table_count, row_count, sha256, created_by, created_at) "
                + "VALUES (?,?,?,?,?,?,?,?,?,?)", DbTime.args(companyId, name, kind, trim(note), size, counts.size(), rows, sha, by, now));
        Long id = jdbc.queryForObject("SELECT MAX(id) FROM company_backups WHERE company_id = ? AND file_name = ?", Long.class, companyId, name);
        log.info("Backup {} for company {}: {} tables, {} rows, {} bytes", name, companyId, counts.size(), rows, size);
        return get(companyId, id);
    }

    /** Stores a previously downloaded backup file after checking it belongs to this company. */
    public Backup upload(long companyId, InputStream in, String by) {
        String name = "backup-" + LocalDateTime.now().format(STAMP) + "-uploaded-" + Long.toString(System.nanoTime() % 100000, 36) + ".zip";
        Path target = dir(companyId).resolve(name);
        try {
            Files.createDirectories(target.getParent());
            Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
            JsonNode manifest = manifest(target);
            if (manifest == null || !FORMAT.equals(manifest.path("format").asText())) {
                throw new IllegalArgumentException("This is not a SensoVibe backup file");
            }
            if (manifest.path("companyId").asLong() != companyId) {
                throw new IllegalArgumentException("This backup belongs to a different company (\"" + manifest.path("companyName").asText() + "\")");
            }
            Verification v = verifyFile(target, null);
            if (!v.ok()) throw new IllegalArgumentException(v.message());
            jdbc.update("INSERT INTO company_backups (company_id, file_name, kind, note, size_bytes, table_count, row_count, sha256, created_by, created_at) "
                    + "VALUES (?,?,?,?,?,?,?,?,?,?)", DbTime.args(companyId, name, "UPLOADED",
                    trim("From " + manifest.path("createdAt").asText().replace('T', ' ').replaceAll("\\..*$", "")),
                    sizeOf(target), v.tables(), v.rows(), sha256(target), by, LocalDateTime.now()));
        } catch (IOException e) {
            deleteQuietly(target);
            throw new IllegalStateException("Could not store the file: " + e.getMessage(), e);
        } catch (RuntimeException e) {
            deleteQuietly(target);
            throw e;
        }
        Long id = jdbc.queryForObject("SELECT MAX(id) FROM company_backups WHERE company_id = ? AND file_name = ?", Long.class, companyId, name);
        return get(companyId, id);
    }

    public void delete(long companyId, long id) {
        Backup b = get(companyId, id);
        deleteQuietly(file(companyId, b));
        jdbc.update("DELETE FROM company_backups WHERE company_id = ? AND id = ?", companyId, id);
    }

    /** Removes automatic backups older than the retention period; manual ones are kept until deleted. */
    public int prune(long companyId, int retentionDays) {
        if (retentionDays <= 0) return 0;
        LocalDateTime cutoff = LocalDateTime.now().minusDays(retentionDays);
        int removed = 0;
        for (Backup b : list(companyId)) {
            if (("AUTO".equals(b.kind()) || "SAFETY".equals(b.kind())) && b.createdAt().isBefore(cutoff)) {
                delete(companyId, b.id());
                removed++;
            }
        }
        return removed;
    }

    // ---- verifying -----------------------------------------------------------------------------

    public Verification verify(long companyId, long id) {
        Backup b = get(companyId, id);
        Path p = file(companyId, b);
        if (!Files.exists(p)) return new Verification(false, "The backup file is missing from the server", 0, 0, Map.of());
        if (b.sha256() != null && !b.sha256().equals(sha256(p))) {
            return new Verification(false, "The file has changed since it was made (checksum mismatch)", 0, 0, Map.of());
        }
        return verifyFile(p, companyId);
    }

    private Verification verifyFile(Path p, Long companyId) {
        Map<String, Long> rows = new LinkedHashMap<>();
        JsonNode manifest = null;
        try (ZipInputStream zip = new ZipInputStream(Files.newInputStream(p))) {
            for (ZipEntry e; (e = zip.getNextEntry()) != null; ) {
                if (e.getName().equals("manifest.json")) {
                    manifest = json.readTree(zip.readAllBytes());
                } else if (e.getName().startsWith("data/") && e.getName().endsWith(".json")) {
                    JsonNode t = json.readTree(zip.readAllBytes());
                    String table = e.getName().substring(5, e.getName().length() - 5);
                    rows.put(table, (long) t.path("rows").size());
                }
            }
        } catch (IOException e) {
            return new Verification(false, "The file could not be read: " + e.getMessage(), 0, 0, Map.of());
        }
        if (manifest == null || !FORMAT.equals(manifest.path("format").asText())) {
            return new Verification(false, "The file has no SensoVibe manifest", 0, 0, Map.of());
        }
        if (companyId != null && manifest.path("companyId").asLong() != companyId) {
            return new Verification(false, "The file belongs to a different company", 0, 0, Map.of());
        }
        for (var it = manifest.path("tables").fields(); it.hasNext(); ) {
            var f = it.next();
            Long found = rows.get(f.getKey());
            if (found == null || found != f.getValue().asLong()) {
                return new Verification(false, "Table " + f.getKey() + " is incomplete in the file", rows.size(), 0, rows);
            }
        }
        long total = rows.values().stream().mapToLong(Long::longValue).sum();
        return new Verification(true, "All " + rows.size() + " tables and " + total + " rows are readable and complete", rows.size(), total, rows);
    }

    // ---- restoring -----------------------------------------------------------------------------

    /**
     * Replaces the company's data with the backup's, in one transaction. A safety backup of the
     * current data is taken first, so a restore can itself be undone.
     */
    public Map<String, Object> restore(long companyId, long id, String by) {
        Backup b = get(companyId, id);
        Verification v = verify(companyId, id);
        if (!v.ok()) throw new IllegalArgumentException("This backup can't be restored: " + v.message());
        Backup safety = create(companyId, "SAFETY", "Before restoring " + b.createdAt().toLocalDate() + " backup", by);
        Path p = file(companyId, b);
        Map<String, JsonNode> data = new LinkedHashMap<>();
        try (ZipInputStream zip = new ZipInputStream(Files.newInputStream(p))) {
            for (ZipEntry e; (e = zip.getNextEntry()) != null; ) {
                if (e.getName().startsWith("data/") && e.getName().endsWith(".json")) {
                    data.put(e.getName().substring(5, e.getName().length() - 5), json.readTree(zip.readAllBytes()));
                }
            }
        } catch (IOException e) {
            throw new IllegalStateException("Could not read the backup: " + e.getMessage(), e);
        }
        Set<String> live = new LinkedHashSet<>(tables());
        Map<String, Long> restored = jdbc.execute((ConnectionCallback<Map<String, Long>>) con -> {
            boolean auto = con.getAutoCommit();
            con.setAutoCommit(false);
            try (Statement st = con.createStatement()) {
                st.execute("SET FOREIGN_KEY_CHECKS = 0");
                Map<String, Long> out = new LinkedHashMap<>();
                // Clear first (children of projects included), then insert everything.
                try (PreparedStatement del = con.prepareStatement(
                        "DELETE FROM " + PROJECT_TEAM + " WHERE project_id IN (SELECT id FROM projects WHERE company_id = ?)")) {
                    del.setLong(1, companyId);
                    del.executeUpdate();
                }
                for (String table : live) {
                    if (NOT_RESTORED.contains(table) || PROJECT_TEAM.equals(table)) continue;
                    try (PreparedStatement del = con.prepareStatement("DELETE FROM `" + table + "` WHERE company_id = ?")) {
                        del.setLong(1, companyId);
                        del.executeUpdate();
                    }
                }
                for (var entry : data.entrySet()) {
                    String table = entry.getKey();
                    if (!live.contains(table) || NOT_RESTORED.contains(table)) continue;
                    out.put(table, insertRows(con, table, entry.getValue(), companyId));
                }
                con.commit();
                return out;
            } catch (SQLException | RuntimeException e) {
                con.rollback();
                throw e;
            } finally {
                try (Statement st = con.createStatement()) { st.execute("SET FOREIGN_KEY_CHECKS = 1"); }
                con.setAutoCommit(auto);
            }
        });
        jdbc.update("UPDATE company_backups SET restored_at = ? WHERE id = ?", DbTime.args(LocalDateTime.now(), id));
        long rows = restored.values().stream().mapToLong(Long::longValue).sum();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("tables", restored.size());
        out.put("rows", rows);
        out.put("safetyBackupId", safety.id());
        return out;
    }

    private long insertRows(Connection con, String table, JsonNode t, long companyId) throws SQLException {
        List<String> backupCols = new ArrayList<>();
        t.path("columns").forEach(c -> backupCols.add(c.asText()));
        Set<String> liveCols = columns(con, table);
        List<Integer> keep = new ArrayList<>();
        for (int i = 0; i < backupCols.size(); i++) if (liveCols.contains(backupCols.get(i))) keep.add(i);
        if (keep.isEmpty() || t.path("rows").isEmpty()) return 0;
        int companyCol = backupCols.indexOf("company_id");
        StringBuilder sql = new StringBuilder("INSERT INTO `").append(table).append("` (");
        for (int k = 0; k < keep.size(); k++) sql.append(k == 0 ? "" : ",").append('`').append(backupCols.get(keep.get(k))).append('`');
        sql.append(") VALUES (").append("?,".repeat(keep.size() - 1)).append("?)");
        long n = 0;
        try (PreparedStatement ps = con.prepareStatement(sql.toString())) {
            for (JsonNode row : t.path("rows")) {
                for (int k = 0; k < keep.size(); k++) {
                    int i = keep.get(k);
                    // Never let a file move rows into another company.
                    ps.setObject(k + 1, i == companyCol ? Long.valueOf(companyId) : value(row.get(i)));
                }
                ps.addBatch();
                if (++n % 500 == 0) ps.executeBatch();
            }
            ps.executeBatch();
        }
        return n;
    }

    private static Object value(JsonNode v) {
        if (v == null || v.isNull()) return null;
        if (v.isBoolean()) return v.booleanValue();
        if (v.isIntegralNumber()) return v.longValue();
        if (v.isNumber()) return v.decimalValue();
        if (v.isObject() && v.has("$b64")) return Base64.getDecoder().decode(v.get("$b64").asText());
        return v.asText();
    }

    // ---- internals -----------------------------------------------------------------------------

    /** Every company-owned table, discovered from the live schema. */
    List<String> tables() {
        List<String> out = new ArrayList<>(jdbc.queryForList(
                "SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema = DATABASE() "
                        + "AND column_name = 'company_id' ORDER BY table_name", String.class));
        out.removeIf(t -> NOT_BACKED_UP.contains(t.toLowerCase()));
        if (Boolean.TRUE.equals(jdbc.queryForObject("SELECT COUNT(*) > 0 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?",
                Boolean.class, PROJECT_TEAM))) out.add(PROJECT_TEAM);
        return out;
    }

    private long count(String table, long companyId) {
        String sql = PROJECT_TEAM.equals(table)
                ? "SELECT COUNT(*) FROM " + PROJECT_TEAM + " WHERE project_id IN (SELECT id FROM projects WHERE company_id = ?)"
                : "SELECT COUNT(*) FROM `" + table + "` WHERE company_id = ?";
        Long n = jdbc.queryForObject(sql, Long.class, companyId);
        return n == null ? 0 : n;
    }

    private long writeTable(OutputStream out, String table, long companyId) throws IOException {
        String sql = PROJECT_TEAM.equals(table)
                ? "SELECT * FROM " + PROJECT_TEAM + " WHERE project_id IN (SELECT id FROM projects WHERE company_id = ?)"
                : "SELECT * FROM `" + table + "` WHERE company_id = ? ORDER BY 1";
        JsonGenerator g = new JsonFactory().createGenerator(new NonClosing(out), JsonEncoding.UTF8);
        try {
            Long rows = jdbc.query(con -> {
                PreparedStatement ps = con.prepareStatement(sql, ResultSet.TYPE_FORWARD_ONLY, ResultSet.CONCUR_READ_ONLY);
                ps.setFetchSize(Integer.MIN_VALUE); // MySQL: stream rows instead of loading them all
                ps.setLong(1, companyId);
                return ps;
            }, (ResultSetExtractor<Long>) rs -> {
                try {
                    ResultSetMetaData md = rs.getMetaData();
                    int cols = md.getColumnCount();
                    g.writeStartObject();
                    g.writeArrayFieldStart("columns");
                    for (int c = 1; c <= cols; c++) g.writeString(md.getColumnLabel(c));
                    g.writeEndArray();
                    g.writeArrayFieldStart("rows");
                    long n = 0;
                    while (rs.next()) {
                        g.writeStartArray();
                        for (int c = 1; c <= cols; c++) writeValue(g, rs, c, md.getColumnType(c));
                        g.writeEndArray();
                        n++;
                    }
                    g.writeEndArray();
                    g.writeEndObject();
                    return n;
                } catch (IOException e) {
                    throw new IllegalStateException(e);
                }
            });
            return rows == null ? 0 : rows;
        } finally {
            g.close();
        }
    }

    private static void writeValue(JsonGenerator g, ResultSet rs, int c, int type) throws SQLException, IOException {
        switch (type) {
            case Types.BIT, Types.BOOLEAN -> {
                boolean b = rs.getBoolean(c);
                if (rs.wasNull()) g.writeNull(); else g.writeBoolean(b);
            }
            case Types.TINYINT, Types.SMALLINT, Types.INTEGER, Types.BIGINT -> {
                long l = rs.getLong(c);
                if (rs.wasNull()) g.writeNull(); else g.writeNumber(l);
            }
            case Types.DECIMAL, Types.NUMERIC, Types.DOUBLE, Types.FLOAT, Types.REAL -> {
                var d = rs.getBigDecimal(c);
                if (d == null) g.writeNull(); else g.writeNumber(d);
            }
            case Types.BINARY, Types.VARBINARY, Types.LONGVARBINARY, Types.BLOB -> {
                byte[] bytes = rs.getBytes(c);
                if (bytes == null) { g.writeNull(); return; }
                g.writeStartObject();
                g.writeStringField("$b64", Base64.getEncoder().encodeToString(bytes));
                g.writeEndObject();
            }
            default -> {
                String s = rs.getString(c);
                if (s == null) g.writeNull(); else g.writeString(s);
            }
        }
    }

    private static Set<String> columns(Connection con, String table) throws SQLException {
        Set<String> out = new LinkedHashSet<>();
        try (PreparedStatement ps = con.prepareStatement("SELECT column_name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ?")) {
            ps.setString(1, table);
            try (ResultSet rs = ps.executeQuery()) { while (rs.next()) out.add(rs.getString(1)); }
        }
        return out;
    }

    private String schemaVersion() {
        try {
            return jdbc.queryForObject("SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1", String.class);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private JsonNode manifest(Path p) throws IOException {
        try (ZipInputStream zip = new ZipInputStream(Files.newInputStream(p))) {
            for (ZipEntry e; (e = zip.getNextEntry()) != null; ) {
                if (e.getName().equals("manifest.json")) return json.readTree(zip.readAllBytes());
            }
        } catch (java.util.zip.ZipException e) {
            return null;
        }
        return null;
    }

    private Path dir(long companyId) {
        return root.resolve("company-" + companyId);
    }

    private static Backup map(ResultSet rs) throws SQLException {
        return new Backup(rs.getLong("id"), rs.getString("file_name"), rs.getString("kind"), rs.getString("note"),
                rs.getLong("size_bytes"), rs.getInt("table_count"), rs.getLong("row_count"), rs.getString("sha256"),
                rs.getString("created_by"), DbTime.read(rs, "created_at"), DbTime.read(rs, "restored_at"));
    }

    private static String sha256(Path p) {
        try (InputStream in = new DigestInputStream(Files.newInputStream(p), MessageDigest.getInstance("SHA-256"))) {
            in.transferTo(OutputStream.nullOutputStream());
            return HexFormat.of().formatHex(((DigestInputStream) in).getMessageDigest().digest());
        } catch (IOException | NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static long sizeOf(Path p) {
        try { return Files.size(p); } catch (IOException e) { return 0; }
    }

    private static void deleteQuietly(Path p) {
        try { Files.deleteIfExists(p); } catch (IOException ignored) { /* best effort */ }
    }

    private static String trim(String s) {
        if (s == null || s.isBlank()) return null;
        return s.length() > 200 ? s.substring(0, 200) : s.trim();
    }

    /** How long ago a frequency setting allows the last automatic backup to be. */
    public static Duration period(String frequency) {
        return switch (frequency == null ? "" : frequency.toLowerCase()) {
            case "daily" -> Duration.ofDays(1);
            case "monthly" -> Duration.ofDays(30);
            default -> Duration.ofDays(7);
        };
    }

    public long currentCompany() {
        long id = TenantContext.current();
        if (id == TenantContext.NO_COMPANY) throw new IllegalStateException("No company");
        return id;
    }

    /** Keeps the zip stream open when the JSON generator closes. */
    private static final class NonClosing extends java.io.FilterOutputStream {
        NonClosing(OutputStream out) { super(out); }
        @Override public void write(byte[] b, int off, int len) throws IOException { out.write(b, off, len); }
        @Override public void close() throws IOException { flush(); }
    }
}
