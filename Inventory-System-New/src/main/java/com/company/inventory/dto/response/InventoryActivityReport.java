package com.company.inventory.dto.response;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

/** Everything that happened in the inventory over a period, newest first. */
@Data
public class InventoryActivityReport {

    private OffsetDateTime from;
    private OffsetDateTime to;
    private List<Event> events = new ArrayList<>();

    @Data
    public static class Event {
        @Schema(description = "Unique key, e.g. tx-12, bin-3")
        private String id;
        private OffsetDateTime at;
        @Schema(description = "STOCK_IN, STOCK_OUT, PURCHASE_RECORDED, PURCHASE_DELETED, PURCHASE_RESTORED, "
                + "COMPONENT_ADDED, COMPONENT_DELETED, COMPONENT_RESTORED")
        private String kind;
        private String detail;
        @Schema(description = "Who did it (login), when known")
        private String user;
        @Schema(description = "That person's account name, when the login matches an account")
        private String userName;

        // stock movements and component events
        private Long componentId;
        private String componentName;
        private String itemCode;
        private Integer quantity;

        // purchase events
        private Long purchaseId;
        private String invoiceNumber;
        private String supplierName;
        private BigDecimal totalAmount;
        private String projectName;

        // purchase deletions
        @Schema(description = "IN_BIN, RESTORED or EXPIRED (kept past the 7-day bin)")
        private String binStatus;
        private Integer daysLeft;
        private Boolean componentsRemoved;
        private Integer unitsRemoved;

        private List<Line> lines;
    }

    /** One component line of a purchase that was recorded or deleted. */
    @Data
    public static class Line {
        private Long componentId;
        private String componentName;
        private Integer quantity;
        private BigDecimal unitPrice;
        private BigDecimal totalPrice;
        @Schema(description = "Units taken out of stock when the purchase was deleted")
        private Integer removedFromStock;
        @Schema(description = "Archived when the purchase was deleted (it existed only because of it)")
        private Boolean archived;
    }
}
