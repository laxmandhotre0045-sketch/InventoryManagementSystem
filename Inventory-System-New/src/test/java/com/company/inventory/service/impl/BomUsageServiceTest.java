package com.company.inventory.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import com.company.inventory.dto.request.BomUsageRequest;
import com.company.inventory.dto.request.UseComponentRequest;
import com.company.inventory.dto.response.UsedComponentsResponse;
import com.company.inventory.entity.BomUsageBatch;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.ComponentStatus;
import com.company.inventory.exception.PickShortageException;
import com.company.inventory.repository.BomUsageBatchRepository;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.service.BomCheckService;
import com.company.inventory.service.BomOcrService;

/** Verified BOM lines are marked as used all together, or not at all. */
class BomUsageServiceTest {

    private ComponentItem res;
    private ComponentItem cap;
    private UsedComponentsService used;
    private BomUsageBatchRepository batches;
    private final List<BomUsageBatch> saved = new ArrayList<>();
    private BomUsageService service;

    @BeforeEach
    void setUp() {
        res = ComponentItem.builder().id(10L).componentName("RES 10K 0805").quantity(50).status(ComponentStatus.ACTIVE).build();
        cap = ComponentItem.builder().id(11L).componentName("CAP 100NF 0603").quantity(4).status(ComponentStatus.ACTIVE).build();
        ComponentRepository components = mock(ComponentRepository.class);
        Map<Long, ComponentItem> all = Map.of(10L, res, 11L, cap);
        when(components.lockAllById(anyCollection())).thenAnswer(inv -> {
            Collection<Long> ids = inv.getArgument(0);
            return ids.stream().filter(all::containsKey).map(all::get).toList();
        });
        used = mock(UsedComponentsService.class);
        when(used.record(any(UseComponentRequest.class), anyString())).thenAnswer(inv -> {
            UsedComponentsResponse.Entry e = new UsedComponentsResponse.Entry();
            e.setId("tx-" + ((UseComponentRequest) inv.getArgument(0)).getComponentId());
            return e;
        });
        batches = mock(BomUsageBatchRepository.class);
        when(batches.save(any(BomUsageBatch.class))).thenAnswer(inv -> {
            BomUsageBatch b = inv.getArgument(0);
            if (b.getId() == null) { b.setId(7L); saved.add(b); }
            return b;
        });
        when(batches.findByClientRequestId(anyString())).thenAnswer(inv -> saved.stream()
                .filter(b -> inv.getArgument(0).equals(b.getClientRequestId())).findFirst());
        service = new BomUsageService(mock(BomCheckService.class), mock(BomOcrService.class), used, components, batches);
    }

    private static BomUsageRequest.Line line(long id, int qty, String ref) {
        BomUsageRequest.Line l = new BomUsageRequest.Line();
        l.setComponentId(id);
        l.setQuantity(qty);
        l.setBomRef(ref);
        return l;
    }

    private static BomUsageRequest request(String id, BomUsageRequest.Line... lines) {
        BomUsageRequest r = new BomUsageRequest();
        r.setClientRequestId(id);
        r.setFileName("ems.xlsx");
        r.setLines(new ArrayList<>(List.of(lines)));
        return r;
    }

    @Test
    void everyVerifiedLineIsRecordedWithTheBatchNumberInItsNote() {
        Map<String, Object> out = service.record(request("r1", line(10, 6, "R1-R6 · 10k"), line(11, 2, "C1,C2")), "akash@x.in");

        assertEquals("BOM-000007", out.get("batchNumber"));
        assertEquals(8, out.get("totalQuantity"));
        ArgumentCaptor<UseComponentRequest> sent = ArgumentCaptor.forClass(UseComponentRequest.class);
        verify(used, times(2)).record(sent.capture(), anyString());
        assertEquals("BOM-000007 · ems.xlsx · R1-R6 · 10k", sent.getAllValues().get(0).getNote());
        assertEquals("USED", sent.getAllValues().get(0).getReason());
        assertEquals("tx-10,tx-11", saved.get(0).getEntryIds());
    }

    @Test
    void oneShortPartStopsTheWholeBomAndListsIt() {
        PickShortageException ex = assertThrows(PickShortageException.class,
                () -> service.record(request("r2", line(10, 6, null), line(11, 5, null)), "akash@x.in"));

        assertEquals(1, ex.getShortages().size());
        assertEquals("CAP 100NF 0603", ex.getShortages().get(0).componentName());
        verify(used, never()).record(any(), anyString());
        assertTrue(saved.isEmpty());
    }

    @Test
    void twoLinesOfTheSamePartMustFitTogether() {
        assertThrows(PickShortageException.class,
                () -> service.record(request("r3", line(11, 3, "C1"), line(11, 3, "C9")), "akash@x.in"));
        verify(used, never()).record(any(), anyString());
    }

    @Test
    void archivedPartIsRefused() {
        res.setStatus(ComponentStatus.ARCHIVED);
        PickShortageException ex = assertThrows(PickShortageException.class,
                () -> service.record(request("r4", line(10, 1, null)), "akash@x.in"));
        assertEquals("ARCHIVED", ex.getShortages().get(0).reason());
    }

    @Test
    void theSameConfirmTwiceRecordsOnce() {
        service.record(request("r5", line(10, 1, null)), "akash@x.in");
        Map<String, Object> again = service.record(request("r5", line(10, 1, null)), "akash@x.in");

        assertEquals(Boolean.TRUE, again.get("replayed"));
        verify(used, times(1)).record(any(), anyString());
        assertEquals(Optional.of(saved.get(0)), batches.findByClientRequestId("r5"));
    }

    @Test
    void otherReasonNeedsANote() {
        BomUsageRequest r = request("r6", line(10, 1, null));
        r.setReason("OTHER");
        assertThrows(IllegalArgumentException.class, () -> service.record(r, "akash@x.in"));
    }

    @Test
    void ocrJsonBecomesBomRows() {
        BomOcrService ocr = new BomOcrService(null, new com.fasterxml.jackson.databind.ObjectMapper());
        var parsed = ocr.parse("```json\n{\"lines\":[{\"part\":\"LM358DR\",\"name\":\"Op-amp\",\"value\":\"\",\"designators\":\"U1\",\"quantity\":1},"
                + "{\"part\":\"\",\"name\":\"Resistor\",\"value\":\"10k\",\"designators\":\"R1-R4, R9\",\"quantity\":\"\"},"
                + "{\"part\":\"\",\"name\":\"\",\"value\":\"\",\"designators\":\"\"}],\"notes\":\"row 7 smudged\"}\n```");

        assertEquals(2, parsed.rows.size());
        assertEquals("LM358DR", parsed.rows.get(0).part);
        assertEquals(5, parsed.rows.get(1).quantity); // counted from the designators
        assertTrue(parsed.warnings.get(0).contains("row 7 smudged"));
        assertTrue(BomOcrService.needsOcr("bom.PDF", null));
        assertTrue(BomOcrService.needsOcr("x", "image/jpeg"));
        assertEquals(false, BomOcrService.needsOcr("bom.xlsx", "application/vnd.ms-excel"));
    }
}
