package com.company.inventory.service.impl;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeSet;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import com.company.inventory.dto.request.BomUsageRequest;
import com.company.inventory.dto.request.UseComponentRequest;
import com.company.inventory.dto.response.BomCheckResponse;
import com.company.inventory.dto.response.UsedComponentsResponse;
import com.company.inventory.entity.BomUsageBatch;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.ComponentStatus;
import com.company.inventory.exception.PickShortageException;
import com.company.inventory.repository.BomUsageBatchRepository;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.service.BomCheckService;
import com.company.inventory.service.BomOcrService;
import com.company.inventory.service.UsageReason;

/**
 * "Record used components" from a BOM.
 *
 * <ol>
 *   <li>{@link #extract}: read the BOM (Excel / CSV by column, photo / PDF by OCR) and match
 *       every line to inventory with the normal BOM matcher. Read-only.</li>
 *   <li>The user checks every line on screen — the right component, the right quantity — and
 *       confirms only the lines they mean.</li>
 *   <li>{@link #record}: the confirmed lines are marked as used, all or nothing. Every part is
 *       row-locked and checked first; if any is short or deleted, nothing changes and every
 *       problem line is listed. Each line is written exactly like a single "Record used
 *       component" (project usage or general stock-out), so stock, the ledger, project folders
 *       and the used-components list all agree. A repeated request id returns the first batch.</li>
 * </ol>
 */
@Service
@Transactional
public class BomUsageService {

    private static final long MAX_FILE = 20L * 1024 * 1024;

    private final BomCheckService bomCheck;
    private final BomOcrService ocr;
    private final UsedComponentsService used;
    private final ComponentRepository components;
    private final BomUsageBatchRepository batches;

    public BomUsageService(BomCheckService bomCheck, BomOcrService ocr, UsedComponentsService used,
                           ComponentRepository components, BomUsageBatchRepository batches) {
        this.bomCheck = bomCheck;
        this.ocr = ocr;
        this.used = used;
        this.components = components;
        this.batches = batches;
    }

    @Transactional(readOnly = true)
    public BomCheckResponse extract(MultipartFile file, int boards) throws IOException {
        if (file == null || file.isEmpty()) throw new IllegalArgumentException("Choose the BOM file to upload");
        if (file.getSize() > MAX_FILE) throw new IllegalArgumentException("The file is larger than 20 MB");
        String name = file.getOriginalFilename();
        if (BomOcrService.needsOcr(name, file.getContentType())) {
            BomCheckResponse r = bomCheck.check(ocr.read(file.getBytes(), name, file.getContentType()), name, boards);
            r.setExtraction("OCR");
            return r;
        }
        BomCheckResponse r = bomCheck.check(file.getBytes(), name, boards);
        r.setExtraction("FILE");
        return r;
    }

    public Map<String, Object> record(BomUsageRequest req, String username) {
        UsageReason reason = UsageReason.of(req.getReason());
        if (reason == UsageReason.OTHER && (req.getNote() == null || req.getNote().isBlank())) {
            throw new IllegalArgumentException("Write what the other reason is in the note");
        }

        // Need per component (two BOM lines may use the same part).
        Map<Long, Integer> need = new LinkedHashMap<>();
        for (BomUsageRequest.Line l : req.getLines()) need.merge(l.getComponentId(), l.getQuantity(), Math::addExact);

        // 1. Lock every part (in id order: no deadlocks). Nobody can change them until commit.
        Map<Long, ComponentItem> locked = new LinkedHashMap<>();
        for (ComponentItem c : components.lockAllById(new TreeSet<>(need.keySet()))) locked.put(c.getId(), c);

        // 2. Same confirm already done (double click, retry)? Checked after locking.
        String requestId = blank(req.getClientRequestId()) ? null : req.getClientRequestId().trim();
        if (requestId != null) {
            var existing = batches.findByClientRequestId(requestId);
            if (existing.isPresent()) return describe(existing.get(), List.of(), true);
        }

        // 3. Check every line before touching anything.
        List<PickShortageException.Shortage> problems = new ArrayList<>();
        need.forEach((id, qty) -> {
            ComponentItem c = locked.get(id);
            int have = c == null || c.getQuantity() == null ? 0 : c.getQuantity();
            if (c == null) problems.add(new PickShortageException.Shortage(id, "#" + id, qty, 0, "NOT_FOUND"));
            else if (c.getStatus() == ComponentStatus.ARCHIVED) problems.add(new PickShortageException.Shortage(id, c.getComponentName(), qty, 0, "ARCHIVED"));
            else if (have < qty) problems.add(new PickShortageException.Shortage(id, c.getComponentName(), qty, have, "INSUFFICIENT"));
        });
        if (!problems.isEmpty()) throw new PickShortageException(problems);

        // 4. The batch first (its number goes into every usage note), then each line.
        BomUsageBatch batch = batches.save(BomUsageBatch.builder()
                .clientRequestId(requestId)
                .fileName(trim(req.getFileName(), 255))
                .extraction(req.getExtraction() == null ? null : trim(req.getExtraction().toUpperCase(Locale.ROOT), 10))
                .boards(req.getBoards() == null ? 1 : req.getBoards())
                .projectId(req.getProjectId())
                .reason(reason.name())
                .lineCount(req.getLines().size())
                .totalQuantity(need.values().stream().mapToInt(Integer::intValue).sum())
                .createdBy(username)
                .build());

        List<UsedComponentsResponse.Entry> entries = new ArrayList<>();
        for (BomUsageRequest.Line l : req.getLines()) {
            UseComponentRequest one = new UseComponentRequest();
            one.setComponentId(l.getComponentId());
            one.setQuantity(l.getQuantity());
            one.setReason(reason.name());
            one.setProjectId(req.getProjectId());
            one.setUsageDate(req.getUsageDate());
            one.setNote(note(batch, req, l));
            entries.add(used.record(one, username)); // same transaction: any failure undoes the whole BOM
        }
        batch.setEntryIds(trim(entries.stream().map(UsedComponentsResponse.Entry::getId).collect(Collectors.joining(",")), 4000));
        batch = batches.save(batch);
        return describe(batch, entries, false);
    }

    /** "BOM-000007 · bom.xlsx · R1,R2 · 10k 0805 · <user note>" — what the usage list shows. */
    static String note(BomUsageBatch batch, BomUsageRequest req, BomUsageRequest.Line l) {
        StringBuilder sb = new StringBuilder(batch.getBatchNumber());
        if (!blank(req.getFileName())) sb.append(" · ").append(req.getFileName().trim());
        if (!blank(l.getBomRef())) sb.append(" · ").append(l.getBomRef().trim());
        if (!blank(req.getNote())) sb.append(" · ").append(req.getNote().trim());
        return trim(sb.toString(), 1000);
    }

    private static Map<String, Object> describe(BomUsageBatch b, List<UsedComponentsResponse.Entry> entries, boolean replayed) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", b.getId());
        out.put("batchNumber", b.getBatchNumber());
        out.put("fileName", b.getFileName());
        out.put("lineCount", b.getLineCount());
        out.put("totalQuantity", b.getTotalQuantity());
        out.put("projectId", b.getProjectId());
        out.put("reason", b.getReason());
        out.put("replayed", replayed);
        out.put("entries", entries);
        return out;
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }

    private static String trim(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }
}
