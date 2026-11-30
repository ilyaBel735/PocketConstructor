<?php

declare(strict_types=1);

require __DIR__ . '/db.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

/**
 * If your site is on the same origin, you usually do not need CORS.
 * If frontend and API are on different domains, set allowed origin here.
 *
 * Example:
 * $ALLOWED_ORIGIN = 'https://pocketslop.example';
 */
$ALLOWED_ORIGIN = '';

if ($ALLOWED_ORIGIN !== '' && isset($_SERVER['HTTP_ORIGIN']) && $_SERVER['HTTP_ORIGIN'] === $ALLOWED_ORIGIN) {
    header('Access-Control-Allow-Origin: ' . $ALLOWED_ORIGIN);
    header('Access-Control-Allow-Credentials: false');
    header('Vary: Origin');
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode([
        'ok'    => false,
        'error' => 'method_not_allowed'
    ]);
    exit;
}

/**
 * Get real client IP.
 *
 * By default we trust only REMOTE_ADDR.
 * If your hosting is behind a reverse proxy or Cloudflare,
 * configure trusted proxies carefully.
 */
function getRealIp(): string
{
    $remote = isset($_SERVER['REMOTE_ADDR']) ? (string)$_SERVER['REMOTE_ADDR'] : '';

    // Set true ONLY if your site is really behind Cloudflare
    // and your origin server accepts connections only from Cloudflare.
    $trustCloudflare = false;

    // Add proxy IPs here if your hosting uses a known reverse proxy.
    // Example: ['203.0.113.10', '10.0.0.5']
    $trustedProxies = [];

    if (
        $trustCloudflare &&
        !empty($_SERVER['HTTP_CF_CONNECTING_IP']) &&
        filter_var($_SERVER['HTTP_CF_CONNECTING_IP'], FILTER_VALIDATE_IP)
    ) {
        return (string)$_SERVER['HTTP_CF_CONNECTING_IP'];
    }

    if (
        $remote !== '' &&
        in_array($remote, $trustedProxies, true) &&
        !empty($_SERVER['HTTP_X_FORWARDED_FOR'])
    ) {
        $parts = explode(',', (string)$_SERVER['HTTP_X_FORWARDED_FOR']);
        $candidate = trim($parts[0]);

        if (filter_var($candidate, FILTER_VALIDATE_IP)) {
            return $candidate;
        }
    }

    return $remote;
}

$ip = getRealIp();

if ($ip === '' || !filter_var($ip, FILTER_VALIDATE_IP)) {
    http_response_code(400);
    echo json_encode([
        'ok'    => false,
        'error' => 'invalid_ip'
    ]);
    exit;
}

/**
 * Optional bot filter.
 * Uncomment if you do not want to record obvious crawlers.
 *
 * $ua = isset($_SERVER['HTTP_USER_AGENT']) ? (string)$_SERVER['HTTP_USER_AGENT'] : '';
 * if (preg_match('/bot|crawl|spider|slurp|mediapartners|duckduck/i', $ua)) {
 *     echo json_encode(['ok' => true, 'skipped' => 'bot']);
 *     exit;
 * }
 */

try {
    $stmt = $pdo->prepare('INSERT INTO ps_visits (ip) VALUES (:ip)');
    $stmt->execute([
        ':ip' => $ip
    ]);

    echo json_encode([
        'ok' => true
    ]);
} catch (Throwable $e) {
    error_log('Pocket Slop visit insert error: ' . $e->getMessage());

    http_response_code(500);
    echo json_encode([
        'ok'    => false,
        'error' => 'insert_failed'
    ]);
}