package com.company.inventory.service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.request.StoragePickRequest;
import com.company.inventory.dto.response.PagedResponse;
import com.company.inventory.dto.response.StoragePickResponse;
import com.company.inventory.entity.AuditLog;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.ComponentStatus;
import com.company.inventory.entity.InventoryTransaction;
import com.company.inventory.entity.StoragePick;
import com.company.inventory.entity.StoragePickLine;
import com.company.inventory.entity.TransactionType;
import com.company.inventory.exception.PickShortageException;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.AuditLogRepository;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.InventoryTransactionRepository;
import com.company.inventory.repository.StoragePickRepository;

/**
 * Confirms picks from the Storage 3D pick list and keeps their history.
 *
 * <p>A confirm is all-or-nothing and safe under load:</p>
 * <ul>
 *   <li>every component on the pick is row-locked first (in id order, so concurrent picks
 *       never deadlock), then checked — if any line is short, nothing changes and the user
 *       gets every short line at once;</li>
 *   <li>each line takes its quantity out of stock and writes a normal STOCK_OUT
 *       transaction, so stock history, reports and dashboards see picks like any other
 *       stock-out;</li>
 *   <li>the pick goes into the audit log (who, when, how many parts, which reference);</li>
 *   <li>a repeated request id (double click, flaky network retry) returns the first pick
 *       and takes nothing out a second time.</li>
 * </ul>
 */
@Service
@Transactional
public class StoragePickService {

    public static final String AUDIT_ACTION = "STORAGE_PICK";

    private final StoragePickRepository pickRepository;
    private final ComponentRepository componentRepository;
    private final InventoryTransactionRepository transactionRepository;
    private final AuditLogRepository auditRepository;

    public StoragePickService(StoragePickRepository pickRepository, ComponentRepository componentRepository,
                              InventoryTransactionRepository transactionRepository, AuditLogRepository auditRepository) {
        this.pickRepository = pickRepository;
        this.componentRepository = componentRepository;
        this.transactionRepository = transactionRepository;
        this.auditRepository = auditRepository;
    }

    public StoragePickResponse confirm(StoragePickRequest request, String username) {
        // One line per component: the same part listed twice is one larger pick.
        Map<Long, StoragePickRequest.Line> merged = new LinkedHashMap<>();
        for (StoragePickRequest.Line l : request.getLines()) {
            StoragePickRequest.Line m = merged.get(l.getComponentId());
            if (m == null) {
                StoragePickRequest.Line copy = new StoragePickRequest.Line();
                copy.setComponentId(l.getComponentId());
                copy.setQuantity(l.getQuantity());
                copy.setLocation(l.getLocation());
                merged.put(l.getComponentId(), copy);
            } else {
                m.setQuantity(Math.addExact(m.getQuantity(), l.getQuantity()));
            }
        }

        // 1. Lock the rows. From here until commit no one else can change these parts.
        Map<Long, ComponentItem> components = new LinkedHashMap<>();
        for (ComponentItem c : componentRepository.lockAllById(merged.keySet())) components.put(c.getId(), c);

        // 2. Same request already confirmed? (Checked after locking: a duplicate sent at the
        //    same moment waited on the locks above and now sees the first one's pick.)
        String requestId = blankToNull(request.getClientRequestId());
        if (requestId != null) {
            var existing = pickRepository.findForUpdateByClientRequestId(requestId);
            if (existing.isPresent()) {
                StoragePickResponse replay = toResponse(existing.get());
                replay.setReplayed(true);
                return replay;
            }
        }

        // 3. Check every line before changing anything.
        List<PickShortageException.Shortage> shortages = new ArrayList<>();
        for (StoragePickRequest.Line l : merged.values()) {
            ComponentItem c = components.get(l.getComponentId());
            if (c == null) {
                shortages.add(new PickShortageException.Shortage(l.getComponentId(), "#" + l.getComponentId(), l.getQuantity(), 0, "NOT_FOUND"));
            } else if (c.getStatus() == ComponentStatus.ARCHIVED) {
                shortages.add(new PickShortageException.Shortage(c.getId(), c.getComponentName(), l.getQuantity(), 0, "ARCHIVED"));
            } else if (qty(c) < l.getQuantity()) {
                shortages.add(new PickShortageException.Shortage(c.getId(), c.getComponentName(), l.getQuantity(), qty(c), "INSUFFICIENT"));
            }
        }
        if (!shortages.isEmpty()) throw new PickShortageException(shortages);

        // 4. Take the parts out and record everything.
        StoragePick pick = StoragePick.builder()
                .clientRequestId(requestId)
                .reference(blankToNull(request.getReference()))
                .note(blankToNull(request.getNote()))
                .pickedBy(username)
                .createdAt(LocalDateTime.now())
                .lineCount(merged.size())
                .totalQuantity(merged.values().stream().mapToInt(StoragePickRequest.Line::getQuantity).sum())
                .build();
        pick = pickRepository.save(pick); // id first, so stock-out remarks can name the pick

        int lineNo = 0;
        for (StoragePickRequest.Line l : merged.values()) {
            ComponentItem c = components.get(l.getComponentId());
            int before = qty(c);
            int after = before - l.getQuantity();
            c.setQuantity(after);
            componentRepository.save(c);

            String where = blankToNull(l.getLocation()) != null ? l.getLocation() : c.getRackNo();
            InventoryTransaction tx = transactionRepository.save(InventoryTransaction.builder()
                    .component(c)
                    .transactionType(TransactionType.STOCK_OUT)
                    .quantity(l.getQuantity())
                    .remarks(remarks(pick, where))
                    .createdBy(username)
                    .build());

            pick.getLines().add(StoragePickLine.builder()
                    .pick(pick)
                    .lineNo(++lineNo)
                    .componentId(c.getId())
                    .componentName(truncate(c.getComponentName(), 150))
                    .itemCode(truncate(c.getItemCode(), 20))
                    .location(truncate(where, 80))
                    .quantity(l.getQuantity())
                    .stockBefore(before)
                    .stockAfter(after)
                    .transactionId(tx.getId())
                    .build());
        }
        pick = pickRepository.save(pick);

        auditRepository.save(AuditLog.builder()
                .user(username)
                .action(AUDIT_ACTION)
                .entityType("STORAGE_PICK")
                .entityId(pick.getId())
                .timestamp(LocalDateTime.now())
                .description(String.format("%s: %d part%s, %d pcs%s", pick.getPickNumber(), pick.getLineCount(),
                        pick.getLineCount() == 1 ? "" : "s", pick.getTotalQuantity(),
                        pick.getReference() != null ? " for " + pick.getReference() : ""))
                .build());

        return toResponse(pick);
    }

    @Transactional(readOnly = true)
    public PagedResponse<StoragePickResponse> history(int page, int size, Long componentId) {
        PageRequest pageable = PageRequest.of(Math.max(0, page), size < 1 ? 20 : Math.min(size, 200),
                Sort.by(Sort.Direction.DESC, "createdAt").and(Sort.by(Sort.Direction.DESC, "id")));
        Page<StoragePick> data = componentId != null
                ? pickRepository.findByComponentId(componentId, pageable)
                : pickRepository.findAllBy(pageable);
        PagedResponse<StoragePickResponse> out = new PagedResponse<>();
        out.setContent(data.getContent().stream().map(this::toResponse).toList());
        out.setPage(data.getNumber());
        out.setSize(data.getSize());
        out.setTotalElements(data.getTotalElements());
        out.setTotalPages(data.getTotalPages());
        out.setLast(data.isLast());
        return out;
    }

    @Transactional(readOnly = true)
    public StoragePickResponse get(Long id) {
        return toResponse(pickRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Pick not found with id: " + id)));
    }

    // ---- helpers ---------------------------------------------------------------------

    private StoragePickResponse toResponse(StoragePick p) {
        StoragePickResponse r = new StoragePickResponse();
        r.setId(p.getId());
        r.setPickNumber(p.getPickNumber());
        r.setReference(p.getReference());
        r.setNote(p.getNote());
        r.setPickedBy(p.getPickedBy());
        r.setLineCount(p.getLineCount() == null ? 0 : p.getLineCount());
        r.setTotalQuantity(p.getTotalQuantity() == null ? 0 : p.getTotalQuantity());
        r.setCreatedAt(p.getCreatedAt());
        for (StoragePickLine l : p.getLines()) {
            StoragePickResponse.Line x = new StoragePickResponse.Line();
            x.setLineNo(l.getLineNo());
            x.setComponentId(l.getComponentId());
            x.setComponentName(l.getComponentName());
            x.setItemCode(l.getItemCode());
            x.setLocation(l.getLocation());
            x.setQuantity(l.getQuantity());
            x.setStockBefore(l.getStockBefore());
            x.setStockAfter(l.getStockAfter());
            x.setTransactionId(l.getTransactionId());
            r.getLines().add(x);
        }
        return r;
    }

    static String remarks(StoragePick pick, String where) {
        StringBuilder sb = new StringBuilder("Storage pick ").append(pick.getPickNumber());
        if (where != null) sb.append(" · ").append(where);
        if (pick.getReference() != null) sb.append(" · ").append(pick.getReference());
        return sb.toString();
    }

    private static int qty(ComponentItem c) {
        return c.getQuantity() == null ? 0 : c.getQuantity();
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static String truncate(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }
}
