-- F13: batch / serial / expiry tracking.
ALTER TABLE components ADD COLUMN tracking VARCHAR(10) NOT NULL DEFAULT 'NONE';   -- NONE, BATCH, SERIAL
ALTER TABLE components ADD COLUMN track_expiry BIT(1) NOT NULL DEFAULT b'0';

-- One row per batch (or per serial number: quantity 1). Stock not yet labelled with a batch is
-- the item's quantity minus the sum of its lots ("no batch recorded").
CREATE TABLE stock_lots (
    id                 BIGINT AUTO_INCREMENT PRIMARY KEY,
    company_id         BIGINT       NOT NULL,
    component_id       BIGINT       NOT NULL,
    lot_no             VARCHAR(80)  NOT NULL,
    expiry_date        DATE         NULL,
    manufactured_date  DATE         NULL,
    quantity           INT          NOT NULL DEFAULT 0,
    received_qty       INT          NOT NULL DEFAULT 0,
    status             VARCHAR(12)  NOT NULL DEFAULT 'ACTIVE',   -- ACTIVE, QUARANTINE
    note               VARCHAR(255) NULL,
    created_by         VARCHAR(160) NULL,
    created_at         DATETIME(6)  NOT NULL,
    UNIQUE KEY uk_stock_lots (company_id, component_id, lot_no),
    KEY idx_stock_lots_expiry (company_id, expiry_date)
);

CREATE TABLE stock_lot_moves (
    id              BIGINT AUTO_INCREMENT PRIMARY KEY,
    company_id      BIGINT      NOT NULL,
    lot_id          BIGINT      NOT NULL,
    transaction_id  BIGINT      NULL,
    quantity        INT         NOT NULL,          -- + in, - out
    kind            VARCHAR(12) NOT NULL,          -- IN, OUT, LABEL, EDIT
    reason          VARCHAR(40) NULL,
    created_by      VARCHAR(160) NULL,
    created_at      DATETIME(6) NOT NULL,
    KEY idx_lot_moves_lot (lot_id)
);
