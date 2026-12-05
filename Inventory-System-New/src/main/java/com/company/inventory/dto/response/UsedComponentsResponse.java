package com.company.inventory.dto.response;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

/** Components taken out of the inventory as used, broken or for another reason — newest first. */
@Data
public class UsedComponentsResponse {

    private List<Entry> entries = new ArrayList<>();
    @Schema(description = "Number of entries")
    private int count;
    @Schema(description = "Units used, all reasons")
    private int units;
    @Schema(description = "Value of the units used")
    private BigDecimal value = BigDecimal.ZERO;
    @Schema(description = "Different components used")
    private int components;
    @Schema(description = "Units per reason (USED, BROKEN, OTHER)")
    private Map<String, Integer> unitsByReason = new LinkedHashMap<>();

    @Data
    public static class Entry {
        @Schema(description = "Unique key: usage-12 (in a project) or tx-340 (no project)")
        private String id;
        @Schema(description = "PROJECT or GENERAL (taken from general stock, no project)")
        private String kind;
        @Schema(description = "The day it was used (project entries may be back-dated)")
        private LocalDate usageDate;
        @Schema(description = "When it was recorded")
        private OffsetDateTime recordedAt;
        private Long componentId;
        private String itemCode;
        private String componentName;
        @Schema(description = "Category › Type › Value")
        private String path;
        private Long projectId;
        private String projectName;
        private int quantity;
        @Schema(description = "USED, BROKEN or OTHER")
        private String reason;
        private String reasonLabel;
        private String note;
        private String createdBy;
        private String createdByName;
        private BigDecimal unitPrice;
        private BigDecimal value;
        @Schema(description = "Units of this component still in the inventory now")
        private int inStockNow;
    }
}
