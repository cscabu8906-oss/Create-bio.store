<?php
declare(strict_types=1);

/**
 * CreateBio (createbio.store) — PHP 8.2+ REST API Router for Hostinger
 * Uses PDO prepared statements, password_hash/verify, CSRF verification,
 * server-side Gemini cURL integration, and Razorpay HMAC-SHA256 verification.
 */

$config = require dirname(__DIR__) . '/config.php';

ini_set('session.cookie_httponly', '1');
ini_set('session.cookie_samesite', 'Lax');
if (($config['env'] ?? 'production') === 'production') {
    ini_set('session.cookie_secure', '1');
}
session_name($config['session_name'] ?? 'cb_session');
session_start();

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

function getDb(array $config): PDO {
    static $pdo = null;
    if ($pdo === null) {
        $dsn = sprintf(
            'mysql:host=%s;dbname=%s;charset=utf8mb4',
            $config['db_host'],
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

function jsonOut(int $code, array $payload): never {
    http_response_code($code);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function getJsonBody(): array {
    $raw = file_get_contents('php://input');
    $decoded = json_decode($raw ?: '{}', true);
    return is_array($decoded) ? $decoded : [];
}

function verifyCsrf(): void {
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
        return;
    }
    $headerToken = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    $sessionToken = $_SESSION['csrf_token'] ?? '';
    if (!$sessionToken || !$headerToken || !hash_equals($sessionToken, $headerToken)) {
        jsonOut(403, ['error' => 'Invalid CSRF token.']);
    }
}

$route = trim((string)($_GET['route'] ?? ''), '/');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = getDb($config);

// CSRF endpoint
if ($route === 'auth/csrf' && $method === 'GET') {
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(24));
    }
    setcookie('cb_csrf', $_SESSION['csrf_token'], [
        'expires' => time() + 604800,
        'path' => '/',
        'httponly' => false,
        'samesite' => 'Lax',
        'secure' => ($config['env'] ?? 'production') === 'production',
    ]);
    jsonOut(200, ['csrfToken' => $_SESSION['csrf_token']]);
}

// Health check
if ($route === 'health' && $method === 'GET') {
    jsonOut(200, ['status' => 'ok', 'runtime' => 'php-' . PHP_VERSION]);
}

// Register User
if ($route === 'auth/register' && $method === 'POST') {
    verifyCsrf();
    $body = getJsonBody();
    $name = trim((string)($body['name'] ?? ''));
    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');
    $consent = !empty($body['consentGiven']);

    if (!$name || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8 || !$consent) {
        jsonOut(400, ['error' => 'Valid name, email, 8+ char password, and consent are required.']);
    }

    $stmt = $pdo->prepare('SELECT id FROM users WHERE email = ?');
    $stmt->execute([$email]);
    if ($stmt->fetch()) {
        jsonOut(409, ['error' => 'An account with this email already exists.']);
    }

    $hash = password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);
    $insert = $pdo->prepare('INSERT INTO users (name, email, password_hash, plan, consent_given) VALUES (?, ?, ?, "free", 1)');
    $insert->execute([$name, $email, $hash]);
    $_SESSION['user_id'] = (int)$pdo->lastInsertId();
    jsonOut(201, ['ok' => true, 'userId' => $_SESSION['user_id']]);
}

// Login User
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
    session_regenerate_id(true);
    $_SESSION['user_id'] = (int)$user['id'];
    unset($user['password_hash']);
    jsonOut(200, ['user' => $user]);
}

// Save Biodata Profile (Authenticated Owner Only)
if ($route === 'biodatas' && $method === 'POST') {
    verifyCsrf();
    $userId = (int)($_SESSION['user_id'] ?? 0);
    if ($userId <= 0) {
        jsonOut(401, ['error' => 'Authentication required.']);
    }
    $body = getJsonBody();
    $title = trim((string)($body['title'] ?? 'Untitled Biodata'));
    $templateSlug = (string)($body['templateSlug'] ?? 'classic-gold');
    $language = in_array($body['language'] ?? 'English', ['English', 'Bengali', 'Hindi'], true)
        ? $body['language']
        : 'English';
    $dataJson = json_encode($body['data'] ?? [], JSON_UNESCAPED_UNICODE);

    $stmt = $pdo->prepare('INSERT INTO biodata_profiles (user_id, title, template_slug, language, data_json) VALUES (?, ?, ?, ?, ?)');
    $stmt->execute([$userId, $title, $templateSlug, $language, $dataJson]);
    jsonOut(201, ['id' => (int)$pdo->lastInsertId()]);
}

// Server-side Gemini AI Writer (cURL)
if ($route === 'ai/generate' && $method === 'POST') {
    verifyCsrf();
    $body = getJsonBody();
    if (empty($body['aiConsent'])) {
        jsonOut(400, ['error' => 'Explicit consent is required before sending biodata details to AI.']);
    }

    $apiKey = $config['gemini_api_key'] ?? '';
    $model = $config['gemini_model'] ?? 'gemini-4-hydrogen';
    $endpoint = "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent?key=" . urlencode($apiKey);

    $lang = (string)($body['language'] ?? 'English');
    $tone = (string)($body['styleTone'] ?? 'Elegant');
    $sourceText = (string)($body['sourceText'] ?? '');
    $contextJson = json_encode($body['biodataContext'] ?? [], JSON_UNESCAPED_UNICODE);

    $payload = [
        'system_instruction' => [
            'parts' => [[
                'text' => "You are a dignified marriage biodata editor. Strictly use ONLY facts present in the user's input. Never invent details. Language: {$lang}. Tone: {$tone}."
            ]]
        ],
        'contents' => [[
            'parts' => [[
                'text' => "Task: " . ($body['taskType'] ?? 'about_me') . "\nNotes: {$sourceText}\nFacts: {$contextJson}"
            ]]
        ]]
    ];

    $ch = curl_init($endpoint);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
        CURLOPT_POSTFIELDS => json_encode($payload),
        CURLOPT_TIMEOUT => 25,
    ]);
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($httpCode !== 200 || !$response) {
        jsonOut(502, ['error' => 'Upstream Gemini API request failed.']);
    }
    $decoded = json_decode($response, true);
    $text = $decoded['candidates'][0]['content']['parts'][0]['text'] ?? '';
    jsonOut(200, ['text' => trim($text)]);
}

// Razorpay Payment Signature Verification
if ($route === 'payments/verify' && $method === 'POST') {
    verifyCsrf();
    $userId = (int)($_SESSION['user_id'] ?? 0);
    if ($userId <= 0) {
        jsonOut(401, ['error' => 'Authentication required.']);
    }
    $body = getJsonBody();
    $orderId = (string)($body['orderId'] ?? '');
    $paymentId = (string)($body['paymentId'] ?? '');
    $signature = (string)($body['signature'] ?? '');

    $expected = hash_hmac('sha256', $orderId . '|' . $paymentId, $config['razorpay_key_secret']);
    if (!hash_equals($expected, $signature)) {
        $pdo->prepare('UPDATE payments SET status = "failed" WHERE razorpay_order_id = ? AND user_id = ?')->execute([$orderId, $userId]);
        jsonOut(400, ['error' => 'Signature verification failed.']);
    }

    $pdo->prepare('UPDATE payments SET razorpay_payment_id = ?, razorpay_signature = ?, status = "captured" WHERE razorpay_order_id = ? AND user_id = ?')
        ->execute([$paymentId, $signature, $orderId, $userId]);
    $pdo->prepare('UPDATE users SET plan = "premium" WHERE id = ?')->execute([$userId]);
    jsonOut(200, ['ok' => true, 'plan' => 'premium']);
}

jsonOut(404, ['error' => 'API endpoint not found.']);
