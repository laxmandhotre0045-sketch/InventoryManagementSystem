-- F26: GST tax invoices, credit notes and customer payments.
-- An invoice snapshots seller, buyer and tax so it never changes after it is issued.
CREATE TABLE tax_invoices (
    id                 BIGINT        NOT NULL AUTO_INCREMENT,
    company_id         BIGINT        NOT NULL,
    doc_type           VARCHAR(12)   NOT NULL DEFAULT 'INVOICE',   -- INVOICE | CREDIT_NOTE
    invoice_no         VARCHAR(30)   NOT NULL,
    status             VARCHAR(12)   NOT NULL DEFAULT 'ISSUED',    -- ISSUED | CANCELLED
    customer_id        BIGINT        NOT NULL,
    sales_order_id     BIGINT        NULL,
    against_invoice_id BIGINT        NULL,                         -- credit note -> the invoice it reduces
    invoice_date       DATE          NOT NULL,
    due_date           DATE          NULL,
    seller_name        VARCHAR(200)  NULL,
    seller_gstin       VARCHAR(20)   NULL,
    seller_state       VARCHAR(100)  NULL,
    seller_address     VARCHAR(500)  NULL,
    buyer_name         VARCHAR(150)  NOT NULL,
    buyer_gstin        VARCHAR(20)   NULL,
    buyer_address      VARCHAR(500)  NULL,
    ship_to_address    VARCHAR(500)  NULL,
    place_of_supply    VARCHAR(100)  NULL,
    supply_type        VARCHAR(6)    NOT NULL DEFAULT 'INTRA',     -- INTRA (CGST+SGST) | INTER (IGST)
    taxable_value      DECIMAL(15,2) NOT NULL DEFAULT 0,
    cgst               DECIMAL(15,2) NOT NULL DEFAULT 0,
    sgst               DECIMAL(15,2) NOT NULL DEFAULT 0,
    igst               DECIMAL(15,2) NOT NULL DEFAULT 0,
    round_off          DECIMAL(15,2) NOT NULL DEFAULT 0,
    total              DECIMAL(15,2) NOT NULL DEFAULT 0,
    amount_paid        DECIMAL(15,2) NOT NULL DEFAULT 0,
    amount_credited    DECIMAL(15,2) NOT NULL DEFAULT 0,
    reason             VARCHAR(500)  NULL,
    notes              VARCHAR(1000) NULL,
    created_by         VARCHAR(150)  NULL,
    created_at         DATETIME(6)   NOT NULL,
    cancelled_at       DATETIME(6)   NULL,
    cancel_reason      VARCHAR(300)  NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_invoice_no (company_id, invoice_no),
    KEY idx_invoice_date (company_id, invoice_date),
    KEY idx_invoice_customer (company_id, customer_id),
    KEY idx_invoice_order (sales_order_id),
    CONSTRAINT fk_invoice_customer FOREIGN KEY (customer_id) REFERENCES customers (id)
);

CREATE TABLE tax_invoice_lines (
    id                  BIGINT        NOT NULL AUTO_INCREMENT,
    company_id          BIGINT        NOT NULL,
    invoice_id          BIGINT        NOT NULL,
    component_id        BIGINT        NULL,
    sales_order_line_id BIGINT        NULL,
    invoice_line_id     BIGINT        NULL,      -- credit note line -> the invoice line it reverses
    description         VARCHAR(300)  NOT NULL,
    hsn                 VARCHAR(20)   NULL,
    unit                VARCHAR(20)   NULL,
    quantity            INT           NOT NULL,
    unit_price          DECIMAL(15,2) NOT NULL DEFAULT 0,
    discount_pct        DECIMAL(5,2)  NOT NULL DEFAULT 0,
    taxable_value       DECIMAL(15,2) NOT NULL DEFAULT 0,
    gst_rate            DECIMAL(5,2)  NOT NULL DEFAULT 0,
    cgst                DECIMAL(15,2) NOT NULL DEFAULT 0,
    sgst                DECIMAL(15,2) NOT NULL DEFAULT 0,
    igst                DECIMAL(15,2) NOT NULL DEFAULT 0,
    total               DECIMAL(15,2) NOT NULL DEFAULT 0,
    sort_order          INT           NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_invoice_lines (invoice_id),
    KEY idx_invoice_lines_so (sales_order_line_id),
    CONSTRAINT fk_invoice_line_invoice FOREIGN KEY (invoice_id) REFERENCES tax_invoices (id) ON DELETE CASCADE
);

CREATE TABLE invoice_payments (
    id          BIGINT        NOT NULL AUTO_INCREMENT,
    company_id  BIGINT        NOT NULL,
    invoice_id  BIGINT        NOT NULL,
    amount      DECIMAL(15,2) NOT NULL,
    paid_on     DATE          NOT NULL,
    method      VARCHAR(20)   NOT NULL DEFAULT 'BANK',
    reference   VARCHAR(100)  NULL,
    note        VARCHAR(300)  NULL,
    recorded_by VARCHAR(150)  NULL,
    recorded_at DATETIME(6)   NOT NULL,
    PRIMARY KEY (id),
    KEY idx_payments_invoice (invoice_id),
    KEY idx_payments_date (company_id, paid_on),
    CONSTRAINT fk_payment_invoice FOREIGN KEY (invoice_id) REFERENCES tax_invoices (id) ON DELETE CASCADE
);
