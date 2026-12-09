package com.company.inventory.entity;

import java.time.LocalDate;
import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "inventory_transactions")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class InventoryTransaction extends TenantScoped {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "component_id", nullable = false)
    private ComponentItem component;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    private TransactionType transactionType;

    @Column(nullable = false)
    private Integer quantity;

    @Column(columnDefinition = "TEXT")
    private String remarks;

    private LocalDate transactionDate;

    @Column(length = 120)
    private String createdBy;

    /** Why the stock moved ({@link StockReason} name); inferred from remarks when not set. */
    @Column(length = 40)
    private String reason;

    /** The document behind the movement, e.g. PROJECT 12 or PURCHASE 40 (optional). */
    @Column(name = "reference_type", length = 40)
    private String referenceType;

    @Column(name = "reference_id")
    private Long referenceId;

    /** Unit price of the part when it moved, so the ledger can show the value of each movement. */
    @Column(name = "unit_cost", precision = 15, scale = 2)
    private java.math.BigDecimal unitCost;

    /** Location the stock moved at (F11). Filled with the company's default location when left empty. */
    @Column(name = "warehouse_id")
    private Long warehouseId;

    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    @PrePersist
    public void prePersist() {
        createdAt = LocalDateTime.now();
        updatedAt = createdAt;
        if (transactionDate == null) {
            transactionDate = LocalDate.now();
        }
        if (reason == null) {
            reason = StockReason.infer(transactionType, remarks).name();
        }
        if (warehouseId == null) {
            warehouseId = com.company.inventory.service.WarehouseDirectory.defaultForCurrentCompany();
        }
        if (unitCost == null && component != null) {
            unitCost = component.getUnitPrice();
        }
    }

    @PreUpdate
    public void preUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
