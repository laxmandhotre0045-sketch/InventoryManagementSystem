-- V4: storage picks.
--
-- A pick is one confirmed trip to the drawers (from the Storage 3D pick list or a BOM).
-- Confirming it takes the parts out of stock: every line writes a STOCK_OUT row in
-- inventory_transactions, and the pick itself goes into audit_logs.
--
-- * storage_picks.client_request_id: the browser sends a random id with each confirm, so
--   a double click or a network retry can never take the same parts out twice.
-- * storage_pick_lines keep a copy of the part name, item code and drawer at the time of
--   the pick, so the history still reads correctly after a part is renamed or moved.

CREATE TABLE `storage_picks` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `company_id` bigint NOT NULL,
  `client_request_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reference` varchar(80) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `note` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `picked_by` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `line_count` int NOT NULL,
  `total_quantity` int NOT NULL,
  `created_at` datetime(6) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_storage_picks_request` (`company_id`, `client_request_id`),
  KEY `idx_storage_picks_created` (`company_id`, `created_at`),
  CONSTRAINT `fk_storage_picks_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `storage_pick_lines` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `company_id` bigint NOT NULL,
  `pick_id` bigint NOT NULL,
  `line_no` int NOT NULL,
  `component_id` bigint NOT NULL,
  `component_name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `item_code` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `location` varchar(80) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `quantity` int NOT NULL,
  `stock_before` int NOT NULL,
  `stock_after` int NOT NULL,
  `transaction_id` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_storage_pick_lines_pick` (`pick_id`),
  KEY `idx_storage_pick_lines_component` (`company_id`, `component_id`),
  CONSTRAINT `fk_storage_pick_lines_pick` FOREIGN KEY (`pick_id`) REFERENCES `storage_picks` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_storage_pick_lines_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
