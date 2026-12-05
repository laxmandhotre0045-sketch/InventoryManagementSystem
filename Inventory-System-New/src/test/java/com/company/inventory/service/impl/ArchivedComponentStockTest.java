package com.company.inventory.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.company.inventory.dto.request.ConfirmInvoiceItemRequest;
import com.company.inventory.dto.request.ConfirmInvoiceRequest;
import com.company.inventory.dto.request.ItemResolution;
import com.company.inventory.dto.request.StockInRequest;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.ComponentStatus;
import com.company.inventory.entity.Purchase;
import com.company.inventory.mapper.InventoryTransactionMapper;
import com.company.inventory.mapper.PurchaseMapper;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.EquipmentRepository;
import com.company.inventory.repository.InventoryTransactionRepository;
import com.company.inventory.repository.ProjectRepository;
import com.company.inventory.repository.PurchaseItemRepository;
import com.company.inventory.repository.PurchaseRepository;
import com.company.inventory.repository.SupplierRepository;
import com.company.inventory.service.ComponentCategoryService;
import com.company.inventory.service.FileStorageService;
import com.company.inventory.service.InvoiceExtractionService;
import com.company.inventory.service.ItemCodeGenerator;
import com.company.inventory.service.SpecificationService;

/**
 * Stock never sits on a deleted (archived) component: SO289050 was deleted, its new
 * components archived, then the invoice was entered again — the lines reused those
 * components by name and received 2001 units into parts the Components page hides.
 */
class ArchivedComponentStockTest {

    private static final String NAME = "[R241062] CR0402-FX-10R0GLF-BOURNS-RES, 10R, 0.0625W, 1%, THICK FILM, 0402";

    private ComponentRepository componentRepo;
    private InventoryTransactionRepository transactionRepo;
    private PurchaseServiceImpl purchases;
    private ComponentItem archived;

    @BeforeEach
    void setUp() {
        componentRepo = mock(ComponentRepository.class);
        transactionRepo = mock(InventoryTransactionRepository.class);
        PurchaseRepository purchaseRepo = mock(PurchaseRepository.class);
        when(purchaseRepo.save(any(Purchase.class))).thenAnswer(inv -> {
            Purchase p = inv.getArgument(0);
            p.setId(13L);
            return p;
        });
        purchases = new PurchaseServiceImpl(purchaseRepo, mock(PurchaseItemRepository.class),
                componentRepo, transactionRepo, mock(SupplierRepository.class), mock(FileStorageService.class),
                mock(PurchaseMapper.class), mock(InvoiceExtractionService.class), mock(EquipmentRepository.class),
                mock(ItemCodeGenerator.class), mock(ComponentCategoryService.class), mock(SpecificationService.class),
                mock(ProjectRepository.class), mock(ProjectStockService.class));
        archived = ComponentItem.builder().id(495L).itemCode("C0370").componentName(NAME)
                .quantity(0).status(ComponentStatus.ARCHIVED).build();
        when(componentRepo.findById(495L)).thenReturn(Optional.of(archived));
        when(componentRepo.findByComponentName(NAME)).thenReturn(Optional.of(archived));
    }

    private static ConfirmInvoiceRequest invoice(ConfirmInvoiceItemRequest line) {
        line.setQuantity(2001);
        line.setUnitPrice(new BigDecimal("0.32"));
        ConfirmInvoiceRequest req = new ConfirmInvoiceRequest();
        req.setSupplierName("MACFOS LIMITED");
        req.setInvoiceNumber("SO289050");
        req.setItems(List.of(line));
        return req;
    }

    @Test
    void reEnteringADeletedInvoiceBringsItsComponentsBack() {
        ConfirmInvoiceItemRequest line = new ConfirmInvoiceItemRequest();
        line.setResolution(ItemResolution.NEW_COMPONENT);
        line.setName(NAME);

        purchases.confirmInvoicePurchase(invoice(line), "admin");

        assertEquals(ComponentStatus.ACTIVE, archived.getStatus());
        assertEquals(2001, archived.getQuantity());
        verify(componentRepo).save(archived);
    }

    @Test
    void addingAnInvoiceLineToAnArchivedComponentBringsItBack() {
        ConfirmInvoiceItemRequest line = new ConfirmInvoiceItemRequest();
        line.setResolution(ItemResolution.EXISTING_COMPONENT);
        line.setComponentId(495L);

        purchases.confirmInvoicePurchase(invoice(line), "admin");

        assertEquals(ComponentStatus.ACTIVE, archived.getStatus());
        assertEquals(2001, archived.getQuantity());
    }

    @Test
    void manualStockInBringsAnArchivedComponentBack() {
        com.company.inventory.service.WarehouseService locations = mock(com.company.inventory.service.WarehouseService.class);
        org.mockito.Mockito.when(locations.resolve(org.mockito.ArgumentMatchers.any())).thenReturn(
                com.company.inventory.entity.Warehouse.builder().id(1L).name("Main store").isDefault(true).active(true).build());
        InventoryTransactionServiceImpl stock = new InventoryTransactionServiceImpl(transactionRepo, componentRepo,
                mock(InventoryTransactionMapper.class), locations);
        StockInRequest req = new StockInRequest();
        req.setComponentId(495L);
        req.setQuantity(10);

        stock.stockIn(req, "admin");

        assertEquals(ComponentStatus.ACTIVE, archived.getStatus());
        assertEquals(10, archived.getQuantity());
    }

    @Test
    void receivingLeavesOtherStatusesAlone() {
        ComponentItem inactive = ComponentItem.builder().quantity(3).status(ComponentStatus.INACTIVE).build();
        assertFalse(inactive.receiveStock(2));
        assertEquals(ComponentStatus.INACTIVE, inactive.getStatus());
        assertEquals(5, inactive.getQuantity());
        assertTrue(archived.receiveStock(1));
    }
}
