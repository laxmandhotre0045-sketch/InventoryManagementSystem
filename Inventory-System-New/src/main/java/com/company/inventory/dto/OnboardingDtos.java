package com.company.inventory.dto;

import java.util.List;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

/** Setup wizard (F2). */
public final class OnboardingDtos {

    private OnboardingDtos() {
    }

    public record SampleItem(String name, String category, String unit, int quantity, int reorderPoint, String unitPrice) {
    }

    public record Industry(String key, String label, String icon, List<String> categories, List<String> units,
                           List<SampleItem> samples, List<String> modulesOff) {
    }

    public record CompleteRequest(
            @Size(max = 160) String companyName,
            @Size(max = 40) String industry,
            @Size(max = 50) String phone,
            @Size(max = 500) String address,
            @Size(max = 50) String taxNumber,
            @Size(max = 10) String currency,
            @Size(max = 5) String currencySymbol,
            @Size(max = 60) String timezone,
            @Size(max = 20) String dateFormat,
            @Min(0) @Max(100000) Integer lowStockThreshold,
            @Size(max = 10) List<String> locations,
            @Size(max = 60) List<String> categories,
            Boolean sampleData) {
    }

    public record Result(String industry, int locationsAdded, int categoriesAdded, int sampleItems) {
    }
}
