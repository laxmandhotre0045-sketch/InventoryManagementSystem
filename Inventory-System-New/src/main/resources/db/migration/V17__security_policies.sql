-- E4: company-wide security policy, set by the owner in Settings > Security.
CREATE TABLE company_security_policies (
    company_id            BIGINT       NOT NULL PRIMARY KEY,
    require_two_factor    BIT(1)       NOT NULL DEFAULT b'0',
    min_password_length   INT          NOT NULL DEFAULT 8,
    require_mixed         BIT(1)       NOT NULL DEFAULT b'0',
    idle_timeout_minutes  INT          NOT NULL DEFAULT 0,
    allowed_ips           TEXT         NULL,
    updated_by            VARCHAR(100) NULL,
    updated_at            DATETIME(6)  NULL
);
