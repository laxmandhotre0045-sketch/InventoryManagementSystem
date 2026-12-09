package com.company.inventory.entity;

/** Life of a purchase order (F21). */
public enum PurchaseOrderStatus {
    /** Being prepared; can be edited or deleted. */
    DRAFT,
    /** Approved; ready to send. */
    APPROVED,
    /** Sent to the supplier; waiting for the goods. */
    SENT,
    /** Some of the goods have arrived. */
    PARTIAL,
    /** Everything has arrived. */
    RECEIVED,
    /** Stopped before anything arrived. */
    CANCELLED,
    /** Stopped after a partial delivery; the rest will not come. */
    CLOSED;

    public boolean isOpen() {
        return this == APPROVED || this == SENT || this == PARTIAL;
    }

    public boolean canReceive() {
        return isOpen();
    }
}
