package com.company.inventory.entity;

import java.time.LocalDate;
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

@Entity
@Table(name = "equipment")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Equipment extends TenantScoped {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /**
     * Auto-generated business identifier (E0001, E0002, ... E10000).
     * Assigned once on creation and never editable by users (the request DTO
     * carries no code and EquipmentMapper.updateEntity never writes this field).
     */
    @Column(name = "item_code", length = 20)
    private String itemCode;

    @Column(nullable = false, length = 150)
    private String name;

    @Column(length = 100)
    private String serialNumber;

    @Column(length = 100)
    private String category;

    @Column(length = 120)
    private String manufacturer;

    private LocalDate purchaseDate;
    private LocalDate warrantyExpiry;

    @Column(length = 60)
    private String status;

    @Column(length = 120)
    private String location;

    @Column(columnDefinition = "TEXT")
    private String notes;

    /**
     * The purchase (invoice) this equipment was registered from, so the purchase's
     * detail view can list it. A plain id rather than a JPA relation keeps Equipment
     * independent of the purchase model. Nullable: equipment added by hand, and every
     * row that predates this column, simply has no purchase.
     */
    @Column(name = "purchase_id")
    private Long purchaseId;

    /** How many units this record stands for (1 for a single, serial-numbered item). */
    @Column(nullable = false)
    @Builder.Default
    private Integer quantity = 1;

    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    @PrePersist
    public void prePersist() {
        createdAt = LocalDateTime.now();
        updatedAt = createdAt;
        if (quantity == null || quantity < 1) quantity = 1;
    }

    @PreUpdate
    public void preUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
