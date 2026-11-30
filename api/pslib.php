<?php
declare(strict_types=1);

/* ============================================================
   Pocket Slop — библиотека генератора.
   Ключ, авторизация, HTTP, авто-дописывание, журнал, починка JSON.
   ============================================================ */

function ps_config(): array
{
    static $cfg = null;
    if ($cfg === null) $cfg = require __DIR__ . '/config.php';
    return $cfg;
}

/* ---------- ключ ---------- */

function ps_key(array $cfg): string
{
    $k = (string)($cfg['api_key'] ?? '');
    $k = preg_replace('/^\xEF\xBB\xBF/', '', $k);
    $k = trim($k);
    $k = trim($k, "\"'");
    return (string)preg_replace('/\s+/', '', $k);
}

function ps_key_mask(string $k): string
{
    $n = strlen($k);
    if ($n === 0) return 'пусто';
    if ($n <= 12) return substr($k, 0, 3) . '…' . substr($k, -2) . ' · ' . $n . ' симв.';
    return substr($k, 0, 7) . '…' . substr($k, -4) . ' · ' . $n . ' симв.';
}

function ps_key_placeholder(string $k): bool
{
    if ($k === '') return true;
    if (preg_match('/(_KEY|YOUR_?KEY|PLACEHOLDER|XXXX|\.\.\.|ВСТАВЬ|ТВОЙ)/i', $k)) return true;
    return strlen($k) < 24;
}

function ps_key_problem(string $k): ?string
{
    if ($k === '') return 'В api/config.php пустой api_key.';
    if (preg_match('/_KEY$/i', $k)) {
        return 'Ключ заканчивается на _KEY — это заглушка из примера. Впиши полный ключ из кабинета RouterAI.';
    }
    if (ps_key_placeholder($k)) return 'Ключ похож на заглушку (' . ps_key_mask($k) . ').';
    return null;
}

/* ---------- авторизация ---------- */

function ps_prefixes(array $cfg): array
{
    $p = (string)($cfg['auth_prefix'] ?? 'auto');
    if ($p === 'auto') return ['Bearer ', ''];
    if ($p === '') return ['', 'Bearer '];
    return [$p, $p === 'Bearer ' ? '' : 'Bearer '];
}

function ps_prefix_label(string $p): string
{
    return $p === '' ? 'голый ключ' : 'Bearer + ключ';
}

/* ---------- HTTP ---------- */

function ps_http(string $url, string $key, string $prefix, ?string $payload, int $timeout): array
{
    if (!function_exists('curl_init')) {
        return ['ok' => false, 'status' => 0, 'error' => 'На сервере нет cURL. Включи extension=curl в php.ini.'];
    }

    $headers = ['Accept: application/json', 'Authorization: ' . $prefix . $key];
    if ($payload !== null) $headers[] = 'Content-Type: application/json';

    $ch = curl_init($url);
    $opts = [
        CURLOPT_RETURNTRANSFER    => true,
        CURLOPT_HTTPHEADER        => $headers,
        CURLOPT_TIMEOUT           => $timeout,
        CURLOPT_CONNECTTIMEOUT    => 20,
        CURLOPT_FOLLOWLOCATION    => true,
        CURLOPT_MAXREDIRS         => 3,
        CURLOPT_UNRESTRICTED_AUTH => true,
        CURLOPT_SSL_VERIFYPEER    => true,
        CURLOPT_SSL_VERIFYHOST    => 2,
        CURLOPT_ENCODING          => '',
        CURLOPT_USERAGENT         => 'PocketSlop/1.0',
    ];
    if ($payload !== null) {
        $opts[CURLOPT_POST] = true;
        $opts[CURLOPT_POSTFIELDS] = $payload;
    }
    curl_setopt_array($ch, $opts);

    $raw   = curl_exec($ch);
    $err   = curl_error($ch);
    $code  = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $final = (string)curl_getinfo($ch, CURLINFO_EFFECTIVE_URL);
    $redir = (int)curl_getinfo($ch, CURLINFO_REDIRECT_COUNT);
    curl_close($ch);

    if ($raw === false || $raw === '') {
        return ['ok' => false, 'status' => $code,
                'error' => 'Роутер не ответил: ' . ($err ?: 'пустой ответ'),
                'curlError' => $err, 'finalUrl' => $final, 'redirects' => $redir];
    }

    $json = json_decode((string)$raw, true);

    return [
        'ok'        => $code >= 200 && $code < 300,
        'status'    => $code,
        'body'      => (string)$raw,
        'json'      => is_array($json) ? $json : null,
        'error'     => $code >= 400 ? ps_http_message($code, is_array($json) ? $json : null, (string)$raw) : '',
        'finalUrl'  => $final,
        'redirects' => $redir,
    ];
}

function ps_http_message(int $code, ?array $json, string $raw): string
{
    if (is_array($json)) {
        if (isset($json['error']['message'])) return (string)$json['error']['message'];
        if (isset($json['message'])) return (string)$json['message'];
    }
    $t = trim((string)preg_replace('/\s+/', ' ', strip_tags($raw)));
    return $t !== '' ? mb_substr($t, 0, 240) : 'HTTP ' . $code;
}

function ps_models_url(array $cfg): string
{
    $u = (string)$cfg['api_url'];
    if (preg_match('#/chat/completions$#', $u)) return preg_replace('#/chat/completions$#', '/models', $u);
    return rtrim($u, '/') . '/models';
}

function ps_detect_prefix(array $cfg, string $key, bool $force = false): array
{
    if (session_status() !== PHP_SESSION_ACTIVE) @session_start();
    if (!$force && isset($_SESSION['ps_auth_prefix'])) {
        return ['ok' => true, 'prefix' => (string)$_SESSION['ps_auth_prefix'], 'cached' => true];
    }
    $url = ps_models_url($cfg);
    foreach (ps_prefixes($cfg) as $p) {
        $r = ps_http($url, $key, $p, null, 25);
        if ($r['ok'] || !in_array($r['status'], [0, 401, 403], true)) {
            $_SESSION['ps_auth_prefix'] = $p;
            return ['ok' => true, 'prefix' => $p, 'cached' => false];
        }
    }
    return ['ok' => false, 'prefix' => ps_prefixes($cfg)[0]];
}

/* ---------- промпт ---------- */

function ps_prompt(array $cfg): ?string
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
            $t = file_get_contents($p);
            if ($t !== false && trim($t) !== '') return trim($t);
        }
    }
    return null;
}

/* ---------- хвост про компактность (всегда последний) ---------- */

function ps_compact_tail(array $cfg): string
{
    $t = trim((string)($cfg['compact_tail'] ?? ''));
    if ($t !== '') return $t;

    return 'ВАЖНО: длина ответа ограничена. Сделай компактнее — меньше блоков, '
         . 'короче имена, без повторов. JSON минифицированный, в одну строку. '
         . 'Ответ обязан закрыться скобкой }. Лучше меньше логики, но целиком.';
}

function ps_format_suffix(array $cfg): string
{
    $parts = [];

    if (!empty($cfg['compact_json'])) {
        $parts[] = 'ФОРМАТ: JSON минифицированный — одна строка, без отступов и переносов.';
    }
    $n = (int)($cfg['target_blocks'] ?? 0);
    if ($n > 0) {
        $parts[] = 'ОБЪЁМ: примерно ' . $n . ' блоков, не больше.';
    }
    $parts[] = 'ЦЕЛОСТНОСТЬ: все скобки закрыты, JSON валидный от первой { до последней }.';

    /* хвост всегда в самом конце */
    return implode("\n", $parts) . "\n\n" . ps_compact_tail($cfg);
}

/* ============================================================
   ЖУРНАЛ
   ============================================================ */

function ps_log_dir(): string
{
    $d = __DIR__ . '/logs';
    if (!is_dir($d)) @mkdir($d, 0775, true);
    if (is_dir($d) && !is_file($d . '/.htaccess')) {
        @file_put_contents($d . '/.htaccess',
            "Require all denied\n<IfModule !mod_authz_core.c>\nOrder allow,deny\nDeny from all\n</IfModule>\n");
    }
    if (is_dir($d) && !is_file($d . '/index.html')) @file_put_contents($d . '/index.html', '');
    return $d;
}

function ps_log_save(array $entry): ?string
{
    $dir = ps_log_dir();
    if (!is_dir($dir) || !is_writable($dir)) return null;
    $id = date('Y-m-d_H-i-s') . '_' . substr(bin2hex(random_bytes(3)), 0, 6);
    $entry['id'] = $id;
    $entry['createdAt'] = date('c');
    $ok = @file_put_contents($dir . '/' . $id . '.json',
        json_encode($entry, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT));
    return $ok !== false ? $id : null;
}

function ps_log_list(): array
{
    $dir = ps_log_dir();
    if (!is_dir($dir)) return [];
    $files = glob($dir . '/*.json') ?: [];
    rsort($files);
    $out = [];
    foreach (array_slice($files, 0, 120) as $f) {
        $j = json_decode((string)file_get_contents($f), true);
        if (!is_array($j)) continue;
        $out[] = [
            'id' => $j['id'] ?? basename($f, '.json'),
            'createdAt' => $j['createdAt'] ?? '',
            'ok' => !empty($j['ok']),
            'error' => $j['error'] ?? '',
            'prompt' => $j['prompt'] ?? '',
            'chars' => mb_strlen((string)($j['content'] ?? '')),
            'finishReason' => $j['finishReason'] ?? '',
            'usage' => $j['usage'] ?? null,
            'repaired' => !empty($j['repaired']),
            'rounds' => $j['rounds'] ?? 1,
            'maxTokens' => $j['maxTokens'] ?? null,
        ];
    }
    return $out;
}

function ps_log_read(string $id): ?array
{
    if (!preg_match('/^[A-Za-z0-9_\-]+$/', $id)) return null;
    $f = ps_log_dir() . '/' . $id . '.json';
    if (!is_file($f)) return null;
    $j = json_decode((string)file_get_contents($f), true);
    return is_array($j) ? $j : null;
}

function ps_log_delete(string $id): bool
{
    if (!preg_match('/^[A-Za-z0-9_\-]+$/', $id)) return false;
    $f = ps_log_dir() . '/' . $id . '.json';
    return is_file($f) && @unlink($f);
}

/* ============================================================
   РАЗБОР И ПОЧИНКА JSON
   ============================================================ */

function ps_clean_raw(string $text): string
{
    $s = trim($text);
    $s = preg_replace('#<(think|thinking|reasoning)>.*?</\1>#is', '', $s) ?? $s;
    $s = preg_replace('/^\s*```(?:json|javascript|js)?\s*/i', '', $s) ?? $s;
    $s = preg_replace('/```\s*$/', '', $s) ?? $s;
    return trim($s);
}

function ps_balance(string $s): string
{
    $stack = [];
    $inStr = false;
    $esc = false;
    $len = strlen($s);

    for ($i = 0; $i < $len; $i++) {
        $c = $s[$i];
        if ($inStr) {
            if ($esc) { $esc = false; continue; }
            if ($c === '\\') { $esc = true; continue; }
            if ($c === '"') $inStr = false;
            continue;
        }
        if ($c === '"') { $inStr = true; continue; }
        if ($c === '{' || $c === '[') $stack[] = $c;
        elseif ($c === '}' || $c === ']') {
            $want = $c === '}' ? '{' : '[';
            if (!empty($stack) && end($stack) === $want) array_pop($stack);
        }
    }

    if ($inStr) $s .= '"';
    $s = rtrim($s);
    $s = preg_replace('/,\s*$/', '', $s) ?? $s;
    $s = preg_replace('/,?\s*"[^"]*"\s*:\s*$/', '', $s) ?? $s;
    $s = rtrim($s);
    $s = preg_replace('/,\s*$/', '', $s) ?? $s;

    while (!empty($stack)) {
        $o = array_pop($stack);
        $s .= $o === '{' ? '}' : ']';
    }
    return $s;
}

function ps_extract_json(string $text): ?array
{
    $candidates = [];
    $raw = trim($text);
    $candidates[] = ['direct', $raw];

    $clean = ps_clean_raw($text);
    if ($clean !== $raw) $candidates[] = ['clean', $clean];

    foreach ([$raw, $clean] as $base) {
        $a = strpos($base, '{');
        if ($a === false) continue;
        $body = substr($base, $a);
        $candidates[] = ['balance', ps_balance($body)];

        $cuts = 0;
        $cur = $body;
        while ($cuts < 80) {
            $pos = max((int)strrpos($cur, ','), (int)strrpos($cur, '}'), (int)strrpos($cur, ']'));
            if ($pos <= 0) break;
            $cur = substr($cur, 0, $pos);
            $candidates[] = ['cut', ps_balance($cur)];
            $cuts++;
        }
    }

    foreach ($candidates as [$method, $s]) {
        if ($s === '' || $s[0] !== '{') continue;
        $j = json_decode($s, true);
        if (is_array($j) && (isset($j['scripts']) || isset($j['actors']) || isset($j['blocks']) || isset($j['project']))) {
            return ['plan' => $j, 'method' => $method];
        }
    }
    foreach ($candidates as [$method, $s]) {
        if ($s === '' || $s[0] !== '{') continue;
        $j = json_decode($s, true);
        if (is_array($j)) return ['plan' => $j, 'method' => $method];
    }
    return null;
}

function ps_looks_cut(string $content): bool
{
    $s = rtrim(ps_clean_raw($content));
    if ($s === '') return false;
    return substr($s, -1) !== '}';
}

/* ============================================================
   ОДИН ЗАПРОС К МОДЕЛИ
   ============================================================ */

function ps_chat(array $cfg, array $messages, bool $jsonMode): array
{
    $key = ps_key($cfg);
    $problem = ps_key_problem($key);
    if ($problem !== null) return ['ok' => false, 'error' => $problem, 'kind' => 'key'];

    $det = ps_detect_prefix($cfg, $key);
    $prefix = $det['prefix'];

    $url     = (string)$cfg['api_url'];
    $timeout = (int)$cfg['timeout'];

    /* лимиты: основной, потом запасные */
    $limits = [(int)$cfg['max_tokens']];
    $fb = $cfg['token_fallbacks'] ?? [8000, 6000, 4096];
    if (is_array($fb)) {
        foreach ($fb as $v) {
            $v = (int)$v;
            if ($v > 0 && $v < $limits[0] && !in_array($v, $limits, true)) $limits[] = $v;
        }
    }

    $useJsonMode = $jsonMode;
    $limitIdx = 0;
    $triedPrefixes = [$prefix];
    $lastError = '';
    $lastBody = '';
    $lastStatus = 0;

    for ($attempt = 0; $attempt < 8; $attempt++) {
        $body = [
            'model'       => $cfg['model'],
            'messages'    => $messages,
            'max_tokens'  => $limits[$limitIdx],
            'temperature' => (float)$cfg['temperature'],
            'stream'      => false,
        ];
        if ($useJsonMode) $body['response_format'] = ['type' => 'json_object'];

        $payload = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $r = ps_http($url, $key, $prefix, $payload, $timeout);

        if ($r['ok']) {
            $choice  = $r['json']['choices'][0] ?? [];
            $content = $choice['message']['content'] ?? null;
            $finish  = (string)($choice['finish_reason'] ?? '');

            if (!is_string($content) || trim($content) === '') {
                return ['ok' => false, 'kind' => 'empty', 'error' => 'Модель вернула пустой ответ.',
                        'content' => (string)($r['body'] ?? ''), 'finishReason' => $finish,
                        'usage' => $r['json']['usage'] ?? null, 'maxTokens' => $limits[$limitIdx]];
            }

            return ['ok' => true, 'content' => $content, 'finishReason' => $finish,
                    'usage' => $r['json']['usage'] ?? null, 'prefix' => $prefix,
                    'maxTokens' => $limits[$limitIdx]];
        }

        $lastError  = (string)$r['error'];
        $lastBody   = (string)($r['body'] ?? '');
        $lastStatus = (int)$r['status'];
        $low = mb_strtolower($lastError);

        /* 401/403 — пробуем другой формат заголовка */
        if (in_array($lastStatus, [401, 403], true)) {
            $alt = null;
            foreach (ps_prefixes($cfg) as $p) {
                if (!in_array($p, $triedPrefixes, true)) { $alt = $p; break; }
            }
            if ($alt !== null) {
                $prefix = $alt;
                $triedPrefixes[] = $alt;
                if (session_status() !== PHP_SESSION_ACTIVE) @session_start();
                unset($_SESSION['ps_auth_prefix']);
                continue;
            }
            return ['ok' => false, 'kind' => 'auth',
                    'error' => 'Роутер отверг ключ (' . ps_key_mask($key) . '). Открой api/check.php.'];
        }

        /* response_format не поддержан */
        if ($useJsonMode && $lastStatus === 400 &&
            (strpos($low, 'response_format') !== false || strpos($low, 'json_object') !== false)) {
            $useJsonMode = false;
            continue;
        }

        /* max_tokens не принят — снижаем */
        if ($lastStatus === 400 &&
            (strpos($low, 'max_tokens') !== false || strpos($low, 'max tokens') !== false ||
             strpos($low, 'too large') !== false || strpos($low, 'exceed') !== false ||
             strpos($low, 'context') !== false || strpos($low, 'maximum') !== false)) {
            if ($limitIdx + 1 < count($limits)) { $limitIdx++; continue; }
        }

        break;
    }

    return ['ok' => false, 'kind' => 'http',
            'error' => 'HTTP ' . $lastStatus . ' · ' . $lastError,
            'body' => $lastBody, 'maxTokens' => $limits[$limitIdx]];
}

/* ============================================================
   ЗАПРОС С АВТО-ДОПИСЫВАНИЕМ
   ============================================================ */

function ps_chat_complete(array $cfg, array $messages, bool $jsonMode, ?callable $onRound = null): array
{
    $maxRounds = !empty($cfg['auto_continue']) ? max(1, (int)($cfg['max_continue_rounds'] ?? 4)) : 1;
    $tail = ps_compact_tail($cfg);

    $raw = '';
    $rounds = [];
    $usageSum = ['prompt_tokens' => 0, 'completion_tokens' => 0, 'total_tokens' => 0];
    $finish = '';
    $usedLimit = null;
    $conversation = $messages;

    for ($round = 1; $round <= $maxRounds; $round++) {
        $res = ps_chat($cfg, $conversation, $jsonMode);

        if (!$res['ok']) {
            if ($raw !== '') {
                return ['ok' => true, 'content' => $raw, 'finishReason' => $finish ?: 'error',
                        'usage' => $usageSum, 'rounds' => $rounds, 'truncated' => true,
                        'maxTokens' => $usedLimit,
                        'warning' => 'Дописывание прервано: ' . (string)$res['error']];
            }
            return ['ok' => false, 'error' => (string)$res['error'], 'kind' => $res['kind'] ?? '',
                    'content' => (string)($res['content'] ?? ($res['body'] ?? '')),
                    'finishReason' => (string)($res['finishReason'] ?? ''),
                    'usage' => $usageSum, 'rounds' => $rounds,
                    'maxTokens' => $res['maxTokens'] ?? null];
        }

        $piece  = (string)$res['content'];
        $finish = (string)$res['finishReason'];
        $usedLimit = $res['maxTokens'] ?? $usedLimit;

        foreach (['prompt_tokens', 'completion_tokens', 'total_tokens'] as $k) {
            $usageSum[$k] += (int)($res['usage'][$k] ?? 0);
        }

        if ($round > 1) {
            $t = ltrim(ps_clean_raw($piece));
            if ($t !== '' && $t[0] === '{') {
                $rounds[] = ['round' => $round, 'chars' => mb_strlen($piece),
                             'finishReason' => $finish, 'skipped' => 'модель начала заново'];
                if ($onRound) $onRound($round, $maxRounds, 'restart', mb_strlen($piece));
                break;
            }
            $raw .= $piece;
        } else {
            $raw = $piece;
        }

        $rounds[] = ['round' => $round, 'chars' => mb_strlen($piece), 'finishReason' => $finish];
        if ($onRound) $onRound($round, $maxRounds, $finish, mb_strlen($raw));

        $cut = ($finish === 'length') || ps_looks_cut($raw);
        if (!$cut) break;
        if ($round >= $maxRounds) break;

        $conversation[] = ['role' => 'assistant', 'content' => $raw];
        $conversation[] = ['role' => 'user', 'content' =>
            "Ответ оборвался на середине JSON. Продолжи РОВНО с того символа, где остановился.\n" .
            "Не повторяй уже написанное. Не начинай объект заново. Не пиши ``` и пояснений.\n" .
            "Верни только хвост JSON, чтобы он стал валидным.\n\n" . $tail];
    }

    $truncated = ($finish === 'length') || ps_looks_cut($raw);

    return ['ok' => true, 'content' => $raw, 'finishReason' => $finish,
            'usage' => $usageSum, 'rounds' => $rounds, 'truncated' => $truncated,
            'maxTokens' => $usedLimit];
}