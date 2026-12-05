-- F11 multi-location: warehouses / stores, stock held at each, and the location of every movement.
--
-- A part's total stays in components.quantity (everything that already reads or writes it keeps
-- working). stock_levels holds the quantity at every location EXCEPT the company's default one;
-- the default location's stock is the total minus the others. So purchases, picks and project
-- issues that know nothing about locations simply land in / come from the default store.

CREATE TABLE warehouses (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    company_id  BIGINT       NOT NULL,
    name        VARCHAR(100) NOT NULL,
    code        VARCHAR(20)  NOT NULL,
    address     VARCHAR(255) NULL,
    is_default  BIT(1)       NOT NULL DEFAULT b'0',
    active      BIT(1)       NOT NULL DEFAULT b'1',
    created_at  DATETIME(6)  NULL,
    updated_at  DATETIME(6)  NULL,
    CONSTRAINT uk_warehouses_company_code UNIQUE (company_id, code),
    INDEX idx_warehouses_company (company_id)
);

CREATE TABLE stock_levels (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    company_id    BIGINT      NOT NULL,
    warehouse_id  BIGINT      NOT NULL,
    component_id  BIGINT      NOT NULL,
    quantity      INT         NOT NULL DEFAULT 0,
    updated_at    DATETIME(6) NULL,
    CONSTRAINT uk_stock_levels_wh_component UNIQUE (warehouse_id, component_id),
    CONSTRAINT fk_stock_levels_warehouse FOREIGN KEY (warehouse_id) REFERENCES warehouses (id) ON DELETE CASCADE,
    CONSTRAINT fk_stock_levels_component FOREIGN KEY (component_id) REFERENCES components (id) ON DELETE CASCADE,
    INDEX idx_stock_levels_company_component (company_id, component_id)
);

ALTER TABLE inventory_transactions
    ADD COLUMN warehouse_id BIGINT NULL,
    ADD INDEX idx_inv_tx_company_wh (company_id, warehouse_id, created_at);

-- Every existing company gets its main store, which holds all of today's stock.
INSERT INTO warehouses (company_id, name, code, is_default, active, created_at, updated_at)
SELECT c.id, 'Main store', 'MAIN', b'1', b'1', UTC_TIMESTAMP(6), UTC_TIMESTAMP(6)
FROM companies c;

UPDATE inventory_transactions t
JOIN warehouses w ON w.company_id = t.company_id AND w.is_default = b'1'
SET t.warehouse_id = w.id
WHERE t.warehouse_id IS NULL;
