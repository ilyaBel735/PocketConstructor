<?php
declare(strict_types=1);

/* ============================================================
   Pocket Slop — fetch_image.php
   Прокси для вшивания внешних картинок в .slop.
   Обходит CORS, mixed-content и хотлинк-защиту.
   ============================================================ */

$MAX_BYTES     = 8 * 1024 * 1024;
$TIMEOUT       = 15;
$MAX_REDIRECTS = 3;
$RATE_LIMIT    = 90;          // запросов в минуту на сессию

$ALLOWED_MIME = [
    'image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp',
    'image/bmp', 'image/x-icon', 'image/vnd.microsoft.icon',
    'image/avif', 'image/svg+xml'
];

$EXT_MIME = [
    'png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg',
    'gif' => 'image/gif', 'webp' => 'image/webp', 'bmp' => 'image/bmp',
    'ico' => 'image/x-icon', 'avif' => 'image/avif', 'svg' => 'image/svg+xml'
];

header('Access-Control-Allow-Origin: *');
header('Access-Control-Expose-Headers: X-PS-Mime, X-PS-Bytes');
header('Cache-Control: no-store');

function fail(int $code, string $reason, string $hint = ''): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'ok'     => false,
        'reason' => $reason,
        'hint'   => $hint
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

/* ---------- probe ---------- */

if (isset($_GET['probe'])) {
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'ok'      => true,
        'service' => 'pocket-slop-image-proxy',
        'version' => 1,
        'curl'    => function_exists('curl_init'),
        'max'     => $MAX_BYTES
    ]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    fail(405, 'method', 'Только GET.');
}

/* ---------- rate limit ---------- */

if (session_status() !== PHP_SESSION_ACTIVE) {
    @session_start();
}
$now = time();
if (!isset($_SESSION['ps_proxy_window']) || $now - $_SESSION['ps_proxy_window'] > 60) {
    $_SESSION['ps_proxy_window'] = $now;
    $_SESSION['ps_proxy_count']  = 0;
}
$_SESSION['ps_proxy_count']++;
if ($_SESSION['ps_proxy_count'] > $RATE_LIMIT) {
    fail(429, 'rate', 'Слишком много запросов. Подожди минуту.');
}

/* ---------- url ---------- */

$raw = isset($_GET['url']) ? trim((string)$_GET['url']) : '';
if ($raw === '') fail(400, 'nourl', 'Не передан url.');

if (preg_match('#^//#', $raw)) {
    $raw = 'https:' . $raw;
}
if (!preg_match('#^[a-z][a-z0-9+.-]*://#i', $raw)) {
    $raw = 'https://' . ltrim($raw, '/');
}

/* ---------- SSRF guard ---------- */

function isPublicHost(string $host): bool
{
    if ($host === '') return false;

    $lower = strtolower($host);
    if (in_array($lower, ['localhost', 'localhost.localdomain', 'metadata', 'metadata.google.internal'], true)) {
        return false;
    }
    if (preg_match('/\.(local|internal|lan|home|test)$/', $lower)) return false;

    if (filter_var($host, FILTER_VALIDATE_IP)) {
        $ips = [$host];
    } else {
        $ips = @gethostbynamel($host);
        if (!$ips) return false;
        $v6 = @dns_get_record($host, DNS_AAAA);
        if (is_array($v6)) {
            foreach ($v6 as $rec) {
                if (!empty($rec['ipv6'])) $ips[] = $rec['ipv6'];
            }
        }
    }

    foreach ($ips as $ip) {
        $ok = filter_var(
            $ip,
            FILTER_VALIDATE_IP,
            FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE
        );
        if ($ok === false) return false;
    }
    return true;
}

function validateUrl(string $url): array
{
    $p = parse_url($url);
    if (!$p || empty($p['scheme']) || empty($p['host'])) {
        fail(400, 'badurl', 'Некорректный адрес.');
    }
    $scheme = strtolower($p['scheme']);
    if ($scheme !== 'http' && $scheme !== 'https') {
        fail(400, 'scheme', 'Разрешены только http и https.');
    }
    if (!empty($p['port']) && !in_array((int)$p['port'], [80, 443, 8080, 8443], true)) {
        fail(400, 'port', 'Нестандартный порт запрещён.');
    }
    if (!isPublicHost($p['host'])) {
        fail(403, 'private', 'Внутренние адреса запрещены.');
    }
    return $p;
}

function mimeFromPath(string $path, array $map): string
{
    $clean = preg_replace('/[?#].*$/', '', $path);
    if (preg_match('/\.([a-z0-9]+)$/i', (string)$clean, $m)) {
        $ext = strtolower($m[1]);
        if (isset($map[$ext])) return $map[$ext];
    }
    return '';
}

/* ---------- fetch ---------- */

$ua      = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
$current = $raw;
$body    = null;
$mime    = '';
$hop     = 0;

while (true) {
    $parts = validateUrl($current);
    $referer = $parts['scheme'] . '://' . $parts['host'] . '/';

    if (function_exists('curl_init')) {
        $ch = curl_init($current);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HEADER         => true,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_CONNECTTIMEOUT => 8,
            CURLOPT_TIMEOUT        => $TIMEOUT,
            CURLOPT_USERAGENT      => $ua,
            CURLOPT_REFERER        => $referer,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_ENCODING       => '',
            CURLOPT_HTTPHEADER     => ['Accept: image/*,*/*;q=0.8'],
            CURLOPT_BUFFERSIZE     => 65536
        ]);

        $resp = curl_exec($ch);
        if ($resp === false) {
            $err = curl_error($ch);
            curl_close($ch);
            fail(502, 'fetch', 'Сервер не ответил: ' . $err);
        }

        $code       = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $headerSize = (int)curl_getinfo($ch, CURLINFO_HEADER_SIZE);
        $ctype      = (string)curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
        curl_close($ch);

        $head = substr((string)$resp, 0, $headerSize);
        $body = substr((string)$resp, $headerSize);
    } else {
        $ctx = stream_context_create([
            'http' => [
                'method'          => 'GET',
                'timeout'         => $TIMEOUT,
                'follow_location' => 0,
                'max_redirects'   => 1,
                'ignore_errors'   => true,
                'user_agent'      => $ua,
                'header'          => "Referer: $referer\r\nAccept: image/*,*/*;q=0.8\r\n"
            ],
            'ssl' => ['verify_peer' => true, 'verify_peer_name' => true]
        ]);

        $body = @file_get_contents($current, false, $ctx);
        if ($body === false) {
            fail(502, 'fetch', 'Сервер не ответил.');
        }

        $code  = 200;
        $ctype = '';
        $head  = '';
        if (isset($http_response_header) && is_array($http_response_header)) {
            foreach ($http_response_header as $line) {
                $head .= $line . "\r\n";
                if (preg_match('#^HTTP/\S+\s+(\d+)#i', $line, $m)) {
                    $code = (int)$m[1];
                }
                if (preg_match('/^Content-Type:\s*(.+)$/i', $line, $m)) {
                    $ctype = trim($m[1]);
                }
            }
        }
    }

    if ($code >= 300 && $code < 400) {
        if ($hop >= $MAX_REDIRECTS) fail(508, 'redirect', 'Слишком много перенаправлений.');
        if (preg_match('/^Location:\s*(.+)$/mi', (string)$head, $m)) {
            $loc = trim($m[1]);
            if ($loc === '') fail(502, 'redirect', 'Пустой Location.');
            if (preg_match('#^//#', $loc)) {
                $loc = $parts['scheme'] . ':' . $loc;
            } elseif (!preg_match('#^[a-z][a-z0-9+.-]*://#i', $loc)) {
                $base = $parts['scheme'] . '://' . $parts['host'];
                $path = isset($parts['path']) ? preg_replace('#/[^/]*$#', '/', $parts['path']) : '/';
                $loc  = $base . (strpos($loc, '/') === 0 ? $loc : $path . $loc);
            }
            $current = $loc;
            $hop++;
            continue;
        }
        fail(502, 'redirect', 'Перенаправление без адреса.');
    }

    if ($code === 403 || $code === 401) {
        fail(403, 'denied', 'Сервер запретил доступ (' . $code . ').');
    }
    if ($code === 404) {
        fail(404, 'notfound', 'Картинка не найдена (404).');
    }
    if ($code >= 400) {
        fail(502, 'http', 'Сервер вернул ' . $code . '.');
    }

    $mime = strtolower(trim(explode(';', (string)$ctype)[0]));
    break;
}

if ($body === null || $body === '') {
    fail(502, 'empty', 'Пустой ответ.');
}
if (strlen($body) > $MAX_BYTES) {
    fail(413, 'toobig', 'Картинка больше 8 МБ.');
}

if ($mime === '' || $mime === 'application/octet-stream' || $mime === 'binary/octet-stream') {
    $guess = mimeFromPath((string)parse_url($current, PHP_URL_PATH), $EXT_MIME);
    if ($guess !== '') $mime = $guess;
}

if ($mime === '' && function_exists('finfo_open')) {
    $fi = finfo_open(FILEINFO_MIME_TYPE);
    if ($fi) {
        $det = finfo_buffer($fi, $body);
        finfo_close($fi);
        if (is_string($det)) $mime = strtolower($det);
    }
}

if ($mime === '' || !in_array($mime, $ALLOWED_MIME, true)) {
    if (preg_match('/^\s*<svg[\s>]/i', $body)) {
        $mime = 'image/svg+xml';
    } elseif (@getimagesizefromstring($body) !== false) {
        $info = @getimagesizefromstring($body);
        $mime = isset($info['mime']) ? strtolower($info['mime']) : '';
    }
}

if (!in_array($mime, $ALLOWED_MIME, true)) {
    fail(415, 'notimage', 'Это не картинка (' . ($mime ?: 'неизвестно') . ').');
}

header('Content-Type: ' . $mime);
header('X-PS-Mime: ' . $mime);
header('X-PS-Bytes: ' . strlen($body));
header('Content-Length: ' . strlen($body));
echo $body;