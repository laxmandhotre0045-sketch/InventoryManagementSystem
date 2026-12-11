package com.company.inventory.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** Everything the item page (U4) shows beyond the component record itself. */
public final class ItemInsightsDtos {

    private ItemInsightsDtos() {
    }

    public record DayPoint(LocalDate date, int in, int out, int balance) {
    }

    public record ReasonSlice(String reason, String label, int units) {
    }

    public record PurchaseRow(Long purchaseId, LocalDate date, String invoiceNumber, String supplierName, int quantity,
                              BigDecimal unitPrice) {
    }

    public record OpenOrder(Long id, String poNumber, String supplierName, String status, int ordered, int received,
                            LocalDate expectedDate) {
    }

    public record Insights(Long componentId, int onHand, BigDecimal stockValue, int used90, double usedPerDay,
                           Integer daysOfCover, LocalDate runsOutOn, LocalDate lastIn, LocalDate lastOut,
                           LocalDateTime lastCounted, BigDecimal lastPrice, BigDecimal averagePrice,
                           Double priceChangePct, int onOrder, String preferredSupplier, int faults,
                           int returnedUnits, int scrappedUnits, List<DayPoint> daily, List<ReasonSlice> usage,
                           List<PurchaseRow> purchases, List<OpenOrder> openOrders,
                           Integer maxQuantity, Integer reorderQty, Integer leadTimeDays) {
    }
}
