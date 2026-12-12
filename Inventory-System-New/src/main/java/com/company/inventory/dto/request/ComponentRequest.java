package com.company.inventory.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.math.BigDecimal;

@Data
public class ComponentRequest {

    @Schema(description = "Unique component name", example = "ESP32")
    @NotBlank(message = "Component name is required")
    @Size(max = 150, message = "Component name must be at most 150 characters")
    private String componentName;

    /**
     * Required: every component belongs to exactly one category. The client picks an
     * id from /component-categories rather than typing a name, which is what keeps
     * two spellings of the same category from ever being created through this path.
     */
    @Schema(description = "Id of an existing component category", example = "1")
    @NotNull(message = "Category is required")
    private Long categoryId;

    /**
     * The sub-type within the category — e.g. "SMD" or "axial" for a resistor. Required
     * on every create/update so the Category → Type → Value structure is always complete
     * for anything entered through the app. Components that predate this field keep a null
     * value in the database until they are next edited, at which point it becomes required.
     */
    @Schema(description = "Sub-type within the category", example = "SMD")
    @NotBlank(message = "Type is required")
    @Size(max = 100, message = "Type must be at most 100 characters")
    private String type;

    /**
     * The specific value within the type — e.g. "4.7kΩ", "100µF". Required alongside
     * {@link #type}; see that field for why existing rows may still be null.
     */
    @Schema(description = "Specific value within the type", example = "4.7kΩ")
    @NotBlank(message = "Value is required")
    @Size(max = 100, message = "Value must be at most 100 characters")
    private String value;

    @Schema(description = "Quantity available in stock", example = "20")
    @NotNull(message = "Quantity is required")
    @Min(value = 0, message = "Quantity cannot be negative")
    private Integer quantity;

    @Schema(description = "Minimum allowable stock level before low stock alert", example = "5")
    @NotNull(message = "Minimum quantity is required")
    @Min(value = 0, message = "Minimum quantity cannot be negative")
    private Integer minimumQuantity;

    /**
     * Purchase price per unit. Optional so existing integrations keep working, but the
     * UI asks for it on create because a component without a price contributes nothing
     * to the inventory valuation.
     */
    @Schema(description = "Purchase price for one unit", example = "149.50")
    @PositiveOrZero(message = "Unit price cannot be negative")
    @Digits(integer = 13, fraction = 2, message = "Unit price must have at most 2 decimal places")
    private BigDecimal unitPrice;

    @Schema(description = "Unit of measurement", example = "pcs")
    @Size(max = 50, message = "Unit must be at most 50 characters")
    private String unit;

    @Schema(description = "Pack the item is bought in, e.g. reel; blank clears it", example = "reel")
    @Size(max = 50)
    private String purchaseUnit;

    @Schema(description = "Stock units in one purchase pack; 0 or 1 clears it", example = "5000")
    @jakarta.validation.constraints.Min(0)
    @jakarta.validation.constraints.Max(1000000)
    private Integer purchaseFactor;

    @Schema(description = "NONE, BATCH or SERIAL; omit to keep", example = "BATCH")
    @jakarta.validation.constraints.Pattern(regexp = "(?i)NONE|BATCH|SERIAL")
    private String tracking;

    @Schema(description = "Batches carry expiry dates; omit to keep")
    private Boolean trackExpiry;

    @Schema(description = "Warehouse storage location", example = "Rack A-12 / Bin 04")
    @Size(max = 120, message = "Location must be at most 120 characters")
    private String location;

    /**
     * Typed by the user, never generated. Digits, letters or both are all valid — "12",
     * "A12", "RACK-A", "B-04" — so nothing beyond a length cap is enforced. Applying a
     * pattern here would reject the labelling scheme of whichever warehouse does not
     * happen to match it.
     */
    @Schema(description = "Rack number where the component is physically stored", example = "A12")
    @Size(max = 50, message = "Rack no must be at most 50 characters")
    private String rackNo;

    @Schema(description = "Manufacturer / supplier barcode (EAN, UPC, Code 128...)", example = "8901234567890")
    @Size(max = 64, message = "Barcode must be at most 64 characters")
    private String barcode;

    @Schema(description = "Shelf on the rack, 1 = bottom shelf", example = "2")
    @jakarta.validation.constraints.Min(value = 1, message = "Shelf must be 1 or more")
    @jakarta.validation.constraints.Max(value = 50, message = "Shelf must be at most 50")
    private Integer shelfNo;

    @Schema(description = "Bin on the shelf, 1 = leftmost bin", example = "3")
    @jakarta.validation.constraints.Min(value = 1, message = "Bin must be 1 or more")
    @jakarta.validation.constraints.Max(value = 100, message = "Bin must be at most 100")
    private Integer binNo;

    /**
     * Optional. When omitted on create the entity defaults to ACTIVE; when omitted
     * on update the existing status is preserved — keeping older clients working.
     */
    @Schema(description = "Component status: ACTIVE = Available, INACTIVE = Not Available "
            + "(ARCHIVED is set by the delete/restore flow, not by clients)",
            example = "ACTIVE",
            allowableValues = { "ACTIVE", "INACTIVE", "ARCHIVED" })
    private com.company.inventory.entity.ComponentStatus status;

    @Schema(description = "Component description", example = "32-bit microcontroller for IoT applications")
    @Size(max = 500, message = "Description must be at most 500 characters")
    private String description;

    /** Custom field values by field key (F8); null leaves them untouched, blank clears one. */
    private java.util.Map<String, String> customFields;
}
