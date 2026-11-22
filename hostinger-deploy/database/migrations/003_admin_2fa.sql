-- CreateBio (createbio.store) — Safe Additive Migration 003 (Admin 2FA)
-- Strictly non-destructive: adds nullable/defaulted TOTP columns to admin_users only if missing.
-- Safe to run on Hostinger MySQL 8.0+ and MariaDB 10.x via phpMyAdmin.

SET NAMES utf8mb4;

SET @db := DATABASE();

SET @q1 := (
  SELECT IF(
    EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'admin_users' AND COLUMN_NAME = 'totp_secret'),
    'SELECT 1',
    'ALTER TABLE `admin_users` ADD COLUMN `totp_secret` VARCHAR(128) NULL DEFAULT NULL AFTER `role`'
  )
);
PREPARE stmt1 FROM @q1;
EXECUTE stmt1;
DEALLOCATE PREPARE stmt1;

SET @q2 := (
  SELECT IF(
    EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'admin_users' AND COLUMN_NAME = 'totp_enabled'),
    'SELECT 1',
    'ALTER TABLE `admin_users` ADD COLUMN `totp_enabled` TINYINT(1) NOT NULL DEFAULT 0 AFTER `totp_secret`'
  )
);
PREPARE stmt2 FROM @q2;
EXECUTE stmt2;
DEALLOCATE PREPARE stmt2;

SET @q3 := (
  SELECT IF(
    EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'admin_users' AND COLUMN_NAME = 'totp_backup_codes'),
    'SELECT 1',
    'ALTER TABLE `admin_users` ADD COLUMN `totp_backup_codes` TEXT NULL AFTER `totp_enabled`'
  )
);
PREPARE stmt3 FROM @q3;
EXECUTE stmt3;
DEALLOCATE PREPARE stmt3;
