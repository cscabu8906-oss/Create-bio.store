-- CreateBio (createbio.store) — MySQL / MariaDB Permanent Production Schema for Hostinger
-- Safe & Non-Destructive: Uses CREATE TABLE IF NOT EXISTS and INSERT IGNORE only.
-- Engine: InnoDB | Charset: utf8mb4_unicode_ci (supports English, Bengali, and Hindi scripts natively)

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(120) NOT NULL,
  `email` VARCHAR(160) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `plan` ENUM('free', 'premium') NOT NULL DEFAULT 'free',
  `ai_credits_used` INT UNSIGNED NOT NULL DEFAULT 0,
  `consent_given` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`),
  KEY `idx_users_plan` (`plan`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(120) NOT NULL,
  `email` VARCHAR(160) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` VARCHAR(40) NOT NULL DEFAULT 'super_admin',
  `totp_secret` VARCHAR(128) NULL DEFAULT NULL,
  `totp_enabled` TINYINT(1) NOT NULL DEFAULT 0,
  `totp_backup_codes` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_admin_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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

CREATE TABLE IF NOT EXISTS `password_resets` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(160) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `expires_at` VARCHAR(40) NOT NULL,
  `used` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_resets_email_token` (`email`, `token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `templates` (
  `id` VARCHAR(20) NOT NULL,
  `slug` VARCHAR(80) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `category` VARCHAR(60) NOT NULL,
  `tier` ENUM('free', 'premium') NOT NULL DEFAULT 'free',
  `layout` VARCHAR(50) NOT NULL,
  `motif` VARCHAR(50) NOT NULL,
  `description` TEXT NOT NULL,
  `primary_color` VARCHAR(20) NOT NULL,
  `accent_color` VARCHAR(20) NOT NULL,
  `background_color` VARCHAR(20) NOT NULL,
  `surface_color` VARCHAR(20) NOT NULL,
  `text_color` VARCHAR(20) NOT NULL,
  `muted_color` VARCHAR(20) NOT NULL,
  `font_heading` VARCHAR(30) NOT NULL,
  `font_body` VARCHAR(30) NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_templates_slug` (`slug`),
  KEY `idx_templates_tier_active` (`tier`, `is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `biodata_profiles` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `template_slug` VARCHAR(80) NOT NULL,
  `language` ENUM('English', 'Bengali', 'Hindi') NOT NULL DEFAULT 'English',
  `data_json` LONGTEXT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_biodata_user_id` (`user_id`),
  KEY `idx_biodata_created_at` (`created_at`),
  CONSTRAINT `fk_biodata_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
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

CREATE TABLE IF NOT EXISTS `subscriptions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `plan_code` VARCHAR(60) NOT NULL,
  `status` ENUM('active', 'expired', 'cancelled') NOT NULL DEFAULT 'active',
  `starts_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `expires_at` VARCHAR(40) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_sub_user_status` (`user_id`, `status`),
  CONSTRAINT `fk_sub_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payments` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `gateway` VARCHAR(30) NOT NULL DEFAULT 'razorpay',
  `razorpay_order_id` VARCHAR(100) NOT NULL,
  `razorpay_payment_id` VARCHAR(100) NULL,
  `razorpay_signature` VARCHAR(160) NULL,
  `amount_paise` INT UNSIGNED NOT NULL,
  `currency` VARCHAR(10) NOT NULL DEFAULT 'INR',
  `plan_code` VARCHAR(60) NOT NULL,
  `status` ENUM('created', 'captured', 'failed', 'refunded') NOT NULL DEFAULT 'created',
  `is_test_mode` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_payments_user_id` (`user_id`),
  KEY `idx_payments_order_id` (`razorpay_order_id`),
  CONSTRAINT `fk_payments_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ai_usage` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NULL,
  `guest_key` VARCHAR(80) NULL,
  `task_type` VARCHAR(50) NOT NULL,
  `style_tone` VARCHAR(40) NOT NULL,
  `language` VARCHAR(30) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ai_usage_user_id` (`user_id`),
  KEY `idx_ai_usage_created_at` (`created_at`),
  CONSTRAINT `fk_ai_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `website_settings` (
  `setting_key` VARCHAR(80) NOT NULL,
  `setting_value` TEXT NOT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`setting_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `contact_messages` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(120) NOT NULL,
  `email` VARCHAR(160) NOT NULL,
  `subject` VARCHAR(180) NOT NULL,
  `message` TEXT NOT NULL,
  `status` ENUM('new', 'reviewed', 'resolved') NOT NULL DEFAULT 'new',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_contact_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `faqs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `question` VARCHAR(255) NOT NULL,
  `answer` TEXT NOT NULL,
  `category` VARCHAR(60) NOT NULL DEFAULT 'General',
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ad_placements` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `slot_key` VARCHAR(60) NOT NULL,
  `slot_name` VARCHAR(120) NOT NULL,
  `ad_client` VARCHAR(80) NOT NULL DEFAULT '',
  `ad_slot_id` VARCHAR(80) NOT NULL DEFAULT '',
  `is_enabled` TINYINT(1) NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ad_slot_key` (`slot_key`)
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

INSERT IGNORE INTO `website_settings` (`setting_key`, `setting_value`) VALUES
('site_name', 'CreateBio'),
('site_domain', 'https://createbio.store'),
('tagline', 'Your Story. Your Biodata. Beautifully Created.'),
('hero_headline', 'Your Story. Your Biodata. Beautifully Created.'),
('hero_subheadline', 'Compose culturally respectful, print-ready A4 personal, career, and family biodatas in English, Bengali, or Hindi with curated templates and an AI writing assistant.'),
('currency', 'INR'),
('currency_symbol', '₹'),
('free_price', '0'),
('premium_monthly_price', '299'),
('premium_lifetime_price', '799'),
('free_ai_limit', '5'),
('premium_ai_limit', '100'),
('free_max_biodatas', '2'),
('premium_max_biodatas', '25'),
('adsense_global_enabled', '0'),
('adsense_publisher_id', ''),
('ga_enabled', '1'),
('ga_measurement_id', 'G-QZXZEYDCM3'),
('gsc_verification_code', 'EJFxlagt7XP9E0DbvBeJtDR5T-KKZmH9sT3pdAImmoQ'),
('gsc_html_file_token', ''),
('razorpay_mode', 'test'),
('support_email', 'support@createbio.store'),
('whatsapp_enabled', '1'),
('whatsapp_number', ''),
('whatsapp_message', 'Hi CreateBio Support, I need help with my biodata.');

SET FOREIGN_KEY_CHECKS = 1;
