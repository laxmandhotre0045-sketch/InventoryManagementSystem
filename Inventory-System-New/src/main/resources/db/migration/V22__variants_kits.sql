-- F18: item groups (variants) and kits.
-- An item group ties items that differ only by a few attributes (value, size, colour...).
-- Each variant is a normal item; components.group_id / variant_values say where it sits.
CREATE TABLE item_groups (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    company_id  BIGINT       NOT NULL,
    name        VARCHAR(150) NOT NULL,
    description VARCHAR(500) NULL,
    attributes  VARCHAR(500) NOT NULL,
    created_by  VARCHAR(150) NULL,
    created_at  DATETIME(6)  NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_item_group_name (company_id, name)
);

ALTER TABLE components
    ADD COLUMN group_id BIGINT NULL,
    ADD COLUMN variant_values VARCHAR(500) NULL,
    ADD KEY idx_components_group (group_id);

-- A kit is an item built from other items. Building takes the parts out of stock and puts
-- kits in; breaking a kit down does the reverse.
CREATE TABLE kits (
    id           BIGINT       NOT NULL AUTO_INCREMENT,
    company_id   BIGINT       NOT NULL,
    component_id BIGINT       NOT NULL,
    note         VARCHAR(500) NULL,
    created_by   VARCHAR(150) NULL,
    created_at   DATETIME(6)  NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_kit_component (company_id, component_id),
    CONSTRAINT fk_kit_component FOREIGN KEY (component_id) REFERENCES components (id)
);

CREATE TABLE kit_lines (
    id           BIGINT NOT NULL AUTO_INCREMENT,
    company_id   BIGINT NOT NULL,
    kit_id       BIGINT NOT NULL,
    component_id BIGINT NOT NULL,
    quantity     INT    NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_kit_line (kit_id, component_id),
    CONSTRAINT fk_kit_line_kit FOREIGN KEY (kit_id) REFERENCES kits (id) ON DELETE CASCADE,
    CONSTRAINT fk_kit_line_component FOREIGN KEY (component_id) REFERENCES components (id)
);

CREATE TABLE kit_builds (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    company_id  BIGINT       NOT NULL,
    kit_id      BIGINT       NOT NULL,
    ref_no      VARCHAR(20)  NOT NULL,
    quantity    INT          NOT NULL,
    note        VARCHAR(500) NULL,
    created_by  VARCHAR(150) NULL,
    created_at  DATETIME(6)  NOT NULL,
    PRIMARY KEY (id),
    KEY idx_kit_builds (company_id, kit_id, created_at),
    CONSTRAINT fk_kit_build_kit FOREIGN KEY (kit_id) REFERENCES kits (id) ON DELETE CASCADE
);
