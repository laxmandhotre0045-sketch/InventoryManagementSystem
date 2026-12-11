package com.company.inventory.entity;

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
 * A stock count sheet (F16). Status OPEN → POSTED, or CANCELLED. Its lines live in
 * stock_count_lines and are handled with plain SQL by StockCountService.
 */
@Entity
@Table(name = "stock_counts")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class StockCount extends TenantScoped {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Integer seq;

    @Column(name = "count_number", nullable = false, length = 30)
    private String countNumber;

    @Column(nullable = false, length = 150)
    private String name;

    @Column(nullable = false, length = 20)
    private String status;

    @Column(name = "warehouse_id")
    private Long warehouseId;

    /** Human description of what was included, e.g. "Category: ICs · Class A". */
    @Column(length = 200)
    private String scope;

    /** Blind count: counters don't see the expected quantity. */
    @Column(nullable = false)
    @Builder.Default
    private Boolean blind = Boolean.FALSE;

    @Column(length = 1000)
    private String notes;

    @Column(name = "created_by", length = 120)
    private String createdBy;

    @Column(name = "posted_by", length = 120)
    private String postedBy;

    @Column(name = "posted_at")
    private LocalDateTime postedAt;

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

    /** How the audit log names this count. */
    public String getAuditLabel() {
        return countNumber + " · " + name;
    }
}
