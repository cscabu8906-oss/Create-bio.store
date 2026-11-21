-- CreateBio (createbio.store) — Safe Additive Migration 002
-- Strictly non-destructive: NEVER drops, truncates, or deletes existing tables or rows.
-- Run inside your already-selected Hostinger MySQL/MariaDB database via phpMyAdmin.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `deployment_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `app_version` VARCHAR(40) NOT NULL DEFAULT '',
  `git_commit` VARCHAR(64) NOT NULL DEFAULT '',
  `node_env` VARCHAR(30) NOT NULL DEFAULT 'production',
  `db_engine` VARCHAR(20) NOT NULL DEFAULT 'mysql',
  `db_location` VARCHAR(255) NOT NULL DEFAULT '',
  `users_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `admins_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `biodatas_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `files_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `integrity_status` VARCHAR(20) NOT NULL DEFAULT 'ok',
  `notes` TEXT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_deploy_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
