package com.company.inventory.entity;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * One confirmed pick: a trip to the drawers that took parts out of stock.
 * Each line wrote a STOCK_OUT {@link InventoryTransaction}; see V4__storage_picks.sql.
 */
@Entity
@Table(name = "storage_picks")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class StoragePick extends TenantScoped {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Random id from the browser; the same id twice returns the first pick unchanged. */
    @Column(name = "client_request_id", length = 64)
    private String clientRequestId;

    /** Work order / job / project number the parts were picked for (optional). */
    @Column(length = 80)
    private String reference;

    @Column(length = 500)
    private String note;

    @Column(name = "picked_by", nullable = false, length = 120)
    private String pickedBy;

    @Column(name = "line_count", nullable = false)
    private Integer lineCount;

    @Column(name = "total_quantity", nullable = false)
    private Integer totalQuantity;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @OneToMany(mappedBy = "pick", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("lineNo ASC")
    @Builder.Default
    private List<StoragePickLine> lines = new ArrayList<>();

    @PrePersist
    public void prePersist() {
        if (createdAt == null) createdAt = LocalDateTime.now();
    }

    /** Human-readable number shown in the app and on exports, e.g. PK-000042. */
    public String getPickNumber() {
        return id == null ? null : String.format("PK-%06d", id);
    }
}
