-- F23: customers and sales orders. Confirming an order reserves its stock (F14);
-- shipping takes it out of stock (reason SALE), in one go or in parts.
CREATE TABLE customers (
    id                 BIGINT       NOT NULL AUTO_INCREMENT,
    company_id         BIGINT       NOT NULL,
    code               VARCHAR(20)  NOT NULL,
    name               VARCHAR(150) NOT NULL,
    contact_person     VARCHAR(120) NULL,
    phone              VARCHAR(40)  NULL,
    email              VARCHAR(150) NULL,
    gstin              VARCHAR(20)  NULL,
    billing_address    VARCHAR(500) NULL,
    shipping_address   VARCHAR(500) NULL,
    city               VARCHAR(100) NULL,
    state              VARCHAR(100) NULL,
    payment_terms_days INT          NULL,
    notes              VARCHAR(1000) NULL,
    status             VARCHAR(12)  NOT NULL DEFAULT 'ACTIVE',
    created_by         VARCHAR(150) NULL,
    created_at         DATETIME(6)  NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_customer_code (company_id, code),
    KEY idx_customer_name (company_id, name)
);

CREATE TABLE sales_orders (
    id           BIGINT        NOT NULL AUTO_INCREMENT,
    company_id   BIGINT        NOT NULL,
    so_number    VARCHAR(20)   NOT NULL,
    customer_id  BIGINT        NOT NULL,
    status       VARCHAR(12)   NOT NULL DEFAULT 'DRAFT',
    order_date   DATE          NOT NULL,
    due_date     DATE          NULL,
    reference    VARCHAR(100)  NULL,
    notes        VARCHAR(1000) NULL,
    subtotal     DECIMAL(15,2) NOT NULL DEFAULT 0,
    discount     DECIMAL(15,2) NOT NULL DEFAULT 0,
    tax_amount   DECIMAL(15,2) NOT NULL DEFAULT 0,
    total        DECIMAL(15,2) NOT NULL DEFAULT 0,
    created_by   VARCHAR(150)  NULL,
    created_at   DATETIME(6)   NOT NULL,
    confirmed_at DATETIME(6)   NULL,
    shipped_at   DATETIME(6)   NULL,
    cancelled_at DATETIME(6)   NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_so_number (company_id, so_number),
    KEY idx_so_status (company_id, status),
    CONSTRAINT fk_so_customer FOREIGN KEY (customer_id) REFERENCES customers (id)
);

CREATE TABLE sales_order_lines (
    id             BIGINT        NOT NULL AUTO_INCREMENT,
    company_id     BIGINT        NOT NULL,
    sales_order_id BIGINT        NOT NULL,
    component_id   BIGINT        NOT NULL,
    quantity       INT           NOT NULL,
    shipped_qty    INT           NOT NULL DEFAULT 0,
    unit_price     DECIMAL(15,2) NOT NULL DEFAULT 0,
    discount_pct   DECIMAL(5,2)  NOT NULL DEFAULT 0,
    tax_percent    DECIMAL(5,2)  NOT NULL DEFAULT 0,
    line_total     DECIMAL(15,2) NOT NULL DEFAULT 0,
    reservation_id BIGINT        NULL,
    sort_order     INT           NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_so_lines (sales_order_id),
    CONSTRAINT fk_so_line_order FOREIGN KEY (sales_order_id) REFERENCES sales_orders (id) ON DELETE CASCADE,
    CONSTRAINT fk_so_line_component FOREIGN KEY (component_id) REFERENCES components (id)
);

CREATE TABLE sales_shipments (
    id             BIGINT       NOT NULL AUTO_INCREMENT,
    company_id     BIGINT       NOT NULL,
    sales_order_id BIGINT       NOT NULL,
    ship_no        VARCHAR(24)  NOT NULL,
    carrier        VARCHAR(100) NULL,
    tracking       VARCHAR(100) NULL,
    note           VARCHAR(500) NULL,
    units          INT          NOT NULL,
    shipped_by     VARCHAR(150) NULL,
    shipped_at     DATETIME(6)  NOT NULL,
    PRIMARY KEY (id),
    KEY idx_shipments (sales_order_id),
    CONSTRAINT fk_shipment_order FOREIGN KEY (sales_order_id) REFERENCES sales_orders (id) ON DELETE CASCADE
);

-- Store keepers may look at sales orders (to pick and ship).
UPDATE access_roles SET permissions = CONCAT(permissions, ',SALES_VIEW')
 WHERE system_key = 'STORE_KEEPER' AND permissions NOT LIKE '%SALES_VIEW%';
