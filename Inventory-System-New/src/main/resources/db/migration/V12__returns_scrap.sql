-- F25 returns to supplier and scrap / write-offs.
-- One document per event. Creating it takes the parts out of stock at once (reason
-- RETURN_SUPPLIER or SCRAP, reference STOCK_RETURN). A supplier return is then settled:
-- CREDITED (credit note), REPLACED (replacement parts come back in) or REJECTED (supplier
-- sends the same parts back). Scrap documents are final when created.

CREATE TABLE stock_returns (
    id              BIGINT AUTO_INCREMENT PRIMARY KEY,
    company_id      BIGINT        NOT NULL,
    seq             INT           NOT NULL,
    return_number   VARCHAR(30)   NOT NULL,
    kind            VARCHAR(20)   NOT NULL,
    status          VARCHAR(20)   NOT NULL,
    reason          VARCHAR(30)   NOT NULL,
    warehouse_id    BIGINT        NULL,
    supplier_id     BIGINT        NULL,
    supplier_name   VARCHAR(150)  NULL,
    reference       VARCHAR(120)  NULL,
    notes           VARCHAR(1000) NULL,
    credit_amount   DECIMAL(15,2) NULL,
    settle_note     VARCHAR(500)  NULL,
    settled_by      VARCHAR(120)  NULL,
    settled_at      DATETIME(6)   NULL,
    created_by      VARCHAR(120)  NULL,
    created_at      DATETIME(6)   NULL,
    updated_at      DATETIME(6)   NULL,
    CONSTRAINT uk_stock_return_number UNIQUE (company_id, return_number),
    INDEX idx_stock_returns_company (company_id, kind, status)
);

CREATE TABLE stock_return_lines (
    id               BIGINT AUTO_INCREMENT PRIMARY KEY,
    company_id       BIGINT        NOT NULL,
    stock_return_id  BIGINT        NOT NULL,
    component_id     BIGINT        NOT NULL,
    quantity         INT           NOT NULL,
    unit_price       DECIMAL(15,2) NULL,
    note             VARCHAR(300)  NULL,
    CONSTRAINT fk_return_line_return FOREIGN KEY (stock_return_id) REFERENCES stock_returns (id) ON DELETE CASCADE,
    CONSTRAINT fk_return_line_component FOREIGN KEY (component_id) REFERENCES components (id),
    INDEX idx_return_lines_company (company_id)
);
