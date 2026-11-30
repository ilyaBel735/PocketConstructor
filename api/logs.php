<?php
declare(strict_types=1);
/* ============================================================
   Pocket Slop — журнал ответов модели.
   Открой /api/logs.php — видно всё, за что заплатил.
   ============================================================ */
require __DIR__ . '/pslib.php';
$cfg = ps_config();

if (isset($_GET['delete'])) {
    ps_log_delete((string)$_GET['delete']);
    header('Location: logs.php');
    exit;
}
if (isset($_GET['download'])) {
    $e = ps_log_read((string)$_GET['download']);
    if (!$e) { http_response_code(404); exit('нет записи'); }
    header('Content-Type: text/plain; charset=utf-8');
    header('Content-Disposition: attachment; filename="ps-response_' . $e['id'] . '.txt"');
    echo (string)($e['content'] ?? '');
    exit;
}
if (isset($_GET['json'])) {
    header('Content-Type: application/json; charset=utf-8');
    $e = ps_log_read((string)$_GET['json']);
    echo json_encode($e ?: ['error' => 'нет записи'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

$list = ps_log_list();
$open = isset($_GET['open']) ? ps_log_read((string)$_GET['open']) : null;
$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
$totalTokens = 0;
foreach ($list as $it) { $totalTokens += (int)($it['usage']['total_tokens'] ?? 0); }
?>
<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pocket Slop · Журнал ответов</title>
<style>
:root{--bg:#07090d;--line:#242b3a;--line2:#2f3849;--tx:#e6ebf7;--tx2:#b7c0d2;--tx3:#8e96a5;--tx4:#697184;
--blue:#7aa2f7;--gold:#b58b3d;--gold-l:#ffe7b8;--green:#4d7c5f;--green-l:#8fd0a8;--red:#cf6a5e;--red-l:#ffb3aa;
--mono:'JetBrains Mono',Consolas,'Courier New',monospace;--sans:'Segoe UI',Tahoma,Verdana,sans-serif}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--tx);font:14px/1.6 var(--sans);min-height:100vh}
body::before{content:'';position:fixed;inset:0;z-index:0;pointer-events:none;
background:radial-gradient(720px 440px at 10% -6%,rgba(122,162,247,.18),transparent 62%),
radial-gradient(640px 400px at 94% 2%,rgba(181,139,61,.14),transparent 60%),linear-gradient(178deg,#07090d,#0a0d13 50%,#080a10)}
::-webkit-scrollbar{width:11px;height:11px}
::-webkit-scrollbar-track{background:#0a0c11}
::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#3a4c6b,#26314a);border-radius:8px;border:3px solid #0a0c11}
.wrap{position:relative;z-index:1;max-width:1000px;margin:0 auto;padding:26px 18px 60px}
h1{margin:0 0 5px;font-size:26px;font-weight:700}
.sub{margin:0 0 18px;color:var(--tx3);font-size:13px}
.card{border:1px solid var(--line);border-radius:16px;overflow:hidden;margin-bottom:13px;
background:linear-gradient(180deg,rgba(23,27,37,.92),rgba(15,18,25,.88));box-shadow:0 16px 40px rgba(0,0,0,.3)}
.hd{display:flex;align-items:center;gap:9px;padding:11px 15px;border-bottom:1px solid var(--line);background:rgba(122,162,247,.06)}
.hd b{font:700 11px/1 var(--sans);letter-spacing:1.1px;text-transform:uppercase;color:var(--gold-l)}
.hd .n{margin-left:auto;font:11px/1 var(--mono);color:var(--blue)}
.row{display:flex;align-items:center;gap:10px;padding:11px 15px;border-bottom:1px solid rgba(36,43,58,.55);flex-wrap:wrap}
.row:last-child{border-bottom:0}
.row .tm{font:11.5px/1 var(--mono);color:var(--tx4);flex:0 0 auto}
.row .pr{flex:1;min-width:160px;font-size:12.5px;color:var(--tx2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.badge{padding:2px 8px;border-radius:999px;font:700 10px/1.6 var(--sans);letter-spacing:.4px;flex:0 0 auto}
.badge.ok{background:rgba(77,124,95,.22);color:var(--green-l);border:1px solid rgba(77,124,95,.5)}
.badge.bad{background:rgba(207,106,94,.2);color:var(--red-l);border:1px solid rgba(207,106,94,.5)}
.badge.warn{background:rgba(181,139,61,.2);color:var(--gold-l);border:1px solid rgba(181,139,61,.5)}
.meta{font:11px/1 var(--mono);color:var(--tx4);flex:0 0 auto}
.btn{display:inline-flex;align-items:center;gap:6px;min-height:30px;padding:6px 11px;border-radius:8px;
border:1px solid var(--line2);background:rgba(29,36,51,.9);color:var(--tx);font:600 11.5px/1 var(--sans);
cursor:pointer;text-decoration:none;transition:.14s;white-space:nowrap}
.btn:hover{background:rgba(45,56,80,.98);transform:translateY(-1px)}
.btn.gold{background:rgba(181,139,61,.18);border-color:rgba(181,139,61,.6);color:var(--gold-l)}
.btn.dgr{border-color:#7a3f48;background:rgba(93,47,53,.7);color:var(--red-l)}
pre.raw{margin:0;padding:14px 15px;background:#0a0d13;color:#c8d2ea;font:11.5px/1.6 var(--mono);
white-space:pre-wrap;word-break:break-word;max-height:60vh;overflow:auto;border-top:1px solid var(--line)}
.acts{display:flex;gap:8px;flex-wrap:wrap;padding:12px 15px;border-top:1px solid var(--line)}
.empty{padding:34px 18px;text-align:center;color:var(--tx4);font-size:13px}
.top{display:flex;gap:9px;flex-wrap:wrap;margin-bottom:16px}
.note{color:var(--tx4);font-size:12px;margin-top:16px;line-height:1.6}
.note code{font-family:var(--mono);background:rgba(255,255,255,.07);padding:1px 6px;border-radius:5px;color:#cfd8ff}
</style>
</head>
<body>
<div class="wrap">
  <h1>Журнал ответов</h1>
  <p class="sub">Всё, что вернула модель, лежит здесь — даже если JSON не разобрался. Токенов записано: <?= (int)$totalTokens ?></p>

  <div class="top">
    <a class="btn gold" href="../generate.html">К генератору</a>
    <a class="btn" href="logs.php">Обновить</a>
    <a class="btn" href="check.php">Проверка ключа</a>
  </div>

  <?php if ($open): ?>
  <div class="card">
    <div class="hd">
      <b><?= $h($open['id']) ?></b>
      <span class="n"><?= mb_strlen((string)($open['content'] ?? '')) ?> симв.</span>
    </div>
    <div class="row">
      <span class="badge <?= !empty($open['ok']) ? 'ok' : 'bad' ?>"><?= !empty($open['ok']) ? 'OK' : 'ОШИБКА' ?></span>
      <span class="meta"><?= $h($open['createdAt'] ?? '') ?></span>
      <span class="meta"><?= $h($open['model'] ?? '') ?></span>
      <?php if (!empty($open['finishReason'])): ?>
        <span class="badge <?= $open['finishReason'] === 'length' ? 'warn' : 'ok' ?>">finish: <?= $h($open['finishReason']) ?></span>
      <?php endif; ?>
      <?php if (!empty($open['usage']['total_tokens'])): ?>
        <span class="meta"><?= (int)$open['usage']['total_tokens'] ?> токенов</span>
      <?php endif; ?>
    </div>
    <?php if (!empty($open['prompt'])): ?>
      <div class="row"><span class="pr" style="white-space:normal"><b>Запрос:</b> <?= $h($open['prompt']) ?></span></div>
    <?php endif; ?>
    <?php if (!empty($open['error'])): ?>
      <div class="row"><span class="pr" style="white-space:normal;color:var(--red-l)"><?= $h($open['error']) ?></span></div>
    <?php endif; ?>
    <pre class="raw"><?= $h($open['content'] ?? '(пусто)') ?></pre>
    <div class="acts">
      <button class="btn gold" type="button" onclick="navigator.clipboard.writeText(document.querySelector('pre.raw').textContent).then(()=>alert('Скопировано'))">Скопировать</button>
      <a class="btn" href="logs.php?download=<?= $h($open['id']) ?>">Скачать .txt</a>
      <a class="btn" href="generate.php?salvage=<?= $h($open['id']) ?>" target="_blank">Дочинить JSON</a>
      <a class="btn" href="logs.php">Закрыть</a>
      <a class="btn dgr" href="logs.php?delete=<?= $h($open['id']) ?>" onclick="return confirm('Удалить запись?')">Удалить</a>
    </div>
  </div>
  <?php endif; ?>

  <div class="card">
    <div class="hd"><b>Записи</b><span class="n"><?= count($list) ?></span></div>
    <?php if (!$list): ?>
      <div class="empty">Журнал пуст. После первой генерации здесь появится сырой ответ модели.</div>
    <?php else: foreach ($list as $it): ?>
      <div class="row">
        <span class="badge <?= $it['ok'] ? 'ok' : 'bad' ?>"><?= $it['ok'] ? 'OK' : 'FAIL' ?></span>
        <span class="tm"><?= $h(substr((string)$it['createdAt'], 0, 19)) ?></span>
        <span class="pr"><?= $h($it['prompt'] ?: '—') ?></span>
        <?php if ($it['finishReason'] === 'length'): ?><span class="badge warn">обрезан</span><?php endif; ?>
        <?php if ($it['repaired']): ?><span class="badge warn">починен</span><?php endif; ?>
        <span class="meta"><?= (int)$it['chars'] ?> симв.</span>
        <?php if (!empty($it['usage']['total_tokens'])): ?><span class="meta"><?= (int)$it['usage']['total_tokens'] ?> tok</span><?php endif; ?>
        <a class="btn" href="logs.php?open=<?= $h($it['id']) ?>">Открыть</a>
        <a class="btn" href="logs.php?download=<?= $h($it['id']) ?>">.txt</a>
        <a class="btn dgr" href="logs.php?delete=<?= $h($it['id']) ?>" onclick="return confirm('Удалить?')">×</a>
      </div>
    <?php endforeach; endif; ?>
  </div>

  <p class="note">Файлы лежат в <code>api/logs/</code> и закрыты от прямого доступа через <code>.htaccess</code>. Каталог виден только этой странице. Если запись помечена «обрезан» — подними <code>max_tokens</code> в <code>api/config.php</code>.</p>
</div>
</body>
</html>