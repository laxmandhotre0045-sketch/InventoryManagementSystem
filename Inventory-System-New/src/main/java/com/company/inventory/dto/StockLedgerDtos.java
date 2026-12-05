package com.company.inventory.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

/** Stock ledger (F9) requests and responses. */
public final class StockLedgerDtos {

    private StockLedgerDtos() {
    }

    /** One stock movement with the item's balance right after it. */
    public record Movement(Long id, LocalDateTime at, Long componentId, String componentName, String itemCode,
                           String unit, String direction, int quantity, int balanceAfter, String reason,
                           String reasonLabel, boolean adjustment, String remarks, String by,
                           String referenceType, Long referenceId, BigDecimal unitCost, BigDecimal value,
                           Long warehouseId, String warehouseName) {
    }

    public record MovementPage(List<Movement> items, long total, int page, int size) {
    }

    /** Opening, in, out and closing for one item over a period. */
    public record ItemSummary(Long componentId, String componentName, String itemCode, String unit,
                              int opening, int in, int out, int adjustments, int closing,
                              BigDecimal unitPrice, BigDecimal closingValue) {
    }

    public record Summary(LocalDateTime from, LocalDateTime to, List<ItemSummary> items, int totalIn, int totalOut,
                          int totalAdjustments, BigDecimal closingValue) {
    }

    public record ReasonOption(String code, String label, boolean adjustment) {
    }

    /**
     * Stock adjustment. {@code mode} SET = "I counted N", DELTA = "+N / -N".
     * Reason must be one of the ADJUST_* reasons.
     */
    public record AdjustRequest(@NotNull Long componentId,
                                @NotBlank String mode,
                                @NotNull Integer quantity,
                                @NotBlank String reason,
                                @Size(max = 500) String note,
                                Long warehouseId) {
    }

    public record AdjustResult(Long componentId, int before, int after, int change, Movement movement) {
    }

    /** Quantity for a SET adjustment can't be negative; DELTA may be. */
    public record CountLine(@NotNull Long componentId, @NotNull @PositiveOrZero Integer counted) {
    }
}
