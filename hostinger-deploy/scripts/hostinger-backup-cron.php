<?php
declare(strict_types=1);

/**
 * CreateBio (createbio.store) — Automated Hostinger Shared-Hosting PHP Daily Backup Runner
 *
 * Hostinger Cron Command (Daily at 02:00 UTC):
 *   /usr/bin/php /home/<cpanel_user>/createbio-backend/scripts/hostinger-backup-cron.php
 *
 * Features:
 * - Exports all Hostinger MySQL tables safely using PDO (no exec()/shell required)
 * - Archives all user-uploaded photos & documents from uploads_dir
 * - Encrypts archive using AES-256-GCM before saving outside public_html & Git repo
 * - Generates & verifies SHA-256 checksum + test decryption immediately post-write
 * - Enforces 30-day retention policy
 * - Sends encrypted off-site copy to configured remote webhook (optional)
 * - Logs every run to backup_logs table & backup.log; sends admin alerts on failure
 */

if (!function_exists('cbRunPhpBackup')) {
    function cbGetPhpBackupKey(array $config, string $backupDir): string
    {
        $rawKey = trim((string)($config['backup_encryption_key'] ?? ''));
        if (strlen($rawKey) >= 16 && $rawKey !== 'REPLACE_WITH_64_CHAR_HEX_KEY') {
            return $rawKey;
        }
        $keyFile = rtrim($backupDir, '/') . '/.backup.key';
        if (is_file($keyFile)) {
            $existing = trim((string)file_get_contents($keyFile));
            if (strlen($existing) >= 32) {
                return $existing;
            }
        }
        $generated = bin2hex(random_bytes(32));
        file_put_contents($keyFile, $generated);
        @chmod($keyFile, 0600);
        return $generated;
    }

    function cbDeriveAesKey(string $secret): string
    {
        return hash('sha256', 'createbio-php-backup-v1:' . $secret, true);
    }

    function cbEncryptZipAes256Gcm(string $plainBytes, string $secret): string
    {
        $key = cbDeriveAesKey($secret);
        $iv = random_bytes(12);
        $tag = '';
        $ciphertext = openssl_encrypt($plainBytes, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag, '', 16);
        if ($ciphertext === false || strlen($tag) !== 16) {
            throw new RuntimeException('AES-256-GCM encryption failed.');
        }
        return "CBPHP1\0\0" . $iv . $tag . $ciphertext;
    }

    function cbDecryptZipAes256Gcm(string $encBytes, string $secret): string
    {
        if (strlen($encBytes) < 36 || substr($encBytes, 0, 8) !== "CBPHP1\0\0") {
            throw new RuntimeException('Invalid PHP encrypted archive header.');
        }
        $iv = substr($encBytes, 8, 12);
        $tag = substr($encBytes, 20, 16);
        $ciphertext = substr($encBytes, 36);
        $key = cbDeriveAesKey($secret);
        $plain = openssl_decrypt($ciphertext, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
        if ($plain === false) {
            throw new RuntimeException('AES-256-GCM decryption verification failed.');
        }
        return $plain;
    }

    function cbVerifyPhpBackupArchive(string $archivePath, array $config): array
    {
        if (!is_file($archivePath)) {
            return ['valid' => false, 'sha256' => '', 'sizeBytes' => 0, 'error' => 'Archive missing on disk.'];
        }
        $raw = file_get_contents($archivePath);
        if ($raw === false) {
            return ['valid' => false, 'sha256' => '', 'sizeBytes' => 0, 'error' => 'Unable to read archive.'];
        }
        $sha256 = hash('sha256', $raw);
        $backupDir = dirname($archivePath);
        try {
            $secret = cbGetPhpBackupKey($config, $backupDir);
            $plainZip = cbDecryptZipAes256Gcm($raw, $secret);
            if (substr($plainZip, 0, 2) !== 'PK') {
                return ['valid' => false, 'sha256' => $sha256, 'sizeBytes' => strlen($raw), 'error' => 'Decrypted payload is not a valid ZIP archive.'];
            }
            return ['valid' => true, 'sha256' => $sha256, 'sizeBytes' => strlen($raw)];
        } catch (Throwable $e) {
            return ['valid' => false, 'sha256' => $sha256, 'sizeBytes' => strlen($raw), 'error' => $e->getMessage()];
        }
    }

    function cbAppendBackupLogLine(string $backupDir, string $line): void
    {
        $logFile = rtrim($backupDir, '/') . '/backup.log';
        @file_put_contents($logFile, '[' . gmdate('c') . '] ' . $line . PHP_EOL, FILE_APPEND);
    }

    function cbEscapeSqlValue(PDO $pdo, mixed $val): string
    {
        if ($val === null) return 'NULL';
        if (is_int($val) || is_float($val)) return (string)$val;
        if (is_bool($val)) return $val ? '1' : '0';
        return $pdo->quote((string)$val);
    }

    function cbRunPhpBackup(PDO $pdo, array $config, string $triggeredBy = 'cron', string $backupType = 'full'): array
    {
        $startMs = (int)round(microtime(true) * 1000);
        $backupDir = rtrim((string)($config['backup_dir'] ?? (dirname(__DIR__, 2) . '/createbio-storage/backups')), '/');
        $uploadsDir = rtrim((string)($config['uploads_dir'] ?? (dirname(__DIR__, 2) . '/createbio-storage/uploads')), '/');
        $retentionDays = max(1, (int)($config['backup_retention_days'] ?? 30));

        if (!is_dir($backupDir)) {
            mkdir($backupDir, 0750, true);
        }

        $ts = gmdate('Y-m-d\TH-i-s\Z');
        $archiveName = "createbio-backup-{$backupType}-{$ts}.zip.enc";
        $archivePath = "{$backupDir}/{$archiveName}";
        $tmpZip = "{$backupDir}/.tmp-{$ts}.zip";

        $dbSizeBytes = 0;
        $uploadsSizeBytes = 0;
        $totalSizeBytes = 0;
        $sha256 = '';
        $externalStatus = 'local_only';

        $tables = [
            'users',
            'admin_users',
            'sessions',
            'password_resets',
            'templates',
            'biodata_profiles',
            'user_files',
            'user_activity_logs',
            'subscriptions',
            'payments',
            'ai_usage',
            'website_settings',
            'contact_messages',
            'faqs',
            'ad_placements',
            'backup_logs',
        ];

        try {
            if (!class_exists('ZipArchive')) {
                throw new RuntimeException('PHP ZipArchive extension is required for backups.');
            }
            $zip = new ZipArchive();
            if ($zip->open($tmpZip, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
                throw new RuntimeException('Unable to create temporary backup archive.');
            }

            if ($backupType === 'full' || $backupType === 'database') {
                $snapshot = [];
                $sqlLines = [
                    '-- CreateBio (createbio.store) Automated MySQL Backup',
                    '-- Generated: ' . gmdate('c'),
                    'SET NAMES utf8mb4;',
                    '',
                ];
                foreach ($tables as $tbl) {
                    try {
                        $rows = $pdo->query("SELECT * FROM `{$tbl}`")->fetchAll(PDO::FETCH_ASSOC);
                    } catch (Throwable) {
                        $rows = [];
                    }
                    $snapshot[$tbl] = $rows;
                    $sqlLines[] = "-- Table: {$tbl} (" . count($rows) . ' rows)';
                    foreach ($rows as $r) {
                        $cols = array_map(fn($c) => "`{$c}`", array_keys($r));
                        $vals = array_map(fn($v) => cbEscapeSqlValue($pdo, $v), array_values($r));
                        $sqlLines[] = "INSERT IGNORE INTO `{$tbl}` (" . implode(', ', $cols) . ') VALUES (' . implode(', ', $vals) . ');';
                    }
                    $sqlLines[] = '';
                }

                $sqlText = implode("\n", $sqlLines);
                $jsonText = json_encode([
                    'exportedAt' => gmdate('c'),
                    'engine' => 'mysql',
                    'tables' => $snapshot,
                ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT) ?: '{}';

                $zip->addFromString('database/dump.sql', $sqlText);
                $zip->addFromString('database/snapshot.json', $jsonText);
                $dbSizeBytes = strlen($sqlText) + strlen($jsonText);
            }

            if ($backupType === 'full' || $backupType === 'uploads') {
                if (is_dir($uploadsDir)) {
                    $it = new RecursiveIteratorIterator(
                        new RecursiveDirectoryIterator($uploadsDir, FilesystemIterator::SKIP_DOTS)
                    );
                    foreach ($it as $fileInfo) {
                        /** @var SplFileInfo $fileInfo */
                        if ($fileInfo->isFile()) {
                            $full = $fileInfo->getPathname();
                            $rel = ltrim(str_replace('\\', '/', substr($full, strlen($uploadsDir))), '/');
                            $uploadsSizeBytes += $fileInfo->getSize();
                            $zip->addFile($full, "uploads/{$rel}");
                        }
                    }
                }
            }

            $manifest = json_encode([
                'app' => 'createbio.store',
                'runtime' => 'php-' . PHP_VERSION,
                'backupType' => $backupType,
                'triggeredBy' => $triggeredBy,
                'createdAt' => gmdate('c'),
                'retentionDays' => $retentionDays,
            ], JSON_PRETTY_PRINT) ?: '{}';
            $zip->addFromString('config/manifest.json', $manifest);
            $zip->close();

            $plainZipBytes = file_get_contents($tmpZip);
            @unlink($tmpZip);
            if ($plainZipBytes === false) {
                throw new RuntimeException('Failed reading compiled backup zip.');
            }

            $secret = cbGetPhpBackupKey($config, $backupDir);
            $encBytes = cbEncryptZipAes256Gcm($plainZipBytes, $secret);
            file_put_contents($archivePath, $encBytes);
            @chmod($archivePath, 0600);

            $check = cbVerifyPhpBackupArchive($archivePath, $config);
            if (empty($check['valid'])) {
                throw new RuntimeException((string)($check['error'] ?? 'Post-write integrity verification failed.'));
            }

            $sha256 = (string)$check['sha256'];
            $totalSizeBytes = (int)$check['sizeBytes'];
            file_put_contents("{$archivePath}.sha256", "{$sha256}  {$archiveName}\n");
            @chmod("{$archivePath}.sha256", 0600);

            $remoteWebhook = trim((string)($config['backup_remote_webhook_url'] ?? ''));
            if ($remoteWebhook !== '') {
                $ch = curl_init($remoteWebhook);
                curl_setopt_array($ch, [
                    CURLOPT_POST => true,
                    CURLOPT_RETURNTRANSFER => true,
                    CURLOPT_HTTPHEADER => [
                        'Content-Type: application/octet-stream',
                        "X-CreateBio-Backup-Name: {$archiveName}",
                        "X-CreateBio-SHA256: {$sha256}",
                    ],
                    CURLOPT_POSTFIELDS => $encBytes,
                    CURLOPT_TIMEOUT => 45,
                ]);
                curl_exec($ch);
                $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
                curl_close($ch);
                $externalStatus = ($code >= 200 && $code < 300) ? 'synced_webhook' : 'external_sync_failed';
            }

            // Enforce 30-day retention
            $cutoff = time() - ($retentionDays * 86400);
            $pruned = 0;
            foreach (glob("{$backupDir}/createbio-backup-*") ?: [] as $candidate) {
                if (basename($candidate) === $archiveName || basename($candidate) === "{$archiveName}.sha256") {
                    continue;
                }
                if (is_file($candidate) && filemtime($candidate) < $cutoff) {
                    if (@unlink($candidate)) {
                        $pruned++;
                    }
                }
            }

            $durationMs = (int)round(microtime(true) * 1000) - $startMs;
            $notes = "AES-256-GCM encrypted & SHA-256 verified." . ($pruned > 0 ? " Pruned {$pruned} expired file(s)." : '');

            $stmt = $pdo->prepare(
                "INSERT INTO backup_logs (
                    backup_type, status, archive_name, db_size_bytes, uploads_size_bytes,
                    total_size_bytes, sha256_checksum, encrypted, verified, external_status,
                    triggered_by, alert_acknowledged, duration_ms, notes
                ) VALUES (?, 'success', ?, ?, ?, ?, ?, 1, 1, ?, ?, 0, ?, ?)"
            );
            $stmt->execute([
                $backupType,
                $archiveName,
                $dbSizeBytes,
                $uploadsSizeBytes,
                $totalSizeBytes,
                $sha256,
                $externalStatus,
                $triggeredBy,
                $durationMs,
                $notes,
            ]);
            $id = (int)$pdo->lastInsertId();
            cbAppendBackupLogLine($backupDir, "SUCCESS type={$backupType} by={$triggeredBy} file={$archiveName} size={$totalSizeBytes} sha256={$sha256}");

            $rowStmt = $pdo->prepare('SELECT * FROM backup_logs WHERE id = ?');
            $rowStmt->execute([$id]);
            return $rowStmt->fetch(PDO::FETCH_ASSOC) ?: ['id' => $id, 'status' => 'success'];
        } catch (Throwable $e) {
            @unlink($tmpZip);
            $durationMs = (int)round(microtime(true) * 1000) - $startMs;
            $msg = $e->getMessage();

            try {
                $stmt = $pdo->prepare(
                    "INSERT INTO backup_logs (
                        backup_type, status, archive_name, db_size_bytes, uploads_size_bytes,
                        total_size_bytes, sha256_checksum, encrypted, verified, external_status,
                        triggered_by, alert_acknowledged, duration_ms, notes
                    ) VALUES (?, 'failed', ?, ?, ?, ?, ?, 0, 0, 'failed', ?, 0, ?, ?)"
                );
                $stmt->execute([
                    $backupType,
                    $archiveName,
                    $dbSizeBytes,
                    $uploadsSizeBytes,
                    $totalSizeBytes,
                    $sha256,
                    $triggeredBy,
                    $durationMs,
                    $msg,
                ]);
            } catch (Throwable) {
                // ignore DB log error
            }

            cbAppendBackupLogLine($backupDir, "FAILED type={$backupType} by={$triggeredBy} error={$msg}");

            // Alert administrator on failure
            $alertWebhook = trim((string)($config['alert_webhook_url'] ?? ''));
            if ($alertWebhook !== '') {
                $ch = curl_init($alertWebhook);
                curl_setopt_array($ch, [
                    CURLOPT_POST => true,
                    CURLOPT_RETURNTRANSFER => true,
                    CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
                    CURLOPT_POSTFIELDS => json_encode([
                        'service' => 'createbio.store',
                        'severity' => 'critical',
                        'event' => 'backup_failed',
                        'message' => $msg,
                        'timestamp' => gmdate('c'),
                    ]),
                    CURLOPT_TIMEOUT => 10,
                ]);
                @curl_exec($ch);
                @curl_close($ch);
            }
            $alertEmail = trim((string)($config['alert_email'] ?? ''));
            if ($alertEmail !== '' && function_exists('mail')) {
                @mail($alertEmail, '[CreateBio] Automated Daily Backup Failed', "Backup failed at " . gmdate('c') . "\nError: {$msg}");
            }

            return ['status' => 'failed', 'notes' => $msg];
        }
    }
}

// CLI Cron Execution Entry Point
if (PHP_SAPI === 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    $config = require dirname(__DIR__) . '/config.php';
    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
        $config['db_host'],
        (int)($config['db_port'] ?? 3306),
        $config['db_name']
    );
    $pdo = new PDO($dsn, $config['db_user'], $config['db_pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    $res = cbRunPhpBackup($pdo, $config, 'cron', 'full');
    echo json_encode($res, JSON_PRETTY_PRINT) . PHP_EOL;
    exit(($res['status'] ?? 'failed') === 'success' ? 0 : 1);
}
