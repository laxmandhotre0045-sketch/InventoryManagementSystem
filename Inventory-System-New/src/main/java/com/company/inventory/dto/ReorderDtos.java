package com.company.inventory.dto;

import java.math.BigDecimal;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

/** Reorder planning (F15) and the run-out forecast (F29). */
public final class ReorderDtos {

    private ReorderDtos() {
    }

    /**
     * One part's position. {@code risk} is OUT, CRITICAL, LOW or OK. {@code daysLeft} is null when
     * the part hasn't been used in the last 90 days.
     */
    public record Suggestion(Long componentId, String componentName, String itemCode, String category, String unit,
                             int onHand, int reorderPoint, Integer maxQuantity, Integer reorderQty, Integer leadTimeDays,
                             int onOrder, int inDraft, int used90, double dailyUse, Double daysLeft, String risk,
                             boolean needsOrder, int suggestedQty, Long supplierId, String supplierName,
                             BigDecimal unitPrice, BigDecimal value, String purchaseUnit, Integer purchaseFactor) {
    }

    public record Overview(List<Suggestion> items, long out, long critical, long low, long ok, long needsOrder,
                           BigDecimal suggestedValue) {
    }

    public record RuleRequest(@Min(0) Integer minimumQuantity, @Min(0) Integer maxQuantity, @Min(1) Integer reorderQty,
                              Long preferredSupplierId, @Min(0) Integer leadTimeDays) {
    }

    public record OrderLine(@NotNull Long componentId, @NotNull @Min(1) Integer quantity, Long supplierId,
                            BigDecimal unitPrice) {
    }

    public record CreateOrders(@NotEmpty @Valid List<OrderLine> lines) {
    }
}
