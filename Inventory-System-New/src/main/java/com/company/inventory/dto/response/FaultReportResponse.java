package com.company.inventory.dto.response;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import lombok.Data;

/** One fault report with everything about it: the faulty item, where it came from, the replacement, the outcome. */
@Data
public class FaultReportResponse {
    private Long id;
    private String faultNumber;
    private String status;
    private String itemType;
    private Long componentId;
    private Long equipmentId;
    private String itemName;
    private String itemCode;
    private String location;
    private Integer quantity;
    private String description;
    private Long projectId;
    private String projectName;

    private String reportedBy;
    private String reportedByName;
    private LocalDateTime reportedAt;

    /** How the faulty units left the stores, when known. */
    private Source source;
    /** The faulty units were still in stock and this report took them out. */
    private boolean removedFromStock;
    private Long removalTransactionId;

    private Long replacementComponentId;
    private Long replacementEquipmentId;
    private String replacementName;
    private String replacementCode;
    private Integer replacementQuantity;
    private Long replacementTransactionId;
    private String replacedBy;
    private String replacedByName;
    private LocalDateTime replacedAt;
    /** Replacement units × the part's price (components). */
    private BigDecimal replacementValue;

    private String resolution;
    private String resolutionLabel;
    private String resolutionNote;
    private Long restockTransactionId;
    private String resolvedBy;
    private String resolvedByName;
    private LocalDateTime resolvedAt;

    /** Stock of the faulty component right now (components). */
    private Integer inStockNow;
    /** Replay of an already-saved request: nothing new happened. */
    private boolean replayed;

    @Data
    public static class Source {
        private Long transactionId;
        private LocalDateTime at;
        private String by;
        private String byName;
        private Integer quantity;
        private String reason;
        private String remarks;
    }
}
