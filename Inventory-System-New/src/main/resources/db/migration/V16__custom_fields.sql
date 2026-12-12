-- F8: company-defined custom fields for items and suppliers.
CREATE TABLE custom_fields (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    company_id    BIGINT       NOT NULL,
    entity_type   VARCHAR(20)  NOT NULL,          -- ITEM | SUPPLIER
    field_key     VARCHAR(60)  NOT NULL,
    label         VARCHAR(80)  NOT NULL,
    field_type    VARCHAR(20)  NOT NULL,          -- TEXT, LONG_TEXT, NUMBER, DATE, DROPDOWN, CHECKBOX, URL, EMAIL
    options       TEXT         NULL,              -- dropdown choices, one per line
    required      BIT(1)       NOT NULL DEFAULT b'0',
    show_in_list  BIT(1)       NOT NULL DEFAULT b'0',
    help_text     VARCHAR(160) NULL,
    sort_order    INT          NOT NULL DEFAULT 0,
    created_by    VARCHAR(100) NULL,
    created_at    DATETIME(6)  NOT NULL,
    updated_at    DATETIME(6)  NOT NULL,
    CONSTRAINT uk_custom_field_key UNIQUE (company_id, entity_type, field_key),
    INDEX idx_custom_fields_company (company_id, entity_type, sort_order)
);

CREATE TABLE custom_field_values (
    field_id    BIGINT       NOT NULL,
    entity_id   BIGINT       NOT NULL,
    company_id  BIGINT       NOT NULL,
    value       TEXT         NOT NULL,
    PRIMARY KEY (field_id, entity_id),
    INDEX idx_cfv_entity (company_id, entity_id),
    CONSTRAINT fk_cfv_field FOREIGN KEY (field_id) REFERENCES custom_fields (id) ON DELETE CASCADE
);
