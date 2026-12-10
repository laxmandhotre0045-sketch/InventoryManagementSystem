package com.company.inventory.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

/** What finally happened to the faulty units. */
@Data
public class FaultCloseRequest {

    @Schema(description = "SCRAPPED, RETURNED_TO_SUPPLIER, REPAIRED or NO_FAULT_FOUND")
    @NotBlank(message = "Choose what happened to the faulty item")
    private String resolution;

    @Size(max = 1000, message = "Keep the note under 1000 characters")
    private String note;

    @Schema(description = "Components that were repaired / had no fault: put the units back in stock")
    private boolean returnToStock;
}
