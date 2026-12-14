-- F22: suppliers in depth. Terms and profile fields, and more than one contact per supplier.
ALTER TABLE suppliers
    ADD COLUMN payment_terms_days INT NULL,
    ADD COLUMN credit_limit DECIMAL(15,2) NULL,
    ADD COLUMN website VARCHAR(200) NULL,
    ADD COLUMN city VARCHAR(100) NULL,
    ADD COLUMN rating TINYINT NULL,
    ADD COLUMN tags VARCHAR(300) NULL;

CREATE TABLE supplier_contacts (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    company_id  BIGINT       NOT NULL,
    supplier_id BIGINT       NOT NULL,
    name        VARCHAR(120) NOT NULL,
    role        VARCHAR(80)  NULL,
    phone       VARCHAR(40)  NULL,
    email       VARCHAR(150) NULL,
    is_primary  BIT(1)       NOT NULL DEFAULT b'0',
    created_at  DATETIME(6)  NOT NULL,
    PRIMARY KEY (id),
    KEY idx_supplier_contacts (company_id, supplier_id),
    CONSTRAINT fk_supplier_contact FOREIGN KEY (supplier_id) REFERENCES suppliers (id) ON DELETE CASCADE
);
