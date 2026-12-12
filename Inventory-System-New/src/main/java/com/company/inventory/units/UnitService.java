package com.company.inventory.units;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.util.DbTime;

/**
 * Units of measure per company (F12). A company starts with a standard list plus every unit
 * its items already use; renaming a unit renames it on every item, and a unit in use can only
 * be deleted by moving its items to another unit.
 */
@Service
public class UnitService {

    public static final Set<String> KINDS = Set.of("COUNT", "LENGTH", "WEIGHT", "VOLUME", "AREA", "TIME", "OTHER");
    private static final String[][] DEFAULTS = {
            {"pcs", "Pieces", "COUNT"}, {"box", "Box", "COUNT"}, {"pack", "Pack", "COUNT"}, {"set", "Set", "COUNT"},
            {"pair", "Pair", "COUNT"}, {"reel", "Reel", "COUNT"}, {"roll", "Roll", "COUNT"}, {"strip", "Strip", "COUNT"},
            {"bottle", "Bottle", "COUNT"}, {"m", "Metre", "LENGTH"}, {"cm", "Centimetre", "LENGTH"}, {"mm", "Millimetre", "LENGTH"},
            {"ft", "Foot", "LENGTH"}, {"kg", "Kilogram", "WEIGHT"}, {"g", "Gram", "WEIGHT"}, {"L", "Litre", "VOLUME"},
            {"ml", "Millilitre", "VOLUME"}, {"sq m", "Square metre", "AREA"}, {"hr", "Hour", "TIME"},
    };

    public record Unit(Long id, String symbol, String name, String kind, long items, long packs) {}

    public record UnitInput(String symbol, String name, String kind) {}

    private final JdbcTemplate jdbc;

    public UnitService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Unit> list() {
        long co = company();
        seed(co);
        return jdbc.query("SELECT u.id, u.symbol, u.name, u.kind, "
                + "(SELECT COUNT(*) FROM components c WHERE c.company_id = u.company_id AND c.unit = u.symbol AND c.status <> 'ARCHIVED') AS items, "
                + "(SELECT COUNT(*) FROM components c WHERE c.company_id = u.company_id AND c.purchase_unit = u.symbol AND c.status <> 'ARCHIVED') AS packs "
                + "FROM units_of_measure u WHERE u.company_id = ? "
                + "ORDER BY FIELD(u.kind,'COUNT','LENGTH','WEIGHT','VOLUME','AREA','TIME','OTHER'), u.symbol",
                (rs, i) -> new Unit(rs.getLong("id"), rs.getString("symbol"), rs.getString("name"), rs.getString("kind"),
                        rs.getLong("items"), rs.getLong("packs")), co);
    }

    @Transactional
    public Unit create(UnitInput in) {
        long co = company();
        seed(co);
        UnitInput v = validate(in);
        if (exists(co, v.symbol(), null)) throw new IllegalArgumentException("There is already a unit \"" + v.symbol() + "\"");
        jdbc.update("INSERT INTO units_of_measure (company_id, symbol, name, kind, created_at) VALUES (?,?,?,?,?)",
                DbTime.args(co, v.symbol(), v.name(), v.kind(), LocalDateTime.now()));
        return find(v.symbol());
    }

    @Transactional
    public Unit update(long id, UnitInput in) {
        long co = company();
        Unit old = byId(id);
        UnitInput v = validate(in);
        if (exists(co, v.symbol(), id)) throw new IllegalArgumentException("There is already a unit \"" + v.symbol() + "\"");
        jdbc.update("UPDATE units_of_measure SET symbol = ?, name = ?, kind = ? WHERE id = ? AND company_id = ?",
                v.symbol(), v.name(), v.kind(), id, co);
        if (!old.symbol().equals(v.symbol())) rename(co, old.symbol(), v.symbol());
        return find(v.symbol());
    }

    /** Deletes a unit; items using it move to {@code replaceWith} (required when it is in use). */
    @Transactional
    public void delete(long id, String replaceWith) {
        long co = company();
        Unit u = byId(id);
        if (u.items() + u.packs() > 0) {
            String target = replaceWith == null ? "" : replaceWith.trim();
            if (target.isEmpty()) {
                throw new IllegalArgumentException("\"" + u.symbol() + "\" is used by " + (u.items() + u.packs())
                        + " item(s). Choose a unit to move them to.");
            }
            if (target.equals(u.symbol()) || !exists(co, target, null)) throw new IllegalArgumentException("Choose another existing unit");
            rename(co, u.symbol(), target);
        }
        jdbc.update("DELETE FROM units_of_measure WHERE id = ? AND company_id = ?", id, co);
    }

    private void rename(long co, String from, String to) {
        jdbc.update("UPDATE components SET unit = ? WHERE company_id = ? AND unit = ?", to, co, from);
        jdbc.update("UPDATE components SET purchase_unit = ? WHERE company_id = ? AND purchase_unit = ?", to, co, from);
    }

    /** First use: the standard list plus whatever units the company's items already carry. */
    void seed(long co) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM units_of_measure WHERE company_id = ?", Integer.class, co);
        if (n != null && n > 0) return;
        LocalDateTime now = LocalDateTime.now();
        for (String[] d : DEFAULTS) {
            jdbc.update("INSERT IGNORE INTO units_of_measure (company_id, symbol, name, kind, created_at) VALUES (?,?,?,?,?)",
                    DbTime.args(co, d[0], d[1], d[2], now));
        }
        List<String> used = jdbc.queryForList("SELECT DISTINCT TRIM(unit) FROM components WHERE company_id = ? AND unit IS NOT NULL AND TRIM(unit) <> '' "
                + "UNION SELECT DISTINCT TRIM(purchase_unit) FROM components WHERE company_id = ? AND purchase_unit IS NOT NULL AND TRIM(purchase_unit) <> ''",
                String.class, co, co);
        for (String u : used) {
            String sym = u.length() > 50 ? u.substring(0, 50) : u;
            jdbc.update("INSERT IGNORE INTO units_of_measure (company_id, symbol, name, kind, created_at) VALUES (?,?,?,?,?)",
                    DbTime.args(co, sym, Character.toUpperCase(sym.charAt(0)) + sym.substring(1), "OTHER", now));
        }
    }

    static UnitInput validate(UnitInput in) {
        if (in == null) throw new IllegalArgumentException("Unit details are required");
        String symbol = in.symbol() == null ? "" : in.symbol().trim().replaceAll("\\s+", " ");
        if (symbol.isEmpty()) throw new IllegalArgumentException("Enter the unit's short name, e.g. pcs or m");
        if (symbol.length() > 20) throw new IllegalArgumentException("Keep the short name to 20 characters");
        String name = in.name() == null || in.name().isBlank() ? symbol : in.name().trim();
        if (name.length() > 80) throw new IllegalArgumentException("Keep the name to 80 characters");
        String kind = in.kind() == null ? "OTHER" : in.kind().trim().toUpperCase(Locale.ROOT);
        if (!KINDS.contains(kind)) throw new IllegalArgumentException("Unknown kind: " + in.kind());
        return new UnitInput(symbol, name, kind);
    }

    private boolean exists(long co, String symbol, Long exceptId) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM units_of_measure WHERE company_id = ? AND symbol = ? AND id <> ?",
                Integer.class, co, symbol, exceptId == null ? -1L : exceptId);
        return n != null && n > 0;
    }

    private Unit byId(long id) {
        return list().stream().filter(u -> u.id() == id).findFirst().orElseThrow(() -> new ResourceNotFoundException("Unit not found"));
    }

    private Unit find(String symbol) {
        return list().stream().filter(u -> u.symbol().equals(symbol)).findFirst().orElseThrow();
    }

    private static long company() {
        long co = TenantContext.current();
        if (co == TenantContext.NO_COMPANY) throw new IllegalStateException("No company");
        return co;
    }
}
