-- V10: faulty parts and their replacements.
--
-- Someone takes a part (a resistor, a relay...) or uses a piece of equipment, finds it is
-- faulty, and takes another one instead. Each report keeps the whole story in one row:
--   * what was faulty, how many, what was wrong, who found it, for which project;
--   * where the faulty units came from (the stock-out that issued them), or that they were
--     still counted in stock and were taken out (an ADJUST_DAMAGED movement);
--   * the replacement taken (a REPLACEMENT stock-out), who took it and when;
--   * what finally happened to the faulty units (scrapped, returned to the supplier,
--     repaired, no fault found).
--
-- Only a new table: nothing existing is changed. Component / equipment ids are kept without
-- foreign keys (like storage_pick_lines) so a report never blocks archiving or deleting an
-- item, and the name and code are copied so the history still reads correctly afterwards.

CREATE TABLE `fault_reports` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `company_id` bigint NOT NULL,
  `client_request_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  -- COMPONENT or EQUIPMENT
  `item_type` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `component_id` bigint DEFAULT NULL,
  `equipment_id` bigint DEFAULT NULL,
  `item_name` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `item_code` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `location` varchar(80) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `quantity` int NOT NULL,
  `description` varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL,
  `project_id` bigint DEFAULT NULL,
  `project_name` varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  -- The stock-out the faulty units left the stores with (pick, issue, use...), when known.
  `source_transaction_id` bigint DEFAULT NULL,
  -- The faulty units were still counted in stock and this report took them out.
  `removal_transaction_id` bigint DEFAULT NULL,
  -- OPEN -> REPLACED -> CLOSED (a report can also be closed without a replacement)
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `reported_by` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `reported_at` datetime(6) NOT NULL,
  `replacement_component_id` bigint DEFAULT NULL,
  `replacement_equipment_id` bigint DEFAULT NULL,
  `replacement_name` varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `replacement_code` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `replacement_quantity` int DEFAULT NULL,
  `replacement_transaction_id` bigint DEFAULT NULL,
  `replaced_by` varchar(120) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `replaced_at` datetime(6) DEFAULT NULL,
  -- SCRAPPED, RETURNED_TO_SUPPLIER, REPAIRED, NO_FAULT_FOUND
  `resolution` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `resolution_note` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `restock_transaction_id` bigint DEFAULT NULL,
  `resolved_by` varchar(120) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `resolved_at` datetime(6) DEFAULT NULL,
  -- Equipment: its status before the fault put it in MAINTENANCE, restored when repaired.
  `equipment_status_before` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_fault_reports_request` (`company_id`, `client_request_id`),
  KEY `idx_fault_reports_reported` (`company_id`, `reported_at`),
  KEY `idx_fault_reports_status` (`company_id`, `status`),
  KEY `idx_fault_reports_component` (`company_id`, `component_id`),
  KEY `idx_fault_reports_equipment` (`company_id`, `equipment_id`),
  CONSTRAINT `fk_fault_reports_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
