<?php
declare(strict_types=1);

/* ============================================================
   Pocket Slop — диагностика ключа и связи с роутером.
   Открой в браузере: /api/check.php
   Ключ показывается только маской. После починки файл можно удалить.
   ============================================================ */

require __DIR__ . '/pslib.php';
$cfg = ps_config();
$key = ps_key($cfg);

$rows = [];
$verdict = '';
$verdictKind = 'ok';

function row(string $name, string $state, string $detail): array
{
    return ['name' => $name, 'state' => $state, 'detail' => $detail];
}

/* 1. окружение */
$rows[] = row('PHP', 'ok', PHP_VERSION);
$rows[] = row('cURL', function_exists('curl_init') ? 'ok' : 'bad',
    function_exists('curl_init') ? 'включён' : 'НЕТ — включи extension=curl в php.ini');

$p = ps_prompt($cfg);
$rows[] = row('prompt.txt', $p !== null ? 'ok' : 'bad',
    $p !== null ? (mb_strlen($p) . ' символов') : 'не найден в api/ и в корне');

/* 2. ключ */
$problem = ps_key_problem($key);
$rows[] = row('Ключ', $problem === null ? 'ok' : 'bad', ps_key_mask($key));
if ($problem !== null) {
    $verdict = $problem;
    $verdictKind = 'bad';
}

/* 3. связь и авторизация */
$authOk = false;
$workingPrefix = null;
$tried = [];

if ($problem === null && function_exists('curl_init')) {
    $modelsUrl = ps_models_url($cfg);
    $rows[] = row('Адрес моделей', 'info', $modelsUrl);

    foreach (ps_prefixes($cfg) as $pref) {
        $r = ps_http($modelsUrl, $key, $pref, null, 25);
        $label = ps_prefix_label($pref);
        $tried[] = $label . ' → HTTP ' . $r['status'];

        if ($r['ok']) {
            $count = is_array($r['json']) && isset($r['json']['data']) && is_array($r['json']['data'])
                ? count($r['json']['data']) : 0;
            $rows[] = row('Авторизация · ' . $label, 'ok',
                'HTTP ' . $r['status'] . ($count ? ' · моделей: ' . $count : '') .
                (!empty($r['redirects']) ? ' · редиректов: ' . $r['redirects'] : ''));
            $authOk = true;
            $workingPrefix = $pref;
            break;
        }

        $rows[] = row('Авторизация · ' . $label, $r['status'] === 0 ? 'bad' : 'warn',
            'HTTP ' . $r['status'] . ' · ' . ($r['error'] ?: 'нет ответа'));

        if ($r['status'] === 0) {
            $rows[] = row('Сеть', 'bad', (string)($r['curlError'] ?? 'неизвестно'));
            break;
        }
    }

    if (!$authOk) {
        $all401 = true;
        foreach ($tried as $t) if (strpos($t, '401') === false && strpos($t, '403') === false) $all401 = false;
        $verdict = $all401
            ? 'Оба формата заголовка дали 401/403. Ключ недействителен для routerai.ru: он обрезан, отозван, просрочен или взят от другого сервиса. Скопируй ключ заново целиком в api/config.php.'
            : 'Сервер ответил не 401 — смотри строки выше. Возможно, адрес API неверный или роутер лежит.';
        $verdictKind = 'bad';
    }
}

/* 4. живой запрос модели */
if ($authOk) {
    if (session_status() !== PHP_SESSION_ACTIVE) @session_start();
    $_SESSION['ps_auth_prefix'] = $workingPrefix;

    $body = [
        'model' => $cfg['model'],
        'messages' => [['role' => 'user', 'content' => 'Ответь одним словом: ok']],
        'max_tokens' => 8,
        'temperature' => 0,
        'stream' => false,
    ];
    $r = ps_http($cfg['api_url'], $key, (string)$workingPrefix,
        json_encode($body, JSON_UNESCAPED_UNICODE), 60);

    if ($r['ok']) {
        $txt = (string)($r['json']['choices'][0]['message']['content'] ?? '');
        $rows[] = row('Модель ' . $cfg['model'], 'ok', 'ответила: ' . mb_substr(trim($txt), 0, 60));
        $verdict = 'Всё работает. Формат заголовка «' . ps_prefix_label((string)$workingPrefix) . '» запомнен. Открывай generate.html и собирай проект.';
        $verdictKind = 'ok';
    } else {
        $rows[] = row('Модель ' . $cfg['model'], 'warn', 'HTTP ' . $r['status'] . ' · ' . $r['error']);
        $verdict = 'Ключ принят, но модель не ответила. Проверь точное имя модели в кабинете RouterAI — сейчас в конфиге «' . $cfg['model'] . '».';
        $verdictKind = 'warn';
    }
}

$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
?>
<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pocket Slop · Проверка ключа</title>
<style>
:root{--bg:#07090d;--surf:#12151d;--line:#242b3a;--line2:#2f3849;
--tx:#e6ebf7;--tx2:#b7c0d2;--tx3:#8e96a5;--tx4:#697184;
--blue:#7aa2f7;--gold:#b58b3d;--gold-l:#ffe7b8;--green:#4d7c5f;--green-l:#8fd0a8;
--red:#cf6a5e;--red-l:#ffb3aa;
--mono:'JetBrains Mono',Consolas,'Courier New',monospace;
--sans:'Segoe UI',Tahoma,Verdana,sans-serif}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--tx);font:14px/1.6 var(--sans);min-height:100vh}
body::before{content:'';position:fixed;inset:0;z-index:0;pointer-events:none;
background:radial-gradient(700px 420px at 12% -6%,rgba(122,162,247,.18),transparent 62%),
radial-gradient(620px 400px at 92% 4%,rgba(181,139,61,.14),transparent 60%),
linear-gradient(178deg,#07090d,#0a0d13 50%,#080a10)}
.wrap{position:relative;z-index:1;max-width:760px;margin:0 auto;padding:28px 18px 60px}
h1{margin:0 0 6px;font-size:26px;font-weight:700;letter-spacing:-.3px}
.sub{margin:0 0 20px;color:var(--tx3);font-size:13px}
.card{border:1px solid var(--line);border-radius:16px;overflow:hidden;margin-bottom:14px;
background:linear-gradient(180deg,rgba(23,27,37,.92),rgba(15,18,25,.88));
box-shadow:0 18px 44px rgba(0,0,0,.32);animation:rise .45s ease both}
@keyframes rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
.verdict{padding:16px 18px;border-left:4px solid var(--green)}
.verdict.bad{border-left-color:var(--red)}
.verdict.warn{border-left-color:var(--gold)}
.verdict b{display:block;font-size:11px;letter-spacing:1px;text-transform:uppercase;color:var(--tx3);margin-bottom:6px}
.verdict p{margin:0;font-size:14px;line-height:1.6;color:var(--green-l)}
.verdict.bad p{color:var(--red-l)}
.verdict.warn p{color:var(--gold-l)}
.hd{padding:11px 16px;border-bottom:1px solid var(--line);background:rgba(122,162,247,.06);
font:700 11px/1 var(--sans);letter-spacing:1.1px;text-transform:uppercase;color:var(--gold-l)}
.rows{padding:6px 0}
.r{display:flex;gap:12px;align-items:flex-start;padding:10px 16px;border-bottom:1px solid rgba(36,43,58,.6)}
.r:last-child{border-bottom:0}
.r .nm{flex:0 0 190px;font-weight:600;font-size:13px;color:var(--tx2)}
.r .dt{flex:1;min-width:0;font:12.5px/1.5 var(--mono);color:var(--tx);word-break:break-word}
.badge{flex:0 0 auto;padding:2px 8px;border-radius:999px;font:700 10px/1.6 var(--sans);letter-spacing:.5px}
.badge.ok{background:rgba(77,124,95,.22);color:var(--green-l);border:1px solid rgba(77,124,95,.5)}
.badge.bad{background:rgba(207,106,94,.2);color:var(--red-l);border:1px solid rgba(207,106,94,.5)}
.badge.warn{background:rgba(181,139,61,.2);color:var(--gold-l);border:1px solid rgba(181,139,61,.5)}
.badge.info{background:rgba(122,162,247,.16);color:#cfd8ff;border:1px solid rgba(122,162,247,.4)}
.fix{padding:16px 18px}
.fix ol{margin:0;padding-left:20px;color:var(--tx2);font-size:13px;line-height:1.7}
.fix code{font-family:var(--mono);background:rgba(255,255,255,.07);padding:1px 6px;border-radius:5px;color:#cfd8ff;font-size:12px}
.acts{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}
.btn{display:inline-flex;align-items:center;gap:7px;min-height:42px;padding:11px 16px;border-radius:11px;
border:1px solid var(--line2);background:rgba(29,36,51,.9);color:var(--tx);font:700 13px/1 var(--sans);
cursor:pointer;text-decoration:none;transition:.15s}
.btn:hover{background:rgba(45,56,80,.98);transform:translateY(-1px)}
.btn.gold{background:linear-gradient(135deg,#8b6a2e,var(--gold));border-color:#d0a24d;color:#fff8e8}
.note{margin-top:18px;color:var(--tx4);font-size:12px;line-height:1.6}
@media(max-width:600px){.r{flex-direction:column;gap:5px}.r .nm{flex:none}}
</style>
</head>
<body>
<div class="wrap">
  <h1>Проверка ключа</h1>
  <p class="sub">RouterAI · <?= $h($cfg['model']) ?> · ключ показан только маской</p>

  <div class="card">
    <div class="verdict <?= $h($verdictKind) ?>">
      <b>Итог</b>
      <p><?= $h($verdict ?: 'Проверка не завершена — смотри строки ниже.') ?></p>
    </div>
  </div>

  <div class="card">
    <div class="hd">Что проверено</div>
    <div class="rows">
      <?php foreach ($rows as $r): ?>
      <div class="r">
        <span class="nm"><?= $h($r['name']) ?></span>
        <span class="badge <?= $h($r['state']) ?>"><?= $h(strtoupper($r['state'])) ?></span>
        <span class="dt"><?= $h($r['detail']) ?></span>
      </div>
      <?php endforeach; ?>
    </div>
  </div>

  <div class="card">
    <div class="hd">Если 401</div>
    <div class="fix">
      <ol>
        <li>Открой кабинет RouterAI и скопируй ключ <b>целиком</b>. Значение с суффиксом <code>_KEY</code> — заглушка из примера.</li>
        <li>Вставь его в <code>api/config.php</code> → <code>'api_key'</code>. Без кавычек внутри, без пробелов и переносов.</li>
        <li>Убедись, что ключ именно от <code>routerai.ru</code>, а не от DeepSeek напрямую — у них разные ключи.</li>
        <li>Проверь баланс и срок действия ключа в кабинете: пустой счёт тоже даёт 401/403.</li>
        <li>Оставь <code>'auth_prefix' =&gt; 'auto'</code> — сервер сам выберет <code>Bearer</code> или голый ключ.</li>
        <li>Обнови эту страницу. Если строка «Авторизация» стала OK — всё починилось.</li>
      </ol>
      <div class="acts">
        <a class="btn gold" href="check.php">Проверить снова</a>
        <a class="btn" href="../generate.html">К генератору</a>
        <a class="btn" href="generate.php?probe=1">JSON-статус</a>
      </div>
      <p class="note">Файл <code>api/check.php</code> нужен только для настройки. После починки его можно удалить — генератор работает без него.</p>
    </div>
  </div>
</div>
</body>
</html>