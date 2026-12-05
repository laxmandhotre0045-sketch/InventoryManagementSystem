package com.company.inventory.audit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

import com.company.inventory.entity.ComponentCategory;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.StockReason;
import com.company.inventory.entity.StoragePick;
import com.company.inventory.entity.TransactionType;

class LedgerAndAuditTest {

    @Test
    void reasonIsInferredFromTheRemarksEachWriterLeaves() {
        assertEquals(StockReason.PURCHASE, StockReason.infer(TransactionType.STOCK_IN, "Invoice stock in: INV-1"));
        assertEquals(StockReason.PURCHASE, StockReason.infer(TransactionType.STOCK_IN, "Purchase stock in: INV-2"));
        assertEquals(StockReason.PURCHASE_REMOVED, StockReason.infer(TransactionType.STOCK_OUT, "Invoice deleted: INV-1"));
        assertEquals(StockReason.PURCHASE_RESTORED, StockReason.infer(TransactionType.STOCK_IN, "Invoice restored from bin: X"));
        assertEquals(StockReason.PROJECT_ISSUE, StockReason.infer(TransactionType.STOCK_OUT, "Project usage: Drone [USED]"));
        assertEquals(StockReason.PROJECT_PURCHASE, StockReason.infer(TransactionType.STOCK_IN, "Bought for project: Drone"));
        assertEquals(StockReason.PICK, StockReason.infer(TransactionType.STOCK_OUT, "Storage pick PK-0003 · R1"));
        assertEquals(StockReason.USED, StockReason.infer(TransactionType.STOCK_OUT, "Used [BROKEN] fell"));
        assertEquals(StockReason.MANUAL_IN, StockReason.infer(TransactionType.STOCK_IN, null));
        assertEquals(StockReason.MANUAL_OUT, StockReason.infer(TransactionType.STOCK_OUT, "for repair"));
    }

    @Test
    void onlyAdjustReasonsCanBeChosenByHand() {
        assertTrue(StockReason.isManualAdjustment(StockReason.ADJUST_DAMAGED));
        assertFalse(StockReason.isManualAdjustment(StockReason.EDIT));
        assertFalse(StockReason.isManualAdjustment(StockReason.PURCHASE));
        assertEquals(StockReason.ADJUST_LOST, StockReason.parse("adjust_lost"));
        assertNull(StockReason.parse("nope"));
    }

    @Test
    void auditTypeCodesAreReadable() {
        assertEquals("COMPONENT", AuditTrailListener.typeCode(ComponentItem.class));
        assertEquals("CATEGORY", AuditTrailListener.typeCode(ComponentCategory.class));
        assertEquals("STORAGE_PICK", AuditTrailListener.typeCode(StoragePick.class));
    }

    @Test
    void labelUsesNameAndItemCode() {
        AuditTrailListener listener = new AuditTrailListener(null, null);
        ComponentItem c = new ComponentItem();
        c.setComponentName("Relay SPDT 12V");
        c.setItemCode("C0012");
        assertEquals("Relay SPDT 12V (C0012)", listener.label(c));
    }
}
