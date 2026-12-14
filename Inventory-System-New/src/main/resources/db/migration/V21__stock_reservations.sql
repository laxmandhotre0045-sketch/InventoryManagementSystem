-- F14: stock reservations. Units set aside for a customer, order or job until they are
-- delivered, released, or the hold runs out. Stock itself only moves when a reservation is
-- fulfilled (a normal stock-out tagged RESERVATION).
CREATE TABLE stock_reservations (
    id             BIGINT       NOT NULL AUTO_INCREMENT,
    company_id     BIGINT       NOT NULL,
    ref_no         VARCHAR(20)  NOT NULL,
    component_id   BIGINT       NOT NULL,
    quantity       INT          NOT NULL,
    fulfilled_qty  INT          NOT NULL DEFAULT 0,
    reserved_for   VARCHAR(150) NOT NULL,
    reference      VARCHAR(100) NULL,
    needed_by      DATE         NULL,
    hold_until     DATE         NULL,
    status         VARCHAR(12)  NOT NULL DEFAULT 'ACTIVE',
    note           VARCHAR(500) NULL,
    created_by     VARCHAR(150) NULL,
    created_at     DATETIME(6)  NOT NULL,
    closed_by      VARCHAR(150) NULL,
    closed_at      DATETIME(6)  NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_reservation_ref (company_id, ref_no),
    KEY idx_reservation_item (company_id, component_id, status),
    KEY idx_reservation_status (company_id, status, hold_until),
    CONSTRAINT fk_reservation_component FOREIGN KEY (component_id) REFERENCES components (id)
);
