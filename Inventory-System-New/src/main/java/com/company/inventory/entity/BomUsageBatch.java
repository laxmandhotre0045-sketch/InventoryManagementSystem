package com.company.inventory.entity;

import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** One BOM whose parts were confirmed and marked as used (see V27__bom_usage_batches.sql). */
@Entity
@Table(name = "bom_usage_batches")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class BomUsageBatch extends TenantScoped {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "client_request_id", length = 64)
    private String clientRequestId;

    @Column(name = "file_name", length = 255)
    private String fileName;

    @Column(length = 10)
    private String extraction;

    @Column(nullable = false)
    private Integer boards;

    @Column(name = "project_id")
    private Long projectId;

    @Column(nullable = false, length = 20)
    private String reason;

    @Column(name = "line_count", nullable = false)
    private Integer lineCount;

    @Column(name = "total_quantity", nullable = false)
    private Integer totalQuantity;

    /** Ids of the used-component entries written ("usage-12,tx-340"), so the batch can be read back. */
    @Column(name = "entry_ids", length = 4000)
    private String entryIds;

    @Column(name = "created_by", nullable = false, length = 120)
    private String createdBy;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @PrePersist
    public void prePersist() {
        if (createdAt == null) createdAt = LocalDateTime.now();
    }

    /** Number shown in the app and in the usage notes, e.g. BOM-000007. */
    public String getBatchNumber() {
        return id == null ? null : String.format("BOM-%06d", id);
    }

    public String getAuditLabel() {
        String n = getBatchNumber();
        return (n == null ? "BOM usage" : n) + (fileName == null ? "" : " · " + fileName);
    }
}
