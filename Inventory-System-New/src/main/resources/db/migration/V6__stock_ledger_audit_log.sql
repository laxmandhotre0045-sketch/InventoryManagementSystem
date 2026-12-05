-- F9 stock ledger + F10 audit log.

-- ---- F9: every stock movement says why it happened and what it was worth -------------

ALTER TABLE `inventory_transactions`
  ADD COLUMN `reason` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  ADD COLUMN `reference_type` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  ADD COLUMN `reference_id` bigint DEFAULT NULL,
  ADD COLUMN `unit_cost` decimal(15,2) DEFAULT NULL,
  ADD KEY `idx_inv_tx_ledger` (`company_id`, `component_id`, `created_at`, `id`),
  ADD KEY `idx_inv_tx_company_created` (`company_id`, `created_at`);

-- Same rules as StockReason.infer(), for the movements recorded before this release.
UPDATE `inventory_transactions` SET `reason` = CASE
    WHEN `remarks` LIKE 'Invoice stock in:%' OR `remarks` LIKE 'Purchase stock in:%' THEN 'PURCHASE'
    WHEN `remarks` LIKE 'Invoice deleted:%' THEN 'PURCHASE_REMOVED'
    WHEN `remarks` LIKE 'Invoice restored from bin:%' THEN 'PURCHASE_RESTORED'
    WHEN `remarks` LIKE 'Bought for project:%' THEN 'PROJECT_PURCHASE'
    WHEN `remarks` LIKE 'Project usage:%' THEN 'PROJECT_ISSUE'
    WHEN `remarks` LIKE 'Storage pick %' THEN 'PICK'
    WHEN `remarks` LIKE 'Used [%' THEN 'USED'
    WHEN `transaction_type` = 'STOCK_IN' THEN 'MANUAL_IN'
    ELSE 'MANUAL_OUT'
  END
WHERE `reason` IS NULL;

-- Value movements at today's unit price where nothing better is known.
UPDATE `inventory_transactions` t
  JOIN `components` c ON c.id = t.component_id
   SET t.unit_cost = c.unit_price
 WHERE t.unit_cost IS NULL;

-- ---- F10: audit log records field-level changes ----------------------------------------

ALTER TABLE `audit_logs`
  ADD COLUMN `changes` text COLLATE utf8mb4_unicode_ci,
  ADD COLUMN `entity_label` varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  ADD COLUMN `ip` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  ADD KEY `idx_audit_company_time` (`company_id`, `timestamp`),
  ADD KEY `idx_audit_entity` (`company_id`, `entity_type`, `entity_id`);

-- Administrators get the new "Audit log: View" permission (the Administrator role is
-- computed from the code; this keeps the stored list in step for display).
UPDATE `access_roles`
   SET `permissions` = CONCAT(`permissions`, ',AUDIT_VIEW')
 WHERE `system_key` = 'ADMINISTRATOR' AND `permissions` NOT LIKE '%AUDIT_VIEW%';
