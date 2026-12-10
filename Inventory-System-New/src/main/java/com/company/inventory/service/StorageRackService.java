package com.company.inventory.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.request.StorageRackRequest;
import com.company.inventory.dto.response.RackLayoutResponse;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.ComponentStatus;
import com.company.inventory.entity.StorageRack;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.StorageRackRepository;

/**
 * Racks for the 3D storage view, and the layout that places every component in a bin.
 *
 * <p>Linking is by rack label, not by foreign key: a component's free-text Rack No is
 * matched to a rack's code after normalising both ("Rack A-12", "a12" and "A 12" are the
 * same rack). Nothing about how components are entered today has to change.</p>
 */
@Service
@Transactional
public class StorageRackService {

    /** Size given to a rack that components mention but nobody has registered yet. */
    private static final int DEFAULT_SHELVES = 4;
    private static final int DEFAULT_BINS = 6;

    private final StorageRackRepository rackRepository;
    private final ComponentRepository componentRepository;

    public StorageRackService(StorageRackRepository rackRepository, ComponentRepository componentRepository) {
        this.rackRepository = rackRepository;
        this.componentRepository = componentRepository;
    }

    // ---- CRUD ----------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<StorageRack> getAll() {
        return rackRepository.findAllByOrderBySortOrderAscCodeAsc();
    }

    public StorageRack create(StorageRackRequest request) {
        String code = clean(request.getCode());
        if (rackRepository.existsByCodeIgnoreCase(code)) {
            throw new IllegalArgumentException("A rack with code '" + code + "' already exists");
        }
        StorageRack rack = new StorageRack();
        apply(rack, request);
        return rackRepository.save(rack);
    }

    public StorageRack update(Long id, StorageRackRequest request) {
        StorageRack rack = rackRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Rack not found with id: " + id));
        String code = clean(request.getCode());
        if (rackRepository.existsByCodeIgnoreCaseAndIdNot(code, id)) {
            throw new IllegalArgumentException("A rack with code '" + code + "' already exists");
        }
        apply(rack, request);
        return rackRepository.save(rack);
    }

    /** Removes the rack's geometry only. Its components keep their Rack No. */
    public void delete(Long id) {
        if (!rackRepository.existsById(id)) {
            throw new ResourceNotFoundException("Rack not found with id: " + id);
        }
        rackRepository.deleteById(id);
    }

    private void apply(StorageRack rack, StorageRackRequest r) {
        rack.setCode(clean(r.getCode()));
        rack.setName(blankToNull(r.getName()));
        rack.setShelves(r.getShelves());
        rack.setBinsPerShelf(r.getBinsPerShelf());
        rack.setPosX(r.getPosX());
        rack.setPosZ(r.getPosZ());
        rack.setRotationDeg(r.getRotationDeg());
        rack.setSortOrder(r.getSortOrder());
        rack.setNotes(blankToNull(r.getNotes()));
        String style = blankToNull(r.getStyle());
        rack.setStyle(style == null ? "CABINET" : style.toUpperCase());
        rack.setFrameColor(blankToNull(r.getFrameColor()));
        rack.setStackOn(blankToNull(clean(r.getStackOn())));
        if (rack.getStackOn() != null && key(rack.getStackOn()).equals(key(rack.getCode()))) {
            throw new IllegalArgumentException("A rack cannot stand on itself");
        }

        // A row layout, when given, is the source of truth for the rack's size.
        int[] rows = parseRows(r.getRowLayout());
        if (rows.length > 0) {
            rack.setRowLayout(normaliseRows(r.getRowLayout()));
            rack.setShelves(rows.length);
            int widest = 0;
            for (int n : rows) widest = Math.max(widest, n);
            rack.setBinsPerShelf(widest);
        } else {
            rack.setRowLayout(null);
        }
    }

    /**
     * Drawer counts per row from a row layout, TOP row first. "6,6,3x1.4" → [6, 6, 3].
     * Returns an empty array for a blank or unreadable layout.
     */
    static int[] parseRows(String layout) {
        if (layout == null || layout.isBlank()) return new int[0];
        String[] parts = layout.split(",");
        int[] out = new int[parts.length];
        for (int i = 0; i < parts.length; i++) {
            String p = parts[i].trim().toLowerCase();
            int x = p.indexOf('x');
            try {
                out[i] = Integer.parseInt((x >= 0 ? p.substring(0, x) : p).trim());
            } catch (NumberFormatException e) {
                return new int[0];
            }
            if (out[i] < 1 || out[i] > 100) {
                throw new IllegalArgumentException("Each row needs 1 to 100 drawers");
            }
        }
        if (out.length > 50) throw new IllegalArgumentException("At most 50 rows");
        return out;
    }

    private static String normaliseRows(String layout) {
        return layout.replaceAll("\\s+", "").replace('X', 'x');
    }

    /** Does a shelf/bin exist on this rack? Shelf 1 is the BOTTOM row. */
    private static boolean fits(RackLayoutResponse.Rack rack, Integer shelf, Integer bin) {
        if (shelf == null || bin == null || shelf < 1 || bin < 1) return false;
        int[] rows = parseRows(rack.getRowLayout());
        if (rows.length > 0) {
            if (shelf > rows.length) return false;
            return bin <= rows[rows.length - shelf];
        }
        return shelf <= rack.getShelves() && bin <= rack.getBinsPerShelf();
    }

    // ---- filing a part in a drawer (Storage 3D) ----------------------------------------------

    /**
     * Files a component in one drawer: sets its Rack No to the unit's code and its shelf/bin.
     * The drawer must exist on that unit (registered row layout, or the size a not-yet-
     * registered unit is shown with). Nothing else about the component changes; the audit
     * trail records the move.
     */
    public ComponentItem placeComponent(Long componentId, String rackCode, Integer shelf, Integer bin) {
        String k = key(rackCode);
        if (k.isEmpty()) throw new IllegalArgumentException("Choose the unit");
        RackLayoutResponse.Rack rack = getLayout().getRacks().stream()
                .filter(r -> key(r.getCode()).equals(k)).findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Unit " + rackCode + " not found"));
        if (!fits(rack, shelf, bin)) {
            throw new IllegalArgumentException("Unit " + rack.getCode() + " has no shelf " + shelf + " / bin " + bin);
        }
        ComponentItem c = componentRepository.findById(componentId)
                .orElseThrow(() -> new ResourceNotFoundException("Component not found with id: " + componentId));
        if (c.getStatus() == ComponentStatus.ARCHIVED) {
            throw new IllegalArgumentException(c.getComponentName() + " is deleted (archived): restore it first");
        }
        c.setRackNo(rack.getCode());
        c.setShelfNo(shelf);
        c.setBinNo(bin);
        return componentRepository.save(c);
    }

    // ---- layout --------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public RackLayoutResponse getLayout() {
        RackLayoutResponse out = new RackLayoutResponse();
        Map<String, RackLayoutResponse.Rack> byKey = new LinkedHashMap<>();

        for (StorageRack r : rackRepository.findAllByOrderBySortOrderAscCodeAsc()) {
            RackLayoutResponse.Rack dto = new RackLayoutResponse.Rack();
            dto.setId(r.getId());
            dto.setCode(r.getCode());
            dto.setName(r.getName());
            dto.setShelves(r.getShelves());
            dto.setBinsPerShelf(r.getBinsPerShelf());
            dto.setPosX(r.getPosX());
            dto.setPosZ(r.getPosZ());
            dto.setRotationDeg(r.getRotationDeg());
            dto.setStyle(r.getStyle() == null ? "CABINET" : r.getStyle());
            dto.setFrameColor(r.getFrameColor());
            dto.setRowLayout(r.getRowLayout());
            dto.setStackOn(r.getStackOn());
            dto.setNotes(r.getNotes());
            dto.setRegistered(true);
            byKey.put(key(r.getCode()), dto);
        }

        // rack key -> (shelf-bin -> slot), sorted so the JSON is stable.
        Map<String, Map<String, RackLayoutResponse.Slot>> slots = new LinkedHashMap<>();
        Map<String, RackLayoutResponse.Rack> unregistered = new TreeMap<>();
        int noRack = 0;

        for (ComponentItem c : componentRepository.findByStatusNot(ComponentStatus.ARCHIVED)) {
            String k = key(c.getRackNo());
            if (k.isEmpty()) { noRack++; continue; }

            RackLayoutResponse.Rack rack = byKey.get(k);
            if (rack == null) {
                rack = unregistered.computeIfAbsent(k, x -> {
                    RackLayoutResponse.Rack v = new RackLayoutResponse.Rack();
                    v.setCode(clean(c.getRackNo()));
                    v.setShelves(DEFAULT_SHELVES);
                    v.setBinsPerShelf(DEFAULT_BINS);
                    v.setRegistered(false);
                    return v;
                });
                // An unregistered rack grows to fit whatever shelf/bin people recorded.
                if (c.getShelfNo() != null && c.getShelfNo() > rack.getShelves()) rack.setShelves(c.getShelfNo());
                if (c.getBinNo() != null && c.getBinNo() > rack.getBinsPerShelf()) rack.setBinsPerShelf(c.getBinNo());
            }

            Integer shelf = c.getShelfNo();
            Integer bin = c.getBinNo();
            if (!fits(rack, shelf, bin)) {
                rack.getUnplaced().add(item(c));
                continue;
            }
            RackLayoutResponse.Slot slot = slots
                    .computeIfAbsent(k, x -> new TreeMap<>())
                    .computeIfAbsent(String.format("%03d-%03d", shelf, bin), x -> {
                        RackLayoutResponse.Slot s = new RackLayoutResponse.Slot();
                        s.setShelf(shelf);
                        s.setBin(bin);
                        return s;
                    });
            slot.getComponents().add(item(c));
        }

        List<RackLayoutResponse.Rack> all = new ArrayList<>(byKey.values());
        all.addAll(unregistered.values());
        for (RackLayoutResponse.Rack r : all) {
            Map<String, RackLayoutResponse.Slot> s = slots.get(key(r.getCode()));
            if (s != null) r.setSlots(new ArrayList<>(s.values()));
            r.getUnplaced().sort(Comparator.comparing(RackLayoutResponse.Item::getComponentName,
                    Comparator.nullsLast(String::compareToIgnoreCase)));
        }
        out.setRacks(all);
        out.setComponentsWithoutRack(noRack);
        return out;
    }

    private static RackLayoutResponse.Item item(ComponentItem c) {
        RackLayoutResponse.Item i = new RackLayoutResponse.Item();
        i.setId(c.getId());
        i.setItemCode(c.getItemCode());
        i.setComponentName(c.getComponentName());
        i.setCategory(c.getCategory() != null ? c.getCategory().getName() : null);
        i.setType(c.getType());
        i.setValue(c.getValue());
        i.setQuantity(c.getQuantity());
        i.setMinimumQuantity(c.getMinimumQuantity());
        i.setUnit(c.getUnit());
        i.setUnitPrice(c.getUnitPrice());
        return i;
    }

    /**
     * Matching key for a rack label: upper-case, a leading word "RACK" dropped, and only
     * letters and digits kept. "Rack A-12", "a12" and "A 12" all become "A12".
     */
    static String key(String label) {
        if (label == null) return "";
        String s = label.trim().toUpperCase();
        if (s.startsWith("RACK")) s = s.substring(4);
        return s.replaceAll("[^A-Z0-9]", "");
    }

    private static String clean(String s) {
        return s == null ? null : s.trim().replaceAll("\\s+", " ");
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
