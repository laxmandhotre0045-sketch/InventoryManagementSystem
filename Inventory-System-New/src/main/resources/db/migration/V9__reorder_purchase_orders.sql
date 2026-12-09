-- F15 reorder rules + F21 purchase orders.

-- Reorder rules on each part. The existing minimum_quantity stays the reorder point.
ALTER TABLE components
    ADD COLUMN max_quantity          INT    NULL,
    ADD COLUMN reorder_qty           INT    NULL,
    ADD COLUMN preferred_supplier_id BIGINT NULL,
    ADD COLUMN lead_time_days        INT    NULL;

CREATE TABLE purchase_orders (
    id              BIGINT AUTO_INCREMENT PRIMARY KEY,
    company_id      BIGINT        NOT NULL,
    seq             INT           NOT NULL,
    po_number       VARCHAR(30)   NOT NULL,
    supplier_id     BIGINT        NULL,
    supplier_name   VARCHAR(150)  NULL,
    status          VARCHAR(20)   NOT NULL,
    order_date      DATE          NULL,
    expected_date   DATE          NULL,
    warehouse_id    BIGINT        NULL,
    notes           VARCHAR(1000) NULL,
    subtotal        DECIMAL(15,2) NOT NULL DEFAULT 0,
    tax_amount      DECIMAL(15,2) NOT NULL DEFAULT 0,
    total           DECIMAL(15,2) NOT NULL DEFAULT 0,
    created_by      VARCHAR(120)  NULL,
    approved_by     VARCHAR(120)  NULL,
    approved_at     DATETIME(6)   NULL,
    sent_at         DATETIME(6)   NULL,
    received_at     DATETIME(6)   NULL,
    closed_at       DATETIME(6)   NULL,
    created_at      DATETIME(6)   NULL,
    updated_at      DATETIME(6)   NULL,
    CONSTRAINT uk_po_company_number UNIQUE (company_id, po_number),
    INDEX idx_po_company_status (company_id, status),
    INDEX idx_po_company_supplier (company_id, supplier_id)
);

CREATE TABLE purchase_order_lines (
    id                BIGINT AUTO_INCREMENT PRIMARY KEY,
    company_id        BIGINT        NOT NULL,
    purchase_order_id BIGINT        NOT NULL,
    component_id      BIGINT        NOT NULL,
    quantity          INT           NOT NULL,
    received_qty      INT           NOT NULL DEFAULT 0,
    unit_price        DECIMAL(15,2) NOT NULL DEFAULT 0,
    tax_percent       DECIMAL(5,2)  NOT NULL DEFAULT 0,
    line_total        DECIMAL(15,2) NOT NULL DEFAULT 0,
    sort_order        INT           NOT NULL DEFAULT 0,
    CONSTRAINT fk_pol_po FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders (id) ON DELETE CASCADE,
    CONSTRAINT fk_pol_component FOREIGN KEY (component_id) REFERENCES components (id),
    INDEX idx_pol_company_component (company_id, component_id)
);

-- Administrators may approve purchase orders (owners have every permission already).
UPDATE `access_roles`
   SET `permissions` = CONCAT(`permissions`, ',PURCHASES_APPROVE')
 WHERE `system_key` = 'ADMINISTRATOR' AND `permissions` NOT LIKE '%PURCHASES_APPROVE%';
