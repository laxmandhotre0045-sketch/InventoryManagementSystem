package com.company.inventory.gst;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/** Indian GST helpers: state codes, financial-year labels and amounts in words. */
public final class GstText {

    private GstText() {}

    /** GST state codes (first two digits of a GSTIN) to state / UT names. */
    public static final Map<String, String> STATES = new LinkedHashMap<>();
    static {
        String[][] s = {
            {"01", "Jammu and Kashmir"}, {"02", "Himachal Pradesh"}, {"03", "Punjab"}, {"04", "Chandigarh"}, {"05", "Uttarakhand"},
            {"06", "Haryana"}, {"07", "Delhi"}, {"08", "Rajasthan"}, {"09", "Uttar Pradesh"}, {"10", "Bihar"}, {"11", "Sikkim"},
            {"12", "Arunachal Pradesh"}, {"13", "Nagaland"}, {"14", "Manipur"}, {"15", "Mizoram"}, {"16", "Tripura"},
            {"17", "Meghalaya"}, {"18", "Assam"}, {"19", "West Bengal"}, {"20", "Jharkhand"}, {"21", "Odisha"},
            {"22", "Chhattisgarh"}, {"23", "Madhya Pradesh"}, {"24", "Gujarat"}, {"26", "Dadra and Nagar Haveli and Daman and Diu"},
            {"27", "Maharashtra"}, {"29", "Karnataka"}, {"30", "Goa"}, {"31", "Lakshadweep"}, {"32", "Kerala"},
            {"33", "Tamil Nadu"}, {"34", "Puducherry"}, {"35", "Andaman and Nicobar Islands"}, {"36", "Telangana"},
            {"37", "Andhra Pradesh"}, {"38", "Ladakh"}, {"97", "Other Territory"},
        };
        for (String[] r : s) STATES.put(r[0], r[1]);
    }

    /** The state a GSTIN was registered in, or null when it does not start with a known code. */
    public static String stateOfGstin(String gstin) {
        if (gstin == null || gstin.trim().length() < 2) return null;
        return STATES.get(gstin.trim().substring(0, 2));
    }

    /** "Maharashtra", "maharashtra ", "27" and "27-Maharashtra" all become "Maharashtra". */
    public static String normaliseState(String s) {
        if (s == null || s.isBlank()) return null;
        String t = s.trim();
        String digits = t.replaceAll("^(\\d{2}).*", "$1");
        if (digits.length() == 2 && STATES.containsKey(digits)) return STATES.get(digits);
        for (String name : STATES.values()) if (name.equalsIgnoreCase(t)) return name;
        return t;
    }

    public static String stateCode(String state) {
        String n = normaliseState(state);
        if (n == null) return null;
        for (Map.Entry<String, String> e : STATES.entrySet()) if (e.getValue().equalsIgnoreCase(n)) return e.getKey();
        return null;
    }

    /** "26-27" for any date from 1 April 2026 to 31 March 2027. */
    public static String financialYear(LocalDate d) {
        int start = d.getMonthValue() >= 4 ? d.getYear() : d.getYear() - 1;
        return String.format("%02d-%02d", start % 100, (start + 1) % 100);
    }

    /** A GSTIN is 15 characters: 2-digit state, 10-character PAN, entity, 'Z', check. */
    public static boolean looksLikeGstin(String g) {
        return g != null && g.trim().toUpperCase(Locale.ROOT).matches("\\d{2}[A-Z]{5}\\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]");
    }

    private static final String[] ONES = {"", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
            "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"};
    private static final String[] TENS = {"", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"};

    private static String upTo99(int n) {
        if (n < 20) return ONES[n];
        return TENS[n / 10] + (n % 10 > 0 ? " " + ONES[n % 10] : "");
    }

    private static String upTo999(int n) {
        String h = n >= 100 ? ONES[n / 100] + " Hundred" : "";
        String r = upTo99(n % 100);
        return (h + (h.isEmpty() || r.isEmpty() ? "" : " ") + r).trim();
    }

    /** Indian numbering: 12,34,567 → "Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven". */
    public static String words(long n) {
        if (n == 0) return "Zero";
        StringBuilder sb = new StringBuilder();
        long crore = n / 10_000_000; n %= 10_000_000;
        long lakh = n / 100_000; n %= 100_000;
        long thousand = n / 1000; n %= 1000;
        if (crore > 0) sb.append(words(crore)).append(" Crore ");
        if (lakh > 0) sb.append(upTo99((int) lakh)).append(" Lakh ");
        if (thousand > 0) sb.append(upTo99((int) thousand)).append(" Thousand ");
        if (n > 0) sb.append(upTo999((int) n));
        return sb.toString().trim();
    }

    /** "Rupees One Thousand Two Hundred and Fifty Paise Only". */
    public static String rupeesInWords(BigDecimal amount) {
        BigDecimal a = amount == null ? BigDecimal.ZERO : amount.abs().setScale(2, RoundingMode.HALF_UP);
        long rupees = a.longValue();
        int paise = a.remainder(BigDecimal.ONE).movePointRight(2).intValue();
        return "Rupees " + words(rupees) + (paise > 0 ? " and " + upTo99(paise) + " Paise" : "") + " Only";
    }
}
