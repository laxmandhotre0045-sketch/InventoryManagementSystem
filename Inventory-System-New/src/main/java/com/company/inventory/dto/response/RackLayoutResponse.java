package com.company.inventory.dto.response;

import java.util.ArrayList;
import java.util.List;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

/**
 * Everything the 3D storage view needs in one call: every rack, its size and position,
 * and the components sitting in each bin. Only bins that hold something are listed;
 * the client draws the empty ones from {@code shelves × binsPerShelf}.
 */
@Data
public class RackLayoutResponse {

    private List<Rack> racks = new ArrayList<>();

    @Schema(description = "Components with no Rack No at all — not shown in 3D")
    private int componentsWithoutRack;

    @Data
    public static class Rack {
        @Schema(description = "Null when the rack is only known from components' Rack No")
        private Long id;
        private String code;
        private String name;
        private int shelves;
        private int binsPerShelf;
        private Double posX;
        private Double posZ;
        private Double rotationDeg;
        @Schema(description = "False when nobody has registered this rack's size yet")
        private boolean registered;
        @Schema(description = "CABINET or SHELF")
        private String style;
        private String frameColor;
        @Schema(description = "Drawers per row, top to bottom, e.g. 6,6,6,3x1.4")
        private String rowLayout;
        @Schema(description = "Code of the rack this one stands on")
        private String stackOn;
        private String notes;
        private List<Slot> slots = new ArrayList<>();
        @Schema(description = "Components on this rack whose shelf/bin is not recorded")
        private List<Item> unplaced = new ArrayList<>();
    }

    @Data
    public static class Slot {
        private int shelf;
        private int bin;
        private List<Item> components = new ArrayList<>();
    }

    /** The few component fields the 3D view shows; the full record is one click away. */
    @Data
    public static class Item {
        private Long id;
        private String itemCode;
        private String componentName;
        private String category;
        private String type;
        private String value;
        private Integer quantity;
        private Integer minimumQuantity;
        private String unit;
        @Schema(description = "Price of one unit, for the 3D value heatmap")
        private java.math.BigDecimal unitPrice;
    }
}
