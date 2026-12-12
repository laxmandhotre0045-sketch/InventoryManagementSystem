-- F12: per-company units of measure, and purchase packs on items.
CREATE TABLE units_of_measure (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    company_id  BIGINT      NOT NULL,
    symbol      VARCHAR(50) NOT NULL,
    name        VARCHAR(80) NOT NULL,
    kind        VARCHAR(20) NOT NULL DEFAULT 'COUNT',   -- COUNT, LENGTH, WEIGHT, VOLUME, AREA, TIME, OTHER
    created_at  DATETIME(6) NOT NULL,
    UNIQUE KEY uk_units_company_symbol (company_id, symbol)
);

-- "Bought in reels of 5000": purchase_unit is the pack's name, purchase_factor how many
-- stock units one pack holds. Stock is always counted in the item's own unit.
ALTER TABLE components ADD COLUMN purchase_unit VARCHAR(50) NULL;
ALTER TABLE components ADD COLUMN purchase_factor INT NULL;
