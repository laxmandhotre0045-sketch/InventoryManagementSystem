package com.company.inventory.mapper;

import org.springframework.stereotype.Component;

import com.company.inventory.dto.request.ComponentRequest;
import com.company.inventory.dto.response.ComponentResponse;
import com.company.inventory.entity.ComponentCategory;
import com.company.inventory.entity.ComponentItem;

@Component
public class ComponentMapper {

    /**
     * The category arrives already resolved rather than as an id, so the mapper stays a
     * pure translation step and the "does this category exist?" decision lives in the
     * service with the rest of the validation.
     */
    public ComponentItem toEntity(ComponentRequest request, ComponentCategory category) {
        if (request == null) {
            return null;
        }

        return ComponentItem.builder()
                .componentName(request.getComponentName())
                .category(category)
                .quantity(request.getQuantity())
                .minimumQuantity(request.getMinimumQuantity())
                .unitPrice(request.getUnitPrice())
                .unit(request.getUnit())
                .purchaseUnit(packUnit(request))
                .purchaseFactor(packFactor(request))
                .tracking(request.getTracking() == null ? "NONE" : request.getTracking().toUpperCase())
                .trackExpiry(Boolean.TRUE.equals(request.getTrackExpiry()))
                .location(request.getLocation())
                .rackNo(request.getRackNo())
                .barcode(trimToNull(request.getBarcode()))
                .shelfNo(request.getShelfNo())
                .binNo(request.getBinNo())
                .type(trimToNull(request.getType()))
                .value(trimToNull(request.getValue()))
                .description(request.getDescription())
                // Null is fine: @PrePersist defaults a new component to ACTIVE.
                .status(request.getStatus())
                .build();
    }

    public ComponentResponse toResponse(ComponentItem item) {
        if (item == null) {
            return null;
        }
        ComponentResponse response = new ComponentResponse();
        response.setId(item.getId());
        response.setItemCode(item.getItemCode());
        response.setComponentName(item.getComponentName());
        // Flattened to a name and an id: the name keeps every existing consumer of this
        // payload working unchanged, the id lets a client send the value straight back.
        if (item.getCategory() != null) {
            response.setCategory(item.getCategory().getName());
            response.setCategoryId(item.getCategory().getId());
        }
        response.setQuantity(item.getQuantity());
        response.setMinimumQuantity(item.getMinimumQuantity());
        response.setUnitPrice(item.getUnitPrice());
        // Derived here rather than stored, so it can never disagree with quantity x price.
        if (item.getUnitPrice() != null && item.getQuantity() != null) {
            response.setStockValue(item.getUnitPrice()
                    .multiply(java.math.BigDecimal.valueOf(item.getQuantity())));
        }
        response.setUnit(item.getUnit());
        response.setPurchaseUnit(item.getPurchaseUnit());
        response.setPurchaseFactor(item.getPurchaseFactor());
        response.setTracking(item.getTracking() == null ? "NONE" : item.getTracking());
        response.setTrackExpiry(Boolean.TRUE.equals(item.getTrackExpiry()));
        response.setLocation(item.getLocation());
        response.setRackNo(item.getRackNo());
        response.setBarcode(item.getBarcode());
        response.setShelfNo(item.getShelfNo());
        response.setBinNo(item.getBinNo());
        response.setType(item.getType());
        response.setValue(item.getValue());
        response.setStatus(item.getStatus() != null ? item.getStatus().name() : null);
        response.setDescription(item.getDescription());
        response.setCreatedAt(item.getCreatedAt());
        response.setUpdatedAt(item.getUpdatedAt());
        return response;
    }

    /** Blank and whitespace-only strings collapse to null so they are stored uniformly. */
    private static String trimToNull(String s) {
        if (s == null) {
            return null;
        }
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }

    public void updateEntity(ComponentRequest request, ComponentItem item, ComponentCategory category) {
        if (request == null || item == null) {
            return;
        }

        item.setComponentName(request.getComponentName());
        item.setCategory(category);
        item.setQuantity(request.getQuantity());
        item.setMinimumQuantity(request.getMinimumQuantity());
        // Only overwrite when supplied, so a client that omits the field cannot
        // silently wipe an existing price (and with it, that component's valuation).
        if (request.getUnitPrice() != null) {
            item.setUnitPrice(request.getUnitPrice());
        }
        item.setUnit(request.getUnit());
        // Packs (F12): only when sent, so older screens keep them; blank / 1 clears.
        if (request.getPurchaseUnit() != null || request.getPurchaseFactor() != null) {
            item.setPurchaseUnit(packUnit(request));
            item.setPurchaseFactor(packFactor(request));
        }
        // Tracking (F13): only when sent.
        if (request.getTracking() != null) item.setTracking(request.getTracking().toUpperCase());
        if (request.getTrackExpiry() != null) item.setTrackExpiry(request.getTrackExpiry());
        item.setLocation(request.getLocation());
        item.setRackNo(request.getRackNo());
        // Only when sent: screens that predate the field must not wipe it. "" clears it.
        if (request.getBarcode() != null) {
            item.setBarcode(trimToNull(request.getBarcode()));
        }
        item.setShelfNo(request.getShelfNo());
        item.setBinNo(request.getBinNo());
        // Overwritten only when the client sends a non-blank value, so an API caller that
        // omits the field cannot wipe an existing type/value. The UI always sends both
        // (they are required there), so edits through the app keep them in step.
        if (trimToNull(request.getType()) != null) {
            item.setType(request.getType().trim());
        }
        if (trimToNull(request.getValue()) != null) {
            item.setValue(request.getValue().trim());
        }
        item.setDescription(request.getDescription());
        // Only overwrite when the client actually sends a status, so existing
        // callers that omit it (and the archive/restore flow) keep working.
        if (request.getStatus() != null) {
            item.setStatus(request.getStatus());
        }
    }

    /** A pack needs both a name and a size above 1; otherwise the item is bought one by one. */
    private static String packUnit(ComponentRequest r) {
        String u = r.getPurchaseUnit() == null ? null : r.getPurchaseUnit().trim();
        return u == null || u.isEmpty() || r.getPurchaseFactor() == null || r.getPurchaseFactor() <= 1 ? null : u;
    }

    private static Integer packFactor(ComponentRequest r) {
        return packUnit(r) == null ? null : r.getPurchaseFactor();
    }
}
