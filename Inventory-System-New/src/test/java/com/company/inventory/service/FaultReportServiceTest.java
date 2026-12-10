package com.company.inventory.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import com.company.inventory.dto.request.FaultCloseRequest;
import com.company.inventory.dto.request.FaultReportRequest;
import com.company.inventory.dto.response.FaultReportResponse;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.ComponentStatus;
import com.company.inventory.entity.Equipment;
import com.company.inventory.entity.FaultReport;
import com.company.inventory.entity.InventoryTransaction;
import com.company.inventory.entity.Permission;
import com.company.inventory.entity.StockReason;
import com.company.inventory.entity.TransactionType;
import com.company.inventory.exception.InsufficientStockException;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.EquipmentRepository;
import com.company.inventory.repository.FaultReportRepository;
import com.company.inventory.repository.InventoryTransactionRepository;
import com.company.inventory.repository.ProjectRepository;
import com.company.inventory.repository.UserRepository;

/** A faulty part is reported, a replacement taken, and the stock always adds up. */
class FaultReportServiceTest {

    private ComponentItem res;
    private ComponentItem res2;
    private Equipment meter;
    private ComponentRepository componentRepo;
    private EquipmentRepository equipmentRepo;
    private FaultReportRepository faultRepo;
    private InventoryTransactionRepository txRepo;
    private final List<InventoryTransaction> savedTx = new ArrayList<>();
    private final List<FaultReport> store = new ArrayList<>();
    private FaultReportService service;

    @BeforeEach
    void setUp() {
        res = ComponentItem.builder().id(10L).itemCode("C0010").componentName("RES 4K7 0603").rackNo("Y")
                .shelfNo(3).binNo(2).quantity(50).unitPrice(new BigDecimal("0.50")).status(ComponentStatus.ACTIVE).build();
        res2 = ComponentItem.builder().id(11L).itemCode("C0011").componentName("RES 4K7 0805")
                .quantity(5).unitPrice(new BigDecimal("0.80")).status(ComponentStatus.ACTIVE).build();
        meter = Equipment.builder().id(7L).itemCode("E0007").name("Fluke 87V").status("ACTIVE").location("Lab 2").build();

        componentRepo = mock(ComponentRepository.class);
        equipmentRepo = mock(EquipmentRepository.class);
        faultRepo = mock(FaultReportRepository.class);
        txRepo = mock(InventoryTransactionRepository.class);

        Map<Long, ComponentItem> parts = Map.of(10L, res, 11L, res2);
        when(componentRepo.lockAllById(anyCollection())).thenAnswer(inv -> {
            Collection<Long> ids = inv.getArgument(0);
            return ids.stream().filter(parts::containsKey).map(parts::get).toList();
        });
        when(componentRepo.findById(10L)).thenReturn(Optional.of(res));
        when(componentRepo.findById(11L)).thenReturn(Optional.of(res2));
        when(equipmentRepo.findById(7L)).thenReturn(Optional.of(meter));
        when(txRepo.save(any(InventoryTransaction.class))).thenAnswer(inv -> {
            InventoryTransaction t = inv.getArgument(0);
            t.setId(500L + savedTx.size());
            t.setCreatedAt(LocalDateTime.now());
            savedTx.add(t);
            return t;
        });
        when(faultRepo.save(any(FaultReport.class))).thenAnswer(inv -> {
            FaultReport f = inv.getArgument(0);
            if (f.getId() == null) {
                f.setId(1L + store.size());
                store.add(f);
            }
            return f;
        });
        when(faultRepo.lockById(any())).thenAnswer(inv -> store.stream().filter(f -> f.getId().equals(inv.getArgument(0))).findFirst());
        when(faultRepo.findByClientRequestId(any())).thenAnswer(inv -> store.stream()
                .filter(f -> inv.getArgument(0).equals(f.getClientRequestId())).findFirst());

        service = new FaultReportService(faultRepo, componentRepo, equipmentRepo, mock(ProjectRepository.class), txRepo,
                mock(UserRepository.class), mock(NotificationService.class));
    }

    @AfterEach
    void clearAuth() {
        SecurityContextHolder.clearContext();
    }

    private static FaultReportRequest componentFault(int qty) {
        FaultReportRequest r = new FaultReportRequest();
        r.setComponentId(10L);
        r.setQuantity(qty);
        r.setDescription("Open circuit, reads 0L");
        return r;
    }

    private static FaultReportRequest.Replacement replacement(Long componentId, Integer qty) {
        FaultReportRequest.Replacement x = new FaultReportRequest.Replacement();
        x.setComponentId(componentId);
        x.setQuantity(qty);
        return x;
    }

    private static void signedInWith(Permission... perms) {
        List<SimpleGrantedAuthority> auth = java.util.Arrays.stream(perms).map(p -> new SimpleGrantedAuthority(p.authority())).toList();
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken("akash@x.in", null, auth));
    }

    @Test
    void replacementOfTheSamePartTakesOnlyTheReplacementOutOfStock() {
        FaultReportRequest r = componentFault(2);
        r.setReplacement(replacement(null, null)); // same part, same quantity

        FaultReportResponse out = service.report(r, "akash@x.in");

        assertEquals(48, res.getQuantity());          // the faulty 2 were already out; 2 replacements taken
        assertEquals(FaultReport.REPLACED, out.getStatus());
        assertEquals("FLT-000001", out.getFaultNumber());
        assertEquals(1, savedTx.size());
        InventoryTransaction tx = savedTx.get(0);
        assertEquals(TransactionType.STOCK_OUT, tx.getTransactionType());
        assertEquals(StockReason.REPLACEMENT.name(), tx.getReason());
        assertEquals("FAULT", tx.getReferenceType());
        assertEquals(1L, tx.getReferenceId());
        assertTrue(tx.getRemarks().startsWith("Replacement for FLT-000001"));
        assertEquals("Y-S3-B2", out.getLocation());
        assertEquals(new BigDecimal("1.00"), out.getReplacementValue());
    }

    @Test
    void faultyUnitsStillInStockAreTakenOutTooWhenAsked() {
        FaultReportRequest r = componentFault(3);
        r.setRemoveFromStock(true);
        r.setReplacement(replacement(11L, 3));

        FaultReportResponse out = service.report(r, "akash@x.in");

        assertEquals(47, res.getQuantity());   // 3 faulty out of the drawer
        assertEquals(2, res2.getQuantity());   // 3 replacements of the other part
        assertTrue(out.isRemovedFromStock());
        assertEquals(StockReason.ADJUST_DAMAGED.name(), savedTx.get(0).getReason());
        assertEquals(StockReason.REPLACEMENT.name(), savedTx.get(1).getReason());
        assertEquals("RES 4K7 0805", out.getReplacementName());
    }

    @Test
    void notEnoughForTheReplacementChangesNothing() {
        FaultReportRequest r = componentFault(1);
        r.setReplacement(replacement(11L, 6)); // only 5 in stock

        assertThrows(InsufficientStockException.class, () -> service.report(r, "akash@x.in"));
        assertEquals(5, res2.getQuantity());
        verify(componentRepo, never()).save(any());
        assertTrue(savedTx.isEmpty());
    }

    @Test
    void removingAndReplacingTheSamePartMustFitTheStockTogether() {
        res.setQuantity(4);
        FaultReportRequest r = componentFault(3);
        r.setRemoveFromStock(true);
        r.setReplacement(replacement(null, 3)); // 3 + 3 > 4

        assertThrows(InsufficientStockException.class, () -> service.report(r, "akash@x.in"));
        assertEquals(4, res.getQuantity());
        assertTrue(savedTx.isEmpty());
    }

    @Test
    void theSameRequestTwiceTakesStockOnce() {
        FaultReportRequest r = componentFault(1);
        r.setClientRequestId("req-1");
        r.setReplacement(replacement(null, 1));

        service.report(r, "akash@x.in");
        FaultReportResponse again = service.report(r, "akash@x.in");

        assertTrue(again.isReplayed());
        assertEquals(49, res.getQuantity());
        assertEquals(1, savedTx.size());
    }

    @Test
    void sourceMustBeAnIssueOfTheSamePart() {
        InventoryTransaction other = InventoryTransaction.builder().id(90L).component(res2)
                .transactionType(TransactionType.STOCK_OUT).quantity(1).build();
        when(txRepo.findById(90L)).thenReturn(Optional.of(other));
        FaultReportRequest r = componentFault(1);
        r.setSourceTransactionId(90L);

        assertThrows(IllegalArgumentException.class, () -> service.report(r, "akash@x.in"));
    }

    @Test
    void equipmentGoesToMaintenanceAndBackWhenRepaired() {
        FaultReportRequest r = new FaultReportRequest();
        r.setItemType("EQUIPMENT");
        r.setEquipmentId(7L);
        r.setDescription("Display dead");

        FaultReportResponse out = service.report(r, "onkar@x.in");
        assertEquals("MAINTENANCE", meter.getStatus());
        assertEquals(FaultReport.OPEN, out.getStatus());
        assertEquals(1, out.getQuantity());

        FaultCloseRequest close = new FaultCloseRequest();
        close.setResolution("repaired");
        FaultReportResponse closed = service.close(out.getId(), close, "admin@x.in");
        assertEquals("ACTIVE", meter.getStatus());
        assertEquals(FaultReport.CLOSED, closed.getStatus());
        assertEquals("Repaired", closed.getResolutionLabel());
        assertTrue(savedTx.isEmpty()); // equipment is never counted in stock
    }

    @Test
    void scrappedEquipmentIsRetired() {
        assertEquals("RETIRED", FaultReportService.equipmentStatusAfter("SCRAPPED", "ACTIVE"));
        assertEquals("INACTIVE", FaultReportService.equipmentStatusAfter("RETURNED_TO_SUPPLIER", "ACTIVE"));
        assertEquals("ACTIVE", FaultReportService.equipmentStatusAfter("NO_FAULT_FOUND", "MAINTENANCE"));
        assertEquals("INACTIVE", FaultReportService.equipmentStatusAfter("REPAIRED", "INACTIVE"));
    }

    @Test
    void repairedPartsCanGoBackIntoStock() {
        FaultReportResponse out = service.report(componentFault(2), "akash@x.in");
        FaultCloseRequest close = new FaultCloseRequest();
        close.setResolution("REPAIRED");
        close.setReturnToStock(true);

        FaultReportResponse closed = service.close(out.getId(), close, "admin@x.in");

        assertEquals(52, res.getQuantity());
        assertEquals(TransactionType.STOCK_IN, savedTx.get(0).getTransactionType());
        assertEquals(savedTx.get(0).getId(), closed.getRestockTransactionId());
    }

    @Test
    void scrappedPartsDoNotGoBackIntoStock() {
        FaultReportResponse out = service.report(componentFault(2), "akash@x.in");
        FaultCloseRequest close = new FaultCloseRequest();
        close.setResolution("SCRAPPED");
        close.setReturnToStock(true);

        assertThrows(IllegalArgumentException.class, () -> service.close(out.getId(), close, "admin@x.in"));
        assertEquals(50, res.getQuantity());
    }

    @Test
    void aReportIsReplacedOnlyOnce() {
        FaultReportResponse out = service.report(componentFault(1), "akash@x.in");
        service.replace(out.getId(), replacement(null, 1), "akash@x.in");

        assertThrows(IllegalArgumentException.class, () -> service.replace(out.getId(), replacement(null, 1), "akash@x.in"));
        assertEquals(49, res.getQuantity());
        verify(txRepo, times(1)).save(any());
    }

    @Test
    void viewOnlyUsersCannotTakeReplacements() {
        signedInWith(Permission.COMPONENTS_VIEW, Permission.COMPONENTS_EDIT);
        FaultReportRequest r = componentFault(1);
        r.setReplacement(replacement(null, 1));

        assertThrows(AccessDeniedException.class, () -> service.report(r, "viewer@x.in"));
        assertEquals(50, res.getQuantity());

        // ...but may still report the fault itself.
        FaultReportResponse ok = service.report(componentFault(1), "viewer@x.in");
        assertEquals(FaultReport.OPEN, ok.getStatus());
        assertNull(ok.getReplacementName());
        assertFalse(ok.isRemovedFromStock());
    }
}
