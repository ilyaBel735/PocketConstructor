<?php
declare(strict_types=1);

/* ============================================================
   Pocket Slop — генератор логики.
   Ответ сохраняется всегда. Хвост про компактность — всегда последний.
   ============================================================ */

require __DIR__ . '/pslib.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
header('X-Content-Type-Options: nosniff');

$cfg = ps_config();
@set_time_limit((int)($cfg['timeout'] ?? 300) * 2 + 60);

function out(array $d, int $code = 200): void
{
    http_response_code($code);
    echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function fail(string $m, int $code = 200): void { out(['ok' => false, 'error' => $m], $code); }

/* ---------- диагностика ---------- */

if (isset($_GET['probe'])) {
    $key = ps_key($cfg);
    $p = ps_prompt($cfg);
    out([
        'ok' => true, 'service' => 'pocket-slop-generator',
        'promptLoaded' => $p !== null, 'promptChars' => $p !== null ? mb_strlen($p) : 0,
        'curl' => function_exists('curl_init'),
        'keyMask' => ps_key_mask($key), 'keyProblem' => ps_key_problem($key),
        'logsWritable' => is_writable(ps_log_dir()),
        'logCount' => count(ps_log_list()),
        'maxTokens' => (int)$cfg['max_tokens'],
        'tokenFallbacks' => $cfg['token_fallbacks'] ?? [],
        'autoContinue' => !empty($cfg['auto_continue']),
        'maxRounds' => (int)($cfg['max_continue_rounds'] ?? 1),
        'compactJson' => !empty($cfg['compact_json']),
        'targetBlocks' => (int)($cfg['target_blocks'] ?? 0),
        'compactTail' => ps_compact_tail($cfg),
    ]);
}

/* ---------- повторный разбор журнала ---------- */

if (isset($_GET['salvage'])) {
    $entry = ps_log_read((string)$_GET['salvage']);
    if (!$entry) fail('Запись журнала не найдена.');
    $content = (string)($entry['content'] ?? '');
    $got = ps_extract_json($content);
    if ($got === null) {
        out(['ok' => false, 'error' => 'Из этого ответа JSON не достаётся.', 'raw' => $content,
             'finishReason' => $entry['finishReason'] ?? '', 'logId' => $entry['id'] ?? '']);
    }
    out(['ok' => true, 'plan' => $got['plan'], 'raw' => $content,
         'repaired' => $got['method'] !== 'direct', 'repairMethod' => $got['method'],
         'finishReason' => $entry['finishReason'] ?? '', 'logId' => $entry['id'] ?? '']);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail('Только POST.', 405);

/* ---------- лимит ---------- */

if (session_status() !== PHP_SESSION_ACTIVE) @session_start();
$limit = (int)($cfg['rate_limit'] ?? 40);
if ($limit > 0) {
    $now = time();
    if (!isset($_SESSION['ps_gen_window']) || $now - $_SESSION['ps_gen_window'] > 60) {
        $_SESSION['ps_gen_window'] = $now;
        $_SESSION['ps_gen_count'] = 0;
    }
    $_SESSION['ps_gen_count']++;
    if ($_SESSION['ps_gen_count'] > $limit) fail('Слишком много запросов подряд. Подожди минуту.');
}

/* ---------- вход ---------- */

$in = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($in)) $in = $_POST;

/* бесплатный режим: разобрать присланный текст */
if (!empty($in['raw'])) {
    $content = (string)$in['raw'];
    $got = ps_extract_json($content);
    $logId = ps_log_save([
        'ok' => $got !== null, 'model' => 'manual', 'prompt' => '(ручной разбор)',
        'content' => $content, 'finishReason' => 'manual', 'rounds' => 1,
        'error' => $got === null ? 'JSON не разобран' : '',
        'repaired' => $got !== null && $got['method'] !== 'direct',
    ]);
    if ($got === null) out(['ok' => false, 'error' => 'В этом тексте нет целого JSON.', 'raw' => $content, 'logId' => $logId]);
    out(['ok' => true, 'plan' => $got['plan'], 'raw' => $content, 'logId' => $logId,
         'repaired' => $got['method'] !== 'direct', 'repairMethod' => $got['method'], 'manual' => true]);
}

$prompt = trim((string)($in['prompt'] ?? ''));
if ($prompt === '') fail('Опиши, что собрать.');
if (mb_strlen($prompt) > 4000) $prompt = mb_substr($prompt, 0, 4000);

$system = ps_prompt($cfg);
if ($system === null) fail('Рядом с generate.php нет prompt.txt. Положи файл с правилами в папку api/');

/* ---------- запрос: хвост про компактность всегда последний ---------- */

$userText =
    "ЗАПРОС ПОЛЬЗОВАТЕЛЯ:\n" . $prompt . "\n\n" .
    "Верни только json.\n\n" .
    ps_format_suffix($cfg);

$messages = [
    ['role' => 'system', 'content' => $system],
    ['role' => 'user',   'content' => $userText],
];

$roundLog = [];
$res = ps_chat_complete($cfg, $messages, (bool)($cfg['json_mode'] ?? true),
    function (int $round, int $max, string $finish, int $chars) use (&$roundLog) {
        $roundLog[] = ['round' => $round, 'of' => $max, 'finish' => $finish, 'chars' => $chars];
    });

$content      = (string)($res['content'] ?? '');
$finishReason = (string)($res['finishReason'] ?? '');
$usage        = $res['usage'] ?? null;
$rounds       = $res['rounds'] ?? [];
$truncated    = !empty($res['truncated']);
$usedLimit    = $res['maxTokens'] ?? (int)$cfg['max_tokens'];

$logId = ps_log_save([
    'ok' => !empty($res['ok']),
    'model' => (string)$cfg['model'],
    'prompt' => $prompt,
    'content' => $content,
    'finishReason' => $finishReason,
    'usage' => $usage,
    'rounds' => count($rounds) ?: 1,
    'roundLog' => $roundLog,
    'truncated' => $truncated,
    'maxTokens' => $usedLimit,
    'compactTail' => ps_compact_tail($cfg),
    'error' => $res['ok'] ? (string)($res['warning'] ?? '') : (string)($res['error'] ?? ''),
]);

if (!$res['ok']) {
    out(['ok' => false, 'error' => (string)$res['error'], 'raw' => $content,
         'finishReason' => $finishReason, 'usage' => $usage, 'logId' => $logId,
         'rounds' => count($rounds) ?: 1, 'truncated' => $truncated, 'maxTokens' => $usedLimit]);
}

/* ---------- разбор ---------- */

$got = ps_extract_json($content);

if ($got === null) {
    $hint = $truncated
        ? 'Ответ обрезан (лимит ' . $usedLimit . ' токенов, попыток дописать: ' . count($rounds) . '). '
          . 'Уменьши target_blocks в api/config.php или попроси проект поменьше. '
          . 'Сырой ответ сохранён — его можно дочинить кнопкой «Дочинить JSON».'
        : 'Модель вернула не JSON. Сырой ответ сохранён в журнал и показан ниже.';

    out(['ok' => false, 'error' => $hint, 'raw' => $content, 'finishReason' => $finishReason,
         'usage' => $usage, 'logId' => $logId, 'rounds' => count($rounds) ?: 1,
         'truncated' => $truncated, 'maxTokens' => $usedLimit]);
}

out([
    'ok' => true,
    'plan' => $got['plan'],
    'raw' => $content,
    'repaired' => $got['method'] !== 'direct',
    'repairMethod' => $got['method'],
    'finishReason' => $finishReason,
    'usage' => $usage,
    'logId' => $logId,
    'rounds' => count($rounds) ?: 1,
    'truncated' => $truncated,
    'maxTokens' => $usedLimit,
]);