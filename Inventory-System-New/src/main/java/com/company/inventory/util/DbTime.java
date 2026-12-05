package com.company.inventory.util;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.Collection;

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
}
