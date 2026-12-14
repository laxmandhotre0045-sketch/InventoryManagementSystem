package com.company.inventory.util;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Date-times for hand-written JDBC. Hibernate stores LocalDateTime through java.sql.Timestamp, so the
 * driver converts it to the connection time zone (UTC). Plain JDBC must do the same, or its rows end
 * up hours away from the ones Hibernate wrote. Bind with {@link #args}, read with {@link #read}.
 */
public final class DbTime {

    private DbTime() {
    }

    /** Query arguments with every LocalDateTime turned into a Timestamp. */
    public static Object[] args(Object... values) {
        Object[] out = new Object[values.length];
        for (int i = 0; i < values.length; i++) {
            out[i] = values[i] instanceof LocalDateTime t ? Timestamp.valueOf(t) : values[i];
        }
        return out;
    }

    public static Object[] args(Collection<?> values) {
        return args(values.toArray());
    }

    public static LocalDateTime read(ResultSet rs, String column) throws SQLException {
        Timestamp t = rs.getTimestamp(column);
        return t == null ? null : t.toLocalDateTime();
    }

    public static LocalDateTime read(ResultSet rs, int column) throws SQLException {
        Timestamp t = rs.getTimestamp(column);
        return t == null ? null : t.toLocalDateTime();
    }

    /**
     * {@code queryForList} hands DATETIME columns back as the stored (UTC) wall time. This runs
     * the query and turns every LocalDateTime into the server's local time, like {@link #read}.
     */
    public static List<Map<String, Object>> list(JdbcTemplate jdbc, String sql, Object... args) {
        List<Map<String, Object>> rows = jdbc.queryForList(sql, args(args));
        for (Map<String, Object> row : rows) local(row);
        return rows;
    }

    /** Converts the LocalDateTime values of one row from UTC to local time, in place. */
    public static Map<String, Object> local(Map<String, Object> row) {
        for (Map.Entry<String, Object> e : row.entrySet()) {
            if (e.getValue() instanceof LocalDateTime t) {
                e.setValue(t.atOffset(ZoneOffset.UTC).atZoneSameInstant(ZoneId.systemDefault()).toLocalDateTime());
            }
        }
        return row;
    }
}
