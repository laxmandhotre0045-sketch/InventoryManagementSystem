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
 * A named set of permissions within one company (e.g. "Store Keeper"). Each company starts with
 * the built-in roles (see {@code SystemRole}) and may add its own. The company owner is not a role
 * row: the owner always has every permission.
 */
@Entity
@Table(name = "access_roles")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AccessRole extends TenantScoped {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 60)
    private String name;

    @Column(length = 255)
    private String description;

    /** Comma-separated {@link Permission} names. */
    @Column(nullable = false, length = 1000)
    private String permissions;

    /** Set on built-in roles (ADMINISTRATOR, STORE_KEEPER, ...); null for custom roles. */
    @Column(name = "system_key", length = 30)
    private String systemKey;

    /** Locked roles cannot be edited or deleted (Administrator). */
    @Column(nullable = false)
    private Boolean locked;

    @Column(name = "created_at")
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @PrePersist
    void prePersist() {
        createdAt = LocalDateTime.now();
        updatedAt = createdAt;
        if (locked == null) locked = Boolean.FALSE;
    }

    @PreUpdate
    void preUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
