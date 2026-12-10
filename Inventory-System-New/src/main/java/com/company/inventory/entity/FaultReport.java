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
 * A faulty part or piece of equipment, and the replacement taken for it. See
 * V10__fault_reports.sql for what each column holds.
 */
@Entity
@Table(name = "fault_reports")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class FaultReport extends TenantScoped {

    public static final String COMPONENT = "COMPONENT";
    public static final String EQUIPMENT = "EQUIPMENT";

    public static final String OPEN = "OPEN";
    public static final String REPLACED = "REPLACED";
    public static final String CLOSED = "CLOSED";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "client_request_id", length = 64)
    private String clientRequestId;

    @Column(name = "item_type", nullable = false, length = 20)
    private String itemType;

    @Column(name = "component_id")
    private Long componentId;

    @Column(name = "equipment_id")
    private Long equipmentId;

    @Column(name = "item_name", nullable = false, length = 200)
    private String itemName;

    @Column(name = "item_code", length = 40)
    private String itemCode;

    /** Drawer / place the item was kept, e.g. "A-S8-B4" or "Lab 2", at the time of the report. */
    @Column(length = 80)
    private String location;

    @Column(nullable = false)
    private Integer quantity;

    @Column(nullable = false, length = 1000)
    private String description;

    @Column(name = "project_id")
    private Long projectId;

    @Column(name = "project_name", length = 200)
    private String projectName;

    @Column(name = "source_transaction_id")
    private Long sourceTransactionId;

    @Column(name = "removal_transaction_id")
    private Long removalTransactionId;

    @Column(nullable = false, length = 20)
    private String status;

    @Column(name = "reported_by", nullable = false, length = 120)
    private String reportedBy;

    @Column(name = "reported_at", nullable = false)
    private LocalDateTime reportedAt;

    @Column(name = "replacement_component_id")
    private Long replacementComponentId;

    @Column(name = "replacement_equipment_id")
    private Long replacementEquipmentId;

    @Column(name = "replacement_name", length = 200)
    private String replacementName;

    @Column(name = "replacement_code", length = 40)
    private String replacementCode;

    @Column(name = "replacement_quantity")
    private Integer replacementQuantity;

    @Column(name = "replacement_transaction_id")
    private Long replacementTransactionId;

    @Column(name = "replaced_by", length = 120)
    private String replacedBy;

    @Column(name = "replaced_at")
    private LocalDateTime replacedAt;

    @Column(length = 30)
    private String resolution;

    @Column(name = "resolution_note", length = 1000)
    private String resolutionNote;

    @Column(name = "restock_transaction_id")
    private Long restockTransactionId;

    @Column(name = "resolved_by", length = 120)
    private String resolvedBy;

    @Column(name = "resolved_at")
    private LocalDateTime resolvedAt;

    @Column(name = "equipment_status_before", length = 60)
    private String equipmentStatusBefore;

    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    @PrePersist
    public void prePersist() {
        createdAt = LocalDateTime.now();
        updatedAt = createdAt;
        if (reportedAt == null) reportedAt = createdAt;
    }

    @PreUpdate
    public void preUpdate() {
        updatedAt = LocalDateTime.now();
    }

    /** Number shown in the app and in stock-movement remarks, e.g. FLT-000042. */
    public String getFaultNumber() {
        return id == null ? null : String.format("FLT-%06d", id);
    }

    /** What the audit log shows for this record. */
    public String getAuditLabel() {
        String n = getFaultNumber();
        return (n == null ? "Fault" : n) + " · " + itemName;
    }
}
