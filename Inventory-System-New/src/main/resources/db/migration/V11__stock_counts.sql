-- F16 stock counts (cycle counting).
-- A count sheet freezes what the system expected at one location when the count started;
-- people enter or scan what they find; posting turns the differences into stock-count
-- corrections in the ledger (reason ADJUST_COUNT, reference STOCK_COUNT).

CREATE TABLE stock_counts (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    company_id    BIGINT        NOT NULL,
    seq           INT           NOT NULL,
    count_number  VARCHAR(30)   NOT NULL,
    name          VARCHAR(150)  NOT NULL,
    status        VARCHAR(20)   NOT NULL,
    warehouse_id  BIGINT        NULL,
    scope         VARCHAR(200)  NULL,
    blind         BIT(1)        NOT NULL DEFAULT b'0',
    notes         VARCHAR(1000) NULL,
    created_by    VARCHAR(120)  NULL,
    posted_by     VARCHAR(120)  NULL,
    posted_at     DATETIME(6)   NULL,
    created_at    DATETIME(6)   NULL,
    updated_at    DATETIME(6)   NULL,
    CONSTRAINT uk_stock_count_number UNIQUE (company_id, count_number),
    INDEX idx_stock_counts_company (company_id, status)
);

CREATE TABLE stock_count_lines (
    id              BIGINT AUTO_INCREMENT PRIMARY KEY,
    company_id      BIGINT       NOT NULL,
    stock_count_id  BIGINT       NOT NULL,
    component_id    BIGINT       NOT NULL,
    expected_qty    INT          NOT NULL,
    counted_qty     INT          NULL,
    counted_by      VARCHAR(120) NULL,
    counted_at      DATETIME(6)  NULL,
    note            VARCHAR(300) NULL,
    CONSTRAINT fk_count_line_count FOREIGN KEY (stock_count_id) REFERENCES stock_counts (id) ON DELETE CASCADE,
    CONSTRAINT fk_count_line_component FOREIGN KEY (component_id) REFERENCES components (id),
    CONSTRAINT uk_count_line UNIQUE (stock_count_id, component_id),
    INDEX idx_count_lines_company (company_id)
);
