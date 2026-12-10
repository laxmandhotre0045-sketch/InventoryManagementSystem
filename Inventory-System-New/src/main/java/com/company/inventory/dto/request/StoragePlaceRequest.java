package com.company.inventory.dto.request;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

/** File a component in one drawer of a storage unit. Shelf 1 is the bottom row, bin 1 the leftmost drawer. */
@Data
public class StoragePlaceRequest {

    @NotNull(message = "Choose the component")
    private Long componentId;

    @NotBlank(message = "Choose the unit")
    private String rackCode;

    @NotNull(message = "Choose the shelf")
    @Min(value = 1, message = "Shelf starts at 1")
    @Max(value = 50, message = "At most 50 shelves")
    private Integer shelf;

    @NotNull(message = "Choose the bin")
    @Min(value = 1, message = "Bin starts at 1")
    @Max(value = 100, message = "At most 100 bins")
    private Integer bin;
}
