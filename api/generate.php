<?php
declare(strict_types=1);

/* ============================================================
   Pocket Slop — генератор логики.
   Промпт берётся из prompt.txt, ключ и модель живут в config.php.
   Браузер получает только готовый JSON логики.
   ============================================================ */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
header('X-Content-Type-Options: nosniff');

$cfg = require __DIR__ . '/config.php';

function out(array $data, int $code = 200): void
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(string $message, int $code = 200): void
{
    out(['ok' => false, 'error' => $message], $code);
}

/* ---------- поиск prompt.txt ---------- */

function loadPrompt(array $cfg): ?string
{
    $paths = [
        $cfg['prompt_file'] ?? '',
        __DIR__ . '/prompt.txt',
        dirname(__DIR__) . '/prompt.txt',
        __DIR__ . '/rules.txt',
        dirname(__DIR__) . '/rules.txt',
    ];
    foreach ($paths as $p) {
        if ($p && is_file($p) && is_readable($p)) {
            $text = file_get_contents($p);
            if ($text !== false && trim($text) !== '') {
                return trim($text);
            }
        }
    }
    return null;
}

/* ---------- извлечение JSON из ответа модели ---------- */

function extractJson(string $text): ?array
{
    $s = trim($text);
    $s = preg_replace('/^```(?:json)?\s*/i', '', $s);
    $s = preg_replace('/```\s*$/', '', $s);
    $s = trim((string)$s);

    $a = strpos($s, '{');
    $b = strrpos($s, '}');
    if ($a !== false && $b !== false && $b > $a) {
        $s = substr($s, $a, $b - $a + 1);
    }

    $j = json_decode($s, true);
    if (is_array($j)) return $j;

    $s2 = preg_replace('/,\s*([}\]])/', '$1', $s);
    $j2 = json_decode((string)$s2, true);
    if (is_array($j2)) return $j2;

    return null;
}

/* ---------- вызов роутера ---------- */

function callRouter(array $cfg, array $messages, bool $jsonMode): array
{
    $body = [
        'model'       => $cfg['model'],
        'messages'    => $messages,
        'max_tokens'  => (int)$cfg['max_tokens'],
        'temperature' => (float)$cfg['temperature'],
        'stream'      => false,
    ];
    if ($jsonMode) {
        $body['response_format'] = ['type' => 'json_object'];
    }

    $payload = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    $headers = [
        'Content-Type: application/json',
        'Accept: application/json',
        'Authorization: ' . ($cfg['auth_prefix'] ?? 'Bearer ') . $cfg['api_key'],
    ];

    if (!function_exists('curl_init')) {
        return ['ok' => false, 'error' => 'На сервере нет cURL. Включи extension=curl в php.ini.'];
    }

    $ch = curl_init($cfg['api_url']);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST           => true,
        CURLOPT_POSTFIELDS     => $payload,
        CURLOPT_HTTPHEADER     => $headers,
        CURLOPT_TIMEOUT        => (int)$cfg['timeout'],
        CURLOPT_CONNECTTIMEOUT => 20,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_MAXREDIRS      => 3,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_ENCODING       => '',
    ]);

    $raw  = curl_exec($ch);
    $err  = curl_error($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($raw === false || $raw === '') {
        return ['ok' => false, 'error' => 'Роутер не ответил: ' . ($err ?: 'пустой ответ'), 'status' => $code];
    }

    $json = json_decode((string)$raw, true);

    if ($code >= 400) {
        $msg = is_array($json) && isset($json['error']['message'])
            ? (string)$json['error']['message']
            : mb_substr((string)$raw, 0, 300);
        return ['ok' => false, 'error' => 'HTTP ' . $code . ' · ' . $msg, 'status' => $code, 'raw' => $json];
    }

    if (!is_array($json)) {
        return ['ok' => false, 'error' => 'Роутер вернул не JSON.'];
    }

    $content = $json['choices'][0]['message']['content'] ?? null;
    if (!is_string($content) || trim($content) === '') {
        return ['ok' => false, 'error' => 'Модель вернула пустой ответ.'];
    }

    return ['ok' => true, 'content' => $content, 'usage' => $json['usage'] ?? null];
}

/* ---------- probe ---------- */

if (isset($_GET['probe'])) {
    $p = loadPrompt($cfg);
    out([
        'ok'           => true,
        'service'      => 'pocket-slop-generator',
        'promptLoaded' => $p !== null,
        'promptChars'  => $p !== null ? mb_strlen($p) : 0,
        'curl'         => function_exists('curl_init'),
        'keySet'       => !empty($cfg['api_key']),
    ]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    fail('Только POST.', 405);
}

/* ---------- лимит ---------- */

if (session_status() !== PHP_SESSION_ACTIVE) { @session_start(); }
$now = time();
$limit = (int)($cfg['rate_limit'] ?? 40);
if ($limit > 0) {
    if (!isset($_SESSION['ps_gen_window']) || $now - $_SESSION['ps_gen_window'] > 60) {
        $_SESSION['ps_gen_window'] = $now;
        $_SESSION['ps_gen_count']  = 0;
    }
    $_SESSION['ps_gen_count']++;
    if ($_SESSION['ps_gen_count'] > $limit) {
        fail('Слишком много запросов подряд. Подожди минуту.');
    }
}

/* ---------- вход ---------- */

$in = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($in)) $in = $_POST;

$prompt = trim((string)($in['prompt'] ?? ''));
if ($prompt === '') fail('Опиши, что собрать.');
if (mb_strlen($prompt) > 4000) $prompt = mb_substr($prompt, 0, 4000);

$system = loadPrompt($cfg);
if ($system === null) {
    fail('Рядом с generate.php нет prompt.txt. Положи файл с правилами в папку api/');
}
if (empty($cfg['api_key'])) {
    fail('В api/config.php не задан ключ.');
}

$messages = [
    ['role' => 'system', 'content' => $system],
    ['role' => 'user',   'content' => "ЗАПРОС ПОЛЬЗОВАТЕЛЯ:\n" . $prompt . "\n\nВерни только json."],
];

/* ---------- запрос ---------- */

$res = callRouter($cfg, $messages, (bool)($cfg['json_mode'] ?? true));

if (!$res['ok'] && !empty($cfg['json_mode'])) {
    $msg = (string)($res['error'] ?? '');
    if (stripos($msg, 'response_format') !== false || stripos($msg, 'json_object') !== false || (int)($res['status'] ?? 0) === 400) {
        $res = callRouter($cfg, $messages, false);
    }
}

if (!$res['ok']) {
    fail((string)$res['error']);
}

$plan = extractJson((string)$res['content']);
if ($plan === null) {
    fail('Модель вернула не JSON. Попробуй переформулировать запрос или нажать «Ещё вариант».');
}

out([
    'ok'    => true,
    'plan'  => $plan,
    'usage' => $res['usage'] ?? null,
]);