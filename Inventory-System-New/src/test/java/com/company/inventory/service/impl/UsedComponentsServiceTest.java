package com.company.inventory.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import com.company.inventory.dto.request.UseComponentRequest;
import com.company.inventory.dto.response.UsedComponentsResponse;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.ComponentStatus;
import com.company.inventory.entity.InventoryTransaction;
import com.company.inventory.entity.Project;
import com.company.inventory.entity.ProjectComponentUsage;
import com.company.inventory.entity.ProjectStock;
import com.company.inventory.entity.TransactionType;
import com.company.inventory.exception.InsufficientStockException;
import com.company.inventory.mapper.ProjectComponentUsageMapper;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.InventoryTransactionRepository;
import com.company.inventory.repository.ProjectComponentUsageRepository;
import com.company.inventory.repository.ProjectRepository;
import com.company.inventory.repository.ProjectStockRepository;
import com.company.inventory.repository.UserRepository;
import com.company.inventory.service.UsageReason;

/** Recording a component as used, broken or other always takes it out of stock and lists it. */
class UsedComponentsServiceTest {

    private final Project tms = Project.builder().id(4L).projectName("Sentrac_TMS").build();
    private ComponentItem res;
    private ComponentRepository componentRepo;
    private InventoryTransactionRepository txRepo;
    private ProjectComponentUsageRepository usageRepo;
    private ProjectStockRepository stockRepo;
    private UsedComponentsService service;

    @BeforeEach
    void setUp() {
        res = ComponentItem.builder().id(10L).itemCode("C0010").componentName("RES 4K7 0603")
                .quantity(100).unitPrice(new BigDecimal("0.50")).status(ComponentStatus.ACTIVE).build();
        componentRepo = mock(ComponentRepository.class);
        txRepo = mock(InventoryTransactionRepository.class);
        usageRepo = mock(ProjectComponentUsageRepository.class);
        stockRepo = mock(ProjectStockRepository.class);
        ProjectRepository projectRepo = mock(ProjectRepository.class);
        when(componentRepo.findById(10L)).thenReturn(Optional.of(res));
        when(projectRepo.findById(4L)).thenReturn(Optional.of(tms));
        when(projectRepo.existsById(4L)).thenReturn(true);
        when(txRepo.save(any(InventoryTransaction.class))).thenAnswer(inv -> {
            InventoryTransaction t = inv.getArgument(0);
            t.setId(340L);
            t.setCreatedAt(LocalDateTime.now());
            return t;
        });
        when(usageRepo.save(any(ProjectComponentUsage.class))).thenAnswer(inv -> {
            ProjectComponentUsage u = inv.getArgument(0);
            u.setId(12L);
            when(usageRepo.findById(12L)).thenReturn(Optional.of(u));
            return u;
        });
        ProjectComponentUsageServiceImpl projectUsage = new ProjectComponentUsageServiceImpl(usageRepo, projectRepo,
                componentRepo, txRepo, new ProjectComponentUsageMapper());
        service = new UsedComponentsService(projectUsage, usageRepo, txRepo, stockRepo, projectRepo, mock(UserRepository.class));
    }

    private static UseComponentRequest use(int qty, String reason, String note, Long projectId) {
        UseComponentRequest r = new UseComponentRequest();
        r.setComponentId(10L);
        r.setQuantity(qty);
        r.setReason(reason);
        r.setNote(note);
        r.setProjectId(projectId);
        return r;
    }

    @Test
    void usedInAProjectReducesStockAndKeepsTheReason() {
        when(stockRepo.findForProject(4L)).thenReturn(List.of(ProjectStock.builder().project(tms).component(res)
                .quantity(40).unitPrice(new BigDecimal("0.80")).build()));

        UsedComponentsResponse.Entry e = service.record(use(15, "BROKEN", "cracked while soldering", 4L), "nikita@sensovibe.in");

        assertEquals(85, res.getQuantity());
        assertEquals("PROJECT", e.getKind());
        assertEquals("Sentrac_TMS", e.getProjectName());
        assertEquals("BROKEN", e.getReason());
        assertEquals("cracked while soldering", e.getNote());
        assertEquals(85, e.getInStockNow());
        // valued at what the units cost the project, not the component's current price
        assertEquals(new BigDecimal("12.00"), e.getValue());
        assertTrue(e.getUsageDate() != null);

        ArgumentCaptor<ProjectComponentUsage> usage = ArgumentCaptor.forClass(ProjectComponentUsage.class);
        verify(usageRepo).save(usage.capture());
        assertEquals("[BROKEN] cracked while soldering", usage.getValue().getRemarks());
        ArgumentCaptor<InventoryTransaction> tx = ArgumentCaptor.forClass(InventoryTransaction.class);
        verify(txRepo).save(tx.capture());
        assertEquals(TransactionType.STOCK_OUT, tx.getValue().getTransactionType());
        assertEquals(15, tx.getValue().getQuantity());
        assertEquals("Project usage: Sentrac_TMS [BROKEN] cracked while soldering", tx.getValue().getRemarks());
        assertEquals("Used in Sentrac_TMS · Broken / damaged: cracked while soldering",
                InventoryActivityService.usageDetail(tx.getValue().getRemarks()));
    }

    @Test
    void usedWithoutAProjectIsAStockOutTaggedAsUsed() {
        UsedComponentsResponse.Entry e = service.record(use(5, null, "test jig", null), "admin");

        assertEquals(95, res.getQuantity());
        assertEquals("GENERAL", e.getKind());
        assertNull(e.getProjectId());
        assertEquals("USED", e.getReason());
        assertEquals(new BigDecimal("2.50"), e.getValue());
        verify(usageRepo, never()).save(any());
        ArgumentCaptor<InventoryTransaction> tx = ArgumentCaptor.forClass(InventoryTransaction.class);
        verify(txRepo).save(tx.capture());
        assertEquals("Used [USED] test jig", tx.getValue().getRemarks());
        assertEquals("Used from general stock · test jig", InventoryActivityService.usageDetail(tx.getValue().getRemarks()));
    }

    @Test
    void refusesMoreThanInStockADeletedPartAnOtherWithoutNoteAndAFutureDate() {
        assertThrows(InsufficientStockException.class, () -> service.record(use(101, "USED", null, null), "admin"));
        assertThrows(IllegalArgumentException.class, () -> service.record(use(1, "OTHER", "  ", 4L), "admin"));
        assertThrows(IllegalArgumentException.class, () -> service.record(use(1, "LOST?", null, null), "admin"));
        UseComponentRequest future = use(1, "USED", null, 4L);
        future.setUsageDate(LocalDate.now().plusDays(3));
        assertThrows(IllegalArgumentException.class, () -> service.record(future, "admin"));
        res.setStatus(ComponentStatus.ARCHIVED);
        assertThrows(IllegalArgumentException.class, () -> service.record(use(1, "USED", null, null), "admin"));
        // nothing was taken out
        assertEquals(100, res.getQuantity());
        verify(txRepo, never()).save(any());
    }

    @Test
    void theFolderListsProjectAndGeneralUsesWithTotalsPerReason() {
        ProjectComponentUsage u = ProjectComponentUsage.builder().id(1L).project(tms).component(res).quantityUsed(10)
                .remarks("[BROKEN] dropped").usageDate(LocalDate.now().minusDays(1)).createdAt(LocalDateTime.now()).build();
        ProjectComponentUsage legacy = ProjectComponentUsage.builder().id(2L).project(tms).component(res).quantityUsed(3)
                .remarks("assembled 3 boards").usageDate(LocalDate.now().minusDays(5)).createdAt(LocalDateTime.now()).build();
        InventoryTransaction general = InventoryTransaction.builder().id(9L).component(res).quantity(4)
                .transactionType(TransactionType.STOCK_OUT).remarks("Used [OTHER] given as sample").createdAt(LocalDateTime.now()).build();
        InventoryTransaction lookalike = InventoryTransaction.builder().id(8L).component(res).quantity(7)
                .transactionType(TransactionType.STOCK_OUT).remarks("Used [SOMETHING] else").createdAt(LocalDateTime.now()).build();
        when(usageRepo.findAllWithDetails(null)).thenReturn(List.of(legacy, u));
        when(txRepo.findByTransactionTypeAndRemarksStartingWith(eq(TransactionType.STOCK_OUT), eq("Used [")))
                .thenReturn(List.of(general, lookalike));
        when(stockRepo.findForProject(4L)).thenReturn(List.of());

        UsedComponentsResponse r = service.list(null);

        assertEquals(3, r.getCount());
        assertEquals(17, r.getUnits());
        assertEquals(1, r.getComponents());
        assertEquals(3, r.getUnitsByReason().get("USED"));
        assertEquals(10, r.getUnitsByReason().get("BROKEN"));
        assertEquals(4, r.getUnitsByReason().get("OTHER"));
        assertEquals(new BigDecimal("8.50"), r.getValue());
        // newest day first: today's general use, yesterday's breakage, then the old entry
        assertEquals(List.of("tx-9", "usage-1", "usage-2"), r.getEntries().stream().map(UsedComponentsResponse.Entry::getId).toList());
        assertEquals("assembled 3 boards", r.getEntries().get(2).getNote());
    }

    @Test
    void reasonTagsReadBack() {
        assertEquals(new UsageReason.Parsed(UsageReason.BROKEN, "x"), UsageReason.decode("[BROKEN] x"));
        assertEquals(new UsageReason.Parsed(UsageReason.OTHER, null), UsageReason.decode("[OTHER]"));
        assertEquals(new UsageReason.Parsed(UsageReason.USED, "[weird] text"), UsageReason.decode("[weird] text"));
        assertNull(UsageReason.decodeGeneral("Voice: \"Used 10 caps\""));
        assertEquals("Invoice deleted: SO289050", InventoryActivityService.usageDetail("Invoice deleted: SO289050"));
    }
}
