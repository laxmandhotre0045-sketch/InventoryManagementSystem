package com.company.inventory.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * One part taken in a {@link StoragePick}. Name, item code and drawer are copied at pick
 * time so the history stays true after the part is renamed or moved.
 */
@Entity
@Table(name = "storage_pick_lines")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class StoragePickLine extends TenantScoped {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "pick_id", nullable = false)
    private StoragePick pick;

    @Column(name = "line_no", nullable = false)
    private Integer lineNo;

    @Column(name = "component_id", nullable = false)
    private Long componentId;

    @Column(name = "component_name", nullable = false, length = 150)
    private String componentName;

    @Column(name = "item_code", length = 20)
    private String itemCode;

    /** Drawer the part was taken from, e.g. "A1-S3-B2" (or the rack only). */
    @Column(length = 80)
    private String location;

    @Column(nullable = false)
    private Integer quantity;

    @Column(name = "stock_before", nullable = false)
    private Integer stockBefore;

    @Column(name = "stock_after", nullable = false)
    private Integer stockAfter;

    /** The STOCK_OUT row this line wrote. */
    @Column(name = "transaction_id")
    private Long transactionId;
}
