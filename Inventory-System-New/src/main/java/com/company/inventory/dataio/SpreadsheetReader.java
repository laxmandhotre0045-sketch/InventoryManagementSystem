package com.company.inventory.dataio;

import java.io.ByteArrayInputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.FormulaEvaluator;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.springframework.stereotype.Component;

/**
 * Reads the first sheet of an Excel file (or a CSV / TSV file) into a header row plus data
 * rows of plain text. The header is the first row in the top 10 with at least two filled
 * cells; blank rows are dropped.
 */
@Component
public class SpreadsheetReader {

    public static final int MAX_ROWS = 5000;
    private static final int MAX_COLS = 60;

    public record Table(String sheetName, List<String> headers, List<List<String>> rows, List<Integer> rowNumbers) {
    }

    public Table read(byte[] content, String filename) {
        if (content == null || content.length == 0) throw new IllegalArgumentException("The file is empty");
        String name = filename == null ? "" : filename.toLowerCase(Locale.ROOT);
        String ext = name.contains(".") ? name.substring(name.lastIndexOf('.') + 1) : "";
        List<List<String>> grid;
        String sheetName = null;
        switch (ext) {
            case "xlsx", "xls", "xlsm" -> {
                try (Workbook wb = WorkbookFactory.create(new ByteArrayInputStream(content))) {
                    Sheet sheet = wb.getSheetAt(0);
                    sheetName = sheet.getSheetName();
                    grid = readSheet(sheet, new DataFormatter(), wb.getCreationHelper().createFormulaEvaluator());
                } catch (Exception e) {
                    throw new IllegalArgumentException("Could not read the Excel file. Save it as .xlsx (not password protected) and try again");
                }
            }
            case "csv", "tsv", "txt" -> grid = readDelimited(content);
            default -> throw new IllegalArgumentException("Upload an Excel (.xlsx, .xls) or CSV file");
        }

        int header = -1;
        for (int i = 0; i < Math.min(grid.size(), 10); i++) {
            if (grid.get(i).stream().filter(c -> !c.isBlank()).count() >= 2) {
                header = i;
                break;
            }
        }
        if (header < 0) throw new IllegalArgumentException("No header row found. The first row should hold column names such as \"Name\" and \"Quantity\"");
        List<String> headers = new ArrayList<>(grid.get(header));
        while (!headers.isEmpty() && headers.get(headers.size() - 1).isBlank()) headers.remove(headers.size() - 1);
        for (int i = 0; i < headers.size(); i++) if (headers.get(i).isBlank()) headers.set(i, "Column " + (i + 1));

        List<List<String>> rows = new ArrayList<>();
        List<Integer> numbers = new ArrayList<>();
        for (int i = header + 1; i < grid.size(); i++) {
            List<String> r = grid.get(i);
            if (r.stream().allMatch(String::isBlank)) continue;
            List<String> fixed = new ArrayList<>(headers.size());
            for (int c = 0; c < headers.size(); c++) fixed.add(c < r.size() ? r.get(c) : "");
            rows.add(fixed);
            numbers.add(i + 1);
            if (rows.size() > MAX_ROWS) throw new IllegalArgumentException("Too many rows: split the file into parts of up to " + MAX_ROWS + " rows");
        }
        if (rows.isEmpty()) throw new IllegalArgumentException("The file has a header row but no data rows");
        return new Table(sheetName, headers, rows, numbers);
    }

    private List<List<String>> readSheet(Sheet sheet, DataFormatter fmt, FormulaEvaluator ev) {
        List<List<String>> grid = new ArrayList<>();
        int last = Math.min(sheet.getLastRowNum(), MAX_ROWS + 20);
        for (int r = 0; r <= last; r++) {
            Row row = sheet.getRow(r);
            List<String> cells = new ArrayList<>();
            if (row != null) {
                int lastCell = Math.min(Math.max(row.getLastCellNum(), 0), MAX_COLS);
                for (int c = 0; c < lastCell; c++) {
                    Cell cell = row.getCell(c);
                    String v = "";
                    if (cell != null) {
                        try {
                            v = fmt.formatCellValue(cell, ev);
                        } catch (Exception e) {
                            v = fmt.formatCellValue(cell);
                        }
                    }
                    cells.add(clean(v));
                }
            }
            grid.add(cells);
        }
        return grid;
    }

    private List<List<String>> readDelimited(byte[] content) {
        String text = decode(content);
        if (!text.isEmpty() && text.charAt(0) == '﻿') text = text.substring(1);
        char delim = detectDelimiter(text);
        List<List<String>> grid = new ArrayList<>();
        List<String> row = new ArrayList<>();
        StringBuilder field = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < text.length(); i++) {
            char ch = text.charAt(i);
            if (quoted) {
                if (ch == '"') {
                    if (i + 1 < text.length() && text.charAt(i + 1) == '"') {
                        field.append('"');
                        i++;
                    } else {
                        quoted = false;
                    }
                } else {
                    field.append(ch);
                }
            } else if (ch == '"' && field.length() == 0) {
                quoted = true;
            } else if (ch == delim) {
                row.add(clean(field.toString()));
                field.setLength(0);
            } else if (ch == '\n' || ch == '\r') {
                if (ch == '\r' && i + 1 < text.length() && text.charAt(i + 1) == '\n') i++;
                row.add(clean(field.toString()));
                field.setLength(0);
                grid.add(row);
                row = new ArrayList<>();
                if (grid.size() > MAX_ROWS + 20) break;
            } else {
                field.append(ch);
            }
        }
        if (field.length() > 0 || !row.isEmpty()) {
            row.add(clean(field.toString()));
            grid.add(row);
        }
        return grid;
    }

    private static String decode(byte[] content) {
        try {
            return StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(content)).toString();
        } catch (CharacterCodingException ex) {
            return new String(content, Charset.forName("windows-1252"));
        }
    }

    private static char detectDelimiter(String text) {
        String first = "";
        for (String line : text.split("\\r?\\n", 30)) {
            if (!line.isBlank()) {
                first = line;
                break;
            }
        }
        long commas = first.chars().filter(c -> c == ',').count();
        long semis = first.chars().filter(c -> c == ';').count();
        long tabs = first.chars().filter(c -> c == '\t').count();
        if (tabs > commas && tabs >= semis) return '\t';
        return semis > commas ? ';' : ',';
    }

    private static String clean(String s) {
        return s == null ? "" : s.replace(' ', ' ').trim();
    }
}
