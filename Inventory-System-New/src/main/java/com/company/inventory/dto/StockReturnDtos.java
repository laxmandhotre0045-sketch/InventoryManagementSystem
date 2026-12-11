package com.company.inventory.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Returns to supplier and scrap write-offs (F25). */
public final class StockReturnDtos {

    private StockReturnDtos() {
    }

    public record LineRequest(@NotNull Long componentId, @NotNull @Min(1) Integer quantity, @Size(max = 300) String note) {
    }

    /** kind = SUPPLIER or SCRAP; reason is one of {@code StockReturnService.REASONS}. */
    public record CreateRequest(
            @NotBlank String kind,
            @NotBlank String reason,
            Long warehouseId,
            Long supplierId,
            @Size(max = 150) String supplierName,
            @Size(max = 120) String reference,
            @Size(max = 1000) String notes,
            @NotEmpty @Valid List<LineRequest> lines) {
    }

    /** outcome = CREDITED, REPLACED or REJECTED. */
    public record SettleRequest(@NotBlank String outcome, @DecimalMin("0") BigDecimal creditAmount, @Size(max = 500) String note) {
    }

    public record Line(Long id, Long componentId, String componentName, String itemCode, String category, String unit,
                       int quantity, BigDecimal unitPrice, BigDecimal value, String note) {
    }

    public record Summary(Long id, String number, String kind, String status, String reason, String reasonLabel,
                          Long warehouseId, String warehouseName, Long supplierId, String supplierName, String reference,
                          int lineCount, int units, BigDecimal value, BigDecimal creditAmount, String createdBy,
                          LocalDateTime createdAt, String settledBy, LocalDateTime settledAt, String preview) {
    }

    public record Detail(Summary summary, String notes, String settleNote, List<Line> lines) {
    }

    public record ReasonSlice(String reason, String label, int units, BigDecimal value) {
    }

    public record MonthPoint(String month, BigDecimal scrap, BigDecimal returned, BigDecimal credited) {
    }

    public record SupplierSlice(String supplierName, int open, int units, BigDecimal value, BigDecimal credited) {
    }

    public record Option(String value, String label) {
    }

    public record Overview(List<Summary> items, BigDecimal scrapThisMonth, BigDecimal scrapTotal, long openReturns,
                           BigDecimal openReturnValue, BigDecimal creditedTotal, double recoveryRate,
                           List<ReasonSlice> reasons, List<MonthPoint> months, List<SupplierSlice> suppliers,
                           List<Option> reasonOptions) {
    }

    /** Where a part was last bought, to pre-fill a return. */
    public record SupplierHint(Long componentId, Long supplierId, String supplierName, String invoiceNumber,
                               BigDecimal unitPrice, int available) {
    }
}
