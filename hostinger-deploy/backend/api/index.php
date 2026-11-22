<?php
declare(strict_types=1);

/**
 * CreateBio (createbio.store) — Complete Hostinger PHP 8.2+ REST API Router
 *
 * Security & Storage Architecture:
 * - PDO Prepared Statements only (ATTR_EMULATE_PREPARES => false)
 * - Bcrypt password_hash / password_verify
 * - Timing-safe CSRF validation
 * - 20-minute automatic inactivity timeout for users & 10-minute for admins
 * - Admin RFC 6238 TOTP Two-Factor Authentication + recovery codes
 * - Protected file uploads stored OUTSIDE public_html & Git repo with magic-byte validation
 * - Non-destructive MySQL operations & automated daily encrypted backup endpoints
 */

$config = require dirname(__DIR__) . '/config.php';
require_once dirname(__DIR__) . '/scripts/hostinger-backup-cron.php';

const USER_SESSION_TIMEOUT_SECONDS = 1200; // 20 minutes exact parity with Node backend
const ADMIN_SESSION_TIMEOUT_SECONDS = 600; // 10 minutes exact parity with Node backend
const PORTRAIT_MAX_BYTES = 3 * 1024 * 1024;
const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

$route = trim((string)($_GET['route'] ?? ''), '/');
$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));

// Raw binary endpoints (files/{id}, admin/backups/{id}/download) control their own Content-Type
$isBinaryRoute =
    ($method === 'GET' && preg_match('#^files/\d+$#', $route) === 1) ||
    ($method === 'GET' && preg_match('#^admin/backups/\d+/download$#', $route) === 1);

if (!$isBinaryRoute) {
    header('Content-Type: application/json; charset=utf-8');
}
header('X-Content-Type-Options: nosniff');

function getDb(array $config): PDO
{
    static $pdo = null;
    if ($pdo === null) {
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
    }
    return $pdo;
}

function jsonOut(int $code, array $payload): never
{
    http_response_code($code);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function getJsonBody(): array
{
    $raw = file_get_contents('php://input');
    $decoded = json_decode($raw ?: '{}', true);
    return is_array($decoded) ? $decoded : [];
}

function isProdEnv(array $config): bool
{
    return ($config['env'] ?? 'production') === 'production' || !empty($_SERVER['HTTPS']);
}

function issueCookie(string $name, string $val, int $maxAge, bool $httpOnly, array $config): void
{
    setcookie($name, $val, [
        'expires' => $maxAge > 0 ? time() + $maxAge : time() - 3600,
        'path' => '/',
        'httponly' => $httpOnly,
        'samesite' => 'Lax',
        'secure' => isProdEnv($config),
    ]);
}

function verifyCsrf(): void
{
    $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
        return;
    }
    $headerToken = (string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    $cookieToken = (string)($_COOKIE['cb_csrf'] ?? '');
    if ($headerToken === '' || $cookieToken === '' || !hash_equals($cookieToken, $headerToken)) {
        jsonOut(403, ['error' => 'Invalid or missing CSRF security token.']);
    }
}

function createDbSession(PDO $pdo, int $subjectId, string $subjectType, array $config): string
{
    $sid = bin2hex(random_bytes(32));
    $csrf = bin2hex(random_bytes(24));
    $ttl = $subjectType === 'admin' ? ADMIN_SESSION_TIMEOUT_SECONDS : USER_SESSION_TIMEOUT_SECONDS;
    $expiresAt = gmdate('Y-m-d\TH:i:s\Z', time() + $ttl);

    $pdo->prepare('INSERT INTO sessions (id, subject_id, subject_type, csrf_token, expires_at) VALUES (?, ?, ?, ?, ?)')
        ->execute([$sid, $subjectId, $subjectType, $csrf, $expiresAt]);

    $cookieName = $subjectType === 'admin'
        ? ($config['admin_session_name'] ?? 'cb_admin_session')
        : ($config['session_name'] ?? 'cb_session');

    issueCookie($cookieName, $sid, $ttl, true, $config);
    return $expiresAt;
}

function refreshDbSession(PDO $pdo, string $sid, string $cookieName, array $config, string $subjectType = 'user'): string
{
    $ttl = $subjectType === 'admin' ? ADMIN_SESSION_TIMEOUT_SECONDS : USER_SESSION_TIMEOUT_SECONDS;
    $expiresAt = gmdate('Y-m-d\TH:i:s\Z', time() + $ttl);
    $pdo->prepare('UPDATE sessions SET expires_at = ? WHERE id = ?')->execute([$expiresAt, $sid]);
    issueCookie($cookieName, $sid, $ttl, true, $config);
    return $expiresAt;
}

function getAuthenticatedUser(PDO $pdo, array $config): ?array
{
    $cookieName = $config['session_name'] ?? 'cb_session';
    $sid = (string)($_COOKIE[$cookieName] ?? '');
    if ($sid === '') {
        return null;
    }
    $stmt = $pdo->prepare(
        "SELECT s.id AS sid, s.expires_at, u.id, u.name, u.email, u.plan, u.ai_credits_used, u.created_at
         FROM sessions s JOIN users u ON u.id = s.subject_id
         WHERE s.id = ? AND s.subject_type = 'user'"
    );
    $stmt->execute([$sid]);
    $row = $stmt->fetch();
    if (!$row) {
        return null;
    }
    if (strtotime($row['expires_at']) <= time()) {
        $pdo->prepare('DELETE FROM sessions WHERE id = ?')->execute([$sid]);
        issueCookie($cookieName, '', 0, true, $config);
        return ['__expired' => true];
    }
    return $row;
}

function requireUser(PDO $pdo, array $config): array
{
    $user = getAuthenticatedUser($pdo, $config);
    if (!$user) {
        jsonOut(401, ['error' => 'Please sign in to continue.']);
    }
    if (!empty($user['__expired'])) {
        jsonOut(401, ['error' => 'Your session expired after 20 minutes of inactivity. Please sign in again.', 'sessionExpired' => true]);
    }
    return $user;
}

function getAuthenticatedAdmin(PDO $pdo, array $config): ?array
{
    $cookieName = $config['admin_session_name'] ?? 'cb_admin_session';
    $sid = (string)($_COOKIE[$cookieName] ?? '');
    if ($sid === '') {
        return null;
    }
    $stmt = $pdo->prepare(
        "SELECT s.id AS sid, s.expires_at, a.id, a.name, a.email, a.role, COALESCE(a.totp_enabled, 0) AS totp_enabled
         FROM sessions s JOIN admin_users a ON a.id = s.subject_id
         WHERE s.id = ? AND s.subject_type = 'admin'"
    );
    $stmt->execute([$sid]);
    $row = $stmt->fetch();
    if (!$row) {
        return null;
    }
    if (strtotime($row['expires_at']) <= time()) {
        $pdo->prepare('DELETE FROM sessions WHERE id = ?')->execute([$sid]);
        issueCookie($cookieName, '', 0, true, $config);
        return ['__expired' => true];
    }
    return $row;
}

function requireAdmin(PDO $pdo, array $config): array
{
    $admin = getAuthenticatedAdmin($pdo, $config);
    if (!$admin) {
        jsonOut(401, ['error' => 'Administrator authentication required.']);
    }
    if (!empty($admin['__expired'])) {
        jsonOut(401, ['error' => 'Administrator session expired after 10 minutes of inactivity.', 'sessionExpired' => true]);
    }
    return $admin;
}

// --- RFC 6238 TOTP & Recovery Code Helpers ---
function cbBase64UrlEncode(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function cbBase64UrlDecode(string $data): string|false
{
    $padded = strtr($data, '-_', '+/');
    $rem = strlen($padded) % 4;
    if ($rem > 0) {
        $padded .= str_repeat('=', 4 - $rem);
    }
    return base64_decode($padded, true);
}

function cbGetSigningSecret(PDO $pdo, array $config): string
{
    $cfgKey = trim((string)($config['session_secret'] ?? $config['backup_encryption_key'] ?? ''));
    if ($cfgKey !== '' && !str_starts_with($cfgKey, 'REPLACE_WITH')) {
        return hash('sha256', 'cb_admin_2fa_hmac_' . $cfgKey, true);
    }
    $stmt = $pdo->prepare("SELECT setting_value FROM website_settings WHERE setting_key = 'internal_2fa_hmac_secret'");
    $stmt->execute();
    $existing = $stmt->fetchColumn();
    if (is_string($existing) && strlen($existing) >= 32) {
        return hash('sha256', $existing, true);
    }
    $generated = bin2hex(random_bytes(32));
    $pdo->prepare("INSERT INTO website_settings (setting_key, setting_value) VALUES ('internal_2fa_hmac_secret', ?) ON DUPLICATE KEY UPDATE setting_value = setting_value")
        ->execute([$generated]);
    return hash('sha256', $generated, true);
}

function cbCreateSignedPayload(PDO $pdo, array $config, array $payload, int $ttlSeconds): string
{
    $payload['exp'] = (time() + $ttlSeconds) * 1000;
    $encoded = cbBase64UrlEncode((string)json_encode($payload, JSON_UNESCAPED_SLASHES));
    $sig = cbBase64UrlEncode(hash_hmac('sha256', $encoded, cbGetSigningSecret($pdo, $config), true));
    return "{$encoded}.{$sig}";
}

function cbVerifySignedPayload(PDO $pdo, array $config, string $token): ?array
{
    $parts = explode('.', $token);
    if (count($parts) !== 2) {
        return null;
    }
    [$encoded, $sig] = $parts;
    $expected = cbBase64UrlEncode(hash_hmac('sha256', $encoded, cbGetSigningSecret($pdo, $config), true));
    if (!hash_equals($expected, $sig)) {
        return null;
    }
    $raw = cbBase64UrlDecode($encoded);
    if ($raw === false) {
        return null;
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded) || empty($decoded['exp']) || (int)$decoded['exp'] <= time() * 1000) {
        return null;
    }
    return $decoded;
}

function cbBase32Encode(string $bytes): string
{
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $bits = 0;
    $val = 0;
    $out = '';
    $len = strlen($bytes);
    for ($i = 0; $i < $len; $i++) {
        $val = ($val << 8) | ord($bytes[$i]);
        $bits += 8;
        while ($bits >= 5) {
            $out .= $alphabet[($val >> ($bits - 5)) & 31];
            $bits -= 5;
        }
    }
    if ($bits > 0) {
        $out .= $alphabet[($val << (5 - $bits)) & 31];
    }
    return $out;
}

function cbBase32Decode(string $input): ?string
{
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $clean = preg_replace('/[\s=-]+/', '', strtoupper($input)) ?? '';
    $bits = 0;
    $val = 0;
    $out = '';
    $len = strlen($clean);
    for ($i = 0; $i < $len; $i++) {
        $idx = strpos($alphabet, $clean[$i]);
        if ($idx === false) {
            return null;
        }
        $val = ($val << 5) | $idx;
        $bits += 5;
        if ($bits >= 8) {
            $out .= chr(($val >> ($bits - 8)) & 255);
            $bits -= 8;
        }
    }
    return $out;
}

function cbVerifyTotpCode(string $secretBase32, string $candidateCode, int $window = 1): bool
{
    $cleaned = preg_replace('/\s+/', '', $candidateCode) ?? '';
    if (preg_match('/^\d{6}$/', $cleaned) !== 1) {
        return false;
    }
    $key = cbBase32Decode($secretBase32);
    if ($key === null || strlen($key) < 10) {
        return false;
    }
    $baseCounter = intdiv(time(), 30);
    for ($offset = -$window; $offset <= $window; $offset++) {
        $step = $baseCounter + $offset;
        if ($step < 0) {
            continue;
        }
        $high = ($step >> 32) & 0xFFFFFFFF;
        $low = $step & 0xFFFFFFFF;
        $counterBytes = pack('NN', $high, $low);
        $hmac = hash_hmac('sha1', $counterBytes, $key, true);
        $off = ord($hmac[19]) & 0x0F;
        $bin =
            ((ord($hmac[$off]) & 0x7F) << 24) |
            ((ord($hmac[$off + 1]) & 0xFF) << 16) |
            ((ord($hmac[$off + 2]) & 0xFF) << 8) |
            (ord($hmac[$off + 3]) & 0xFF);
        $expected = str_pad((string)($bin % 1000000), 6, '0', STR_PAD_LEFT);
        if (hash_equals($expected, $cleaned)) {
            return true;
        }
    }
    return false;
}

function cbGenerateRecoveryCodes(int $count = 8): array
{
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $plaintext = [];
    $hashes = [];
    for ($i = 0; $i < $count; $i++) {
        $bytes = random_bytes(8);
        $raw = '';
        for ($j = 0; $j < 8; $j++) {
            $raw .= $alphabet[ord($bytes[$j]) % strlen($alphabet)];
        }
        $formatted = substr($raw, 0, 4) . '-' . substr($raw, 4, 4);
        $plaintext[] = $formatted;
        $hashes[] = hash('sha256', str_replace('-', '', $formatted));
    }
    return ['plaintext' => $plaintext, 'hashes' => $hashes];
}

function cbParseRecoveryHashes(?string $json): array
{
    if (!$json) return [];
    $dec = json_decode($json, true);
    if (!is_array($dec)) return [];
    return array_values(array_filter($dec, fn($x) => is_string($x)));
}

function cbVerifyAndConsumeRecoveryCode(?string $storedJson, string $candidateCode): array
{
    $hashes = cbParseRecoveryHashes($storedJson);
    $normalized = preg_replace('/[^A-Z0-9]/', '', strtoupper($candidateCode)) ?? '';
    if (strlen($normalized) < 6 || count($hashes) === 0) {
        return ['valid' => false, 'remainingHashesJson' => json_encode($hashes), 'remainingCount' => count($hashes)];
    }
    $candHash = hash('sha256', $normalized);
    $matchedIdx = -1;
    foreach ($hashes as $idx => $target) {
        if (hash_equals($target, $candHash)) {
            $matchedIdx = $idx;
            break;
        }
    }
    if ($matchedIdx === -1) {
        return ['valid' => false, 'remainingHashesJson' => json_encode($hashes), 'remainingCount' => count($hashes)];
    }
    array_splice($hashes, $matchedIdx, 1);
    return ['valid' => true, 'remainingHashesJson' => json_encode($hashes), 'remainingCount' => count($hashes)];
}

function getSettingsMap(PDO $pdo): array
{
    $rows = $pdo->query('SELECT setting_key, setting_value FROM website_settings')->fetchAll();
    $map = [];
    foreach ($rows as $r) {
        $map[$r['setting_key']] = $r['setting_value'];
    }
    return $map;
}

function logActivity(PDO $pdo, ?int $userId, string $actorType, string $action, string $details): void
{
    try {
        $ip = (string)($_SERVER['REMOTE_ADDR'] ?? '');
        $pdo->prepare('INSERT INTO user_activity_logs (user_id, actor_type, action, details, ip_address) VALUES (?, ?, ?, ?, ?)')
            ->execute([$userId, $actorType, $action, $details, $ip]);
    } catch (Throwable) {
        // non-blocking
    }
}

function detectMagicMime(string $bytes): ?array
{
    if (strlen($bytes) < 12) return null;
    if (substr($bytes, 0, 3) === "\xFF\xD8\xFF") return ['mime' => 'image/jpeg', 'ext' => '.jpg'];
    if (substr($bytes, 0, 8) === "\x89PNG\r\n\x1A\n") return ['mime' => 'image/png', 'ext' => '.png'];
    if (substr($bytes, 0, 4) === 'RIFF' && substr($bytes, 8, 4) === 'WEBP') return ['mime' => 'image/webp', 'ext' => '.webp'];
    if (substr($bytes, 0, 5) === '%PDF-') return ['mime' => 'application/pdf', 'ext' => '.pdf'];
    return null;
}

function getUploadsBaseDir(array $config): string
{
    $dir = rtrim((string)($config['uploads_dir'] ?? (dirname(__DIR__, 2) . '/createbio-storage/uploads')), '/');
    if (!is_dir($dir)) {
        mkdir($dir, 0750, true);
    }
    return realpath($dir) ?: $dir;
}

function getBackupsBaseDir(array $config): string
{
    $dir = rtrim((string)($config['backup_dir'] ?? (dirname(__DIR__, 2) . '/createbio-storage/backups')), '/');
    if (!is_dir($dir)) {
        mkdir($dir, 0750, true);
    }
    return realpath($dir) ?: $dir;
}

$pdo = getDb($config);

// 1. CSRF Token
if ($route === 'auth/csrf' && $method === 'GET') {
    $token = (string)($_COOKIE['cb_csrf'] ?? '');
    if ($token === '') {
        $token = bin2hex(random_bytes(24));
    }
    issueCookie('cb_csrf', $token, 604800, false, $config);
    jsonOut(200, ['csrfToken' => $token]);
}

// 2. Health & Config
if ($route === 'health' && $method === 'GET') {
    $dbOk = false;
    try {
        $pdo->query('SELECT 1');
        $dbOk = true;
    } catch (Throwable) {
        $dbOk = false;
    }
    jsonOut($dbOk ? 200 : 503, [
        'status' => $dbOk ? 'ok' : 'degraded',
        'service' => 'createbio.store',
        'runtime' => 'php-' . PHP_VERSION,
        'dbConnected' => $dbOk,
        'dbEngine' => 'mysql',
        'dbPersistent' => true,
    ]);
}

if ($route === 'config' && $method === 'GET') {
    $s = getSettingsMap($pdo);
    $faqs = $pdo->query('SELECT id, question, answer, category, sort_order FROM faqs ORDER BY sort_order ASC, id ASC')->fetchAll();
    $ads = $pdo->query('SELECT id, slot_key, slot_name, ad_client, ad_slot_id, is_enabled FROM ad_placements ORDER BY id ASC')->fetchAll();
    jsonOut(200, [
        'site' => [
            'name' => $s['site_name'] ?? 'CreateBio',
            'domain' => $s['site_domain'] ?? 'https://createbio.store',
            'tagline' => $s['tagline'] ?? 'Your Story. Your Biodata. Beautifully Created.',
            'heroHeadline' => $s['hero_headline'] ?? 'Your Story. Your Biodata. Beautifully Created.',
            'heroSubheadline' => $s['hero_subheadline'] ?? '',
            'supportEmail' => $s['support_email'] ?? 'support@createbio.store',
            'whatsappEnabled' => ($s['whatsapp_enabled'] ?? '1') !== '0',
            'whatsappNumber' => preg_replace('/\D+/', '', (string)($s['whatsapp_number'] ?? '')),
            'whatsappMessage' => $s['whatsapp_message'] ?? 'Hi CreateBio Support, I need help with my biodata.',
            'razorpayMode' => $s['razorpay_mode'] ?? 'test',
            'gaMeasurementId' => $s['ga_measurement_id'] ?? '',
            'gaEnabled' => ($s['ga_enabled'] ?? '0') === '1',
            'gscVerificationCode' => $s['gsc_verification_code'] ?? '',
            'gscHtmlFileToken' => $s['gsc_html_file_token'] ?? '',
        ],
        'pricing' => [
            'currency' => $s['currency'] ?? 'INR',
            'currencySymbol' => $s['currency_symbol'] ?? '₹',
            'freePrice' => (int)($s['free_price'] ?? 0),
            'premiumMonthlyPrice' => (int)($s['premium_monthly_price'] ?? 299),
            'premiumLifetimePrice' => (int)($s['premium_lifetime_price'] ?? 799),
            'freeAiLimit' => (int)($s['free_ai_limit'] ?? 5),
            'premiumAiLimit' => (int)($s['premium_ai_limit'] ?? 100),
            'freeMaxBiodatas' => (int)($s['free_max_biodatas'] ?? 2),
            'premiumMaxBiodatas' => (int)($s['premium_max_biodatas'] ?? 25),
        ],
        'faqs' => $faqs,
        'ads' => $ads,
    ]);
}

if ($route === 'templates' && $method === 'GET') {
    $rows = $pdo->query(
        'SELECT id, slug, name, category, tier, layout, motif, description,
                primary_color AS primaryColor, accent_color AS accentColor,
                background_color AS backgroundColor, surface_color AS surfaceColor,
                text_color AS textColor, muted_color AS mutedColor,
                font_heading AS fontHeading, font_body AS fontBody,
                is_active AS isActive
         FROM templates WHERE is_active = 1 ORDER BY id ASC'
    )->fetchAll();
    jsonOut(200, ['templates' => $rows]);
}

if ($route === 'contact' && $method === 'POST') {
    verifyCsrf();
    $body = getJsonBody();
    $name = trim((string)($body['name'] ?? ''));
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $subject = trim((string)($body['subject'] ?? ''));
    $message = trim((string)($body['message'] ?? ''));
    if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || $subject === '' || $message === '') {
        jsonOut(400, ['error' => 'Please complete all fields with a valid email address.']);
    }
    $pdo->prepare('INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)')
        ->execute([$name, $email, $subject, $message]);
    jsonOut(201, ['ok' => true, 'message' => 'Your message has been received by CreateBio support.']);
}

// 3. User Authentication (20-Minute Session Management)
if ($route === 'auth/register' && $method === 'POST') {
    verifyCsrf();
    $body = getJsonBody();
    $name = trim((string)($body['name'] ?? ''));
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');
    $consent = !empty($body['consentGiven']);

    if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8 || !$consent) {
        jsonOut(400, ['error' => 'Valid name, email, 8+ character password, and privacy consent are required.']);
    }
    $chk = $pdo->prepare('SELECT id FROM users WHERE email = ?');
    $chk->execute([$email]);
    if ($chk->fetch()) {
        jsonOut(409, ['error' => 'An account with this email already exists.']);
    }

    $hash = password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);
    $pdo->prepare("INSERT INTO users (name, email, password_hash, plan, consent_given) VALUES (?, ?, ?, 'free', 1)")
        ->execute([$name, $email, $hash]);
    $uid = (int)$pdo->lastInsertId();
    $expiresAt = createDbSession($pdo, $uid, 'user', $config);
    logActivity($pdo, $uid, 'user', 'register', "Registered {$email}");
    $s = getSettingsMap($pdo);
    jsonOut(201, [
        'user' => [
            'id' => $uid,
            'name' => $name,
            'email' => $email,
            'plan' => 'free',
            'ai_credits_used' => 0,
            'ai_credits_limit' => (int)($s['free_ai_limit'] ?? 5),
        ],
        'sessionExpiresAt' => $expiresAt,
        'sessionTimeoutSeconds' => USER_SESSION_TIMEOUT_SECONDS,
    ]);
}

if ($route === 'auth/login' && $method === 'POST') {
    verifyCsrf();
    $body = getJsonBody();
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');

    $stmt = $pdo->prepare('SELECT id, name, email, password_hash, plan, ai_credits_used FROM users WHERE email = ?');
    $stmt->execute([$email]);
    $user = $stmt->fetch();
    if (!$user || !password_verify($password, $user['password_hash'])) {
        jsonOut(401, ['error' => 'Invalid email or password.']);
    }

    $expiresAt = createDbSession($pdo, (int)$user['id'], 'user', $config);
    logActivity($pdo, (int)$user['id'], 'user', 'login', 'User signed in');
    $s = getSettingsMap($pdo);
    $limit = $user['plan'] === 'premium' ? (int)($s['premium_ai_limit'] ?? 100) : (int)($s['free_ai_limit'] ?? 5);
    jsonOut(200, [
        'user' => [
            'id' => (int)$user['id'],
            'name' => $user['name'],
            'email' => $user['email'],
            'plan' => $user['plan'],
            'ai_credits_used' => (int)$user['ai_credits_used'],
            'ai_credits_limit' => $limit,
        ],
        'sessionExpiresAt' => $expiresAt,
        'sessionTimeoutSeconds' => USER_SESSION_TIMEOUT_SECONDS,
    ]);
}

if ($route === 'auth/logout' && $method === 'POST') {
    verifyCsrf();
    $cookieName = $config['session_name'] ?? 'cb_session';
    $sid = (string)($_COOKIE[$cookieName] ?? '');
    if ($sid !== '') {
        $pdo->prepare('DELETE FROM sessions WHERE id = ?')->execute([$sid]);
    }
    issueCookie($cookieName, '', 0, true, $config);
    jsonOut(200, ['ok' => true]);
}

if ($route === 'auth/me' && $method === 'GET') {
    $u = getAuthenticatedUser($pdo, $config);
    if (!$u) {
        jsonOut(200, ['user' => null]);
    }
    if (!empty($u['__expired'])) {
        jsonOut(200, ['user' => null, 'sessionExpired' => true]);
    }
    $s = getSettingsMap($pdo);
    $limit = $u['plan'] === 'premium' ? (int)($s['premium_ai_limit'] ?? 100) : (int)($s['free_ai_limit'] ?? 5);
    jsonOut(200, [
        'user' => [
            'id' => (int)$u['id'],
            'name' => $u['name'],
            'email' => $u['email'],
            'plan' => $u['plan'],
            'ai_credits_used' => (int)$u['ai_credits_used'],
            'ai_credits_limit' => $limit,
        ],
        'sessionExpiresAt' => $u['expires_at'],
        'sessionTimeoutSeconds' => USER_SESSION_TIMEOUT_SECONDS,
    ]);
}

if ($route === 'auth/session-ping' && $method === 'POST') {
    verifyCsrf();
    $u = requireUser($pdo, $config);
    $cookieName = $config['session_name'] ?? 'cb_session';
    $expiresAt = refreshDbSession($pdo, (string)$u['sid'], $cookieName, $config, 'user');
    jsonOut(200, [
        'ok' => true,
        'sessionExpiresAt' => $expiresAt,
        'sessionTimeoutSeconds' => USER_SESSION_TIMEOUT_SECONDS,
    ]);
}

if ($route === 'account' && $method === 'DELETE') {
    verifyCsrf();
    $u = requireUser($pdo, $config);
    $uid = (int)$u['id'];
    $pdo->prepare("DELETE FROM sessions WHERE subject_id = ? AND subject_type = 'user'")->execute([$uid]);
    $pdo->prepare('DELETE FROM users WHERE id = ?')->execute([$uid]);
    issueCookie($config['session_name'] ?? 'cb_session', '', 0, true, $config);
    jsonOut(200, ['ok' => true]);
}

// 4. Protected Server File Storage
if ($route === 'files/upload' && $method === 'POST') {
    verifyCsrf();
    $u = requireUser($pdo, $config);
    $body = getJsonBody();
    $category = ($body['category'] ?? '') === 'document' ? 'document' : 'portrait';
    $maxBytes = $category === 'portrait' ? PORTRAIT_MAX_BYTES : DOCUMENT_MAX_BYTES;
    $rawB64 = trim((string)($body['base64Data'] ?? ''));
    if (preg_match('/^data:([^;]+);base64,(.+)$/i', $rawB64, $m)) {
        $rawB64 = $m[2];
    }
    $bytes = base64_decode($rawB64, true);
    if ($bytes === false || strlen($bytes) === 0) {
        jsonOut(400, ['error' => 'Invalid uploaded file payload.']);
    }
    if (strlen($bytes) > $maxBytes) {
        jsonOut(400, ['error' => 'File exceeds maximum permitted upload size.']);
    }
    $detected = detectMagicMime($bytes);
    if (!$detected) {
        jsonOut(400, ['error' => 'Invalid file signature. Only JPG, PNG, WebP, or PDF files are permitted.']);
    }
    if ($category === 'portrait' && $detected['mime'] === 'application/pdf') {
        jsonOut(400, ['error' => 'Portrait photos must be JPG, PNG, or WebP images.']);
    }

    $uploadsDir = getUploadsBaseDir($config);
    $uid = (int)$u['id'];
    $relDir = "users/{$uid}";
    $absDir = "{$uploadsDir}/{$relDir}";
    if (!is_dir($absDir)) {
        mkdir($absDir, 0750, true);
    }

    $storedName = bin2hex(random_bytes(16)) . $detected['ext'];
    $relPath = "{$relDir}/{$storedName}";
    $absPath = "{$uploadsDir}/{$relPath}";
    file_put_contents($absPath, $bytes);
    @chmod($absPath, 0640);

    $origName = preg_replace('/[^a-zA-Z0-9._-]/', '_', basename((string)($body['originalName'] ?? 'upload' . $detected['ext']))) ?: 'upload';
    $sha256 = hash('sha256', $bytes);
    $biodataId = !empty($body['biodataId']) ? (int)$body['biodataId'] : null;

    $stmt = $pdo->prepare(
        'INSERT INTO user_files (user_id, biodata_id, file_category, original_name, stored_name, mime_type, byte_size, sha256, storage_rel_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    $stmt->execute([$uid, $biodataId, $category, substr($origName, 0, 120), $storedName, $detected['mime'], strlen($bytes), $sha256, $relPath]);
    $fileId = (int)$pdo->lastInsertId();
    logActivity($pdo, $uid, 'user', 'file_upload', "Uploaded {$category}: {$origName}");

    jsonOut(201, [
        'file' => [
            'id' => $fileId,
            'url' => "/api/files/{$fileId}",
            'file_category' => $category,
            'original_name' => $origName,
            'mime_type' => $detected['mime'],
            'byte_size' => strlen($bytes),
            'sha256' => $sha256,
            'created_at' => gmdate('c'),
        ],
    ]);
}

if ($route === 'files' && $method === 'GET') {
    $u = requireUser($pdo, $config);
    $stmt = $pdo->prepare('SELECT id, file_category, original_name, mime_type, byte_size, sha256, created_at FROM user_files WHERE user_id = ? ORDER BY id DESC LIMIT 100');
    $stmt->execute([(int)$u['id']]);
    $rows = $stmt->fetchAll();
    foreach ($rows as &$r) {
        $r['url'] = '/api/files/' . (int)$r['id'];
    }
    jsonOut(200, ['files' => $rows]);
}

if (preg_match('#^files/(\d+)$#', $route, $m)) {
    $fileId = (int)$m[1];
    if ($method === 'GET') {
        $stmt = $pdo->prepare('SELECT * FROM user_files WHERE id = ?');
        $stmt->execute([$fileId]);
        $file = $stmt->fetch();
        if (!$file) {
            jsonOut(404, ['error' => 'File not found.']);
        }
        $u = getAuthenticatedUser($pdo, $config);
        $a = getAuthenticatedAdmin($pdo, $config);
        $isOwner = $u && empty($u['__expired']) && (int)$u['id'] === (int)$file['user_id'];
        $isAdmin = $a && empty($a['__expired']);
        if (!$isOwner && !$isAdmin) {
            jsonOut(403, ['error' => 'Unauthorized access to private user file.']);
        }
        $uploadsDir = getUploadsBaseDir($config);
        $absPath = realpath($uploadsDir . '/' . $file['storage_rel_path']);
        if (!$absPath || !str_starts_with($absPath, $uploadsDir . DIRECTORY_SEPARATOR) || !is_file($absPath)) {
            jsonOut(404, ['error' => 'Stored file missing on disk.']);
        }
        $disp = (($_GET['download'] ?? '') === '1' || ($_GET['download'] ?? '') === 'true') ? 'attachment' : 'inline';
        header('Content-Type: ' . $file['mime_type']);
        header("Content-Security-Policy: default-src 'none'");
        header('Cache-Control: private, max-age=3600');
        header('Content-Disposition: ' . $disp . '; filename="' . str_replace('"', '', $file['original_name']) . '"');
        readfile($absPath);
        exit;
    }
    if ($method === 'DELETE') {
        verifyCsrf();
        $u = requireUser($pdo, $config);
        $stmt = $pdo->prepare('SELECT * FROM user_files WHERE id = ? AND user_id = ?');
        $stmt->execute([$fileId, (int)$u['id']]);
        $file = $stmt->fetch();
        if (!$file) {
            jsonOut(404, ['error' => 'File not found.']);
        }
        $uploadsDir = getUploadsBaseDir($config);
        $absPath = realpath($uploadsDir . '/' . $file['storage_rel_path']);
        if ($absPath && str_starts_with($absPath, $uploadsDir . DIRECTORY_SEPARATOR) && is_file($absPath)) {
            @unlink($absPath);
        }
        $pdo->prepare('DELETE FROM user_files WHERE id = ? AND user_id = ?')->execute([$fileId, (int)$u['id']]);
        logActivity($pdo, (int)$u['id'], 'user', 'file_delete', "Deleted file #{$fileId}");
        jsonOut(200, ['ok' => true]);
    }
}

// 5. Biodatas CRUD
if ($route === 'biodatas' && $method === 'GET') {
    $u = requireUser($pdo, $config);
    $stmt = $pdo->prepare('SELECT id, user_id, title, template_slug, language, data_json, created_at, updated_at FROM biodata_profiles WHERE user_id = ? ORDER BY updated_at DESC');
    $stmt->execute([(int)$u['id']]);
    $rows = $stmt->fetchAll();
    $out = array_map(fn($r) => [
        'id' => (int)$r['id'],
        'user_id' => (int)$r['user_id'],
        'title' => $r['title'],
        'template_slug' => $r['template_slug'],
        'language' => $r['language'],
        'data' => json_decode($r['data_json'], true) ?: [],
        'created_at' => $r['created_at'],
        'updated_at' => $r['updated_at'],
    ], $rows);
    jsonOut(200, ['biodatas' => $out]);
}

if ($route === 'biodatas' && $method === 'POST') {
    verifyCsrf();
    $u = requireUser($pdo, $config);
    $body = getJsonBody();
    $title = trim((string)($body['title'] ?? 'Untitled Biodata'));
    $templateSlug = (string)($body['templateSlug'] ?? 'classic-gold');
    $language = in_array($body['language'] ?? 'English', ['English', 'Bengali', 'Hindi'], true) ? $body['language'] : 'English';
    $dataJson = json_encode($body['data'] ?? [], JSON_UNESCAPED_UNICODE);

    $pdo->prepare('INSERT INTO biodata_profiles (user_id, title, template_slug, language, data_json) VALUES (?, ?, ?, ?, ?)')
        ->execute([(int)$u['id'], $title, $templateSlug, $language, $dataJson]);
    $id = (int)$pdo->lastInsertId();
    logActivity($pdo, (int)$u['id'], 'user', 'biodata_created', "Created biodata #{$id}");

    $row = $pdo->prepare('SELECT * FROM biodata_profiles WHERE id = ?');
    $row->execute([$id]);
    $b = $row->fetch();
    $b['data'] = json_decode($b['data_json'], true) ?: [];
    unset($b['data_json']);
    jsonOut(201, ['biodata' => $b]);
}

if (preg_match('#^biodatas/(\d+)$#', $route, $m)) {
    $bioId = (int)$m[1];
    if ($method === 'GET') {
        $u = requireUser($pdo, $config);
        $stmt = $pdo->prepare('SELECT * FROM biodata_profiles WHERE id = ? AND user_id = ?');
        $stmt->execute([$bioId, (int)$u['id']]);
        $b = $stmt->fetch();
        if (!$b) jsonOut(404, ['error' => 'Biodata profile not found.']);
        $b['data'] = json_decode($b['data_json'], true) ?: [];
        unset($b['data_json']);
        jsonOut(200, ['biodata' => $b]);
    }
    if ($method === 'PUT') {
        verifyCsrf();
        $u = requireUser($pdo, $config);
        $body = getJsonBody();
        $title = trim((string)($body['title'] ?? 'Untitled Biodata'));
        $templateSlug = (string)($body['templateSlug'] ?? 'classic-gold');
        $language = in_array($body['language'] ?? 'English', ['English', 'Bengali', 'Hindi'], true) ? $body['language'] : 'English';
        $dataJson = json_encode($body['data'] ?? [], JSON_UNESCAPED_UNICODE);

        $stmt = $pdo->prepare('UPDATE biodata_profiles SET title = ?, template_slug = ?, language = ?, data_json = ? WHERE id = ? AND user_id = ?');
        $stmt->execute([$title, $templateSlug, $language, $dataJson, $bioId, (int)$u['id']]);
        $row = $pdo->prepare('SELECT * FROM biodata_profiles WHERE id = ? AND user_id = ?');
        $row->execute([$bioId, (int)$u['id']]);
        $b = $row->fetch();
        if (!$b) jsonOut(404, ['error' => 'Biodata profile not found.']);
        $b['data'] = json_decode($b['data_json'], true) ?: [];
        unset($b['data_json']);
        jsonOut(200, ['biodata' => $b]);
    }
    if ($method === 'DELETE') {
        verifyCsrf();
        $u = requireUser($pdo, $config);
        $stmt = $pdo->prepare('DELETE FROM biodata_profiles WHERE id = ? AND user_id = ?');
        $stmt->execute([$bioId, (int)$u['id']]);
        jsonOut(200, ['ok' => true]);
    }
}

// 6. Server-side Gemini AI Writer
if ($route === 'ai/generate' && $method === 'POST') {
    verifyCsrf();
    $body = getJsonBody();
    if (empty($body['aiConsent'])) {
        jsonOut(400, ['error' => 'Explicit consent is required before sending biodata details to AI.']);
    }
    $apiKey = trim((string)($config['gemini_api_key'] ?? ''));
    if ($apiKey === '' || $apiKey === 'REPLACE_WITH_GEMINI_API_KEY') {
        jsonOut(503, ['error' => 'Gemini API key is not configured on the server.']);
    }
    $primaryModel = $config['gemini_model'] ?? 'gemini-4-hydrogen';
    $models = array_values(array_unique([$primaryModel, 'gemini-3.1-flash-lite']));

    $lang = (string)($body['language'] ?? 'English');
    $tone = (string)($body['styleTone'] ?? 'Elegant');
    $sourceText = (string)($body['sourceText'] ?? '');
    $contextJson = json_encode($body['biodataContext'] ?? [], JSON_UNESCAPED_UNICODE);

    $payload = [
        'system_instruction' => [
            'parts' => [['text' => "You are a dignified biodata editor. Strictly use ONLY facts present in the user's input. Never invent details. Language: {$lang}. Tone: {$tone}."]]
        ],
        'contents' => [[
            'parts' => [['text' => 'Task: ' . ($body['taskType'] ?? 'about_me') . "\nNotes: {$sourceText}\nFacts: {$contextJson}"]]
        ]]
    ];

    $text = '';
    $lastErr = 'The AI writing service is temporarily busy. Please try again.';
    foreach ($models as $model) {
        $endpoint = "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent?key=" . urlencode($apiKey);
        $ch = curl_init($endpoint);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_POST => true,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
            CURLOPT_POSTFIELDS => json_encode($payload),
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT => 12,
        ]);
        $resp = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($code === 200 && $resp) {
            $dec = json_decode($resp, true);
            $text = trim((string)($dec['candidates'][0]['content']['parts'][0]['text'] ?? ''));
            if ($text !== '') break;
        } elseif ($resp) {
            $errDec = json_decode($resp, true);
            if (!empty($errDec['error']['message'])) $lastErr = (string)$errDec['error']['message'];
        }
    }
    if ($text === '') jsonOut(503, ['error' => $lastErr]);
    jsonOut(200, ['text' => $text]);
}

// 7. Payments
if ($route === 'payments/create-order' && $method === 'POST') {
    verifyCsrf();
    $u = requireUser($pdo, $config);
    $body = getJsonBody();
    $planCode = (string)($body['planCode'] ?? '');
    if (!in_array($planCode, ['premium_monthly', 'premium_lifetime'], true)) {
        jsonOut(400, ['error' => 'Invalid membership plan selected.']);
    }
    $s = getSettingsMap($pdo);
    $amountInr = $planCode === 'premium_lifetime' ? (int)($s['premium_lifetime_price'] ?? 799) : (int)($s['premium_monthly_price'] ?? 299);
    $amountPaise = $amountInr * 100;
    $currency = $s['currency'] ?? 'INR';
    $orderId = 'order_test_' . bin2hex(random_bytes(8));

    $pdo->prepare("INSERT INTO payments (user_id, razorpay_order_id, amount_paise, currency, plan_code, status, is_test_mode) VALUES (?, ?, ?, ?, ?, 'created', 1)")
        ->execute([(int)$u['id'], $orderId, $amountPaise, $currency, $planCode]);

    jsonOut(200, [
        'orderId' => $orderId,
        'amountPaise' => $amountPaise,
        'currency' => $currency,
        'planCode' => $planCode,
        'testMode' => true,
        'keyId' => $config['razorpay_key_id'] ?? 'rzp_test_sandbox',
    ]);
}

if ($route === 'payments/verify' && $method === 'POST') {
    verifyCsrf();
    $u = requireUser($pdo, $config);
    $body = getJsonBody();
    $orderId = (string)($body['orderId'] ?? '');
    $paymentId = (string)($body['paymentId'] ?? ('pay_test_' . bin2hex(random_bytes(6))));
    $signature = (string)($body['signature'] ?? '');

    $stmt = $pdo->prepare('SELECT id, plan_code FROM payments WHERE razorpay_order_id = ? AND user_id = ?');
    $stmt->execute([$orderId, (int)$u['id']]);
    $payRow = $stmt->fetch();
    if (!$payRow) jsonOut(404, ['error' => 'Payment order not found.']);

    $pdo->prepare("UPDATE payments SET razorpay_payment_id = ?, razorpay_signature = ?, status = 'captured' WHERE id = ?")
        ->execute([$paymentId, $signature, (int)$payRow['id']]);
    $pdo->prepare("UPDATE users SET plan = 'premium' WHERE id = ?")->execute([(int)$u['id']]);
    jsonOut(200, ['ok' => true, 'status' => 'captured', 'plan' => 'premium']);
}

if ($route === 'payments/history' && $method === 'GET') {
    $u = requireUser($pdo, $config);
    $stmt = $pdo->prepare('SELECT id, razorpay_order_id, razorpay_payment_id, amount_paise, currency, plan_code, status, is_test_mode, created_at FROM payments WHERE user_id = ? ORDER BY id DESC');
    $stmt->execute([(int)$u['id']]);
    jsonOut(200, ['payments' => $stmt->fetchAll()]);
}

// 8. Admin Auth (10-Minute Timeout & RFC 6238 2FA)
if ($route === 'admin/status' && $method === 'GET') {
    $c = (int)$pdo->query('SELECT COUNT(*) FROM admin_users')->fetchColumn();
    jsonOut(200, ['needsSetup' => $c === 0]);
}

if ($route === 'admin/bootstrap' && $method === 'POST') {
    verifyCsrf();
    if ((int)$pdo->query('SELECT COUNT(*) FROM admin_users')->fetchColumn() > 0) {
        jsonOut(403, ['error' => 'Administrator already exists.']);
    }
    $body = getJsonBody();
    $name = trim((string)($body['name'] ?? ''));
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');
    if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 10) {
        jsonOut(400, ['error' => 'Valid name, email, and 10+ char password required.']);
    }
    $hash = password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);
    $pdo->prepare("INSERT INTO admin_users (name, email, password_hash, role) VALUES (?, ?, ?, 'super_admin')")
        ->execute([$name, $email, $hash]);
    $aid = (int)$pdo->lastInsertId();
    $expiresAt = createDbSession($pdo, $aid, 'admin', $config);
    jsonOut(201, [
        'admin' => ['id' => $aid, 'name' => $name, 'email' => $email, 'role' => 'super_admin', 'twoFactorEnabled' => false],
        'sessionExpiresAt' => $expiresAt,
        'sessionTimeoutSeconds' => ADMIN_SESSION_TIMEOUT_SECONDS,
    ]);
}

if ($route === 'admin/login' && $method === 'POST') {
    verifyCsrf();
    $body = getJsonBody();
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');
    $stmt = $pdo->prepare('SELECT id, name, email, password_hash, role, totp_secret, COALESCE(totp_enabled, 0) AS totp_enabled FROM admin_users WHERE email = ?');
    $stmt->execute([$email]);
    $admin = $stmt->fetch();
    if (!$admin || !password_verify($password, $admin['password_hash'])) {
        jsonOut(401, ['error' => 'Invalid administrator credentials.']);
    }

    if (!empty($admin['totp_enabled']) && !empty($admin['totp_secret'])) {
        $challengeToken = cbCreateSignedPayload($pdo, $config, [
            'kind' => 'admin_2fa_challenge',
            'adminId' => (int)$admin['id'],
        ], 300);
        logActivity($pdo, (int)$admin['id'], 'admin', 'admin_2fa_challenge', 'Password verified; awaiting 2FA code');
        jsonOut(200, [
            'requires2FA' => true,
            'challengeToken' => $challengeToken,
            'admin' => ['name' => $admin['name'], 'email' => $admin['email']],
        ]);
    }

    $expiresAt = createDbSession($pdo, (int)$admin['id'], 'admin', $config);
    jsonOut(200, [
        'requires2FA' => false,
        'admin' => ['id' => (int)$admin['id'], 'name' => $admin['name'], 'email' => $admin['email'], 'role' => $admin['role'], 'twoFactorEnabled' => false],
        'sessionExpiresAt' => $expiresAt,
        'sessionTimeoutSeconds' => ADMIN_SESSION_TIMEOUT_SECONDS,
    ]);
}

if ($route === 'admin/login/verify-2fa' && $method === 'POST') {
    verifyCsrf();
    $body = getJsonBody();
    $challengeToken = (string)($body['challengeToken'] ?? '');
    $code = trim((string)($body['code'] ?? ''));
    if ($challengeToken === '' || $code === '') {
        jsonOut(400, ['error' => 'Verification challenge and 2FA code are required.']);
    }

    $payload = cbVerifySignedPayload($pdo, $config, $challengeToken);
    if (!$payload || ($payload['kind'] ?? '') !== 'admin_2fa_challenge' || empty($payload['adminId'])) {
        jsonOut(401, ['error' => '2FA login challenge expired or invalid. Please sign in with your password again.']);
    }

    $stmt = $pdo->prepare('SELECT id, name, email, role, totp_secret, COALESCE(totp_enabled, 0) AS totp_enabled, totp_backup_codes FROM admin_users WHERE id = ?');
    $stmt->execute([(int)$payload['adminId']]);
    $admin = $stmt->fetch();
    if (!$admin || empty($admin['totp_enabled']) || empty($admin['totp_secret'])) {
        jsonOut(401, ['error' => 'Administrator 2FA configuration not found.']);
    }

    $verifiedMethod = null;
    if (cbVerifyTotpCode((string)$admin['totp_secret'], $code, 1)) {
        $verifiedMethod = 'totp';
    } else {
        $rec = cbVerifyAndConsumeRecoveryCode($admin['totp_backup_codes'] ?? null, $code);
        if (!empty($rec['valid'])) {
            $verifiedMethod = 'recovery';
            $pdo->prepare('UPDATE admin_users SET totp_backup_codes = ? WHERE id = ?')
                ->execute([$rec['remainingHashesJson'], (int)$admin['id']]);
        }
    }

    if ($verifiedMethod === null) {
        logActivity($pdo, (int)$admin['id'], 'admin', 'admin_2fa_failed', 'Invalid 2FA authenticator or recovery code');
        jsonOut(401, ['error' => 'Invalid 2FA authenticator or recovery code.']);
    }

    $expiresAt = createDbSession($pdo, (int)$admin['id'], 'admin', $config);
    logActivity($pdo, (int)$admin['id'], 'admin', 'admin_login_2fa', "Signed in with 2FA ({$verifiedMethod})");
    jsonOut(200, [
        'admin' => ['id' => (int)$admin['id'], 'name' => $admin['name'], 'email' => $admin['email'], 'role' => $admin['role'], 'twoFactorEnabled' => true],
        'usedRecoveryCode' => $verifiedMethod === 'recovery',
        'sessionExpiresAt' => $expiresAt,
        'sessionTimeoutSeconds' => ADMIN_SESSION_TIMEOUT_SECONDS,
    ]);
}

if ($route === 'admin/logout' && $method === 'POST') {
    verifyCsrf();
    $cookieName = $config['admin_session_name'] ?? 'cb_admin_session';
    $sid = (string)($_COOKIE[$cookieName] ?? '');
    if ($sid !== '') {
        $pdo->prepare('DELETE FROM sessions WHERE id = ?')->execute([$sid]);
    }
    issueCookie($cookieName, '', 0, true, $config);
    jsonOut(200, ['ok' => true]);
}

if ($route === 'admin/me' && $method === 'GET') {
    $a = requireAdmin($pdo, $config);
    jsonOut(200, [
        'admin' => ['id' => (int)$a['id'], 'name' => $a['name'], 'email' => $a['email'], 'role' => $a['role'], 'twoFactorEnabled' => !empty($a['totp_enabled'])],
        'sessionExpiresAt' => $a['expires_at'],
        'sessionTimeoutSeconds' => ADMIN_SESSION_TIMEOUT_SECONDS,
    ]);
}

if ($route === 'admin/session-ping' && $method === 'POST') {
    verifyCsrf();
    $a = requireAdmin($pdo, $config);
    $expiresAt = refreshDbSession($pdo, (string)$a['sid'], $config['admin_session_name'] ?? 'cb_admin_session', $config, 'admin');
    jsonOut(200, ['ok' => true, 'sessionExpiresAt' => $expiresAt, 'sessionTimeoutSeconds' => ADMIN_SESSION_TIMEOUT_SECONDS]);
}

if ($route === 'admin/2fa/status' && $method === 'GET') {
    $a = requireAdmin($pdo, $config);
    $stmt = $pdo->prepare('SELECT COALESCE(totp_enabled, 0) AS totp_enabled, totp_backup_codes FROM admin_users WHERE id = ?');
    $stmt->execute([(int)$a['id']]);
    $row = $stmt->fetch();
    jsonOut(200, [
        'enabled' => !empty($row['totp_enabled']),
        'recoveryCodesRemaining' => count(cbParseRecoveryHashes($row['totp_backup_codes'] ?? null)),
    ]);
}

if ($route === 'admin/2fa/setup' && $method === 'POST') {
    verifyCsrf();
    $a = requireAdmin($pdo, $config);
    $secret = cbBase32Encode(random_bytes(20));
    $issuer = 'CreateBio Admin';
    $otpauthUri = 'otpauth://totp/' . rawurlencode("{$issuer}:{$a['email']}") . '?secret=' . rawurlencode($secret) . '&issuer=' . rawurlencode($issuer) . '&algorithm=SHA1&digits=6&period=30';
    $setupToken = cbCreateSignedPayload($pdo, $config, [
        'kind' => 'admin_2fa_setup',
        'adminId' => (int)$a['id'],
        'secret' => $secret,
    ], 900);
    jsonOut(200, ['secret' => $secret, 'otpauthUri' => $otpauthUri, 'setupToken' => $setupToken, 'issuer' => $issuer]);
}

if ($route === 'admin/2fa/enable' && $method === 'POST') {
    verifyCsrf();
    $a = requireAdmin($pdo, $config);
    $body = getJsonBody();
    $setupToken = (string)($body['setupToken'] ?? '');
    $code = trim((string)($body['code'] ?? ''));
    $currentPassword = (string)($body['currentPassword'] ?? '');
    if ($setupToken === '' || $code === '' || $currentPassword === '') {
        jsonOut(400, ['error' => 'Current admin password, setup token, and 6-digit authenticator code are required.']);
    }

    $stmt = $pdo->prepare('SELECT id, password_hash FROM admin_users WHERE id = ?');
    $stmt->execute([(int)$a['id']]);
    $adminRow = $stmt->fetch();
    if (!$adminRow || !password_verify($currentPassword, $adminRow['password_hash'])) {
        jsonOut(401, ['error' => 'Current administrator password is incorrect.']);
    }

    $setupPayload = cbVerifySignedPayload($pdo, $config, $setupToken);
    if (!$setupPayload || ($setupPayload['kind'] ?? '') !== 'admin_2fa_setup' || (int)($setupPayload['adminId'] ?? 0) !== (int)$a['id'] || empty($setupPayload['secret'])) {
        jsonOut(400, ['error' => '2FA setup session expired or invalid. Please click Begin Authenticator 2FA Setup again.']);
    }

    if (!cbVerifyTotpCode((string)$setupPayload['secret'], $code, 1)) {
        jsonOut(400, ['error' => 'The 6-digit authenticator code did not match. Verify your device clock and try again.']);
    }

    $codes = cbGenerateRecoveryCodes(8);
    $pdo->prepare('UPDATE admin_users SET totp_secret = ?, totp_enabled = 1, totp_backup_codes = ? WHERE id = ?')
        ->execute([$setupPayload['secret'], json_encode($codes['hashes']), (int)$a['id']]);
    logActivity($pdo, (int)$a['id'], 'admin', 'admin_2fa_enabled', 'Administrator enabled TOTP 2FA');
    jsonOut(200, ['ok' => true, 'enabled' => true, 'recoveryCodes' => $codes['plaintext'], 'recoveryCodesRemaining' => count($codes['plaintext'])]);
}

if ($route === 'admin/2fa/regenerate-recovery-codes' && $method === 'POST') {
    verifyCsrf();
    $a = requireAdmin($pdo, $config);
    $body = getJsonBody();
    $code = trim((string)($body['code'] ?? ''));
    $stmt = $pdo->prepare('SELECT COALESCE(totp_enabled, 0) AS totp_enabled, totp_secret FROM admin_users WHERE id = ?');
    $stmt->execute([(int)$a['id']]);
    $row = $stmt->fetch();
    if (empty($row['totp_enabled']) || empty($row['totp_secret'])) {
        jsonOut(400, ['error' => 'Two-factor authentication is not currently enabled.']);
    }
    if (!cbVerifyTotpCode((string)$row['totp_secret'], $code, 1)) {
        jsonOut(401, ['error' => 'Valid 6-digit authenticator code required.']);
    }
    $codes = cbGenerateRecoveryCodes(8);
    $pdo->prepare('UPDATE admin_users SET totp_backup_codes = ? WHERE id = ?')
        ->execute([json_encode($codes['hashes']), (int)$a['id']]);
    logActivity($pdo, (int)$a['id'], 'admin', 'admin_2fa_recovery_regenerated', 'Regenerated admin 2FA recovery codes');
    jsonOut(200, ['ok' => true, 'recoveryCodes' => $codes['plaintext'], 'recoveryCodesRemaining' => count($codes['plaintext'])]);
}

if ($route === 'admin/2fa/disable' && $method === 'POST') {
    verifyCsrf();
    $a = requireAdmin($pdo, $config);
    $body = getJsonBody();
    $currentPassword = (string)($body['currentPassword'] ?? '');
    $code = trim((string)($body['code'] ?? ''));
    if ($currentPassword === '' || $code === '') {
        jsonOut(400, ['error' => 'Current admin password and 2FA code (or recovery code) are required to disable 2FA.']);
    }
    $stmt = $pdo->prepare('SELECT id, password_hash, COALESCE(totp_enabled, 0) AS totp_enabled, totp_secret, totp_backup_codes FROM admin_users WHERE id = ?');
    $stmt->execute([(int)$a['id']]);
    $row = $stmt->fetch();
    if (!$row || !password_verify($currentPassword, $row['password_hash'])) {
        jsonOut(401, ['error' => 'Current administrator password is incorrect.']);
    }
    if (empty($row['totp_enabled']) || empty($row['totp_secret'])) {
        jsonOut(400, ['error' => 'Two-factor authentication is already disabled.']);
    }
    $valid = cbVerifyTotpCode((string)$row['totp_secret'], $code, 1);
    if (!$valid) {
        $rec = cbVerifyAndConsumeRecoveryCode($row['totp_backup_codes'] ?? null, $code);
        $valid = !empty($rec['valid']);
    }
    if (!$valid) {
        jsonOut(401, ['error' => 'Invalid authenticator or recovery code.']);
    }
    $pdo->prepare('UPDATE admin_users SET totp_enabled = 0, totp_secret = NULL, totp_backup_codes = NULL WHERE id = ?')
        ->execute([(int)$a['id']]);
    logActivity($pdo, (int)$a['id'], 'admin', 'admin_2fa_disabled', 'Administrator disabled TOTP 2FA');
    jsonOut(200, ['ok' => true, 'enabled' => false]);
}

// 9. Admin Dashboard & Multi-Functional Management
if ($route === 'admin/dashboard' && $method === 'GET') {
    requireAdmin($pdo, $config);
    $stats = [
        'totalUsers' => (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn(),
        'totalBiodatas' => (int)$pdo->query('SELECT COUNT(*) FROM biodata_profiles')->fetchColumn(),
        'dailyBiodatas' => (int)$pdo->query('SELECT COUNT(*) FROM biodata_profiles WHERE DATE(created_at) = CURDATE()')->fetchColumn(),
        'premiumMembers' => (int)$pdo->query("SELECT COUNT(*) FROM users WHERE plan = 'premium'")->fetchColumn(),
        'revenuePaise' => (int)$pdo->query("SELECT COALESCE(SUM(amount_paise), 0) FROM payments WHERE status = 'captured'")->fetchColumn(),
        'totalAiRequests' => (int)$pdo->query('SELECT COUNT(*) FROM ai_usage')->fetchColumn(),
    ];
    $users = $pdo->query(
        'SELECT u.id, u.name, u.email, u.plan, u.ai_credits_used, u.created_at,
                (SELECT COUNT(*) FROM biodata_profiles bp WHERE bp.user_id = u.id) AS biodata_count
         FROM users u ORDER BY u.id DESC LIMIT 500'
    )->fetchAll();
    $templates = $pdo->query('SELECT id, slug, name, category, tier, layout, is_active AS isActive FROM templates ORDER BY id ASC')->fetchAll();
    $settings = getSettingsMap($pdo);
    $faqs = $pdo->query('SELECT id, question, answer, category, sort_order FROM faqs ORDER BY sort_order ASC')->fetchAll();
    $ads = $pdo->query('SELECT id, slot_key, slot_name, ad_client, ad_slot_id, is_enabled FROM ad_placements')->fetchAll();
    $payments = $pdo->query('SELECT p.*, u.email AS user_email FROM payments p LEFT JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 100')->fetchAll();
    $messages = $pdo->query('SELECT * FROM contact_messages ORDER BY id DESC LIMIT 100')->fetchAll();
    jsonOut(200, compact('stats', 'users', 'templates', 'settings', 'faqs', 'ads', 'payments', 'messages'));
}

if ($route === 'admin/settings' && $method === 'PUT') {
    verifyCsrf();
    requireAdmin($pdo, $config);
    $body = getJsonBody();
    $stmt = $pdo->prepare('INSERT INTO website_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)');
    foreach ($body as $k => $v) {
        if (is_string($k) && $k !== '' && $v !== null) {
            $stmt->execute([$k, (string)$v]);
        }
    }
    jsonOut(200, ['ok' => true]);
}

if ($route === 'admin/users' && $method === 'POST') {
    verifyCsrf();
    requireAdmin($pdo, $config);
    $body = getJsonBody();
    $name = trim((string)($body['name'] ?? ''));
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');
    $plan = ($body['plan'] ?? 'free') === 'premium' ? 'premium' : 'free';
    if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8) {
        jsonOut(400, ['error' => 'Valid name, email, and 8+ character password are required.']);
    }
    $hash = password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);
    $pdo->prepare('INSERT INTO users (name, email, password_hash, plan, ai_credits_used, consent_given) VALUES (?, ?, ?, ?, ?, 1)')
        ->execute([$name, $email, $hash, $plan, max(0, (int)($body['aiCreditsUsed'] ?? 0))]);
    jsonOut(201, ['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
}

if (preg_match('#^admin/users/(\d+)$#', $route, $m)) {
    $uid = (int)$m[1];
    if ($method === 'PATCH') {
        verifyCsrf();
        requireAdmin($pdo, $config);
        $body = getJsonBody();
        if (isset($body['name'])) $pdo->prepare('UPDATE users SET name = ? WHERE id = ?')->execute([trim((string)$body['name']), $uid]);
        if (isset($body['email'])) $pdo->prepare('UPDATE users SET email = ? WHERE id = ?')->execute([strtolower(trim((string)$body['email'])), $uid]);
        if (isset($body['plan']) && in_array($body['plan'], ['free', 'premium'], true)) $pdo->prepare('UPDATE users SET plan = ? WHERE id = ?')->execute([$body['plan'], $uid]);
        if (!empty($body['resetCredits'])) $pdo->prepare('UPDATE users SET ai_credits_used = 0 WHERE id = ?')->execute([$uid]);
        if (isset($body['aiCreditsUsed'])) $pdo->prepare('UPDATE users SET ai_credits_used = ? WHERE id = ?')->execute([max(0, (int)$body['aiCreditsUsed']), $uid]);
        if (!empty($body['newPassword'])) {
            $hash = password_hash((string)$body['newPassword'], PASSWORD_BCRYPT, ['cost' => 12]);
            $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([$hash, $uid]);
            $pdo->prepare("DELETE FROM sessions WHERE subject_id = ? AND subject_type = 'user'")->execute([$uid]);
        }
        if (!empty($body['revokeSessions'])) {
            $pdo->prepare("DELETE FROM sessions WHERE subject_id = ? AND subject_type = 'user'")->execute([$uid]);
        }
        jsonOut(200, ['ok' => true]);
    }
    if ($method === 'DELETE') {
        verifyCsrf();
        requireAdmin($pdo, $config);
        $pdo->prepare("DELETE FROM sessions WHERE subject_id = ? AND subject_type = 'user'")->execute([$uid]);
        $pdo->prepare('DELETE FROM users WHERE id = ?')->execute([$uid]);
        jsonOut(200, ['ok' => true]);
    }
}

// 10. Admin Backup & Storage Management
function runPhpIntegrityReport(PDO $pdo, array $config): array
{
    $dbConnected = false;
    $counts = ['users' => 0, 'admins' => 0, 'biodatas' => 0, 'files' => 0];
    $checks = [];
    try {
        $pdo->query('SELECT 1');
        $dbConnected = true;
        $checks[] = ['name' => 'Database Connectivity', 'ok' => true, 'detail' => 'Connected to Hostinger MySQL/MariaDB'];
    } catch (Throwable $e) {
        $checks[] = ['name' => 'Database Connectivity', 'ok' => false, 'detail' => $e->getMessage()];
    }

    $uploadsDir = getUploadsBaseDir($config);
    $outsideGit = !str_contains($uploadsDir, 'public_html');
    $checks[] = [
        'name' => 'Deployment Isolation (Outside Git Repo)',
        'ok' => $dbConnected && $outsideGit,
        'detail' => 'Hostinger MySQL & external storage are independent of GitHub deployments',
    ];

    if ($dbConnected) {
        $counts['users'] = (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
        $counts['admins'] = (int)$pdo->query('SELECT COUNT(*) FROM admin_users')->fetchColumn();
        $counts['biodatas'] = (int)$pdo->query('SELECT COUNT(*) FROM biodata_profiles')->fetchColumn();
        $counts['files'] = (int)$pdo->query('SELECT COUNT(*) FROM user_files')->fetchColumn();
        $checks[] = [
            'name' => 'Core Tables & Row Counts',
            'ok' => true,
            'detail' => "{$counts['users']} users, {$counts['admins']} admins, {$counts['biodatas']} biodatas, {$counts['files']} uploaded files",
        ];
        $orphanBio = (int)$pdo->query('SELECT COUNT(*) FROM biodata_profiles bp LEFT JOIN users u ON u.id = bp.user_id WHERE u.id IS NULL')->fetchColumn();
        $orphanFiles = (int)$pdo->query('SELECT COUNT(*) FROM user_files uf LEFT JOIN users u ON u.id = uf.user_id WHERE u.id IS NULL')->fetchColumn();
        $orphanTotal = $orphanBio + $orphanFiles;
        $checks[] = [
            'name' => 'Relational Referential Integrity',
            'ok' => $orphanTotal === 0,
            'detail' => $orphanTotal === 0 ? 'Zero orphaned biodata or file records detected' : "Detected {$orphanTotal} orphaned child record(s)",
        ];
    }

    $hasFail = !$dbConnected;
    foreach ($checks as $c) {
        if (!$c['ok']) $hasFail = true;
    }

    return [
        'status' => $hasFail ? 'warning' : 'ok',
        'dbConnected' => $dbConnected,
        'dbEngine' => 'mysql',
        'dbPersistent' => true,
        'dbOutsideGit' => true,
        'counts' => $counts,
        'checks' => $checks,
        'checkedAt' => gmdate('Y-m-d\TH:i:s\Z'),
    ];
}

if ($route === 'admin/backups' && $method === 'GET') {
    requireAdmin($pdo, $config);
    $logs = $pdo->query('SELECT * FROM backup_logs ORDER BY id DESC LIMIT 60')->fetchAll();
    $deployments = [];
    try {
        $deployments = $pdo->query('SELECT * FROM deployment_logs ORDER BY id DESC LIMIT 15')->fetchAll();
    } catch (Throwable) {
        $deployments = [];
    }
    $integrity = runPhpIntegrityReport($pdo, $config);
    $lastSuccess = null;
    $activeAlert = null;
    foreach ($logs as $l) {
        if (!$lastSuccess && $l['status'] === 'success') $lastSuccess = $l;
        if (!$activeAlert && $l['status'] === 'failed' && empty($l['alert_acknowledged'])) $activeAlert = $l;
    }
    $uploadsDir = getUploadsBaseDir($config);
    $backupsDir = getBackupsBaseDir($config);
    $fileCount = 0;
    $uploadsBytes = 0;
    if (is_dir($uploadsDir)) {
        $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($uploadsDir, FilesystemIterator::SKIP_DOTS));
        foreach ($it as $fi) {
            if ($fi->isFile()) {
                $fileCount++;
                $uploadsBytes += $fi->getSize();
            }
        }
    }
    $dbBytes = (int)$pdo->query("SELECT COALESCE(SUM(data_length + index_length), 0) FROM information_schema.tables WHERE table_schema = DATABASE()")->fetchColumn();
    $nextCronTs = gmmktime(2, 0, 0) <= time() ? gmmktime(2, 0, 0, (int)gmdate('n'), (int)gmdate('j') + 1) : gmmktime(2, 0, 0);

    jsonOut(200, [
        'summary' => [
            'lastSuccessfulAt' => $lastSuccess['created_at'] ?? null,
            'lastSuccessArchive' => $lastSuccess['archive_name'] ?? null,
            'lastSuccessSizeBytes' => (int)($lastSuccess['total_size_bytes'] ?? 0),
            'nextScheduledAt' => gmdate('Y-m-d\TH:i:s\Z', $nextCronTs),
            'cronScheduleLabel' => 'Daily at 02:00 UTC',
            'retentionDays' => (int)($config['backup_retention_days'] ?? 30),
            'dbConnected' => $integrity['dbConnected'],
            'dbEngine' => 'mysql',
            'dbPersistent' => true,
            'dbOutsideGit' => true,
            'dbLocation' => "Hostinger MySQL ({$config['db_name']})",
            'dbSizeBytes' => $dbBytes,
            'dbBackupStatus' => $lastSuccess ? 'verified' : 'pending_first_backup',
            'totalUsers' => $integrity['counts']['users'],
            'totalAdmins' => $integrity['counts']['admins'],
            'totalBiodatas' => $integrity['counts']['biodatas'],
            'totalFiles' => $integrity['counts']['files'],
            'integrityStatus' => $integrity['status'],
            'integrityChecks' => $integrity['checks'],
            'integrityCheckedAt' => $integrity['checkedAt'],
            'uploadsDir' => $uploadsDir,
            'uploadsOutsideGit' => !str_contains($uploadsDir, 'public_html'),
            'uploadsFileCount' => $fileCount,
            'uploadsSizeBytes' => $uploadsBytes,
            'uploadsBackupStatus' => $lastSuccess ? 'verified' : 'pending_first_backup',
            'backupsDir' => $backupsDir,
            'backupsOutsideGit' => !str_contains($backupsDir, 'public_html'),
            'encryptionKeyFromEnv' => strlen((string)($config['backup_encryption_key'] ?? '')) >= 16,
            'externalStorageConfigured' => !empty($config['backup_remote_webhook_url']),
            'activeFailureAlert' => $activeAlert,
        ],
        'logs' => $logs,
        'deployments' => $deployments,
    ]);
}

if ($route === 'admin/integrity-check' && $method === 'POST') {
    verifyCsrf();
    requireAdmin($pdo, $config);
    jsonOut(200, runPhpIntegrityReport($pdo, $config));
}

if ($route === 'admin/backups/run' && $method === 'POST') {
    verifyCsrf();
    requireAdmin($pdo, $config);
    $body = getJsonBody();
    $type = in_array($body['backupType'] ?? 'full', ['full', 'database', 'uploads'], true) ? $body['backupType'] : 'full';
    $log = cbRunPhpBackup($pdo, $config, 'manual', $type);
    $logs = $pdo->query('SELECT * FROM backup_logs ORDER BY id DESC LIMIT 60')->fetchAll();
    jsonOut(($log['status'] ?? 'failed') === 'success' ? 201 : 500, ['ok' => ($log['status'] ?? '') === 'success', 'log' => $log, 'logs' => $logs]);
}

if (preg_match('#^admin/backups/(\d+)/verify$#', $route, $m) && $method === 'POST') {
    verifyCsrf();
    requireAdmin($pdo, $config);
    $stmt = $pdo->prepare('SELECT * FROM backup_logs WHERE id = ?');
    $stmt->execute([(int)$m[1]]);
    $row = $stmt->fetch();
    if (!$row || empty($row['archive_name'])) jsonOut(404, ['error' => 'Backup archive not found.']);
    $backupsDir = getBackupsBaseDir($config);
    $target = $backupsDir . '/' . basename((string)$row['archive_name']);
    $check = cbVerifyPhpBackupArchive($target, $config);
    $valid = !empty($check['valid']) && (empty($row['sha256_checksum']) || $check['sha256'] === $row['sha256_checksum']);
    $pdo->prepare('UPDATE backup_logs SET verified = ? WHERE id = ?')->execute([$valid ? 1 : 0, (int)$m[1]]);
    jsonOut(200, ['ok' => $valid, 'valid' => $valid, 'sha256' => $check['sha256'], 'sizeBytes' => $check['sizeBytes'], 'error' => $check['error'] ?? null]);
}

if (preg_match('#^admin/backups/(\d+)/download$#', $route, $m) && $method === 'GET') {
    requireAdmin($pdo, $config);
    $stmt = $pdo->prepare('SELECT * FROM backup_logs WHERE id = ?');
    $stmt->execute([(int)$m[1]]);
    $row = $stmt->fetch();
    if (!$row || empty($row['archive_name'])) jsonOut(404, ['error' => 'Backup archive not found.']);
    $backupsDir = getBackupsBaseDir($config);
    $safeName = basename((string)$row['archive_name']);
    $target = realpath($backupsDir . '/' . $safeName);
    if (!$target || !str_starts_with($target, $backupsDir . DIRECTORY_SEPARATOR) || !is_file($target)) {
        jsonOut(404, ['error' => 'Archive missing on disk.']);
    }
    header('Content-Type: application/octet-stream');
    header('Content-Disposition: attachment; filename="' . $safeName . '"');
    readfile($target);
    exit;
}

if ($route === 'admin/backups/alerts/acknowledge' && $method === 'POST') {
    verifyCsrf();
    requireAdmin($pdo, $config);
    $pdo->exec("UPDATE backup_logs SET alert_acknowledged = 1 WHERE status = 'failed'");
    jsonOut(200, ['ok' => true]);
}

if (preg_match('#^admin/templates/([^/]+)$#', $route, $m) && $method === 'PATCH') {
    verifyCsrf();
    requireAdmin($pdo, $config);
    $body = getJsonBody();
    $tier = ($body['tier'] ?? 'free') === 'premium' ? 'premium' : 'free';
    $active = !empty($body['isActive']) ? 1 : 0;
    $pdo->prepare('UPDATE templates SET tier = ?, is_active = ? WHERE id = ?')->execute([$tier, $active, $m[1]]);
    jsonOut(200, ['ok' => true]);
}

if ($route === 'admin/faqs' && $method === 'POST') {
    verifyCsrf();
    requireAdmin($pdo, $config);
    $body = getJsonBody();
    $q = trim((string)($body['question'] ?? ''));
    $a = trim((string)($body['answer'] ?? ''));
    $cat = trim((string)($body['category'] ?? 'General'));
    if ($q === '' || $a === '') jsonOut(400, ['error' => 'Question and answer are required.']);
    $pdo->prepare('INSERT INTO faqs (question, answer, category) VALUES (?, ?, ?)')->execute([$q, $a, $cat]);
    jsonOut(201, ['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
}

if (preg_match('#^admin/faqs/(\d+)$#', $route, $m) && $method === 'DELETE') {
    verifyCsrf();
    requireAdmin($pdo, $config);
    $pdo->prepare('DELETE FROM faqs WHERE id = ?')->execute([(int)$m[1]]);
    jsonOut(200, ['ok' => true]);
}

if (preg_match('#^admin/ads/(\d+)$#', $route, $m) && $method === 'PATCH') {
    verifyCsrf();
    requireAdmin($pdo, $config);
    $body = getJsonBody();
    $pdo->prepare('UPDATE ad_placements SET is_enabled = ?, ad_client = ?, ad_slot_id = ? WHERE id = ?')
        ->execute([!empty($body['is_enabled']) ? 1 : 0, (string)($body['ad_client'] ?? ''), (string)($body['ad_slot_id'] ?? ''), (int)$m[1]]);
    jsonOut(200, ['ok' => true]);
}

if (preg_match('#^admin/payments/(\d+)$#', $route, $m) && $method === 'PATCH') {
    verifyCsrf();
    requireAdmin($pdo, $config);
    $body = getJsonBody();
    $status = in_array($body['status'] ?? '', ['created', 'captured', 'failed', 'refunded'], true) ? $body['status'] : 'captured';
    $pdo->prepare('UPDATE payments SET status = ? WHERE id = ?')->execute([$status, (int)$m[1]]);
    jsonOut(200, ['ok' => true]);
}

if (preg_match('#^admin/messages/(\d+)$#', $route, $m) && $method === 'PATCH') {
    verifyCsrf();
    requireAdmin($pdo, $config);
    $body = getJsonBody();
    $status = in_array($body['status'] ?? '', ['new', 'reviewed', 'resolved'], true) ? $body['status'] : 'reviewed';
    $pdo->prepare('UPDATE contact_messages SET status = ? WHERE id = ?')->execute([$status, (int)$m[1]]);
    jsonOut(200, ['ok' => true]);
}

jsonOut(404, ['error' => 'API endpoint not found.']);
