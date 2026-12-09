package com.company.inventory.service;

import java.net.URI;
import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.ScanDtos.ScanPart;
import com.company.inventory.dto.ScanDtos.ScanResult;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.tenant.TenantContext;

/**
 * Turns whatever a scanner read into a part (F17). Accepts, in this order: a label link
 * ({@code ...?component=ID}), the maker's barcode (also EAN-13 / UPC-A with or without the
 * leading zero), or the item code. Nothing found = a few near matches by name / code.
 */
@Service
@Transactional(readOnly = true)
public class ScanService {

    private final ComponentRepository components;
    private final WarehouseService warehouses;
    private final JdbcTemplate jdbc;

    public ScanService(ComponentRepository components, WarehouseService warehouses, JdbcTemplate jdbc) {
        this.components = components;
        this.warehouses = warehouses;
        this.jdbc = jdbc;
    }

    public ScanResult lookup(String raw) {
        String code = raw == null ? "" : raw.trim();
        if (code.isEmpty()) throw new IllegalArgumentException("Nothing was scanned");

        Optional<ComponentItem> hit = fromLink(code);
        String how = "LINK";
        if (hit.isEmpty()) {
            hit = byBarcode(code);
            how = "BARCODE";
        }
        if (hit.isEmpty()) {
            hit = components.findFirstByItemCodeIgnoreCase(code);
            how = "ITEM_CODE";
        }
        if (hit.isPresent()) {
            ComponentItem c = hit.get();
            return new ScanResult(code, how, part(c), warehouses.partLocations(c.getId()), List.of());
        }
        return new ScanResult(code, "NONE", null, List.of(), suggestions(code));
    }

    /** Puts a scanned barcode on a part, so the next scan finds it straight away. */
    @Transactional
    public ScanResult assign(Long componentId, String barcode) {
        String code = barcode.trim();
        ComponentItem c = components.findById(componentId)
                .orElseThrow(() -> new ResourceNotFoundException("Component not found with id: " + componentId));
        byBarcode(code).filter(other -> !other.getId().equals(componentId)).ifPresent(other -> {
            throw new IllegalArgumentException("Barcode " + code + " is already on " + other.getComponentName()
                    + " (" + other.getItemCode() + ")");
        });
        c.setBarcode(code);
        components.save(c);
        return new ScanResult(code, "BARCODE", part(c), warehouses.partLocations(c.getId()), List.of());
    }

    // ---- helpers ------------------------------------------------------------------------------

    private Optional<ComponentItem> fromLink(String code) {
        if (!code.contains("://")) return Optional.empty();
        try {
            String query = URI.create(code).getRawQuery();
            if (query == null) return Optional.empty();
            for (String pair : query.split("&")) {
                String[] kv = pair.split("=", 2);
                if (kv.length == 2 && kv[0].equals("component") && kv[1].matches("\\d{1,18}")) {
                    return components.findById(Long.parseLong(kv[1]));
                }
            }
        } catch (IllegalArgumentException | ResourceNotFoundException e) {
            // Not a link of ours, or another company's part: treat as unknown text.
        }
        return Optional.empty();
    }

    /** Exact barcode; EAN-13 "0xxxxxxxxxxxx" and UPC-A "xxxxxxxxxxxx" are the same product. */
    Optional<ComponentItem> byBarcode(String code) {
        Optional<ComponentItem> hit = components.findFirstByBarcode(code);
        if (hit.isPresent()) return hit;
        for (String alt : barcodeVariants(code)) {
            hit = components.findFirstByBarcode(alt);
            if (hit.isPresent()) return hit;
        }
        return Optional.empty();
    }

    static List<String> barcodeVariants(String code) {
        if (code.matches("0\\d{12}")) return List.of(code.substring(1));
        if (code.matches("\\d{12}")) return List.of("0" + code);
        return List.of();
    }

    private List<ScanPart> suggestions(String code) {
        String like = "%" + code.replace("%", "\\%").replace("_", "\\_") + "%";
        List<Long> ids = jdbc.queryForList("SELECT id FROM components WHERE company_id = ? AND status <> 'ARCHIVED' "
                        + "AND (component_name LIKE ? OR item_code LIKE ? OR barcode LIKE ? OR component_value LIKE ?) "
                        + "ORDER BY component_name LIMIT 5",
                Long.class, TenantContext.current(), like, like, like, like);
        return components.findAllById(ids).stream().map(ScanService::part).toList();
    }

    static ScanPart part(ComponentItem c) {
        return new ScanPart(c.getId(), c.getComponentName(), c.getItemCode(), c.getBarcode(),
                c.getCategory() == null ? null : c.getCategory().getName(),
                c.getQuantity() == null ? 0 : c.getQuantity(), c.getMinimumQuantity(), c.getUnit(), c.getUnitPrice(),
                c.getRackNo(), c.getShelfNo(), c.getBinNo(), c.getStatus() == null ? null : c.getStatus().name());
    }
}
