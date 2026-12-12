-- E5: per-company backups. The file itself lives on disk (app.backup.dir); this row is its index.
CREATE TABLE company_backups (
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    company_id   BIGINT       NOT NULL,
    file_name    VARCHAR(200) NOT NULL,
    kind         VARCHAR(20)  NOT NULL,          -- MANUAL, AUTO, SAFETY (taken before a restore), UPLOADED
    note         VARCHAR(200) NULL,
    size_bytes   BIGINT       NOT NULL DEFAULT 0,
    table_count  INT          NOT NULL DEFAULT 0,
    row_count    BIGINT       NOT NULL DEFAULT 0,
    sha256       VARCHAR(64)  NULL,
    created_by   VARCHAR(160) NULL,
    created_at   DATETIME(6)  NOT NULL,
    restored_at  DATETIME(6)  NULL,
    KEY idx_company_backups_company (company_id, created_at)
);
