package com.company.inventory.entity;

import org.hibernate.annotations.TenantId;

import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.tenant.TenantContext;

import jakarta.persistence.Column;
import jakarta.persistence.MappedSuperclass;
import jakarta.persistence.PostLoad;

/**
 * Base for every entity that belongs to one company.
 *
 * <p>{@code @TenantId} makes Hibernate add {@code company_id = <current company>} to every
 * query on the entity and fill the column on insert, so services and repositories never pass
 * a company id around. The {@link PostLoad} check is a second line of defence for the paths
 * the query filter does not cover (load by primary key, native SQL): a row from another
 * company is treated as not found.</p>
 */
@MappedSuperclass
public abstract class TenantScoped {

    @TenantId
    @Column(name = "company_id", nullable = false, updatable = false)
    private Long companyId;

    public Long getCompanyId() {
        return companyId;
    }

    @PostLoad
    void verifyCompany() {
        if (companyId != null && companyId != TenantContext.current()) {
            throw new ResourceNotFoundException("Record not found");
        }
    }
}
