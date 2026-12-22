package com.company.inventory.dto.request;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

/** The BOM lines a user has checked and confirmed: each one is marked as used and taken out of stock. */
@Data
public class BomUsageRequest {

    @Schema(description = "Random id from the client; the same id again returns the first batch and takes nothing out")
    @Size(max = 64)
    private String clientRequestId;

    @Size(max = 255)
    private String fileName;

    @Schema(description = "FILE or OCR")
    @Size(max = 10)
    private String extraction;

    @Min(1)
    @Max(100_000)
    private Integer boards;

    @Schema(description = "Project the parts were used in; empty for general stock")
    private Long projectId;

    @Schema(description = "USED (default), BROKEN or OTHER — for every line")
    private String reason;

    @Size(max = 500, message = "Keep the note under 500 characters")
    private String note;

    private LocalDate usageDate;

    @NotEmpty(message = "Confirm at least one line")
    @Size(max = 500, message = "At most 500 lines at once")
    @Valid
    private List<Line> lines = new ArrayList<>();

    @Data
    public static class Line {
        @NotNull(message = "Every confirmed line needs its inventory component")
        private Long componentId;

        @NotNull(message = "Every confirmed line needs a quantity")
        @Min(value = 1, message = "Quantity must be at least 1")
        @Max(value = 1_000_000, message = "Quantity is too large")
        private Integer quantity;

        @Schema(description = "What the BOM said, kept in the usage note, e.g. 'R1,R2 · 10k 0805'")
        @Size(max = 200)
        private String bomRef;
    }
}
