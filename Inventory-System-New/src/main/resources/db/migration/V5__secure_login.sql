-- F4 secure login: session revocation, two-step sign-in (TOTP), password reset, sign-in history.

ALTER TABLE `users`
  -- Bumped to sign the account out everywhere: tokens carry the version they were issued with.
  ADD COLUMN `token_version` int NOT NULL DEFAULT 0,
  -- Base32 TOTP secret; set during setup, active only once totp_enabled = 1.
  ADD COLUMN `totp_secret` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  ADD COLUMN `totp_enabled` bit(1) NOT NULL DEFAULT b'0',
  -- Comma-separated SHA-256 hashes of the unused one-time backup codes.
  ADD COLUMN `backup_codes` varchar(1024) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  ADD COLUMN `password_changed_at` datetime(6) DEFAULT NULL;

CREATE TABLE `password_reset_tokens` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `user_id` bigint NOT NULL,
  -- SHA-256 of the token; the token itself is only ever in the link.
  `token_hash` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `expires_at` datetime(6) NOT NULL,
  `used_at` datetime(6) DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_password_reset_token_hash` (`token_hash`),
  KEY `idx_password_reset_user` (`user_id`),
  CONSTRAINT `fk_password_reset_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `login_events` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `user_id` bigint DEFAULT NULL,
  `company_id` bigint DEFAULT NULL,
  `email` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `success` bit(1) NOT NULL,
  -- OK, BAD_PASSWORD, BAD_CODE, LOCKED, DISABLED, PASSWORD_RESET, ...
  `event` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ip` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `user_agent` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_login_events_user` (`user_id`, `created_at`),
  KEY `idx_login_events_company` (`company_id`, `created_at`),
  CONSTRAINT `fk_login_events_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
