package com.company.inventory.dto;

import java.math.BigDecimal;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Multi-location (F11) requests and responses. */
public final class WarehouseDtos {

    private WarehouseDtos() {
    }

    /** A location with what it holds right now. */
    public record Location(Long id, String name, String code, String address, boolean isDefault, boolean active,
                           int items, long units, BigDecimal value, boolean hasHistory) {
    }

    public record LocationRequest(@NotBlank @Size(max = 100) String name,
                                  @NotBlank @Size(max = 20) String code,
                                  @Size(max = 255) String address,
                                  Boolean active) {
    }

    /** One part's stock at one location. */
    public record LocationStock(Long componentId, String componentName, String itemCode, String unit,
                                int quantity, int total, BigDecimal unitPrice, BigDecimal value,
                                String rackNo, String binLocation) {
    }

    /** Where one part is kept: quantity per location. */
    public record PartLocation(Long warehouseId, String name, String code, boolean isDefault, boolean active,
                               int quantity) {
    }

    public record TransferLine(@NotNull Long componentId, @NotNull @Min(1) Integer quantity) {
    }

    public record TransferRequest(@NotNull Long fromWarehouseId,
                                  @NotNull Long toWarehouseId,
                                  @NotEmpty @Valid List<TransferLine> lines,
                                  @Size(max = 500) String note) {
    }

    public record TransferResult(String from, String to, int lines, int units) {
    }
}
