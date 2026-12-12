package com.company.inventory.securitycenter;

import java.net.InetAddress;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

/**
 * Company-wide security policy (E4): forced two-step sign-in, password rules, idle sign-out
 * and an optional list of networks allowed to use the app.
 *
 * <p>Read on every request (IP list, 2FA rule), so policies are cached for a few seconds;
 * a save clears the company's entry at once.
 */
@Service
public class SecurityPolicyService {

    public record Policy(boolean requireTwoFactor, int minPasswordLength, boolean requireMixed,
                         int idleTimeoutMinutes, List<String> allowedIps) {
        public static final Policy DEFAULT = new Policy(false, 8, false, 0, List.of());
    }

    private record Cached(Policy policy, long at) {}

    private static final long CACHE_MS = 15_000;
    public static final Set<Integer> IDLE_CHOICES = Set.of(0, 15, 30, 60, 120, 240, 480);

    /** The most common passwords; never allowed whatever the policy. */
    private static final Set<String> COMMON = Set.of(
            "password", "password1", "password123", "passw0rd", "123456", "1234567", "12345678", "123456789", "1234567890",
            "qwerty", "qwerty123", "qwertyuiop", "abc123", "abcd1234", "111111", "000000", "iloveyou", "admin", "admin123",
            "administrator", "welcome", "welcome1", "welcome123", "letmein", "monkey", "dragon", "sunshine", "princess",
            "football", "baseball", "master", "superman", "trustno1", "changeme", "default", "secret", "secret123",
            "india123", "pass@123", "admin@123", "test1234", "test@123", "user123", "inventory", "inventory123");

    private final JdbcTemplate jdbc;
    private final Map<Long, Cached> cache = new ConcurrentHashMap<>();

    public SecurityPolicyService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    // ---- read / write ---------------------------------------------------------------------

    public Policy policy(Long companyId) {
        if (companyId == null || companyId == TenantContext.NO_COMPANY) return Policy.DEFAULT;
        Cached c = cache.get(companyId);
        if (c != null && System.currentTimeMillis() - c.at() < CACHE_MS) return c.policy();
        List<Policy> rows = jdbc.query("SELECT require_two_factor, min_password_length, require_mixed, idle_timeout_minutes, allowed_ips "
                        + "FROM company_security_policies WHERE company_id = ?",
                (rs, i) -> new Policy(rs.getBoolean(1), rs.getInt(2), rs.getBoolean(3), rs.getInt(4), splitIps(rs.getString(5))),
                companyId);
        Policy p = rows.isEmpty() ? Policy.DEFAULT : rows.get(0);
        cache.put(companyId, new Cached(p, System.currentTimeMillis()));
        return p;
    }

    public Policy current() {
        return policy(TenantContext.current());
    }

    /** Saves the current company's policy. {@code callerIp} must stay allowed, so nobody locks themselves out. */
    @Transactional
    public Policy save(Policy in, String callerIp, String user) {
        int min = in.minPasswordLength();
        if (min < 8 || min > 64) throw new IllegalArgumentException("Minimum password length must be between 8 and 64");
        if (!IDLE_CHOICES.contains(in.idleTimeoutMinutes())) throw new IllegalArgumentException("Choose an idle time from the list");
        List<String> ips = new ArrayList<>();
        for (String raw : in.allowedIps() == null ? List.<String>of() : in.allowedIps()) {
            String v = raw == null ? "" : raw.trim();
            if (v.isEmpty() || ips.contains(v)) continue;
            if (!validRule(v)) throw new IllegalArgumentException("\"" + v + "\" is not an IP address or range (like 203.0.113.7 or 203.0.113.0/24)");
            ips.add(v);
        }
        if (ips.size() > 50) throw new IllegalArgumentException("At most 50 addresses or ranges");
        if (!ips.isEmpty() && !matches(ips, callerIp)) {
            throw new IllegalArgumentException("Your own address (" + callerIp + ") is not in the list, so saving would lock you out. Add it first.");
        }
        long company = TenantContext.current();
        jdbc.update("INSERT INTO company_security_policies (company_id, require_two_factor, min_password_length, require_mixed, "
                        + "idle_timeout_minutes, allowed_ips, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) "
                        + "ON DUPLICATE KEY UPDATE require_two_factor = VALUES(require_two_factor), min_password_length = VALUES(min_password_length), "
                        + "require_mixed = VALUES(require_mixed), idle_timeout_minutes = VALUES(idle_timeout_minutes), "
                        + "allowed_ips = VALUES(allowed_ips), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)",
                DbTime.args(company, in.requireTwoFactor(), min, in.requireMixed(), in.idleTimeoutMinutes(),
                        ips.isEmpty() ? null : String.join("\n", ips), user, LocalDateTime.now()));
        cache.remove(company);
        return policy(company);
    }

    // ---- passwords ------------------------------------------------------------------------

    /** Throws with a friendly message when the password breaks the company's rules. */
    public void checkPassword(Long companyId, String password, String email) {
        Policy p = policy(companyId);
        List<String> problems = problems(p, password, email);
        if (!problems.isEmpty()) throw new IllegalArgumentException("Password " + String.join(", ", problems) + ".");
    }

    public static List<String> problems(Policy p, String password, String email) {
        String pw = password == null ? "" : password;
        List<String> out = new ArrayList<>();
        if (pw.length() < p.minPasswordLength()) out.add("must be at least " + p.minPasswordLength() + " characters");
        if (p.requireMixed() && !(pw.matches(".*[a-z].*") && pw.matches(".*[A-Z].*") && pw.matches(".*\\d.*"))) {
            out.add("needs upper- and lower-case letters and a number");
        }
        String lower = pw.toLowerCase(Locale.ROOT);
        if (COMMON.contains(lower) || COMMON.contains(lower.replaceAll("[^a-z0-9@]", ""))) out.add("is too common — pick something less guessable");
        if (email != null && email.contains("@")) {
            String local = email.substring(0, email.indexOf('@')).toLowerCase(Locale.ROOT);
            if (local.length() >= 4 && lower.contains(local)) out.add("must not contain your email name");
        }
        if (pw.chars().distinct().count() <= 2 && !pw.isEmpty()) out.add("is too repetitive");
        return out;
    }

    // ---- network allow-list ---------------------------------------------------------------

    public boolean ipAllowed(Long companyId, String ip) {
        List<String> rules = policy(companyId).allowedIps();
        return rules.isEmpty() || matches(rules, ip);
    }

    static boolean matches(List<String> rules, String ip) {
        byte[] addr = parse(ip);
        if (addr == null) return false;
        for (String r : rules) {
            String[] parts = r.split("/");
            byte[] net = parse(parts[0]);
            if (net == null || net.length != addr.length) continue;
            int bits = parts.length > 1 ? Integer.parseInt(parts[1]) : net.length * 8;
            if (prefixMatch(net, addr, bits)) return true;
        }
        return false;
    }

    static boolean validRule(String r) {
        String[] parts = r.split("/");
        if (parts.length > 2) return false;
        byte[] net = parse(parts[0]);
        if (net == null) return false;
        if (parts.length == 1) return true;
        try {
            int bits = Integer.parseInt(parts[1]);
            return bits >= 0 && bits <= net.length * 8;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    /** Literal IPv4/IPv6 only — never a DNS lookup. */
    private static byte[] parse(String s) {
        if (s == null || s.isBlank()) return null;
        String v = s.trim();
        boolean v4 = v.matches("\\d{1,3}(\\.\\d{1,3}){3}");
        boolean v6 = v.contains(":") && v.matches("[0-9a-fA-F:.]+");
        if (!v4 && !v6) return null;
        if (v4 && Arrays.stream(v.split("\\.")).anyMatch(o -> Integer.parseInt(o) > 255)) return null;
        try {
            return InetAddress.getByName(v).getAddress();
        } catch (Exception e) {
            return null;
        }
    }

    private static boolean prefixMatch(byte[] net, byte[] addr, int bits) {
        int full = bits / 8, rest = bits % 8;
        for (int i = 0; i < full; i++) if (net[i] != addr[i]) return false;
        if (rest == 0) return true;
        int mask = (0xFF << (8 - rest)) & 0xFF;
        return (net[full] & mask) == (addr[full] & mask);
    }

    private static List<String> splitIps(String s) {
        return s == null || s.isBlank() ? List.of() : Arrays.stream(s.split("\n")).map(String::trim).filter(x -> !x.isEmpty()).toList();
    }

    // ---- security centre ------------------------------------------------------------------

    /** Score, checklist, people without two-step sign-in and recent failed sign-ins for the current company. */
    @Transactional(readOnly = true)
    public Map<String, Object> overview(String callerIp) {
        long company = TenantContext.current();
        Policy p = policy(company);
        List<Map<String, Object>> people = jdbc.query(
                "SELECT u.id, u.username, u.email, u.role, u.totp_enabled, u.password_changed_at, "
                        + "(SELECT MAX(e.created_at) FROM login_events e WHERE e.user_id = u.id AND e.success = 1) AS last_ok "
                        + "FROM users u WHERE u.company_id = ? AND u.active = 1 ORDER BY u.totp_enabled, u.username",
                (rs, i) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", rs.getLong("id"));
                    m.put("name", rs.getString("username"));
                    m.put("email", rs.getString("email"));
                    m.put("owner", "MASTER_ADMIN".equals(rs.getString("role")) || "ADMIN".equals(rs.getString("role")));
                    m.put("twoFactor", rs.getBoolean("totp_enabled"));
                    m.put("passwordChangedAt", String.valueOf(DbTime.read(rs, "password_changed_at")));
                    m.put("lastSignIn", rs.getTimestamp("last_ok") == null ? null : String.valueOf(DbTime.read(rs, "last_ok")));
                    return m;
                }, company);
        long total = people.size();
        long with2fa = people.stream().filter(m -> (Boolean) m.get("twoFactor")).count();
        boolean ownersCovered = people.stream().filter(m -> (Boolean) m.get("owner")).allMatch(m -> (Boolean) m.get("twoFactor"));
        LocalDateTime weekAgo = LocalDateTime.now().minusDays(7);
        Long failed = jdbc.queryForObject("SELECT COUNT(*) FROM login_events WHERE company_id = ? AND success = 0 AND created_at >= ?",
                Long.class, DbTime.args(company, weekAgo));
        List<Map<String, Object>> events = jdbc.query(
                "SELECT email, success, event, ip, user_agent, created_at FROM login_events WHERE company_id = ? "
                        + "ORDER BY created_at DESC LIMIT 12",
                (rs, i) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("email", rs.getString("email"));
                    m.put("success", rs.getBoolean("success"));
                    m.put("event", rs.getString("event"));
                    m.put("ip", rs.getString("ip"));
                    m.put("device", deviceOf(rs.getString("user_agent")));
                    m.put("at", String.valueOf(DbTime.read(rs, "created_at")));
                    return m;
                }, company);

        List<Map<String, Object>> checks = new ArrayList<>();
        int score = 0;
        score += check(checks, "OWNERS_2FA", "Owners and admins use two-step sign-in", ownersCovered, 25,
                ownersCovered ? "Every admin account has an authenticator app" : "An admin account without a second step is the biggest risk");
        score += check(checks, "REQUIRE_2FA", "Two-step sign-in required for everyone", p.requireTwoFactor(), 20,
                p.requireTwoFactor() ? "New and existing users must set it up" : with2fa + " of " + total + " people use it today");
        boolean strong = p.minPasswordLength() >= 10 || p.requireMixed();
        score += check(checks, "PASSWORDS", "Strong password rules", strong, 20,
                "At least " + p.minPasswordLength() + " characters" + (p.requireMixed() ? ", mixed case and a number" : ""));
        score += check(checks, "IDLE", "Idle sign-out", p.idleTimeoutMinutes() > 0, 15,
                p.idleTimeoutMinutes() > 0 ? "After " + p.idleTimeoutMinutes() + " minutes without activity" : "Sessions stay open on shared computers");
        boolean coverage = total > 0 && with2fa * 100 / total >= 80;
        score += check(checks, "COVERAGE", "Most of the team uses two-step sign-in", coverage, 10, with2fa + " of " + total + " people");
        score += check(checks, "NETWORK", "Access limited to your networks", !p.allowedIps().isEmpty(), 10,
                p.allowedIps().isEmpty() ? "Optional — useful when everyone works from the office" : p.allowedIps().size() + " address(es) or range(s)");

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("score", score);
        out.put("policy", p);
        out.put("yourIp", callerIp);
        out.put("checks", checks);
        out.put("people", people);
        out.put("withTwoFactor", with2fa);
        out.put("failedLast7Days", failed == null ? 0 : failed);
        out.put("events", events);
        out.put("idleChoices", IDLE_CHOICES.stream().sorted().toList());
        return out;
    }

    private static int check(List<Map<String, Object>> checks, String key, String label, boolean ok, int weight, String detail) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("key", key);
        m.put("label", label);
        m.put("ok", ok);
        m.put("weight", weight);
        m.put("detail", detail);
        checks.add(m);
        return ok ? weight : 0;
    }

    private static String deviceOf(String ua) {
        if (ua == null || ua.isBlank()) return "Unknown device";
        String browser = ua.contains("Edg/") ? "Edge" : ua.contains("Chrome/") ? "Chrome" : ua.contains("Firefox/") ? "Firefox"
                : ua.contains("Safari/") ? "Safari" : ua.contains("curl") ? "Script" : ua.contains("PowerShell") ? "Script" : "Browser";
        String os = ua.contains("Windows") ? "Windows" : ua.contains("Android") ? "Android" : ua.contains("iPhone") || ua.contains("iPad") ? "iOS"
                : ua.contains("Mac OS") ? "macOS" : ua.contains("Linux") ? "Linux" : "";
        return os.isEmpty() ? browser : browser + " on " + os;
    }
}
