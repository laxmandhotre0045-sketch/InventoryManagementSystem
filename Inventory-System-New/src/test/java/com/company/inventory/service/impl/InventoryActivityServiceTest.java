package com.company.inventory.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import com.company.inventory.dto.response.InventoryActivityReport;
import com.company.inventory.dto.response.InventoryActivityReport.Event;
import com.company.inventory.entity.AuditLog;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.InventoryTransaction;
import com.company.inventory.entity.NotificationSeverity;
import com.company.inventory.entity.NotificationType;
import com.company.inventory.entity.TransactionType;
import com.company.inventory.entity.User;
import com.company.inventory.repository.AuditLogRepository;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.EquipmentRepository;
import com.company.inventory.repository.InventoryTransactionRepository;
import com.company.inventory.repository.ProjectRepository;
import com.company.inventory.repository.ProjectStockRepository;
import com.company.inventory.repository.PurchaseItemRepository;
import com.company.inventory.repository.PurchaseRepository;
import com.company.inventory.repository.SupplierRepository;
import com.company.inventory.repository.UserRepository;
import com.company.inventory.service.NotificationService;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;

/** The inventory report lists deleted purchases with their components and who deleted them. */
class InventoryActivityServiceTest {

    private final LocalDateTime deletedAt = LocalDateTime.now().minusDays(1);
    private final ComponentItem module = ComponentItem.builder().id(500L).itemCode("CMP-0500")
            .componentName("HLK-5M05 POWER MODULE").quantity(0).build();

    private InventoryTransactionRepository txRepo;
    private PurchaseRepository purchaseRepo;
    private ComponentRepository componentRepo;
    private AuditLogRepository auditRepo;
    private NotificationService notifications;
    private PurchaseBinService bin;
    private InventoryActivityService service;
    private AuditLog binLog;

    @BeforeEach
    void setUp() {
        txRepo = mock(InventoryTransactionRepository.class);
        purchaseRepo = mock(PurchaseRepository.class);
        componentRepo = mock(ComponentRepository.class);
        auditRepo = mock(AuditLogRepository.class);
        notifications = mock(NotificationService.class);
        UserRepository users = mock(UserRepository.class);
        when(users.findByEmail("nikita@sensovibe.in"))
                .thenReturn(Optional.of(User.builder().username("Nikita").email("nikita@sensovibe.in").build()));
        when(users.findByEmail("someone@else.in")).thenReturn(Optional.empty());
        when(users.findByUsername(any())).thenReturn(Optional.empty());

        ObjectMapper mapper = new ObjectMapper().findAndRegisterModules()
                .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
        bin = new PurchaseBinService(purchaseRepo, mock(PurchaseItemRepository.class), componentRepo, txRepo,
                mock(EquipmentRepository.class), mock(ProjectStockRepository.class), mock(ProjectRepository.class),
                mock(SupplierRepository.class), auditRepo, new JdbcTemplate(), mapper, notifications);
        service = new InventoryActivityService(txRepo, purchaseRepo, componentRepo, auditRepo, users, bin, notifications);

        PurchaseBinService.Snapshot s = new PurchaseBinService.Snapshot();
        s.purchase = new PurchaseBinService.PurchaseData();
        s.purchase.id = 10L;
        s.purchase.invoiceNumber = "SO289050";
        s.purchase.supplierName = "MACFOS LIMITED";
        s.purchase.totalAmount = new BigDecimal("20100.03");
        s.purchase.createdAt = deletedAt.minusHours(5);
        s.purchase.createdBy = "someone@else.in";
        s.items.add(item(25L, 18L, "RES 220E 0603", 2000));
        s.items.add(item(26L, 500L, "HLK-5M05 POWER MODULE", 20));
        s.componentsRemoved = true;
        PurchaseBinService.StockData d = new PurchaseBinService.StockData();
        d.componentId = 500L;
        d.componentName = "HLK-5M05 POWER MODULE";
        d.quantity = 20;
        d.archived = true;
        s.stock.add(d);
        binLog = AuditLog.builder().id(3L).action(PurchaseBinService.IN_BIN).entityType("PURCHASE").entityId(10L)
                .user("nikita@sensovibe.in").timestamp(deletedAt).description(bin.encode(s)).build();

        when(auditRepo.findByActionIn(any())).thenReturn(List.of(binLog));
        when(auditRepo.findByTimestampBetween(any(), any())).thenReturn(List.of(binLog));
        when(txRepo.findByCreatedAtBetween(any(), any())).thenReturn(List.of(InventoryTransaction.builder().id(77L)
                .component(module).transactionType(TransactionType.STOCK_OUT).quantity(20)
                .remarks("Invoice deleted: SO289050").createdBy("nikita@sensovibe.in").createdAt(deletedAt).build()));
        when(purchaseRepo.findByCreatedAtBetween(any(), any())).thenReturn(List.of());
        when(componentRepo.findByCreatedAtBetween(any(), any())).thenReturn(List.of());
    }

    @AfterEach
    void clearUser() {
        SecurityContextHolder.clearContext();
    }

    private static PurchaseBinService.ItemData item(long id, long componentId, String name, int qty) {
        PurchaseBinService.ItemData it = new PurchaseBinService.ItemData();
        it.id = id;
        it.componentId = componentId;
        it.componentName = name;
        it.quantity = qty;
        it.unitPrice = BigDecimal.ONE;
        it.totalPrice = BigDecimal.valueOf(qty);
        return it;
    }

    private Event only(InventoryActivityReport r, String kind) {
        List<Event> found = r.getEvents().stream().filter(e -> kind.equals(e.getKind())).toList();
        assertEquals(1, found.size(), kind);
        return found.get(0);
    }

    @Test
    void aDeletedPurchaseShowsItsComponentsAndWhoDeletedIt() {
        InventoryActivityReport r = service.report(null, null);

        Event del = only(r, "PURCHASE_DELETED");
        assertEquals("SO289050", del.getInvoiceNumber());
        assertEquals("nikita@sensovibe.in", del.getUser());
        assertEquals("Nikita", del.getUserName());
        assertEquals("IN_BIN", del.getBinStatus());
        assertEquals(6, del.getDaysLeft());
        assertEquals(20, del.getUnitsRemoved());
        assertEquals(2, del.getLines().size());
        assertNull(del.getLines().get(0).getRemovedFromStock()); // resistor stayed in stock
        assertEquals(20, del.getLines().get(1).getRemovedFromStock());
        assertTrue(del.getLines().get(1).getArchived());
        assertEquals(deletedAt.atZone(ZoneId.systemDefault()).toOffsetDateTime(), del.getAt());

        // it was recorded earlier in the period too: that shows, marked as later deleted
        Event rec = only(r, "PURCHASE_RECORDED");
        assertEquals("Later deleted", rec.getDetail());
        assertEquals("someone@else.in", rec.getUser());
        assertNull(rec.getUserName());
        assertNull(rec.getLines().get(1).getRemovedFromStock());

        Event out = only(r, "STOCK_OUT");
        assertEquals("HLK-5M05 POWER MODULE", out.getComponentName());
        assertEquals("Invoice deleted: SO289050", out.getDetail());

        // newest first
        assertEquals("PURCHASE_RECORDED", r.getEvents().get(r.getEvents().size() - 1).getKind());
    }

    @Test
    void restoredAndExpiredDeletionsKeepTheirComponents() {
        binLog.setAction(PurchaseBinService.RESTORED);
        assertEquals("RESTORED", only(service.report(null, null), "PURCHASE_DELETED").getBinStatus());

        binLog.setAction(PurchaseBinService.IN_BIN);
        binLog.setTimestamp(LocalDateTime.now().minusDays(8));
        Event del = only(service.report(OffsetDateTime.now().minusDays(20), null), "PURCHASE_DELETED");
        assertEquals("EXPIRED", del.getBinStatus());
        assertEquals(2, del.getLines().size());
    }

    @Test
    void anOldSummaryOnlyEntryStillShows() {
        binLog.setAction(PurchaseBinService.EXPIRED);
        binLog.setDescription("Invoice X from Y (1.00) — deleted; removed from the bin after 7 days");
        Event del = only(service.report(null, null), "PURCHASE_DELETED");
        assertEquals("EXPIRED", del.getBinStatus());
        assertEquals(binLog.getDescription(), del.getDetail());
        assertEquals(10L, del.getPurchaseId());
    }

    @Test
    void componentDeletionIsRecordedWithTheUserAndNotified() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("nikita@sensovibe.in", null, List.of()));
        when(auditRepo.save(any(AuditLog.class))).thenAnswer(inv -> inv.getArgument(0));

        service.componentDeleted(module);

        ArgumentCaptor<AuditLog> log = ArgumentCaptor.forClass(AuditLog.class);
        verify(auditRepo).save(log.capture());
        assertEquals(InventoryActivityService.COMPONENT_DELETED, log.getValue().getAction());
        assertEquals("nikita@sensovibe.in", log.getValue().getUser());
        assertEquals(500L, log.getValue().getEntityId());
        verify(notifications).notify(eq(NotificationType.SYSTEM), eq(NotificationSeverity.WARNING),
                eq("Component deleted"), any(), eq("COMPONENT"), eq(500L));
    }

    @Test
    void rejectsABackwardsOrTooLongPeriod() {
        OffsetDateTime now = OffsetDateTime.now();
        assertThrows(IllegalArgumentException.class, () -> service.report(now, now.minusDays(1)));
        assertThrows(IllegalArgumentException.class, () -> service.report(now.minusDays(500), now));
    }
}
