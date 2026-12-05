package com.company.inventory.dto.response;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import lombok.Data;

@Data
public class StoragePickResponse {
    private Long id;
    /** e.g. PK-000042 */
    private String pickNumber;
    private String reference;
    private String note;
    private String pickedBy;
    private int lineCount;
    private int totalQuantity;
    private LocalDateTime createdAt;
    /** True when this answer is a repeat of an earlier confirm with the same request id. */
    private boolean replayed;
    private List<Line> lines = new ArrayList<>();

    @Data
    public static class Line {
        private int lineNo;
        private Long componentId;
        private String componentName;
        private String itemCode;
        private String location;
        private int quantity;
        private int stockBefore;
        private int stockAfter;
        private Long transactionId;
    }
}
