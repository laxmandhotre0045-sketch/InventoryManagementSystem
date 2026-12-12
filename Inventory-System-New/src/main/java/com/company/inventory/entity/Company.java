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
 * A customer organisation (tenant). Every business row belongs to exactly one company, and every
 * user signs in to exactly one. Contact details (address, GST number, …) live in that company's
 * COMPANY settings; this row holds only what the platform itself needs.
 */
@Entity
@Table(name = "companies")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Company {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 160)
    private String name;

    @Column(nullable = false)
    private Boolean active;

    /** Picked in the setup wizard (F2): ELECTRONICS, RETAIL, PHARMACY, MANUFACTURING, FOOD, OTHER. */
    @Column(length = 40)
    private String industry;

    /** When the setup wizard was finished or skipped; null = the wizard still shows. */
    @Column(name = "onboarded_at")
    private LocalDateTime onboardedAt;

    // ---- F7 billing ----
    /** FREE, STARTER, GROWTH or BUSINESS (see billing.Plan). */
    @Column(length = 20)
    private String plan;

    /** TRIAL, ACTIVE or CANCELED (runs to the end of the paid period, then FREE). */
    @Column(name = "plan_status", length = 20)
    private String planStatus;

    @Column(name = "billing_cycle", length = 10)
    private String billingCycle;

    @Column(name = "trial_ends_at")
    private LocalDateTime trialEndsAt;

    @Column(name = "current_period_end")
    private LocalDateTime currentPeriodEnd;

    @Column(name = "created_at")
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @PrePersist
    void prePersist() {
        createdAt = LocalDateTime.now();
        updatedAt = createdAt;
        if (active == null) {
            active = Boolean.TRUE;
        }
        // Every new company starts on a 14-day trial of the Growth plan.
        if (plan == null) {
            plan = "GROWTH";
            planStatus = "TRIAL";
            trialEndsAt = createdAt.plusDays(14);
        }
    }

    @PreUpdate
    void preUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
