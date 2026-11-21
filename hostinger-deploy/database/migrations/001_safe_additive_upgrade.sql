-- CreateBio (createbio.store) — Safe Additive Migration 001
-- Strictly non-destructive: NEVER drops, truncates, or deletes existing tables or rows.
-- Run inside your already-selected Hostinger MySQL/MariaDB database via phpMyAdmin.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `sessions` (
  `id` VARCHAR(128) NOT NULL,
  `subject_id` BIGINT UNSIGNED NOT NULL,
  `subject_type` ENUM('user', 'admin') NOT NULL,
  `csrf_token` VARCHAR(255) NOT NULL,
  `expires_at` VARCHAR(40) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_sessions_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_files` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `biodata_id` BIGINT UNSIGNED NULL,
  `file_category` VARCHAR(32) NOT NULL DEFAULT 'portrait',
  `original_name` VARCHAR(255) NOT NULL,
  `stored_name` VARCHAR(180) NOT NULL,
  `mime_type` VARCHAR(80) NOT NULL,
  `byte_size` INT UNSIGNED NOT NULL,
  `sha256` CHAR(64) NOT NULL,
  `storage_rel_path` VARCHAR(255) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_files_user` (`user_id`),
  CONSTRAINT `fk_user_files_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_activity_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NULL,
  `actor_type` VARCHAR(20) NOT NULL DEFAULT 'user',
  `action` VARCHAR(80) NOT NULL,
  `details` TEXT NOT NULL,
  `ip_address` VARCHAR(80) NOT NULL DEFAULT '',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_activity_user` (`user_id`),
  KEY `idx_activity_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `backup_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `backup_type` VARCHAR(30) NOT NULL DEFAULT 'full',
  `status` ENUM('success', 'failed') NOT NULL,
  `archive_name` VARCHAR(255) NOT NULL DEFAULT '',
  `db_size_bytes` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `uploads_size_bytes` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total_size_bytes` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `sha256_checksum` VARCHAR(64) NOT NULL DEFAULT '',
  `encrypted` TINYINT(1) NOT NULL DEFAULT 1,
  `verified` TINYINT(1) NOT NULL DEFAULT 0,
  `external_status` VARCHAR(60) NOT NULL DEFAULT 'local_only',
  `triggered_by` VARCHAR(40) NOT NULL DEFAULT 'cron',
  `alert_acknowledged` TINYINT(1) NOT NULL DEFAULT 0,
  `duration_ms` INT UNSIGNED NOT NULL DEFAULT 0,
  `notes` TEXT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_backup_status_created` (`status`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `website_settings` (`setting_key`, `setting_value`) VALUES
('hero_headline', 'Your Story. Your Biodata. Beautifully Created.'),
('hero_subheadline', 'Compose culturally respectful, print-ready A4 personal, career, and family biodatas in English, Bengali, or Hindi with curated templates and an AI writing assistant.'),
('ga_enabled', '1'),
('ga_measurement_id', 'G-QZXZEYDCM3'),
('gsc_verification_code', 'EJFxlagt7XP9E0DbvBeJtDR5T-KKZmH9sT3pdAImmoQ'),
('gsc_html_file_token', ''),
('whatsapp_enabled', '1'),
('whatsapp_number', ''),
('whatsapp_message', 'Hi CreateBio Support, I need help with my biodata.');
