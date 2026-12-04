-- V3: roles & permissions.
--
-- * access_roles: each company's roles. A role is a named list of permissions
--   (see entity/Permission.java). Every company gets the built-in roles below
--   (keep in step with entity/SystemRole.java); owners can add their own.
-- * users.access_role_id: the role of each account. The company owner (MASTER_ADMIN)
--   has no role row: the owner always has every permission.
-- * Existing accounts keep their access: ADMIN -> Administrator, USER -> Viewer.

CREATE TABLE `access_roles` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `company_id` bigint NOT NULL,
  `name` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `permissions` varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL,
  `system_key` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `locked` bit(1) NOT NULL DEFAULT b'0',
  `created_at` datetime(6) DEFAULT NULL,
  `updated_at` datetime(6) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_access_roles_company_name` (`company_id`, `name`),
  UNIQUE KEY `uk_access_roles_company_system` (`company_id`, `system_key`),
  CONSTRAINT `fk_access_roles_company` FOREIGN KEY (`company_id`) REFERENCES `companies` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `access_roles` (`company_id`, `name`, `description`, `permissions`, `system_key`, `locked`, `created_at`, `updated_at`)
SELECT c.id, 'Administrator', 'Full access to every module. Cannot manage users and roles.',
       'COMPONENTS_VIEW,COMPONENTS_EDIT,STOCK_ADJUST,EQUIPMENT_VIEW,EQUIPMENT_EDIT,STORAGE_VIEW,STORAGE_EDIT,PROJECTS_VIEW,PROJECTS_EDIT,PURCHASES_VIEW,PURCHASES_EDIT,SUPPLIERS_VIEW,SUPPLIERS_EDIT,REPORTS_VIEW,LIBRARY_ACCESS,SETTINGS_MANAGE',
       'ADMINISTRATOR', b'1', NOW(6), NOW(6)
  FROM companies c;

INSERT INTO `access_roles` (`company_id`, `name`, `description`, `permissions`, `system_key`, `locked`, `created_at`, `updated_at`)
SELECT c.id, 'Store Keeper', 'Runs the stores: components, stock in/out, racks and equipment.',
       'COMPONENTS_VIEW,COMPONENTS_EDIT,STOCK_ADJUST,EQUIPMENT_VIEW,EQUIPMENT_EDIT,STORAGE_VIEW,STORAGE_EDIT,PROJECTS_VIEW,SUPPLIERS_VIEW,REPORTS_VIEW',
       'STORE_KEEPER', b'0', NOW(6), NOW(6)
  FROM companies c;

INSERT INTO `access_roles` (`company_id`, `name`, `description`, `permissions`, `system_key`, `locked`, `created_at`, `updated_at`)
SELECT c.id, 'Purchaser', 'Buys parts: purchases, invoices and suppliers.',
       'COMPONENTS_VIEW,STORAGE_VIEW,PROJECTS_VIEW,PURCHASES_VIEW,PURCHASES_EDIT,SUPPLIERS_VIEW,SUPPLIERS_EDIT,REPORTS_VIEW',
       'PURCHASER', b'0', NOW(6), NOW(6)
  FROM companies c;

INSERT INTO `access_roles` (`company_id`, `name`, `description`, `permissions`, `system_key`, `locked`, `created_at`, `updated_at`)
SELECT c.id, 'Viewer', 'Read-only: can look up components, equipment, racks and projects.',
       'COMPONENTS_VIEW,EQUIPMENT_VIEW,STORAGE_VIEW,PROJECTS_VIEW',
       'VIEWER', b'0', NOW(6), NOW(6)
  FROM companies c;

ALTER TABLE `users`
  ADD COLUMN `access_role_id` bigint DEFAULT NULL,
  ADD CONSTRAINT `fk_users_access_role` FOREIGN KEY (`access_role_id`) REFERENCES `access_roles` (`id`) ON DELETE SET NULL;

UPDATE `users` u
  JOIN `access_roles` r ON r.company_id = u.company_id AND r.system_key = 'ADMINISTRATOR'
   SET u.access_role_id = r.id
 WHERE u.role = 'ADMIN';

UPDATE `users` u
  JOIN `access_roles` r ON r.company_id = u.company_id AND r.system_key = 'VIEWER'
   SET u.access_role_id = r.id
 WHERE u.role = 'USER';
