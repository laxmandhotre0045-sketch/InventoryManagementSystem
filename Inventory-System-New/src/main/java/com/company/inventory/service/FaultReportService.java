package com.company.inventory.service;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.request.FaultCloseRequest;
import com.company.inventory.dto.request.FaultReportRequest;
import com.company.inventory.dto.response.FaultReportResponse;
import com.company.inventory.dto.response.FaultSummaryResponse;
import com.company.inventory.dto.response.PagedResponse;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.ComponentStatus;
import com.company.inventory.entity.Equipment;
import com.company.inventory.entity.FaultReport;
import com.company.inventory.entity.InventoryTransaction;
import com.company.inventory.entity.NotificationSeverity;
import com.company.inventory.entity.NotificationType;
import com.company.inventory.entity.Permission;
import com.company.inventory.entity.StockReason;
import com.company.inventory.entity.TransactionType;
import com.company.inventory.entity.User;
import com.company.inventory.exception.InsufficientStockException;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.EquipmentRepository;
import com.company.inventory.repository.FaultReportRepository;
import com.company.inventory.repository.InventoryTransactionRepository;
import com.company.inventory.repository.ProjectRepository;
import com.company.inventory.repository.UserRepository;

/**
 * Faulty parts and equipment, and the replacements taken for them.
 *
 * <p>The usual story: someone takes a resistor (a pick, a project issue, a "used" entry),
 * finds it is faulty, reports it here and takes another one. The report links all of it:
 * the stock-out the faulty unit came from, the replacement stock-out (reason
 * {@link StockReason#REPLACEMENT}), who did what and when, and in the end what happened to
 * the faulty unit (scrapped, returned to the supplier, repaired, no fault found).</p>
 *
 * <p>Stock changes follow the same rules as picks: the components involved are row-locked
 * first, everything is checked, and the whole report is one transaction — it all happens or
 * nothing does. A repeated request id (double click, network retry) returns the first report
 * and takes nothing out again. Every stock change is a normal inventory transaction, so the
 * stock ledger, reports and dashboards include it; the report itself is written to the audit
 * log by the audit trail like every other record.</p>
 */
@Service
@Transactional
public class FaultReportService {

    /** What can finally happen to a faulty item. */
    public static final Map<String, String> RESOLUTIONS = new LinkedHashMap<>();
    static {
        RESOLUTIONS.put("SCRAPPED", "Scrapped");
        RESOLUTIONS.put("RETURNED_TO_SUPPLIER", "Returned to supplier");
        RESOLUTIONS.put("REPAIRED", "Repaired");
        RESOLUTIONS.put("NO_FAULT_FOUND", "No fault found");
    }

    /** reference_type written on the stock movements a report makes. */
    public static final String REFERENCE = "FAULT";

    private final FaultReportRepository faults;
    private final ComponentRepository components;
    private final EquipmentRepository equipment;
    private final ProjectRepository projects;
    private final InventoryTransactionRepository transactions;
    private final UserRepository users;
    private final NotificationService notifications;

    public FaultReportService(FaultReportRepository faults, ComponentRepository components, EquipmentRepository equipment,
                              ProjectRepository projects, InventoryTransactionRepository transactions,
                              UserRepository users, NotificationService notifications) {
        this.faults = faults;
        this.components = components;
        this.equipment = equipment;
        this.projects = projects;
        this.transactions = transactions;
        this.users = users;
        this.notifications = notifications;
    }

    // =====================================================================================
    // Report
    // =====================================================================================

    public FaultReportResponse report(FaultReportRequest r, String username) {
        String type = itemType(r.getItemType());
        String requestId = blankToNull(r.getClientRequestId());
        FaultReportRequest.Replacement rep = r.getReplacement();

        Map<Long, ComponentItem> locked = Map.of();
        if (FaultReport.COMPONENT.equals(type)) {
            if (r.getComponentId() == null) throw new IllegalArgumentException("Choose the faulty component");
            if (r.isRemoveFromStock() || rep != null) {
                requireAny("Taking parts out of stock needs the Stock adjust or Projects edit permission",
                        Permission.STOCK_ADJUST, Permission.PROJECTS_EDIT);
            } else {
                requireAny("Reporting a faulty part needs the Stock adjust, Projects edit or Components edit permission",
                        Permission.STOCK_ADJUST, Permission.PROJECTS_EDIT, Permission.COMPONENTS_EDIT);
            }
            Set<Long> ids = new TreeSet<>();
            ids.add(r.getComponentId());
            if (rep != null && rep.getComponentId() != null) ids.add(rep.getComponentId());
            // From here until commit no one else can change these parts' stock.
            locked = lock(ids);
        } else {
            if (r.getEquipmentId() == null) throw new IllegalArgumentException("Choose the faulty equipment");
            requireAny("Reporting an equipment fault needs the Equipment edit permission", Permission.EQUIPMENT_EDIT);
        }

        // Same request already saved? (Checked after locking: a duplicate sent at the same
        // moment waited on the locks above and now sees the first one's report.)
        if (requestId != null) {
            Optional<FaultReport> existing = faults.findByClientRequestId(requestId);
            if (existing.isPresent()) {
                FaultReportResponse replay = toResponse(existing.get(), new Context());
                replay.setReplayed(true);
                return replay;
            }
        }

        FaultReport f = FaultReport.builder()
                .clientRequestId(requestId)
                .itemType(type)
                .description(r.getDescription().trim())
                .status(FaultReport.OPEN)
                .reportedBy(username)
                .reportedAt(LocalDateTime.now())
                .build();
        applyProject(f, r.getProjectId());

        if (FaultReport.COMPONENT.equals(type)) {
            ComponentItem c = locked.get(r.getComponentId());
            if (c == null) throw new ResourceNotFoundException("Component not found with id: " + r.getComponentId());
            int qty = r.getQuantity() == null ? 1 : r.getQuantity();
            f.setComponentId(c.getId());
            f.setItemName(truncate(c.getComponentName(), 200));
            f.setItemCode(truncate(c.getItemCode(), 40));
            f.setLocation(truncate(slot(c), 80));
            f.setQuantity(qty);

            if (r.getSourceTransactionId() != null) {
                InventoryTransaction src = transactions.findById(r.getSourceTransactionId())
                        .orElseThrow(() -> new ResourceNotFoundException("Stock movement not found: " + r.getSourceTransactionId()));
                if (src.getTransactionType() != TransactionType.STOCK_OUT || src.getComponent() == null
                        || !c.getId().equals(src.getComponent().getId())) {
                    throw new IllegalArgumentException("That stock movement did not issue " + c.getComponentName());
                }
                f.setSourceTransactionId(src.getId());
            }

            // Check every stock change before making any, so the message lists the real need.
            int need = (r.isRemoveFromStock() ? qty : 0);
            Long repId = rep == null ? null : (rep.getComponentId() != null ? rep.getComponentId() : c.getId());
            int repQty = rep == null ? 0 : (rep.getQuantity() != null ? rep.getQuantity() : qty);
            if (r.isRemoveFromStock()) {
                if (c.getStatus() == ComponentStatus.ARCHIVED) {
                    throw new IllegalArgumentException(c.getComponentName() + " is deleted (archived): its stock cannot be changed");
                }
                int have = qty(c) - (c.getId().equals(repId) ? repQty : 0);
                if (have < need) {
                    throw new InsufficientStockException("Only " + qty(c) + " " + c.getComponentName()
                            + " counted in stock: cannot take out " + need + " faulty"
                            + (c.getId().equals(repId) ? " and " + repQty + " replacement" : "") + " unit(s)");
                }
            }

            f = faults.save(f); // the id first, so stock-movement remarks can name the report
            if (r.isRemoveFromStock()) {
                c.setQuantity(qty(c) - qty);
                components.save(c);
                InventoryTransaction tx = stockOut(c, qty, StockReason.ADJUST_DAMAGED,
                        "Faulty part " + f.getFaultNumber() + ": " + f.getDescription(), f, username);
                f.setRemovalTransactionId(tx.getId());
            }
            if (rep != null) replaceWithComponent(f, locked.get(repId), repId, repQty, username);
        } else {
            Equipment e = equipment.findById(r.getEquipmentId())
                    .orElseThrow(() -> new ResourceNotFoundException("Equipment not found with id: " + r.getEquipmentId()));
            f.setEquipmentId(e.getId());
            f.setItemName(truncate(e.getName(), 200));
            f.setItemCode(truncate(e.getItemCode(), 40));
            f.setLocation(truncate(e.getLocation(), 80));
            f.setQuantity(1);
            f.setEquipmentStatusBefore(e.getStatus());
            if (!"RETIRED".equalsIgnoreCase(e.getStatus())) {
                // Out of use until it is repaired or written off.
                e.setStatus("MAINTENANCE");
                equipment.save(e);
            }
            f = faults.save(f);
            if (rep != null && rep.getEquipmentId() != null) replaceWithEquipment(f, rep.getEquipmentId(), username);
        }

        f = faults.save(f);
        notifyReported(f);
        return toResponse(f, new Context());
    }

    // =====================================================================================
    // Replace later
    // =====================================================================================

    public FaultReportResponse replace(Long id, FaultReportRequest.Replacement rep, String username) {
        if (rep == null) throw new IllegalArgumentException("Choose the replacement");
        FaultReport f = faults.lockById(id).orElseThrow(() -> notFound(id));
        if (!FaultReport.OPEN.equals(f.getStatus())) {
            throw new IllegalArgumentException(f.getFaultNumber() + (FaultReport.REPLACED.equals(f.getStatus())
                    ? " already has a replacement: report a new fault for another one" : " is closed"));
        }
        if (FaultReport.COMPONENT.equals(f.getItemType())) {
            requireAny("Taking a replacement out of stock needs the Stock adjust or Projects edit permission",
                    Permission.STOCK_ADJUST, Permission.PROJECTS_EDIT);
            Long repId = rep.getComponentId() != null ? rep.getComponentId() : f.getComponentId();
            if (repId == null) throw new IllegalArgumentException("Choose the replacement part");
            int repQty = rep.getQuantity() != null ? rep.getQuantity() : f.getQuantity();
            ComponentItem rc = lock(Set.of(repId)).get(repId);
            replaceWithComponent(f, rc, repId, repQty, username);
        } else {
            requireAny("Recording an equipment replacement needs the Equipment edit permission", Permission.EQUIPMENT_EDIT);
            if (rep.getEquipmentId() == null) throw new IllegalArgumentException("Choose the equipment given instead");
            replaceWithEquipment(f, rep.getEquipmentId(), username);
        }
        return toResponse(faults.save(f), new Context());
    }

    // =====================================================================================
    // Close
    // =====================================================================================

    public FaultReportResponse close(Long id, FaultCloseRequest r, String username) {
        String resolution = r.getResolution() == null ? "" : r.getResolution().trim().toUpperCase(Locale.ROOT);
        if (!RESOLUTIONS.containsKey(resolution)) {
            throw new IllegalArgumentException("Resolution must be one of " + String.join(", ", RESOLUTIONS.keySet()));
        }
        FaultReport f = faults.lockById(id).orElseThrow(() -> notFound(id));
        if (FaultReport.CLOSED.equals(f.getStatus())) throw new IllegalArgumentException(f.getFaultNumber() + " is already closed");
        boolean backToStock = r.isReturnToStock();

        if (FaultReport.COMPONENT.equals(f.getItemType())) {
            if (backToStock) {
                if (!"REPAIRED".equals(resolution) && !"NO_FAULT_FOUND".equals(resolution)) {
                    throw new IllegalArgumentException("Only repaired parts, or parts with no fault, go back into stock");
                }
                requireAny("Putting parts back in stock needs the Stock adjust or Projects edit permission",
                        Permission.STOCK_ADJUST, Permission.PROJECTS_EDIT);
                ComponentItem c = lock(Set.of(f.getComponentId())).get(f.getComponentId());
                if (c == null) throw new ResourceNotFoundException("Component not found with id: " + f.getComponentId());
                c.receiveStock(f.getQuantity()); // also brings back a part that was deleted (archived) meanwhile
                components.save(c);
                InventoryTransaction tx = transactions.save(InventoryTransaction.builder()
                        .component(c)
                        .transactionType(TransactionType.STOCK_IN)
                        .quantity(f.getQuantity())
                        .reason(StockReason.MANUAL_IN.name())
                        .referenceType(REFERENCE)
                        .referenceId(f.getId())
                        .remarks("Back in stock after " + f.getFaultNumber() + ": " + RESOLUTIONS.get(resolution).toLowerCase(Locale.ROOT))
                        .createdBy(username)
                        .build());
                f.setRestockTransactionId(tx.getId());
            } else {
                requireAny("Closing a fault needs the Stock adjust, Projects edit or Components edit permission",
                        Permission.STOCK_ADJUST, Permission.PROJECTS_EDIT, Permission.COMPONENTS_EDIT);
            }
        } else {
            requireAny("Closing an equipment fault needs the Equipment edit permission", Permission.EQUIPMENT_EDIT);
            if (backToStock) throw new IllegalArgumentException("Equipment is not counted in stock");
            equipment.findById(f.getEquipmentId()).ifPresent(e -> {
                e.setStatus(equipmentStatusAfter(resolution, f.getEquipmentStatusBefore()));
                equipment.save(e);
            });
        }

        f.setResolution(resolution);
        f.setResolutionNote(blankToNull(r.getNote()));
        f.setResolvedBy(username);
        f.setResolvedAt(LocalDateTime.now());
        f.setStatus(FaultReport.CLOSED);
        return toResponse(faults.save(f), new Context());
    }

    /** Equipment status once its fault is settled. */
    static String equipmentStatusAfter(String resolution, String before) {
        return switch (resolution) {
            case "SCRAPPED" -> "RETIRED";
            case "RETURNED_TO_SUPPLIER" -> "INACTIVE";
            default -> before == null || before.isBlank() || "MAINTENANCE".equalsIgnoreCase(before) ? "ACTIVE" : before;
        };
    }

    // =====================================================================================
    // Read
    // =====================================================================================

    @Transactional(readOnly = true)
    public FaultReportResponse get(Long id) {
        return toResponse(faults.findById(id).orElseThrow(() -> notFound(id)), new Context());
    }

    /**
     * Reports, newest first. componentId matches the faulty part or its replacement;
     * q searches names, codes, the description, the project and who reported it.
     */
    @Transactional(readOnly = true)
    public PagedResponse<FaultReportResponse> list(String status, String itemType, Long componentId, Long equipmentId,
                                                   String q, int page, int size) {
        Specification<FaultReport> spec = (root, query, cb) -> cb.conjunction();
        if (notBlank(status)) {
            String s = status.trim().toUpperCase(Locale.ROOT);
            spec = spec.and((root, query, cb) -> cb.equal(root.get("status"), s));
        }
        if (notBlank(itemType)) {
            String t = itemType.trim().toUpperCase(Locale.ROOT);
            spec = spec.and((root, query, cb) -> cb.equal(root.get("itemType"), t));
        }
        if (componentId != null) {
            spec = spec.and((root, query, cb) -> cb.or(cb.equal(root.get("componentId"), componentId),
                    cb.equal(root.get("replacementComponentId"), componentId)));
        }
        if (equipmentId != null) {
            spec = spec.and((root, query, cb) -> cb.or(cb.equal(root.get("equipmentId"), equipmentId),
                    cb.equal(root.get("replacementEquipmentId"), equipmentId)));
        }
        if (notBlank(q)) {
            String like = "%" + q.trim().toLowerCase(Locale.ROOT) + "%";
            spec = spec.and((root, query, cb) -> cb.or(
                    cb.like(cb.lower(root.get("itemName")), like),
                    cb.like(cb.lower(cb.coalesce(root.get("itemCode"), "")), like),
                    cb.like(cb.lower(root.get("description")), like),
                    cb.like(cb.lower(cb.coalesce(root.get("projectName"), "")), like),
                    cb.like(cb.lower(root.get("reportedBy")), like),
                    cb.like(cb.lower(cb.coalesce(root.get("replacementName"), "")), like)));
        }
        PageRequest pageable = PageRequest.of(Math.max(0, page), size < 1 ? 25 : Math.min(size, 200),
                Sort.by(Sort.Direction.DESC, "reportedAt").and(Sort.by(Sort.Direction.DESC, "id")));
        Page<FaultReport> data = faults.findAll(spec, pageable);
        Context ctx = new Context();
        PagedResponse<FaultReportResponse> out = new PagedResponse<>();
        out.setContent(data.getContent().stream().map(f -> toResponse(f, ctx)).toList());
        out.setPage(data.getNumber());
        out.setSize(data.getSize());
        out.setTotalElements(data.getTotalElements());
        out.setTotalPages(data.getTotalPages());
        out.setLast(data.isLast());
        return out;
    }

    @Transactional(readOnly = true)
    public FaultSummaryResponse summary() {
        FaultSummaryResponse out = new FaultSummaryResponse();
        out.setOpen(faults.countByStatus(FaultReport.OPEN));
        out.setAwaitingClose(faults.countByStatus(FaultReport.REPLACED));
        out.setTotalReports(faults.count());

        LocalDateTime now = LocalDateTime.now();
        LocalDateTime d30 = now.minusDays(30);
        List<FaultReport> last90 = faults.findByReportedAtGreaterThanEqual(now.minusDays(90));

        Map<Long, BigDecimal> prices = new HashMap<>();
        Set<Long> repIds = new TreeSet<>();
        for (FaultReport f : last90) if (f.getReplacementComponentId() != null) repIds.add(f.getReplacementComponentId());
        if (!repIds.isEmpty()) {
            for (ComponentItem c : components.findAllById(repIds)) prices.put(c.getId(), c.getUnitPrice());
        }

        Map<String, FaultSummaryResponse.TopItem> top = new LinkedHashMap<>();
        Map<String, FaultSummaryResponse.Person> people = new LinkedHashMap<>();
        Context ctx = new Context();
        for (FaultReport f : last90) {
            int units = f.getQuantity() == null ? 0 : f.getQuantity();
            int repUnits = f.getReplacementQuantity() == null ? 0 : f.getReplacementQuantity();
            if (!f.getReportedAt().isBefore(d30)) {
                out.setReports30d(out.getReports30d() + 1);
                out.setFaultyUnits30d(out.getFaultyUnits30d() + units);
            }
            if (f.getReplacedAt() != null && !f.getReplacedAt().isBefore(d30)) {
                out.setReplacementUnits30d(out.getReplacementUnits30d() + repUnits);
                BigDecimal price = f.getReplacementComponentId() == null ? null : prices.get(f.getReplacementComponentId());
                if (price != null) out.setReplacementValue30d(out.getReplacementValue30d().add(price.multiply(BigDecimal.valueOf(repUnits))));
            }
            Long itemId = FaultReport.COMPONENT.equals(f.getItemType()) ? f.getComponentId() : f.getEquipmentId();
            FaultSummaryResponse.TopItem t = top.computeIfAbsent(f.getItemType() + ":" + itemId, k -> {
                FaultSummaryResponse.TopItem x = new FaultSummaryResponse.TopItem();
                x.setItemType(f.getItemType());
                x.setItemId(itemId);
                x.setItemName(f.getItemName());
                x.setItemCode(f.getItemCode());
                return x;
            });
            t.setReports(t.getReports() + 1);
            t.setUnits(t.getUnits() + units);
            FaultSummaryResponse.Person p = people.computeIfAbsent(f.getReportedBy(), k -> {
                FaultSummaryResponse.Person x = new FaultSummaryResponse.Person();
                x.setUser(k);
                x.setName(ctx.name(k));
                return x;
            });
            p.setReports(p.getReports() + 1);
            if (f.getReplacedAt() != null) p.setReplacements(p.getReplacements() + 1);
        }
        out.setTopItems(top.values().stream()
                .sorted(Comparator.comparingInt(FaultSummaryResponse.TopItem::getReports).reversed()
                        .thenComparing(Comparator.comparingInt(FaultSummaryResponse.TopItem::getUnits).reversed()))
                .limit(5).toList());
        out.setPeople(people.values().stream()
                .sorted(Comparator.comparingInt(FaultSummaryResponse.Person::getReports).reversed()).limit(5).toList());

        Page<FaultReport> recent = faults.findAll(PageRequest.of(0, 8,
                Sort.by(Sort.Direction.DESC, "reportedAt").and(Sort.by(Sort.Direction.DESC, "id"))));
        out.setRecent(recent.getContent().stream().map(f -> toResponse(f, ctx)).toList());
        return out;
    }

    // =====================================================================================
    // helpers
    // =====================================================================================

    private void replaceWithComponent(FaultReport f, ComponentItem rc, Long repId, int repQty, String username) {
        if (rc == null) throw new ResourceNotFoundException("Component not found with id: " + repId);
        if (rc.getStatus() == ComponentStatus.ARCHIVED) {
            throw new IllegalArgumentException(rc.getComponentName() + " is deleted (archived): choose another replacement");
        }
        if (qty(rc) < repQty) {
            throw new InsufficientStockException("Not enough " + rc.getComponentName() + " for the replacement: "
                    + qty(rc) + " in stock, " + repQty + " needed");
        }
        rc.setQuantity(qty(rc) - repQty);
        components.save(rc);
        StringBuilder remarks = new StringBuilder("Replacement for ").append(f.getFaultNumber())
                .append(" · faulty ").append(f.getItemName());
        if (f.getProjectName() != null) remarks.append(" · ").append(f.getProjectName());
        InventoryTransaction tx = stockOut(rc, repQty, StockReason.REPLACEMENT, remarks.toString(), f, username);
        f.setReplacementComponentId(rc.getId());
        f.setReplacementName(truncate(rc.getComponentName(), 200));
        f.setReplacementCode(truncate(rc.getItemCode(), 40));
        f.setReplacementQuantity(repQty);
        f.setReplacementTransactionId(tx.getId());
        f.setReplacedBy(username);
        f.setReplacedAt(LocalDateTime.now());
        f.setStatus(FaultReport.REPLACED);
    }

    private void replaceWithEquipment(FaultReport f, Long equipmentId, String username) {
        if (equipmentId.equals(f.getEquipmentId())) throw new IllegalArgumentException("Choose a different unit as the replacement");
        Equipment e = equipment.findById(equipmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Equipment not found with id: " + equipmentId));
        f.setReplacementEquipmentId(e.getId());
        f.setReplacementName(truncate(e.getName(), 200));
        f.setReplacementCode(truncate(e.getItemCode(), 40));
        f.setReplacementQuantity(1);
        f.setReplacedBy(username);
        f.setReplacedAt(LocalDateTime.now());
        f.setStatus(FaultReport.REPLACED);
    }

    private InventoryTransaction stockOut(ComponentItem c, int qty, StockReason reason, String remarks, FaultReport f, String username) {
        return transactions.save(InventoryTransaction.builder()
                .component(c)
                .transactionType(TransactionType.STOCK_OUT)
                .quantity(qty)
                .reason(reason.name())
                .referenceType(REFERENCE)
                .referenceId(f.getId())
                .remarks(truncate(remarks, 1000))
                .createdBy(username)
                .build());
    }

    private Map<Long, ComponentItem> lock(Set<Long> ids) {
        Map<Long, ComponentItem> out = new HashMap<>();
        for (ComponentItem c : components.lockAllById(ids)) out.put(c.getId(), c);
        return out;
    }

    private void applyProject(FaultReport f, Long projectId) {
        if (projectId == null) return;
        var p = projects.findById(projectId).orElseThrow(() -> new ResourceNotFoundException("Project not found with id: " + projectId));
        f.setProjectId(p.getId());
        f.setProjectName(truncate(p.getProjectName(), 200));
    }

    private void notifyReported(FaultReport f) {
        try {
            String what = f.getQuantity() != null && f.getQuantity() > 1 ? f.getQuantity() + " × " + f.getItemName() : f.getItemName();
            StringBuilder msg = new StringBuilder(f.getFaultNumber()).append(": ").append(what)
                    .append(" — ").append(f.getDescription()).append(". Reported by ").append(f.getReportedBy());
            if (f.getReplacementName() != null) {
                msg.append("; replaced with ").append(f.getReplacementQuantity()).append(" × ").append(f.getReplacementName());
            }
            notifications.notify(NotificationType.SYSTEM, NotificationSeverity.WARNING,
                    FaultReport.EQUIPMENT.equals(f.getItemType()) ? "Equipment fault reported" : "Faulty part reported",
                    truncate(msg.toString(), 500), REFERENCE, f.getId());
        } catch (RuntimeException ignored) {
            // A notification is a courtesy: it must never undo the report.
        }
    }

    /** Throws 403 unless the signed-in user holds at least one of the permissions. */
    static void requireAny(String message, Permission... perms) {
        Authentication a = SecurityContextHolder.getContext().getAuthentication();
        if (a == null) return; // internal call with no signed-in user
        for (GrantedAuthority g : a.getAuthorities()) {
            for (Permission p : perms) if (p.authority().equals(g.getAuthority())) return;
        }
        throw new AccessDeniedException(message);
    }

    private FaultReportResponse toResponse(FaultReport f, Context ctx) {
        FaultReportResponse r = new FaultReportResponse();
        r.setId(f.getId());
        r.setFaultNumber(f.getFaultNumber());
        r.setStatus(f.getStatus());
        r.setItemType(f.getItemType());
        r.setComponentId(f.getComponentId());
        r.setEquipmentId(f.getEquipmentId());
        r.setItemName(f.getItemName());
        r.setItemCode(f.getItemCode());
        r.setLocation(f.getLocation());
        r.setQuantity(f.getQuantity());
        r.setDescription(f.getDescription());
        r.setProjectId(f.getProjectId());
        r.setProjectName(f.getProjectName());
        r.setReportedBy(f.getReportedBy());
        r.setReportedByName(ctx.name(f.getReportedBy()));
        r.setReportedAt(f.getReportedAt());
        r.setRemovedFromStock(f.getRemovalTransactionId() != null);
        r.setRemovalTransactionId(f.getRemovalTransactionId());
        r.setReplacementComponentId(f.getReplacementComponentId());
        r.setReplacementEquipmentId(f.getReplacementEquipmentId());
        r.setReplacementName(f.getReplacementName());
        r.setReplacementCode(f.getReplacementCode());
        r.setReplacementQuantity(f.getReplacementQuantity());
        r.setReplacementTransactionId(f.getReplacementTransactionId());
        r.setReplacedBy(f.getReplacedBy());
        r.setReplacedByName(ctx.name(f.getReplacedBy()));
        r.setReplacedAt(f.getReplacedAt());
        r.setResolution(f.getResolution());
        r.setResolutionLabel(f.getResolution() == null ? null : RESOLUTIONS.getOrDefault(f.getResolution(), f.getResolution()));
        r.setResolutionNote(f.getResolutionNote());
        r.setRestockTransactionId(f.getRestockTransactionId());
        r.setResolvedBy(f.getResolvedBy());
        r.setResolvedByName(ctx.name(f.getResolvedBy()));
        r.setResolvedAt(f.getResolvedAt());

        if (f.getComponentId() != null) {
            ComponentItem c = ctx.component(f.getComponentId());
            if (c != null) r.setInStockNow(qty(c));
        }
        if (f.getReplacementComponentId() != null && f.getReplacementQuantity() != null) {
            ComponentItem rc = ctx.component(f.getReplacementComponentId());
            if (rc != null && rc.getUnitPrice() != null) {
                r.setReplacementValue(rc.getUnitPrice().multiply(BigDecimal.valueOf(f.getReplacementQuantity())));
            }
        }
        if (f.getSourceTransactionId() != null) {
            InventoryTransaction t = ctx.transaction(f.getSourceTransactionId());
            if (t != null) {
                FaultReportResponse.Source s = new FaultReportResponse.Source();
                s.setTransactionId(t.getId());
                s.setAt(t.getCreatedAt());
                s.setBy(t.getCreatedBy());
                s.setByName(ctx.name(t.getCreatedBy()));
                s.setQuantity(t.getQuantity());
                StockReason why = StockReason.parse(t.getReason());
                s.setReason(why == null ? null : why.getLabel());
                s.setRemarks(t.getRemarks());
                r.setSource(s);
            }
        }
        return r;
    }

    /** Per-request lookups, so a page of reports does not ask for the same user twice. */
    private final class Context {
        private final Map<String, Optional<String>> names = new HashMap<>();
        private final Map<Long, Optional<ComponentItem>> parts = new HashMap<>();
        private final Map<Long, Optional<InventoryTransaction>> moves = new HashMap<>();

        String name(String login) {
            if (login == null || login.isBlank()) return null;
            return names.computeIfAbsent(login, k -> users.findByEmail(k).or(() -> users.findByUsername(k))
                    .map(User::getUsername)).orElse(null);
        }

        ComponentItem component(Long id) {
            return parts.computeIfAbsent(id, k -> {
                try {
                    return components.findById(k);
                } catch (ResourceNotFoundException e) {
                    return Optional.empty();
                }
            }).orElse(null);
        }

        InventoryTransaction transaction(Long id) {
            return moves.computeIfAbsent(id, k -> {
                try {
                    return transactions.findById(k);
                } catch (ResourceNotFoundException e) {
                    return Optional.empty();
                }
            }).orElse(null);
        }
    }

    private static String itemType(String t) {
        if (t == null || t.isBlank()) return FaultReport.COMPONENT;
        String v = t.trim().toUpperCase(Locale.ROOT);
        if (!FaultReport.COMPONENT.equals(v) && !FaultReport.EQUIPMENT.equals(v)) {
            throw new IllegalArgumentException("Item type must be COMPONENT or EQUIPMENT");
        }
        return v;
    }

    /** "A-S8-B4", "A" (rack only) or the free-text location. */
    static String slot(ComponentItem c) {
        String rack = blankToNull(c.getRackNo());
        if (rack != null && c.getShelfNo() != null && c.getBinNo() != null) {
            return rack + "-S" + c.getShelfNo() + "-B" + c.getBinNo();
        }
        return rack != null ? rack : blankToNull(c.getLocation());
    }

    private static ResourceNotFoundException notFound(Long id) {
        return new ResourceNotFoundException("Fault report not found with id: " + id);
    }

    private static int qty(ComponentItem c) {
        return c.getQuantity() == null ? 0 : c.getQuantity();
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static String truncate(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }
}
