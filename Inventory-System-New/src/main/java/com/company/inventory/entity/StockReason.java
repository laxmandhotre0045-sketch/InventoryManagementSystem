package com.company.inventory.entity;

/**
 * Why stock moved. Stored in {@code inventory_transactions.reason} next to the IN/OUT
 * direction, so the stock ledger can say "Purchase INV-104" or "Damaged" instead of only
 * "Stock out".
 *
 * <p>Writers that do not set a reason get one inferred from their remarks
 * ({@link #infer}); V6 back-filled older rows with the same rules.</p>
 */
public enum StockReason {

    OPENING("Opening stock", false),
    PURCHASE("Purchase received", false),
    PURCHASE_REMOVED("Purchase deleted", false),
    PURCHASE_RESTORED("Purchase restored", false),
    PROJECT_PURCHASE("Bought for project", false),
    PROJECT_ISSUE("Issued to project", false),
    PICK("Storage pick", false),
    USED("Used / consumed", false),
    /** Taken to replace a part that turned out faulty (see FaultReport). */
    REPLACEMENT("Replacement for a faulty part", false),
    /** Sent back to the supplier (see StockReturn). */
    RETURN_SUPPLIER("Returned to supplier", false),
    /** Replacement parts the supplier sent for a return. */
    RETURN_REPLACEMENT("Replacement from supplier", false),
    /** The supplier refused a return and sent the same parts back. */
    RETURN_REJECTED("Return rejected, back in stock", false),
    /** Delivered against a stock reservation (F14). */
    RESERVATION("Delivered against a reservation", false),
    /** Parts used to build a kit, and the kits it made (F18). */
    KIT_BUILD("Kit assembled", false),
    /** A kit broken back into its parts (F18). */
    KIT_BREAK("Kit broken down", false),
    /** Shipped to a customer on a sales order (F23). */
    SALE("Sold / shipped to customer", false),
    MANUAL_IN("Stock in", false),
    MANUAL_OUT("Stock out", false),
    TRANSFER_IN("Transfer in", false),
    TRANSFER_OUT("Transfer out", false),
    EDIT("Quantity edited", true),
    ADJUST_COUNT("Stock count correction", true),
    ADJUST_DAMAGED("Damaged", true),
    ADJUST_LOST("Lost / missing", true),
    ADJUST_FOUND("Found", true),
    ADJUST_EXPIRED("Expired", true),
    ADJUST_OTHER("Other adjustment", true),
    /** Written off on a scrap document (see StockReturn). */
    SCRAP("Scrapped / written off", true),
    /** Quantity set by an Excel / CSV import. */
    IMPORT("Imported from a spreadsheet", true);

    private final String label;
    private final boolean adjustment;

    StockReason(String label, boolean adjustment) {
        this.label = label;
        this.adjustment = adjustment;
    }

    public String getLabel() {
        return label;
    }

    /** True for corrections (not real receipts or issues): counts, damage, loss, edits. */
    public boolean isAdjustment() {
        return adjustment;
    }

    /** Reasons a person may pick in the "Adjust stock" dialog. */
    public static boolean isManualAdjustment(StockReason r) {
        return r != null && r.name().startsWith("ADJUST_");
    }

    /** Reason for a movement written without one, read from the remarks its writer leaves. */
    public static StockReason infer(TransactionType type, String remarks) {
        String r = remarks == null ? "" : remarks;
        if (r.startsWith("Invoice stock in:") || r.startsWith("Purchase stock in:")) return PURCHASE;
        if (r.startsWith("Invoice deleted:")) return PURCHASE_REMOVED;
        if (r.startsWith("Invoice restored from bin:")) return PURCHASE_RESTORED;
        if (r.startsWith("Bought for project:")) return PROJECT_PURCHASE;
        if (r.startsWith("Project usage:")) return PROJECT_ISSUE;
        if (r.startsWith("Storage pick ")) return PICK;
        if (r.startsWith("Used [")) return USED;
        if (r.startsWith("Replacement for FLT-")) return REPLACEMENT;
        if (r.startsWith("Reservation RSV-")) return RESERVATION;
        if (r.startsWith("Sales order SO-")) return SALE;
        if (r.startsWith("Kit build KB-")) return KIT_BUILD;
        if (r.startsWith("Kit breakdown KB-")) return KIT_BREAK;
        return type == TransactionType.STOCK_IN ? MANUAL_IN : MANUAL_OUT;
    }

    public static StockReason parse(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return valueOf(value.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
