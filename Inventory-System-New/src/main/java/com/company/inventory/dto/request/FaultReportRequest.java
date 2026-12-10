package com.company.inventory.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

/** Report a faulty component (or piece of equipment), optionally taking a replacement at once. */
@Data
public class FaultReportRequest {

    @Schema(description = "Random id from the client; the same id again returns the first report and changes nothing")
    @Size(max = 64)
    private String clientRequestId;

    @Schema(description = "COMPONENT (default) or EQUIPMENT")
    private String itemType;

    private Long componentId;

    private Long equipmentId;

    @Schema(description = "Faulty units (components); equipment is always 1")
    @Min(value = 1, message = "Quantity must be at least 1")
    @Max(value = 1_000_000, message = "Quantity is too large")
    private Integer quantity;

    @NotBlank(message = "Say what is wrong with it")
    @Size(max = 1000, message = "Keep the description under 1000 characters")
    private String description;

    @Schema(description = "Project it was being used for (optional)")
    private Long projectId;

    @Schema(description = "The stock-out the faulty units were issued with, when known")
    private Long sourceTransactionId;

    @Schema(description = "The faulty units are still counted in stock (found in the drawer): take them out now")
    private boolean removeFromStock;

    @Schema(description = "Take a replacement now (optional)")
    @Valid
    private Replacement replacement;

    /** What was taken instead of the faulty item. */
    @Data
    public static class Replacement {
        @Schema(description = "Replacement part; defaults to the same component")
        private Long componentId;

        @Schema(description = "Equipment unit given instead (equipment faults)")
        private Long equipmentId;

        @Min(value = 1, message = "Replacement quantity must be at least 1")
        @Max(value = 1_000_000, message = "Quantity is too large")
        private Integer quantity;
    }
}
