package com.company.inventory.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Stock counts (F16). */
public final class StockCountDtos {

    private StockCountDtos() {
    }

    /**
     * What to count. {@code abcClass} (A/B/C) limits to that ABC class — the classic cycle count:
     * A parts often, C parts rarely. {@code onlyInStock} skips parts the system says are empty.
     */
    public record CreateRequest(@NotBlank @Size(max = 150) String name, Long warehouseId, Long categoryId,
                                String abcClass, Boolean onlyInStock, Boolean blind, @Size(max = 1000) String notes,
                                List<Long> componentIds) {
    }

    public record Totals(int lines, int counted, int matched, int over, int short_, int netUnits,
                         BigDecimal netValue, BigDecimal absValue, double accuracy, double progress) {
    }

    public record Summary(Long id, String countNumber, String name, String status, Long warehouseId,
                          String warehouseName, String scope, boolean blind, String createdBy, LocalDateTime createdAt,
                          String postedBy, LocalDateTime postedAt, Totals totals) {
    }

    /** {@code expected} is null while a blind count is open. */
    public record Line(Long id, Long componentId, String componentName, String itemCode, String barcode,
                       String category, String unit, String rack, Integer expected, Integer counted, Integer variance,
                       BigDecimal unitPrice, BigDecimal varianceValue, String countedBy, LocalDateTime countedAt,
                       String note) {
    }

    public record Detail(Summary summary, String notes, List<Line> lines) {
    }

    public record CountList(List<Summary> items, long open, long postedThisMonth, double averageAccuracy,
                            BigDecimal adjustedValue) {
    }

    /** {@code counted} null clears the entry. */
    public record LineUpdate(@NotNull Long componentId, @Min(0) Integer counted, @Size(max = 300) String note) {
    }

    public record UpdateLines(@NotEmpty @Valid List<LineUpdate> lines) {
    }

    /** ADD adds {@code quantity} (default 1) to what was counted; SET replaces it. */
    public record ScanRequest(@NotBlank String code, Integer quantity, String mode) {
    }

    public record ScanResponse(Line line, boolean added, String message) {
    }

    public record PostResult(Summary summary, int adjusted, int netUnits, BigDecimal netValue) {
    }
}
