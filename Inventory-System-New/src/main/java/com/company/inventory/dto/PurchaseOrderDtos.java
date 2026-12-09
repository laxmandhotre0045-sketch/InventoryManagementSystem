package com.company.inventory.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Purchase orders (F21). */
public final class PurchaseOrderDtos {

    private PurchaseOrderDtos() {
    }

    public record LineInput(@NotNull Long componentId,
                            @NotNull @Min(1) Integer quantity,
                            @DecimalMin("0") BigDecimal unitPrice,
                            @DecimalMin("0") @DecimalMax("100") BigDecimal taxPercent) {
    }

    public record PoInput(Long supplierId,
                          @Size(max = 150) String supplierName,
                          LocalDate expectedDate,
                          Long warehouseId,
                          @Size(max = 1000) String notes,
                          @NotEmpty @Valid List<LineInput> lines) {
    }

    public record Line(Long id, Long componentId, String componentName, String itemCode, String unit,
                       int quantity, int receivedQty, int remaining, BigDecimal unitPrice, BigDecimal taxPercent,
                       BigDecimal lineTotal, int onHand) {
    }

    public record Summary(Long id, String poNumber, Long supplierId, String supplierName, String status,
                          LocalDate orderDate, LocalDate expectedDate, BigDecimal total, int lineCount,
                          int units, int receivedUnits, boolean overdue, LocalDateTime createdAt) {
    }

    public record Receipt(LocalDateTime at, Long componentId, String componentName, int quantity,
                          String warehouseName, String by) {
    }

    public record Detail(Summary summary, String notes, BigDecimal subtotal, BigDecimal taxAmount,
                         Long warehouseId, String warehouseName, String createdBy, String approvedBy,
                         LocalDateTime approvedAt, LocalDateTime sentAt, LocalDateTime receivedAt,
                         LocalDateTime closedAt, List<Line> lines, List<Receipt> receipts,
                         String supplierEmail, String supplierPhone, String supplierAddress, String supplierTaxNumber,
                         String supplierContact) {
    }

    public record Stats(Map<String, Long> byStatus, BigDecimal openValue, long overdue, long dueThisWeek,
                        long awaitingApproval) {
    }

    public record PoList(List<Summary> items, Stats stats) {
    }

    public record ReceiveLine(@NotNull Long lineId, @NotNull @Min(0) Integer quantity) {
    }

    public record ReceiveRequest(Long warehouseId, @NotEmpty @Valid List<ReceiveLine> lines, @Size(max = 500) String note) {
    }
}
