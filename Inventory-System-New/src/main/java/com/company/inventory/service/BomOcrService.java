package com.company.inventory.service;

import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.stereotype.Service;

import com.company.inventory.service.BomFileParser.BomRow;
import com.company.inventory.service.BomFileParser.ParsedBom;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Reads a BOM from a photo, scan or PDF (no usable columns) with the vision model, and
 * returns the same rows an Excel BOM gives. Only reads: nothing is saved here, and the
 * rows still go through the normal matcher and the user's verification before any stock
 * moves.
 */
@Service
public class BomOcrService {

    private static final int MAX_ROWS = 500;

    static final String SYSTEM_PROMPT = """
            You read Bills of Materials (BOMs) for electronics: photos of printed or hand-written \
            parts lists, scanned sheets and PDF exports from EDA tools.
            Return ONLY a JSON object: {"lines":[{"part":"","type":"","name":"","value":"","footprint":"","designators":"","quantity":1,"stock":"","side":"","note":""}],"notes":""}
            One entry per BOM line, in the order they appear. Rules:
            - part: manufacturer part number / MPN / item code exactly as written (e.g. "LM358DR", "C0010"), else "".
            - name: the description / comment / component name (e.g. "Op-amp dual", "Resistor").
            - type: what the part is: resistor, capacitor, electrolytic capacitor, inductor, ferrite bead, diode, \
            zener, LED, transistor, MOSFET, IC, crystal, connector, header, fuse, switch, relay — from the \
            description, the value unit or the reference letter (R, C, L, D, Q, U, Y, J, F, SW), else "".
            - footprint: package / footprint exactly as written (e.g. "0805", "C_0603_1608Metric", "SOT-23", \
            "SOIC-8", "THT", "radial") — this matters, copy it whenever it is shown, else "".
            - value: include the voltage / tolerance / dielectric written with it (e.g. "10uF 25V X7R").
            - designators: reference designators as written (e.g. "R1, R2, R5"), else "".
            - quantity: quantity per board as an integer; if missing, count the designators; if still unknown, 1.
            - stock: when the BOM has a "Stock" / stock-code column, copy that cell exactly (e.g. "C0068", "BUY", "-"), else "".
            - side: board side / mounting column as written (e.g. "Bottom (SMD)", "Top (through-hole)"), else "".
            - note: the line's notes / remarks column as written, else "". Section titles are not lines.
            - Skip header rows, totals, and lines marked DNP / DNF / not fitted / do not populate.
            - Never invent parts: copy what is written. If a cell is unreadable, leave it "".
            - notes: anything the reader should double-check (unreadable rows, cut-off page), else "".
            If the image is not a parts list at all, return {"lines":[],"notes":"Not a BOM / parts list"}.""";

    private final OpenAiClient openAi;
    private final ObjectMapper json;

    public BomOcrService(OpenAiClient openAi, ObjectMapper json) {
        this.openAi = openAi;
        this.json = json;
    }

    /** Photos, scans and PDFs go here; spreadsheets and CSV are read by column instead. */
    public static boolean needsOcr(String filename, String contentType) {
        String n = filename == null ? "" : filename.toLowerCase(Locale.ROOT);
        String ct = contentType == null ? "" : contentType.toLowerCase(Locale.ROOT);
        return ct.startsWith("image/") || ct.contains("pdf") || n.matches(".*\\.(png|jpe?g|webp|gif|pdf)$");
    }

    public ParsedBom read(byte[] content, String filename, String contentType) {
        if (!openAi.isConfigured()) {
            throw new IllegalArgumentException("Reading photos / PDFs needs the AI reader (OPENAI_API_KEY), which is not set up "
                    + "on this server. Upload the BOM as Excel or CSV instead.");
        }
        String raw = openAi.chat(SYSTEM_PROMPT, userContent(content, filename, contentType), true);
        return parse(raw);
    }

    /** The model's JSON → rows (kept separate so it can be tested without the API). */
    public ParsedBom parse(String raw) {
        ParsedBom out = new ParsedBom();
        out.sheetName = null;
        out.detectedColumns.put("read by", "AI (photo / PDF)");
        JsonNode root;
        try {
            root = json.readTree(stripFences(raw));
        } catch (Exception e) {
            throw new IllegalArgumentException("The BOM could not be read from this file. Try a sharper photo, or upload Excel / CSV.");
        }
        String notes = text(root.path("notes"));
        if (!notes.isEmpty()) out.warnings.add("Reader note: " + notes);
        int rowNo = 0;
        for (JsonNode l : root.path("lines")) {
            if (out.rows.size() >= MAX_ROWS) {
                out.warnings.add("Only the first " + MAX_ROWS + " lines were read.");
                break;
            }
            rowNo++;
            BomRow r = new BomRow();
            r.rowNumber = rowNo;
            r.part = text(l.path("part"));
            r.name = text(l.path("name"));
            r.value = text(l.path("value"));
            r.footprint = text(l.path("footprint"));
            r.designators = text(l.path("designators"));
            r.description = text(l.path("type")); // "capacitor", "MOSFET" … helps the matcher pick the right kind
            r.stockCode = blankToNull(text(l.path("stock")));
            r.side = blankToNull(text(l.path("side")));
            r.note = blankToNull(text(l.path("note")));
            int q = l.path("quantity").isNumber() ? l.path("quantity").asInt() : parseQty(text(l.path("quantity")));
            if (q <= 0) q = Math.max(1, designatorCount(r.designators));
            r.quantity = Math.min(q, 1_000_000);
            if (r.part.isEmpty() && r.name.isEmpty() && r.value.isEmpty() && r.stockCode == null) continue; // nothing to match on
            out.rows.add(r);
        }
        if (out.rows.isEmpty()) {
            throw new IllegalArgumentException(notes.isEmpty() ? "No parts were found in this file." : "No parts were found: " + notes);
        }
        out.warnings.add("Read from a photo / PDF by AI — check every line before marking parts as used.");
        return out;
    }

    private static Object userContent(byte[] content, String filename, String contentType) {
        String ct = contentType == null ? "" : contentType.toLowerCase(Locale.ROOT);
        String name = filename == null ? "" : filename.toLowerCase(Locale.ROOT);
        String instruction = "Read this BOM into the required JSON object.";
        if (ct.contains("pdf") || name.endsWith(".pdf")) {
            String uri = "data:application/pdf;base64," + Base64.getEncoder().encodeToString(content);
            return List.of(Map.of("type", "text", "text", instruction),
                    Map.of("type", "file", "file", Map.of("filename", filename == null ? "bom.pdf" : filename, "file_data", uri)));
        }
        String mime = ct.startsWith("image/") ? ct : name.endsWith(".png") ? "image/png" : name.endsWith(".webp") ? "image/webp" : "image/jpeg";
        String uri = "data:" + mime + ";base64," + Base64.getEncoder().encodeToString(content);
        return List.of(Map.of("type", "text", "text", instruction),
                Map.of("type", "image_url", "image_url", Map.of("url", uri, "detail", "high")));
    }

    private static String stripFences(String s) {
        if (s == null) return "{}";
        String t = s.trim();
        if (t.startsWith("```")) {
            t = t.replaceFirst("^```[a-zA-Z]*\\s*", "").replaceFirst("```\\s*$", "");
        }
        return t;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s;
    }

    private static String text(JsonNode n) {
        return n == null || n.isNull() || n.isMissingNode() ? "" : n.asText("").trim();
    }

    private static int parseQty(String s) {
        try {
            return (int) Math.round(Double.parseDouble(s.replace(",", ".").replaceAll("[^0-9.]", "")));
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    /** "R1, R2, R5-R7" → 5. */
    static int designatorCount(String d) {
        if (d == null || d.isBlank()) return 0;
        int n = 0;
        for (String p : d.split("[,;\\s]+")) {
            if (p.isBlank()) continue;
            var m = java.util.regex.Pattern.compile("^([A-Za-z_]+)(\\d+)[-–]([A-Za-z_]*)(\\d+)$").matcher(p);
            if (m.matches()) {
                int a = Integer.parseInt(m.group(2)), b = Integer.parseInt(m.group(4));
                n += b >= a && b - a < 1000 ? b - a + 1 : 1;
            } else {
                n++;
            }
        }
        return n;
    }
}
