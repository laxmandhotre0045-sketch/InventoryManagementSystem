-- F7: plans & billing.
ALTER TABLE companies
    ADD COLUMN plan               VARCHAR(20) NOT NULL DEFAULT 'FREE',
    ADD COLUMN plan_status        VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    ADD COLUMN billing_cycle      VARCHAR(10) NULL,
    ADD COLUMN trial_ends_at      DATETIME(6) NULL,
    ADD COLUMN current_period_end DATETIME(6) NULL;

-- The first company is the original install: keep everything it has, with no end date.
UPDATE companies SET plan = 'BUSINESS', plan_status = 'ACTIVE' WHERE id = 1;
-- Companies that signed up before billing existed get a fresh 14-day Growth trial.
UPDATE companies SET plan = 'GROWTH', plan_status = 'TRIAL', trial_ends_at = DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 14 DAY) WHERE id <> 1;

CREATE TABLE billing_invoices (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    company_id    BIGINT        NOT NULL,
    number        VARCHAR(30)   NOT NULL UNIQUE,
    plan          VARCHAR(20)   NOT NULL,
    billing_cycle VARCHAR(10)   NOT NULL,
    amount        DECIMAL(12,2) NOT NULL,
    tax_percent   DECIMAL(5,2)  NOT NULL,
    tax_amount    DECIMAL(12,2) NOT NULL,
    total         DECIMAL(12,2) NOT NULL,
    currency      VARCHAR(3)    NOT NULL,
    status        VARCHAR(20)   NOT NULL,
    period_start  DATETIME(6)   NOT NULL,
    period_end    DATETIME(6)   NOT NULL,
    payment_ref   VARCHAR(80)   NULL,
    created_by    VARCHAR(120)  NULL,
    created_at    DATETIME(6)   NOT NULL,
    CONSTRAINT fk_billing_invoices_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE,
    INDEX ix_billing_invoices_company (company_id, created_at)
);

-- Metered usage per company per month (AI invoice reads today).
CREATE TABLE usage_counters (
    company_id BIGINT      NOT NULL,
    metric     VARCHAR(30) NOT NULL,
    period     CHAR(7)     NOT NULL,
    used       INT         NOT NULL DEFAULT 0,
    PRIMARY KEY (company_id, metric, period),
    CONSTRAINT fk_usage_counters_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
);
