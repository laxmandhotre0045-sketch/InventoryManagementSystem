package com.company.inventory.entity;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** An order placed with a supplier (F21). Lines are received, possibly in several deliveries. */
@Entity
@Table(name = "purchase_orders")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PurchaseOrder extends TenantScoped {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Running number within the company; po_number is its printable form. */
    @Column(nullable = false)
    private Integer seq;

    @Column(name = "po_number", nullable = false, length = 30)
    private String poNumber;

    @Column(name = "supplier_id")
    private Long supplierId;

    /** Copied at the time of ordering, so a renamed supplier doesn't rewrite old orders. */
    @Column(name = "supplier_name", length = 150)
    private String supplierName;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private PurchaseOrderStatus status;

    private LocalDate orderDate;
    private LocalDate expectedDate;

    /** Location the goods are expected at (receiving can still choose another). */
    @Column(name = "warehouse_id")
    private Long warehouseId;

    @Column(length = 1000)
    private String notes;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal subtotal;

    @Column(name = "tax_amount", nullable = false, precision = 15, scale = 2)
    private BigDecimal taxAmount;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal total;

    @Column(length = 120)
    private String createdBy;
    @Column(length = 120)
    private String approvedBy;
    private LocalDateTime approvedAt;
    private LocalDateTime sentAt;
    private LocalDateTime receivedAt;
    private LocalDateTime closedAt;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    @OneToMany(mappedBy = "purchaseOrder", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("sortOrder ASC, id ASC")
    @Builder.Default
    private List<PurchaseOrderLine> lines = new ArrayList<>();

    @PrePersist
    void prePersist() {
        createdAt = LocalDateTime.now();
        updatedAt = createdAt;
        if (status == null) status = PurchaseOrderStatus.DRAFT;
        if (subtotal == null) subtotal = BigDecimal.ZERO;
        if (taxAmount == null) taxAmount = BigDecimal.ZERO;
        if (total == null) total = BigDecimal.ZERO;
    }

    @PreUpdate
    void preUpdate() {
        updatedAt = LocalDateTime.now();
    }

    /** Re-adds up the totals from the lines. */
    public void recalculate() {
        BigDecimal sub = BigDecimal.ZERO;
        BigDecimal tax = BigDecimal.ZERO;
        for (PurchaseOrderLine l : lines) {
            BigDecimal net = l.getUnitPrice().multiply(BigDecimal.valueOf(l.getQuantity()));
            BigDecimal t = net.multiply(l.getTaxPercent()).divide(BigDecimal.valueOf(100), 2, java.math.RoundingMode.HALF_UP);
            l.setLineTotal(net.add(t).setScale(2, java.math.RoundingMode.HALF_UP));
            sub = sub.add(net);
            tax = tax.add(t);
        }
        subtotal = sub.setScale(2, java.math.RoundingMode.HALF_UP);
        taxAmount = tax.setScale(2, java.math.RoundingMode.HALF_UP);
        total = subtotal.add(taxAmount);
    }

    /** How the audit log names this order. */
    public String getAuditLabel() {
        return getName();
    }

    public String getName() {
        return poNumber + (supplierName == null ? "" : " · " + supplierName);
    }
}
