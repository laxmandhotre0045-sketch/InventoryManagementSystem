-- F5: each company's own logo, shown in the sidebar and on printed documents.
CREATE TABLE company_logos (
    company_id   BIGINT       NOT NULL PRIMARY KEY,
    content      MEDIUMBLOB   NOT NULL,
    content_type VARCHAR(60)  NOT NULL,
    updated_by   VARCHAR(120) NULL,
    updated_at   DATETIME(6)  NOT NULL,
    CONSTRAINT fk_company_logos_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
);
