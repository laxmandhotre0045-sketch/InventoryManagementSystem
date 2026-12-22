-- V27: components marked as used from an uploaded BOM.
--
-- One row per confirmed BOM: which file, how many lines / pieces, for which project, who
-- confirmed it. The usage itself is written exactly as before (project usage records or
-- "Used [...]" stock-outs); this table only groups them and makes the confirm safe to
-- repeat: the browser sends a random client_request_id, and the same id again returns the
-- first batch without taking anything out of stock a second time.
--
-- Only a new table: nothing existing is changed.

CREATE TABLE `bom_usage_batches` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `company_id` bigint NOT NULL,
  `client_request_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `file_name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `extraction` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `boards` int NOT NULL DEFAULT 1,
  `project_id` bigint DEFAULT NULL,
  `reason` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `line_count` int NOT NULL,
  `total_quantity` int NOT NULL,
  `entry_ids` varchar(4000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_by` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` datetime(6) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_bom_usage_request` (`company_id`, `client_request_id`),
  KEY `idx_bom_usage_created` (`company_id`, `created_at`),
  CONSTRAINT `fk_bom_usage_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
