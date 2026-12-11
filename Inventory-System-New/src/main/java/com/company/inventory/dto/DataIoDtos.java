package com.company.inventory.dto;

import java.util.List;
import java.util.Map;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Excel / CSV import and export (F20). */
public final class DataIoDtos {

    private DataIoDtos() {
    }

    public record FieldDef(String key, String label, boolean required, String hint) {
    }

    /** What the uploaded file holds, and which column each field was matched to (-1 = none). */
    public record Preview(String type, String fileName, String sheetName, List<String> headers, List<List<String>> rows,
                          List<Integer> rowNumbers, List<FieldDef> fields, Map<String, Integer> mapping) {
    }

    public record RunRequest(
            @NotBlank String type,
            @NotNull Map<String, Integer> mapping,
            @NotEmpty @Size(max = 5000) List<List<String>> rows,
            List<Integer> rowNumbers,
            boolean dryRun) {
    }

    /** action: CREATE, UPDATE, UNCHANGED or ERROR. */
    public record RowResult(int row, String action, String label, List<String> messages) {
    }

    public record RunResult(String type, boolean applied, int total, int creates, int updates, int unchanged, int errors,
                            List<String> newCategories, List<RowResult> rows) {
    }
}
