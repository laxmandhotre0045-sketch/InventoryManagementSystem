package com.company.inventory.entity;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * A return to a supplier or a scrap write-off (F25). Lines live in stock_return_lines and
 * are handled with plain SQL by StockReturnService.
 */
@Entity
@Table(name = "stock_returns")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class StockReturn extends TenantScoped {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Integer seq;

    @Column(name = "return_number", nullable = false, length = 30)
    private String returnNumber;

    /** SUPPLIER or SCRAP. */
    @Column(nullable = false, length = 20)
    private String kind;

    /** SENT → CREDITED / REPLACED / REJECTED for supplier returns; SCRAPPED for scrap. */
    @Column(nullable = false, length = 20)
    private String status;

    @Column(nullable = false, length = 30)
    private String reason;

    @Column(name = "warehouse_id")
    private Long warehouseId;

    @Column(name = "supplier_id")
    private Long supplierId;

    @Column(name = "supplier_name", length = 150)
    private String supplierName;

    /** Invoice, PO or RMA number the supplier knows this by. */
    @Column(length = 120)
    private String reference;

    @Column(length = 1000)
    private String notes;

    @Column(name = "credit_amount", precision = 15, scale = 2)
    private BigDecimal creditAmount;

    @Column(name = "settle_note", length = 500)
    private String settleNote;

    @Column(name = "settled_by", length = 120)
    private String settledBy;

    @Column(name = "settled_at")
    private LocalDateTime settledAt;

    @Column(name = "created_by", length = 120)
    private String createdBy;

    @Column(name = "created_at")
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @PrePersist
    void onCreate() {
        createdAt = LocalDateTime.now();
        updatedAt = createdAt;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = LocalDateTime.now();
    }

    /** How the audit log names this document. */
    public String getAuditLabel() {
        return returnNumber + ("SCRAP".equals(kind) ? " · Scrap" : " · Return to " + supplierName);
    }
}
