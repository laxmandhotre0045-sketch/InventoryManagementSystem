package com.company.inventory.dto.request;

import java.time.LocalDate;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

/** Records units of a component as used — in a project, or from general stock. Stock goes down. */
@Data
public class UseComponentRequest {

    @NotNull(message = "Choose the component")
    private Long componentId;

    @NotNull(message = "Enter the quantity")
    @Min(value = 1, message = "Quantity must be at least 1")
    private Integer quantity;

    @Schema(description = "USED (default), BROKEN or OTHER", example = "BROKEN")
    private String reason;

    @Schema(description = "What it was used for / what happened — required when the reason is OTHER")
    @Size(max = 1000, message = "Keep the note under 1000 characters")
    private String note;

    @Schema(description = "Project it was used in; leave empty for general stock")
    private Long projectId;

    @Schema(description = "Day it was used (project entries; defaults to today)")
    private LocalDate usageDate;
}
