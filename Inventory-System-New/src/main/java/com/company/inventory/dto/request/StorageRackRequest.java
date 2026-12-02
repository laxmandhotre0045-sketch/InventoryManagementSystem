package com.company.inventory.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class StorageRackRequest {

    @Schema(description = "Rack label — the same text used in a component's Rack No", example = "A12")
    @NotBlank(message = "Rack code is required")
    @Size(max = 50, message = "Rack code must be at most 50 characters")
    private String code;

    @Schema(description = "Friendly name shown on the rack sign", example = "Passives")
    @Size(max = 100, message = "Name must be at most 100 characters")
    private String name;

    @Schema(description = "Number of shelves (bottom = 1)", example = "5")
    @NotNull(message = "Shelves is required")
    @Min(value = 1, message = "A rack needs at least 1 shelf")
    @Max(value = 50, message = "At most 50 shelves")
    private Integer shelves;

    @Schema(description = "Bins on each shelf (left = 1)", example = "6")
    @NotNull(message = "Bins per shelf is required")
    @Min(value = 1, message = "A shelf needs at least 1 bin")
    @Max(value = 100, message = "At most 100 bins per shelf")
    private Integer binsPerShelf;

    @Schema(description = "Floor position X in metres; leave empty to auto-place", example = "0")
    private Double posX;

    @Schema(description = "Floor position Z in metres; leave empty to auto-place", example = "0")
    private Double posZ;

    @Schema(description = "Rotation in degrees", example = "0")
    private Double rotationDeg;

    private Integer sortOrder;

    @Size(max = 255)
    private String notes;

    @Schema(description = "CABINET (drawer organiser) or SHELF (open shelving)", example = "CABINET")
    @Pattern(regexp = "^(CABINET|SHELF)?$", message = "Style must be CABINET or SHELF")
    private String style;

    @Schema(description = "Frame colour, hex", example = "#F2C21B")
    @Pattern(regexp = "^(#[0-9A-Fa-f]{6})?$", message = "Frame colour must look like #RRGGBB")
    private String frameColor;

    @Schema(description = "Drawers per row, top to bottom; optional height factor per row",
            example = "6,6,6,6,6,3x1.4,3x1.4,3x1.4")
    @Size(max = 255)
    @Pattern(regexp = "^(\\s*\\d{1,3}(\\s*[xX]\\s*\\d(\\.\\d{1,2})?)?\\s*(,\\s*\\d{1,3}(\\s*[xX]\\s*\\d(\\.\\d{1,2})?)?\\s*)*)?$",
            message = "Row layout must be numbers separated by commas, e.g. 6,6,6,3x1.4")
    private String rowLayout;

    @Schema(description = "Code of the rack this one stands on", example = "Y1")
    @Size(max = 50)
    private String stackOn;
}
