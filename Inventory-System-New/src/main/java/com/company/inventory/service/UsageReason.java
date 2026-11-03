package com.company.inventory.service;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Why units of a component left the inventory: used in work, broken/damaged, or another
 * reason (which then needs a note).
 *
 * <p>Kept in the existing remarks text as a leading tag — {@code "[BROKEN] cracked while
 * soldering"} — rather than in a column of its own, so recording it needs no change to the
 * database. Text without a tag (usage recorded before reasons existed) reads as
 * {@link #USED}.</p>
 */
public enum UsageReason {

    USED("Used"),
    BROKEN("Broken / damaged"),
    OTHER("Other");

    /** Marks a stock-out recorded as "used" without a project. */
    public static final String GENERAL_PREFIX = "Used ";

    private static final Pattern TAG = Pattern.compile("^\\[(USED|BROKEN|OTHER)\\]\\s?(.*)$", Pattern.DOTALL);
    private static final Pattern GENERAL = Pattern.compile("^Used \\[(USED|BROKEN|OTHER)\\]\\s?(.*)$", Pattern.DOTALL);

    private final String label;

    UsageReason(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }

    /** The reason a client sent; blank means {@link #USED}. */
    public static UsageReason of(String value) {
        if (value == null || value.isBlank()) {
            return USED;
        }
        try {
            return valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException("Reason must be USED, BROKEN or OTHER");
        }
    }

    /** {@code "[BROKEN] note"} — or just the tag when there is no note. */
    public String encode(String note) {
        String n = note == null ? "" : note.trim();
        return n.isEmpty() ? "[" + name() + "]" : "[" + name() + "] " + n;
    }

    /** A reason and its note, read back from remarks. */
    public record Parsed(UsageReason reason, String note) {

        /** One line for screens that show only the remarks: "Broken / damaged: note". */
        public String readable() {
            if (reason == USED) {
                return note;
            }
            return note == null || note.isEmpty() ? reason.label() : reason.label() + ": " + note;
        }
    }

    public static Parsed decode(String remarks) {
        if (remarks == null) {
            return new Parsed(USED, null);
        }
        Matcher m = TAG.matcher(remarks.trim());
        if (m.matches()) {
            return new Parsed(valueOf(m.group(1)), blankToNull(m.group(2)));
        }
        return new Parsed(USED, blankToNull(remarks));
    }

    /** Stock-out remarks for a use without a project: {@code "Used [BROKEN] note"}. */
    public String generalRemarks(String note) {
        return GENERAL_PREFIX + encode(note);
    }

    /** The reason and note of a general-use stock-out, or null when it is another kind of stock-out. */
    public static Parsed decodeGeneral(String remarks) {
        if (remarks == null) {
            return null;
        }
        Matcher m = GENERAL.matcher(remarks.trim());
        return m.matches() ? new Parsed(valueOf(m.group(1)), blankToNull(m.group(2))) : null;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
