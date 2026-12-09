package com.company.inventory.dto;

import java.math.BigDecimal;
import java.util.List;

import com.company.inventory.dto.WarehouseDtos.PartLocation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Barcode / QR scanning (F17). */
public final class ScanDtos {

    private ScanDtos() {
    }

    public record ScanPart(Long id, String componentName, String itemCode, String barcode, String category,
                           int quantity, Integer minimumQuantity, String unit, BigDecimal unitPrice,
                           String rackNo, Integer shelfNo, Integer binNo, String status) {
    }

    /**
     * What a scan points at. {@code matchedBy} is BARCODE, ITEM_CODE or LINK when a part was
     * found, NONE otherwise (then {@code suggestions} may hold near matches).
     */
    public record ScanResult(String code, String matchedBy, ScanPart part, List<PartLocation> locations,
                             List<ScanPart> suggestions) {
    }

    public record AssignRequest(@NotNull Long componentId, @NotBlank @Size(max = 64) String barcode) {
    }
}
