-- V2: multi-company (tenancy).
--
-- * New `companies` table. Company #1 is the original organisation: every existing row
--   (and every user) is assigned to it, so an upgraded install keeps working unchanged.
-- * Every business table gets company_id (NOT NULL, FK to companies). Hibernate's @TenantId
--   filters every query by it, so each company only sees its own data.
-- * "Unique" business keys (item code, invoice number, rack code, ...) become unique PER
--   COMPANY: two companies may both have component C0001 or invoice INV-1.
--   users.email stays globally unique because it is the sign-in name.

CREATE TABLE `companies` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `name` varchar(160) COLLATE utf8mb4_unicode_ci NOT NULL,
  `active` bit(1) NOT NULL DEFAULT b'1',
  `created_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `companies` (`id`, `name`, `active`, `created_at`, `updated_at`)
SELECT 1,
       COALESCE(NULLIF(TRIM((SELECT setting_value FROM app_settings WHERE setting_key = 'company.name' LIMIT 1)), ''),
                'My Company'),
       b'1', NOW(6), NOW(6);

-- ---------------------------------------------------------------------------------------
-- Helpers (dropped at the end).
-- ---------------------------------------------------------------------------------------
DELIMITER $$

-- Adds company_id (existing rows -> company 1), its index and the foreign key.
CREATE PROCEDURE `v2_add_company`(IN tbl VARCHAR(64))
BEGIN
  SET @ddl = CONCAT('ALTER TABLE `', tbl, '` ADD COLUMN `company_id` bigint NOT NULL DEFAULT 1, ',
                    'ADD KEY `idx_', tbl, '_company` (`company_id`), ',
                    'ADD CONSTRAINT `fk_', tbl, '_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`)');
  PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
  -- No default from now on: a row must always say which company it belongs to.
  SET @ddl = CONCAT('ALTER TABLE `', tbl, '` ALTER COLUMN `company_id` DROP DEFAULT');
  PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
END$$

-- Replaces every single-column unique index on tbl.col with one unique per company.
-- Index names differ between installs (Hibernate-generated), so they are looked up.
CREATE PROCEDURE `v2_unique_per_company`(IN tbl VARCHAR(64), IN col VARCHAR(64))
BEGIN
  DECLARE idx VARCHAR(64);
  drop_loop: LOOP
    SET idx = NULL;
    SELECT s.INDEX_NAME INTO idx
      FROM information_schema.STATISTICS s
     WHERE s.TABLE_SCHEMA = DATABASE() AND s.TABLE_NAME = tbl AND s.COLUMN_NAME = col
       AND s.NON_UNIQUE = 0 AND s.INDEX_NAME <> 'PRIMARY' AND s.SEQ_IN_INDEX = 1
       AND NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS s2
                        WHERE s2.TABLE_SCHEMA = s.TABLE_SCHEMA AND s2.TABLE_NAME = s.TABLE_NAME
                          AND s2.INDEX_NAME = s.INDEX_NAME AND s2.SEQ_IN_INDEX = 2)
     LIMIT 1;
    IF idx IS NULL THEN
      LEAVE drop_loop;
    END IF;
    SET @ddl = CONCAT('ALTER TABLE `', tbl, '` DROP INDEX `', idx, '`');
    PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
  END LOOP;
  SET @ddl = CONCAT('ALTER TABLE `', tbl, '` ADD UNIQUE KEY `uk_', tbl, '_company_', col, '` (`company_id`, `', col, '`)');
  PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
END$$

DELIMITER ;

-- ---------------------------------------------------------------------------------------
-- company_id on every business table, and on users.
-- ---------------------------------------------------------------------------------------
CALL v2_add_company('app_settings');
CALL v2_add_company('audit_logs');
CALL v2_add_company('book_issues');
CALL v2_add_company('books');
CALL v2_add_company('component_categories');
CALL v2_add_company('component_usage');
CALL v2_add_company('components');
CALL v2_add_company('equipment');
CALL v2_add_company('inventory_transactions');
CALL v2_add_company('invoice_extractions');
CALL v2_add_company('item_specifications');
CALL v2_add_company('members');
CALL v2_add_company('notifications');
CALL v2_add_company('project_component_usage');
CALL v2_add_company('project_stock');
CALL v2_add_company('projects');
CALL v2_add_company('purchase_items');
CALL v2_add_company('purchases');
CALL v2_add_company('storage_racks');
CALL v2_add_company('suppliers');
CALL v2_add_company('team_members');
CALL v2_add_company('users');

-- ---------------------------------------------------------------------------------------
-- Business keys: unique per company instead of globally.
-- (This also removes the duplicate unique indexes some tables carried.)
-- ---------------------------------------------------------------------------------------
CALL v2_unique_per_company('app_settings', 'setting_key');
CALL v2_unique_per_company('books', 'book_code');
CALL v2_unique_per_company('component_categories', 'name');
CALL v2_unique_per_company('components', 'component_name');
CALL v2_unique_per_company('components', 'item_code');
CALL v2_unique_per_company('equipment', 'item_code');
CALL v2_unique_per_company('equipment', 'serial_number');
CALL v2_unique_per_company('members', 'employee_id');
CALL v2_unique_per_company('purchases', 'invoice_number');
CALL v2_unique_per_company('storage_racks', 'code');
CALL v2_unique_per_company('suppliers', 'supplier_code');
CALL v2_unique_per_company('team_members', 'name');

DROP PROCEDURE `v2_add_company`;
DROP PROCEDURE `v2_unique_per_company`;
