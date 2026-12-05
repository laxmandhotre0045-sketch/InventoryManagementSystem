package com.company.inventory.dto.request;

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

/** Confirm a pick: take these parts out of stock in one go (all or nothing). */
@Data
public class StoragePickRequest {

    @Schema(description = "Random id from the client; sending the same id again returns the first pick and changes nothing",
            example = "6f1c2a8e-4f0b-4b7e-9a51-1d2f3c4b5a6d")
    @Size(max = 64)
    private String clientRequestId;

    @Schema(description = "Work order, job or project number", example = "WO-1182")
    @Size(max = 80, message = "Reference must be at most 80 characters")
    private String reference;

    @Size(max = 500, message = "Note must be at most 500 characters")
    private String note;

    @NotEmpty(message = "A pick needs at least one part")
    @Size(max = 500, message = "At most 500 parts per pick")
    @Valid
    private List<Line> lines = new ArrayList<>();

    @Data
    public static class Line {
        @NotNull(message = "componentId is required")
        private Long componentId;

        @NotNull(message = "quantity is required")
        @Min(value = 1, message = "Quantity must be at least 1")
        @Max(value = 1_000_000, message = "Quantity is too large")
        private Integer quantity;

        @Schema(description = "Drawer it was taken from, e.g. A1-S3-B2 (recorded in the history)")
        @Size(max = 80)
        private String location;
    }
}
