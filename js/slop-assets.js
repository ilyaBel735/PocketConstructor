/* ============================================================
   Pocket Slop — slop-assets.js
   Ресурсы: data / URL / res://.
   Вшивание: напрямую → свой PHP → weserv → allorigins → corsproxy.
   Строгая проверка магических байтов: HTML никогда не станет картинкой.
   Байты архива живут постоянно → восстановление повторяемое.
   ============================================================ */

(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;

  if (!U || !M || !ed) return;
  if (M.__psAssetsPatchedV5) return;
  M.__psAssetsPatchedV5 = true;

  var A = PS.assets = {};

  var EMBED_KEY = 'pocket-slop:embed-external';
  var PROV_KEY = 'pocket-slop:proxy-providers:v1';
  var TEST_IMG = 'https://www.google.com/favicon.ico';

  var panelSig = null;
  var busy = false;
  var busyText = '';
  var fileInput = null;
  var fileTarget = null;

  var archiveFiles = null;
  var archiveStems = {};
  var dataCache = {};

  /* ============================================================
     Базовые хелперы
     ============================================================ */

  function hasOwn(o, k) { return o && Object.prototype.hasOwnProperty.call(o, k); }
  function isData(s) { return typeof s === 'string' && s.indexOf('data:') === 0; }
  function isRef(s) { return typeof s === 'string' && s.indexOf('res://') === 0; }
  function refBody(s) { return isRef(s) ? s.substring(6) : ''; }

  function kindOf(s) {
    if (typeof s !== 'string' || !s) return 'empty';
    if (isData(s)) return 'data';
    if (isRef(s)) return 'ref';
    return 'url';
  }

  function stemOf(path) {
    return String(path || '')
      .replace(/^resources\//i, '')
      .replace(/\.[a-z0-9]+$/i, '')
      .toLowerCase();
  }

  function absolutize(u) {
    u = String(u || '');
    if (!u || isData(u) || isRef(u)) return u;
    if (/^\/\//.test(u)) return (location.protocol || 'https:') + u;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u) && /^[\w-]+(\.[\w-]+)+([\/?#]|$)/.test(u)) return 'https://' + u;
    try {
      var a = document.createElement('a');
      a.href = u;
      return a.href || u;
    } catch (e) { return u; }
  }

  var EXT_MIME = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
    webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp', ico: 'image/x-icon',
    avif: 'image/avif', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav',
    json: 'application/json', txt: 'text/plain'
  };

  function mimeOfPath(path) {
    var clean = String(path || '').split('#')[0].split('?')[0];
    var m = /\.([a-z0-9]+)$/i.exec(clean);
    if (!m) return 'application/octet-stream';
    return EXT_MIME[m[1].toLowerCase()] || 'application/octet-stream';
  }

  function makeDataUrl(mime, bytes) {
    if (!PS.zip || !bytes || !bytes.length) return '';
    return 'data:' + mime + ';base64,' + PS.zip.toBase64(bytes);
  }

  A.isData = isData;
  A.isRef = isRef;
  A.kindOf = kindOf;
  A.isExternal = function (s) { return kindOf(s) === 'url'; };
  A.absolutize = absolutize;
  A.mimeOfPath = mimeOfPath;
  A.makeDataUrl = makeDataUrl;

  /* ============================================================
     Магические байты — гарантия, что это картинка
     ============================================================ */

  function startsWith(b, arr, off) {
    off = off || 0;
    if (b.length < off + arr.length) return false;
    for (var i = 0; i < arr.length; i++) if (b[off + i] !== arr[i]) return false;
    return true;
  }

  function ascii(b, off, len) {
    var s = '';
    for (var i = off; i < Math.min(b.length, off + len); i++) s += String.fromCharCode(b[i]);
    return s;
  }

  function sniffImage(b) {
    if (!b || b.length < 12) return '';

    if (startsWith(b, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return 'image/png';
    if (startsWith(b, [0xFF, 0xD8, 0xFF])) return 'image/jpeg';
    if (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a') return 'image/gif';
    if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'image/webp';
    if (ascii(b, 0, 2) === 'BM') return 'image/bmp';
    if (startsWith(b, [0x00, 0x00, 0x01, 0x00])) return 'image/x-icon';
    if (startsWith(b, [0x00, 0x00, 0x02, 0x00])) return 'image/x-icon';

    if (ascii(b, 4, 4) === 'ftyp') {
      var brand = ascii(b, 8, 4);
      if (brand === 'avif' || brand === 'avis') return 'image/avif';
      if (brand === 'heic' || brand === 'heix' || brand === 'mif1') return 'image/heic';
    }

    var head = ascii(b, 0, 512).replace(/^\uFEFF/, '').replace(/^\s+/, '');
    if (/^<svg[\s>]/i.test(head)) return 'image/svg+xml';
    if (/^<\?xml/i.test(head) && /<svg/i.test(head)) return 'image/svg+xml';

    return '';
  }

  function looksLikeHtml(b) {
    var head = ascii(b, 0, 400).replace(/^\uFEFF/, '').replace(/^\s+/, '').toLowerCase();
    return head.indexOf('<!doctype html') === 0 ||
      head.indexOf('<html') === 0 ||
      head.indexOf('<head') === 0 ||
      head.indexOf('<body') === 0 ||
      head.indexOf('<?php') === 0;
  }

  function textPreview(b, n) {
    var s = ascii(b, 0, n || 160);
    return s.replace(/[^\x20-\x7E\u0400-\u04FF]/g, '·');
  }

  /* ============================================================
     Провайдеры прокси
     ============================================================ */

  var DEFAULT_PROVIDERS = [
    { id: 'own', title: 'Свой PHP', kind: 'php', url: 'api/fetch_image.php', enabled: true, thirdParty: false },
    { id: 'weserv', title: 'weserv.nl', kind: 'weserv', url: 'https://images.weserv.nl/?url=', enabled: true, thirdParty: true },
    { id: 'allorigins', title: 'allorigins', kind: 'raw', url: 'https://api.allorigins.win/raw?url=', enabled: true, thirdParty: true },
    { id: 'corsproxy', title: 'corsproxy.io', kind: 'raw', url: 'https://corsproxy.io/?url=', enabled: false, thirdParty: true }
  ];

  var providers = [];

  function loadProviders() {
    providers = [];
    var saved = null;
    try { saved = JSON.parse(window.localStorage.getItem(PROV_KEY) || 'null'); } catch (e) {}

    for (var i = 0; i < DEFAULT_PROVIDERS.length; i++) {
      var d = DEFAULT_PROVIDERS[i];
      var p = {
        id: d.id, title: d.title, kind: d.kind, url: d.url,
        enabled: d.enabled, thirdParty: d.thirdParty,
        state: 'unknown', detail: '', triedUrl: ''
      };
      if (saved && saved.length) {
        for (var j = 0; j < saved.length; j++) {
          if (saved[j] && saved[j].id === d.id) {
            if (typeof saved[j].enabled === 'boolean') p.enabled = saved[j].enabled;
            if (saved[j].url && d.kind === 'php') p.url = String(saved[j].url);
            break;
          }
        }
      }
      providers.push(p);
    }
  }

  function saveProviders() {
    var out = [];
    for (var i = 0; i < providers.length; i++) {
      out.push({ id: providers[i].id, enabled: providers[i].enabled, url: providers[i].url });
    }
    try { window.localStorage.setItem(PROV_KEY, JSON.stringify(out)); } catch (e) {}
  }

  function providerById(id) {
    for (var i = 0; i < providers.length; i++) if (providers[i].id === id) return providers[i];
    return null;
  }

  function enabledProviders() {
    var out = [];
    for (var i = 0; i < providers.length; i++) if (providers[i].enabled) out.push(providers[i]);
    return out;
  }

  function buildProxyUrl(p, imageUrl) {
    var abs = absolutize(imageUrl);
    if (p.kind === 'weserv') {
      var bare = abs.replace(/^https?:\/\//i, '');
      return p.url + encodeURIComponent(bare);
    }
    if (p.kind === 'php') {
      return p.url + (p.url.indexOf('?') >= 0 ? '&' : '?') + 'url=' + encodeURIComponent(abs);
    }
    return p.url + encodeURIComponent(abs);
  }

  A.getProviders = function () {
    var out = [];
    for (var i = 0; i < providers.length; i++) {
      var p = providers[i];
      out.push({
        id: p.id, title: p.title, kind: p.kind, url: p.url,
        enabled: p.enabled, thirdParty: p.thirdParty,
        state: p.state, detail: p.detail, triedUrl: p.triedUrl
      });
    }
    return out;
  };

  A.setProviderEnabled = function (id, on) {
    var p = providerById(id);
    if (!p) return;
    p.enabled = !!on;
    p.state = 'unknown';
    p.detail = '';
    saveProviders();
    A.renderPanel(true);
    renderProxyModal();
  };

  A.setProviderUrl = function (id, url) {
    var p = providerById(id);
    if (!p) return;
    p.url = String(url || '').replace(/^\s+|\s+$/g, '') || p.url;
    p.state = 'unknown';
    p.detail = '';
    saveProviders();
    A.renderPanel(true);
    renderProxyModal();
  };

  A.proxyState = function () {
    var list = enabledProviders();
    if (!list.length) return 'off';
    var ready = 0, unknown = 0;
    for (var i = 0; i < list.length; i++) {
      if (list[i].state === 'ready') ready++;
      if (list[i].state === 'unknown') unknown++;
    }
    if (ready) return 'ready';
    if (unknown) return 'unknown';
    return 'missing';
  };

  A.proxyUrl = function () {
    for (var i = 0; i < providers.length; i++) {
      if (providers[i].enabled && providers[i].kind === 'php') return providers[i].url;
    }
    return '';
  };

  A.setProxyUrl = function (url) { A.setProviderUrl('own', url); };

  /* ============================================================
     HTTP
     ============================================================ */

  function httpGet(url, timeout, cb) {
    var done = false;
    function finish(res) {
      if (done) return;
      done = true;
      cb(res);
    }

    var xhr;
    try {
      xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
    } catch (e) {
      return finish({ ok: false, err: 'exception', status: 0 });
    }

    var binary = false;
    try { xhr.responseType = 'arraybuffer'; binary = true; } catch (e2) { binary = false; }
    if (!binary && xhr.overrideMimeType) {
      try { xhr.overrideMimeType('text/plain; charset=x-user-defined'); } catch (e3) {}
    }
    try { xhr.timeout = timeout; } catch (e4) {}

    function collect() {
      var status = xhr.status || 0;
      var mime = '';
      var custom = '';
      try {
        mime = String(xhr.getResponseHeader('Content-Type') || '').split(';')[0].toLowerCase();
        custom = String(xhr.getResponseHeader('X-PS-Mime') || '').split(';')[0].toLowerCase();
      } catch (e5) {}

      var bytes = null;
      try {
        if (binary && xhr.response) bytes = new Uint8Array(xhr.response);
        else if (xhr.responseText) {
          var s = xhr.responseText;
          bytes = new Uint8Array(s.length);
          for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i) & 0xFF;
        }
      } catch (e6) { bytes = null; }

      return {
        ok: status >= 200 && status < 300,
        status: status,
        err: (status >= 200 && status < 300) ? '' : 'http' + status,
        bytes: bytes,
        mime: custom || mime
      };
    }

    xhr.onload = function () { finish(collect()); };
    xhr.onerror = function () { finish({ ok: false, err: 'network', status: 0 }); };
    xhr.ontimeout = function () { finish({ ok: false, err: 'timeout', status: 0 }); };
    xhr.onabort = function () { finish({ ok: false, err: 'abort', status: 0 }); };

    try { xhr.send(null); } catch (e7) { finish({ ok: false, err: 'exception', status: 0 }); }
  }

  function canvasLoad(url, useCors, cb) {
    var done = false;
    function finish(err, dataUrl) {
      if (done) return;
      done = true;
      cb(err, dataUrl);
    }
    try {
      var img = new Image();
      if (useCors) img.crossOrigin = 'anonymous';
      img.onload = function () {
        try {
          var c = document.createElement('canvas');
          c.width = img.naturalWidth || img.width;
          c.height = img.naturalHeight || img.height;
          if (!c.width || !c.height) return finish('empty');
          c.getContext('2d').drawImage(img, 0, 0);
          finish(null, c.toDataURL('image/png'));
        } catch (e) { finish('tainted'); }
      };
      img.onerror = function () { finish('load'); };
      img.src = url;
      setTimeout(function () { finish('timeout'); }, 12000);
    } catch (e2) { finish('exception'); }
  }

  /* ============================================================
     Проверка провайдеров
     ============================================================ */

  function probeProvider(p, imageUrl, cb) {
    var target = imageUrl || TEST_IMG;

    if (p.kind === 'php') {
      var probeUrl = p.url + (p.url.indexOf('?') >= 0 ? '&' : '?') + 'probe=1';
      p.triedUrl = probeUrl;
      httpGet(probeUrl, 8000, function (res) {
        if (!res.ok) {
          p.state = 'missing';
          p.detail = res.status ? ('HTTP ' + res.status + ' — файла нет по этому пути') : 'сеть недоступна';
          A.renderPanel(true);
          renderProxyModal();
          if (cb) cb(false, p.detail);
          return;
        }
        var ok = false;
        try {
          var j = JSON.parse(PS.zip.decode(res.bytes));
          ok = !!(j && j.ok && j.service === 'pocket-slop-image-proxy');
        } catch (e) {}
        if (!ok) {
          p.state = 'missing';
          p.detail = looksLikeHtml(res.bytes)
            ? 'сервер вернул HTML — PHP не выполняется'
            : 'ответ не похож на прокси Pocket Slop';
          A.renderPanel(true);
          renderProxyModal();
          if (cb) cb(false, p.detail);
          return;
        }
        p.state = 'ready';
        p.detail = 'прокси отвечает';
        A.renderPanel(true);
        renderProxyModal();
        if (cb) cb(true, p.detail);
      });
      return;
    }

    var full = buildProxyUrl(p, target);
    p.triedUrl = full;

    httpGet(full, 15000, function (res) {
      if (!res.ok) {
        p.state = 'error';
        p.detail = res.status ? ('HTTP ' + res.status) : 'сеть недоступна';
        A.renderPanel(true);
        renderProxyModal();
        if (cb) cb(false, p.detail);
        return;
      }
      var sniff = sniffImage(res.bytes);
      if (!sniff) {
        p.state = 'error';
        p.detail = looksLikeHtml(res.bytes) ? 'вернул HTML, не картинку' : 'ответ не является картинкой';
        A.renderPanel(true);
        renderProxyModal();
        if (cb) cb(false, p.detail);
        return;
      }
      p.state = 'ready';
      p.detail = 'работает · ' + sniff;
      A.renderPanel(true);
      renderProxyModal();
      if (cb) cb(true, p.detail);
    });
  }

  A.checkProxy = function (cb) {
    var list = enabledProviders();
    if (!list.length) { if (cb) cb(); return; }
    var i = 0;
    function next() {
      if (i >= list.length) { if (cb) cb(); return; }
      var p = list[i++];
      p.state = 'unknown';
      probeProvider(p, null, function () { next(); });
    }
    next();
  };

  A.checkProvider = function (id, cb) {
    var p = providerById(id);
    if (!p) { if (cb) cb(false, 'нет провайдера'); return; }
    p.state = 'unknown';
    probeProvider(p, null, cb);
  };

  /* ============================================================
     Вшивание через провайдера
     ============================================================ */

  function fetchViaProvider(p, imageUrl, cb) {
    var full = buildProxyUrl(p, imageUrl);
    p.triedUrl = full;

    httpGet(full, 22000, function (res) {
      if (!res.ok) {
        if (p.kind === 'php' && res.status === 404) {
          p.state = 'missing';
          p.detail = 'HTTP 404 — файла нет';
        } else if (res.status) {
          p.detail = 'HTTP ' + res.status;
        }
        return cb({ code: 'http' + (res.status || 0), url: full, status: res.status });
      }

      if (!res.bytes || !res.bytes.length) return cb({ code: 'empty', url: full, status: res.status });

      if (res.mime && res.mime.indexOf('application/json') >= 0) {
        var reason = 'error', hint = '';
        try {
          var j = JSON.parse(PS.zip.decode(res.bytes));
          reason = j.reason || 'error';
          hint = j.hint || '';
        } catch (e) {}
        return cb({ code: 'json:' + reason, hint: hint, url: full, status: res.status });
      }

      var sniff = sniffImage(res.bytes);
      if (!sniff) {
        return cb({
          code: looksLikeHtml(res.bytes) ? 'html' : 'notimage',
          url: full,
          status: res.status,
          preview: textPreview(res.bytes, 120)
        });
      }

      p.state = 'ready';
      p.detail = 'работает · ' + sniff;
      cb(null, makeDataUrl(sniff, res.bytes), { url: full, mime: sniff, size: res.bytes.length });
    });
  }

  A.embedViaProvider = function (providerId, resourceId, cb) {
    var p = providerById(providerId);
    var r = A.getResource(resourceId);
    if (!p || !r || !r.dataUrl) { if (cb) cb('нет ресурса или провайдера'); return; }

    fetchViaProvider(p, r.dataUrl, function (err, dataUrl, info) {
      if (err) {
        r.error = 'Прокси ' + p.title + ': ' + err.code;
        r.errorHint = err.hint || proxyHint(err.code);
        r.errorCode = mapProxyCode(err.code);
        A.renderPanel(true);
        if (cb) cb(err.code, null, info);
        return;
      }
      applyEmbedded(r, dataUrl, p.title);
      A.forceRefresh();
      if (cb) cb(null, dataUrl, info);
    });
  };

  A.embedViaProxyOnly = function (resourceId, cb) {
    var list = enabledProviders();
    if (!list.length) { if (cb) cb('Прокси не включён'); return; }
    var i = 0;
    function next() {
      if (i >= list.length) { if (cb) cb('Все прокси отказали'); return; }
      var p = list[i++];
      A.embedViaProvider(p.id, resourceId, function (err, d, info) {
        if (!err) { if (cb) cb(null, d, info); return; }
        next();
      });
    }
    next();
  };

  function proxyHint(code) {
    if (/^http404/.test(code)) return 'По этому адресу нет файла. Проверь путь или включи другой прокси.';
    if (/^http403|^http401/.test(code)) return 'Прокси запрещает доступ.';
    if (/^http5/.test(code)) return 'Прокси сломался на своей стороне. Попробуй другой.';
    if (/^http0/.test(code)) return 'Прокси не ответил: сеть, CORS или блокировка.';
    if (/html/.test(code)) return 'Вместо картинки пришёл HTML. Скорее всего PHP не выполняется на хостинге.';
    if (/notimage/.test(code)) return 'Ответ не является картинкой.';
    if (/json:private/.test(code)) return 'Прокси считает адрес внутренним и блокирует его.';
    if (/json:notfound/.test(code)) return 'Исходная картинка не найдена (404).';
    if (/json:denied/.test(code)) return 'Исходный сервер запретил доступ.';
    if (/json:toobig/.test(code)) return 'Картинка больше лимита прокси.';
    return 'Прокси не смог отдать картинку.';
  }

  function mapProxyCode(code) {
    if (/^http404/.test(code)) return 'noproxy';
    if (/json:notfound/.test(code)) return 'notfound';
    if (/json:denied/.test(code)) return 'denied';
    if (/json:toobig/.test(code)) return 'toobig';
    if (/html|notimage/.test(code)) return 'notimage';
    return 'unreachable';
  }

  /* ============================================================
     Причины и диагностика
     ============================================================ */

  var REASONS = {
    mixed: ['Смешанный контент', 'Сайт по HTTPS, картинка по HTTP — браузер блокирует. Помогает прокси или файл.'],
    cors: ['CORS закрыт', 'Картинка видна, но чужой сервер не разрешает читать байты. Нужен прокси или файл.'],
    unreachable: ['Адрес недоступен', 'Ни один способ не смог скачать картинку. Проверь ссылку или замени файлом.'],
    notfound: ['Не найдено (404)', 'По этому адресу картинки больше нет. Замени файлом.'],
    denied: ['Доступ запрещён', 'Сервер отдаёт 401/403 — часто хотлинк-защита. Прокси обычно помогает.'],
    toobig: ['Слишком большая', 'Картинка больше лимита. Уменьши её или замени файлом.'],
    notimage: ['Это не картинка', 'Вместо картинки пришёл HTML или другой тип. Возьми прямую ссылку на файл.'],
    timeout: ['Таймаут', 'Сервер думает слишком долго. Попробуй ещё раз или замени файлом.'],
    noproxy: ['Прокси не найден', 'Файл api/fetch_image.php не отвечает. Включи weserv/allorigins или укажи свой путь.'],
    alloff: ['Прокси выключены', 'Включи хотя бы один прокси в настройках — или замени картинку файлом.'],
    unknown: ['Не удалось вшить', 'Ни один способ не сработал. Надёжный вариант — заменить файлом.']
  };

  function reasonInfo(code) { return REASONS[code] || REASONS.unknown; }

  /* ============================================================
     Главный пайплайн вшивания
     ============================================================ */

  A.embed = function (url, cb) {
    var abs = absolutize(url);
    var log = [];
    var attempts = [];
    var settled = false;

    function done(code, dataUrl, how) {
      if (settled) return;
      settled = true;
      var info = code ? reasonInfo(code) : null;
      cb(code ? info[0] : null, dataUrl, {
        code: code || '', how: how || '', hint: info ? info[1] : '',
        log: log, attempts: attempts, url: abs
      });
    }

    if (!abs) return done('unreachable');
    if (isData(abs)) return done(null, abs, 'уже внутри');

    var httpsPage = String(location.protocol || '').indexOf('https') === 0;
    var mixed = httpsPage && /^http:\/\//i.test(abs);

    function tryProviders(fromIndex) {
      var list = enabledProviders();
      if (!list.length) {
        log.push('Прокси: все выключены');
        return tryCanvas('alloff');
      }
      var i = fromIndex || 0;

      function next() {
        if (i >= list.length) return tryCanvas(lastCode || 'unreachable');
        var p = list[i++];
        var full = buildProxyUrl(p, abs);
        log.push('Прокси ' + p.title + ': пробуем…');

        fetchViaProvider(p, abs, function (err, dataUrl, info) {
          attempts.push({
            title: p.title, url: full,
            ok: !err,
            detail: err ? (err.code + (err.preview ? ' · ' + err.preview : '')) : (info ? info.mime + ' · ' + info.size + ' байт' : 'ok')
          });
          if (!err) {
            log.push('Прокси ' + p.title + ': успешно');
            return done(null, dataUrl, p.title);
          }
          log.push('Прокси ' + p.title + ': ' + err.code);
          lastCode = mapProxyCode(err.code);
          next();
        });
      }
      next();
    }

    var lastCode = '';

    function tryCanvas(fallbackCode) {
      log.push('Canvas + CORS: пробуем…');
      canvasLoad(abs, true, function (ce, cd) {
        if (!ce) { log.push('Canvas + CORS: успешно'); return done(null, cd, 'canvas'); }
        log.push('Canvas + CORS: ' + ce);

        log.push('Проверка доступности без CORS…');
        canvasLoad(abs, false, function (pe) {
          if (pe === 'tainted') {
            log.push('Картинка загружается, но canvas закрыт CORS');
            return done(enabledProviders().length ? 'cors' : 'alloff');
          }
          if (pe === 'timeout') { log.push('Проверка: таймаут'); return done('timeout'); }
          log.push('Проверка: картинка не загружается вообще');
          done(fallbackCode === 'alloff' ? 'alloff' : (lastCode || 'unreachable'));
        });
      });
    }

    if (mixed) {
      log.push('Прямой запрос: заблокирован (HTTPS-страница → HTTP-картинка)');
      attempts.push({ title: 'Напрямую', url: abs, ok: false, detail: 'mixed content' });
      lastCode = 'mixed';
      tryProviders(0);
      return;
    }

    log.push('Прямой запрос: пробуем…');
    httpGet(abs, 12000, function (res) {
      attempts.push({
        title: 'Напрямую', url: abs, ok: res.ok && !!sniffImage(res.bytes),
        detail: res.ok ? (sniffImage(res.bytes) || 'не картинка') : (res.status ? 'HTTP ' + res.status : res.err)
      });

      if (res.ok && res.bytes) {
        var sniff = sniffImage(res.bytes);
        if (sniff) {
          log.push('Прямой запрос: успешно (' + res.bytes.length + ' байт)');
          return done(null, makeDataUrl(sniff, res.bytes), 'напрямую');
        }
        log.push('Прямой запрос: пришёл не image');
      } else {
        log.push('Прямой запрос: ' + (res.status ? 'HTTP ' + res.status : res.err));
      }
      tryProviders(0);
    });
  };

  /* ============================================================
     Применение результата
     ============================================================ */

  function applyEmbedded(r, dataUrl, how) {
    var old = r.dataUrl;
    r.dataUrl = dataUrl;
    r.embedded = true;
    r.external = false;
    r.embedHow = how || '';
    r.error = '';
    r.errorHint = '';
    r.errorCode = '';

    for (var i = 0; i < M.actors.length; i++) {
      var a = M.actors[i];
      if (!a) continue;
      if (a.imageResource === r.id || a.image === old) {
        a.imageResource = r.id;
        a.image = dataUrl;
      }
    }
    M.invalidateSnapshot();
  }

  A.embedResource = function (id, cb) {
    var r = A.getResource(id);
    if (!r) { if (cb) cb('ресурс не найден'); return; }
    if (isData(r.dataUrl)) { if (cb) cb(null, r.dataUrl); return; }
    if (!r.dataUrl) { if (cb) cb('пустой ресурс'); return; }

    A.embed(r.dataUrl, function (err, dataUrl, info) {
      if (err) {
        r.error = err;
        r.errorHint = info ? info.hint : '';
        r.errorLog = info ? info.log : [];
        r.errorAttempts = info ? info.attempts : [];
        r.errorCode = info ? info.code : 'unknown';
        A.renderPanel(true);
        if (cb) cb(err, null, info);
        return;
      }
      applyEmbedded(r, dataUrl, info ? info.how : '');
      r.errorLog = info ? info.log : [];
      r.errorAttempts = info ? info.attempts : [];
      A.forceRefresh();
      if (cb) cb(null, dataUrl, info);
    });
  };

  /* ============================================================
     Замена файлом / перетаскивание
     ============================================================ */

  function ensureFileInput() {
    if (fileInput) return fileInput;
    fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.style.display = 'none';
    document.body.appendChild(fileInput);

    U.addEvent(fileInput, 'change', function () {
      var f = fileInput.files && fileInput.files[0];
      var id = fileTarget;
      fileInput.value = '';
      fileTarget = null;
      if (!f || !id) return;
      readImageFile(f, id);
    });

    return fileInput;
  }

  function readImageFile(f, id) {
    var r = A.getResource(id);
    if (!r) return;
    if (!f.type || f.type.indexOf('image/') !== 0) {
      if (PS.qol && PS.qol.toast) PS.qol.toast('Это не картинка');
      return;
    }
    var fr = new FileReader();
    fr.onload = function (ev) {
      var url = ev && ev.target ? ev.target.result : fr.result;
      if (!url) return;
      applyEmbedded(r, url, 'файл');
      r.name = f.name || r.name;
      A.forceRefresh();
      if (ed.updateStatus) ed.updateStatus('заменено файлом: ' + r.id);
      if (PS.qol && PS.qol.toast) PS.qol.toast('Картинка внутри проекта');
      closeDiag();
    };
    fr.readAsDataURL(f);
  }

  A.replaceWithFile = function (id) {
    ensureFileInput();
    fileTarget = id;
    fileInput.click();
  };

  /* ============================================================
     Байты архива + восстановление
     ============================================================ */

  A.setArchiveFiles = function (map) {
    archiveFiles = null;
    archiveStems = {};
    dataCache = {};
    if (!map) return;
    archiveFiles = {};
    for (var p in map) {
      if (!hasOwn(map, p)) continue;
      if (!/^resources\//i.test(p)) continue;
      archiveFiles[p] = map[p];
      archiveStems[stemOf(p)] = p;
    }
  };

  A.hasArchiveFiles = function () {
    if (!archiveFiles) return false;
    for (var k in archiveFiles) if (hasOwn(archiveFiles, k)) return true;
    return false;
  };

  A.dataForPath = function (path) {
    if (!path || !archiveFiles) return '';
    if (dataCache[path]) return dataCache[path];
    var bytes = archiveFiles[path];
    if (!bytes) {
      var alt = archiveStems[stemOf(path)];
      if (alt) bytes = archiveFiles[alt];
    }
    if (!bytes || !bytes.length) return '';
    var sniff = sniffImage(bytes) || mimeOfPath(path);
    var url = makeDataUrl(sniff, bytes);
    if (url) dataCache[path] = url;
    return url;
  };

  function findByStem(id) {
    if (!archiveFiles || !id) return '';
    var key = archiveStems[String(id).toLowerCase()];
    return key ? A.dataForPath(key) : '';
  }

  function findById(list, id) {
    if (!list || !id) return null;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && String(list[i].id) === String(id)) return list[i];
    }
    return null;
  }

  function findResource(list, ref) {
    if (!list || !ref) return null;
    var i;
    for (i = 0; i < list.length; i++) if (list[i] && String(list[i].id) === String(ref)) return list[i];
    for (i = 0; i < list.length; i++) if (list[i] && list[i].file && String(list[i].file) === String(ref)) return list[i];
    var base = stemOf(ref);
    for (i = 0; i < list.length; i++) {
      if (!list[i]) continue;
      if (stemOf(list[i].id) === base) return list[i];
      if (list[i].name && stemOf(list[i].name) === base) return list[i];
    }
    return null;
  }

  function findBySrc(list, src) {
    if (!list || !src) return null;
    var i;
    for (i = 0; i < list.length; i++) if (list[i] && list[i].dataUrl === src) return list[i];
    var abs = absolutize(src);
    for (i = 0; i < list.length; i++) {
      if (list[i] && list[i].dataUrl && absolutize(list[i].dataUrl) === abs) return list[i];
    }
    return null;
  }

  function nextResourceId(list) {
    var max = 0, i, m, n;
    for (i = 0; i < (list || []).length; i++) {
      m = /^r(\d+)$/.exec(String((list[i] && list[i].id) || ''));
      if (m) { n = parseInt(m[1], 10); if (n > max) max = n; }
    }
    for (i = 0; i < (M.resources || []).length; i++) {
      m = /^r(\d+)$/.exec(String(M.resources[i].id || ''));
      if (m) { n = parseInt(m[1], 10); if (n > max) max = n; }
    }
    if ((M.nextResourceId || 1) - 1 > max) max = M.nextResourceId - 1;
    return 'r' + (max + 1);
  }

  A.getResource = function (id) { return findById(M.resources, id); };

  A.actorsUsing = function (id) {
    var out = [];
    var r = A.getResource(id);
    for (var i = 0; i < M.actors.length; i++) {
      var a = M.actors[i];
      if (!a) continue;
      if (a.imageResource === id) { out.push(a); continue; }
      if (r && r.dataUrl && a.image === r.dataUrl) out.push(a);
    }
    return out;
  };

  A.repairResource = function (r) {
    if (!r) return false;
    if (isData(r.dataUrl) || kindOf(r.dataUrl) === 'url') {
      r.external = kindOf(r.dataUrl) === 'url';
      return false;
    }
    var got = '';
    if (isRef(r.dataUrl)) got = A.dataForPath(refBody(r.dataUrl));
    if (!got && r.file) got = A.dataForPath(r.file);
    if (!got) got = findByStem(r.id);
    if (!got && r.name) got = findByStem(r.name);

    if (got) {
      r.dataUrl = got;
      r.external = false;
      r.embedded = true;
      if (!r.file) {
        var key = archiveStems[stemOf(r.id)] || archiveStems[stemOf(r.name)];
        if (key) r.file = key;
      }
      return true;
    }
    r.external = false;
    return false;
  };

  A.repairActor = function (a) {
    if (!a) return false;
    var before = a.image || '';
    var resolved = '';

    if (a.imageResource) {
      var r = A.getResource(a.imageResource);
      if (r) {
        A.repairResource(r);
        if (r.dataUrl) resolved = r.dataUrl;
      }
    }
    if (!resolved && isRef(before)) {
      var body = refBody(before);
      resolved = A.dataForPath(body);
      if (!resolved) {
        var rr = findResource(M.resources, body);
        if (rr) {
          A.repairResource(rr);
          if (rr.dataUrl) { resolved = rr.dataUrl; a.imageResource = rr.id; }
        }
      }
      if (!resolved) resolved = findByStem(body);
    }
    if (!resolved && (isData(before) || kindOf(before) === 'url')) resolved = before;
    if (!resolved && a.imageResource) resolved = findByStem(a.imageResource);

    if (resolved) {
      a.image = resolved;
      if (!a.imageResource) {
        var match = findBySrc(M.resources, resolved);
        if (match) a.imageResource = match.id;
      }
    } else if (isRef(before)) {
      a.image = '';
    }
    return a.image !== before;
  };

  A.repairAll = function () {
    var i, changed = 0;
    for (i = 0; i < M.resources.length; i++) if (A.repairResource(M.resources[i])) changed++;
    for (i = 0; i < M.actors.length; i++) if (A.repairActor(M.actors[i])) changed++;
    return changed;
  };

  A.linkActor = A.repairActor;
  A.syncAll = function () { for (var i = 0; i < M.actors.length; i++) A.repairActor(M.actors[i]); };

  A.imageStats = function () {
    var total = 0, ok = 0, broken = 0, external = 0;
    for (var i = 0; i < M.actors.length; i++) {
      var a = M.actors[i];
      if (!a) continue;
      total++;
      var k = kindOf(a.image);
      if (k === 'data') ok++;
      else if (k === 'url') { ok++; external++; }
      else if (a.imageResource) broken++;
    }
    return { total: total, ok: ok, broken: broken, external: external };
  };

  A.forceRefresh = function () {
    A.repairAll();
    if (ed.renderStage) ed.renderStage();
    if (ed.updateActorUI) ed.updateActorUI();
    if (ed.renderResources) ed.renderResources();
    A.renderPanel(true);
  };

  /* ============================================================
     Настройки вшивания
     ============================================================ */

  A.embedEnabled = function () {
    try {
      var v = window.localStorage.getItem(EMBED_KEY);
      return v === null ? true : v === '1';
    } catch (e) { return true; }
  };

  A.setEmbedEnabled = function (on) {
    try { window.localStorage.setItem(EMBED_KEY, on ? '1' : '0'); } catch (e) {}
    A.renderPanel(true);
  };

  /* ============================================================
     Экспорт: нормализация / пакетное вшивание / восстановление
     ============================================================ */

  A.embedProjectExternals = function (project, onProgress, cb) {
    var st = (project && project.state) || {};
    var resources = st.resources || [];
    var queue = [];
    var i;

    for (i = 0; i < resources.length; i++) {
      if (resources[i] && kindOf(resources[i].dataUrl) === 'url') queue.push(resources[i]);
    }

    var report = { total: queue.length, embedded: 0, failed: 0, urls: [], reasons: [] };
    if (!queue.length) { cb(report); return; }

    var idx = 0;
    function step() {
      if (idx >= queue.length) { cb(report); return; }
      var r = queue[idx++];
      if (onProgress) onProgress(idx, queue.length, r);

      A.embed(r.dataUrl, function (err, dataUrl, info) {
        if (err) {
          report.failed++;
          report.urls.push(r.dataUrl);
          report.reasons.push({ url: r.dataUrl, error: err, hint: info ? info.hint : '' });
        } else {
          r.dataUrl = dataUrl;
          r.embedded = true;
          r.external = false;
          report.embedded++;
          for (var k = 0; k < (st.actors || []).length; k++) {
            var a = st.actors[k];
            if (a && a.imageResource === r.id) a.image = 'res://' + r.id;
          }
        }
        step();
      });
    }
    step();
  };

  A.normalizeProject = function (project) {
    if (!project || !project.state) return project;
    var st = project.state;
    if (!st.resources) st.resources = [];
    if (!st.actors) st.actors = [];

    for (var i = 0; i < st.actors.length; i++) {
      var a = st.actors[i];
      if (!a) continue;
      var img = a.image || '';
      var kind = kindOf(img);

      if (kind === 'empty') {
        if (a.imageResource && !findById(st.resources, a.imageResource)) a.imageResource = '';
        continue;
      }
      if (kind === 'ref') {
        var rr = findResource(st.resources, refBody(img));
        if (rr) a.imageResource = rr.id;
        continue;
      }
      var found = findBySrc(st.resources, img);
      if (!found) {
        found = {
          id: nextResourceId(st.resources),
          name: kind === 'data' ? ('actor-' + String(a.id || ('a' + (i + 1)))) : 'url-image',
          dataUrl: img
        };
        st.resources.push(found);
      }
      a.imageResource = found.id;
    }

    for (var j = 0; j < st.resources.length; j++) {
      if (st.resources[j]) st.resources[j].external = kindOf(st.resources[j].dataUrl) === 'url';
    }
    return project;
  };

  A.resolveProject = function (project, fileMap) {
    if (fileMap) A.setArchiveFiles(fileMap);
    if (!project || !project.state) return project;

    var st = project.state;
    var resources = st.resources || [];
    var actors = st.actors || [];
    var i;

    for (i = 0; i < resources.length; i++) {
      var r = resources[i];
      if (!r) continue;
      if (isData(r.dataUrl) || kindOf(r.dataUrl) === 'url') {
        r.external = kindOf(r.dataUrl) === 'url';
        continue;
      }
      var got = '';
      if (isRef(r.dataUrl)) got = A.dataForPath(refBody(r.dataUrl));
      if (!got && r.file) got = A.dataForPath(r.file);
      if (!got) got = findByStem(r.id);
      if (!got && r.name) got = findByStem(r.name);
      if (got) {
        r.dataUrl = got;
        if (!r.file) {
          var key = archiveStems[stemOf(r.id)] || archiveStems[stemOf(r.name)];
          if (key) r.file = key;
        }
      }
      r.external = kindOf(r.dataUrl) === 'url';
    }

    for (i = 0; i < actors.length; i++) {
      var a = actors[i];
      if (!a) continue;
      var img = a.image || '';
      var resolved = '';

      if (a.imageResource) {
        var byIdRes = findResource(resources, a.imageResource);
        if (byIdRes && byIdRes.dataUrl) { resolved = byIdRes.dataUrl; a.imageResource = byIdRes.id; }
      }
      if (!resolved && isRef(img)) {
        var body = refBody(img);
        resolved = A.dataForPath(body);
        if (!resolved) {
          var refRes = findResource(resources, body);
          if (refRes && refRes.dataUrl) { resolved = refRes.dataUrl; a.imageResource = refRes.id; }
        }
        if (!resolved) resolved = findByStem(body);
      }
      if (!resolved && img && !isRef(img)) resolved = img;
      if (!resolved && a.imageResource) resolved = findByStem(a.imageResource);

      if (resolved) a.image = resolved;
      else if (isRef(img)) a.image = '';

      if (!a.imageResource && a.image) {
        var match = findBySrc(resources, a.image);
        if (match) a.imageResource = match.id;
      }
    }
    return project;
  };

  /* ============================================================
     Патчи модели и редактора
     ============================================================ */

  if (typeof M.cloneActors === 'function' && !M.cloneActors.psAssets) {
    var origClone = M.cloneActors;
    M.cloneActors = function () {
      var arr = origClone.apply(this, arguments);
      for (var i = 0; i < arr.length; i++) {
        var live = M.getActorById(arr[i].id);
        arr[i].imageResource = live ? (live.imageResource || '') : '';
      }
      return arr;
    };
    M.cloneActors.psAssets = true;
  }

  if (typeof M.restoreActors === 'function' && !M.restoreActors.psAssets) {
    var origRestore = M.restoreActors;
    M.restoreActors = function (arr) {
      origRestore.apply(this, arguments);
      if (!arr) return;
      for (var i = 0; i < arr.length; i++) {
        var a = M.getActorById(arr[i].id);
        if (!a) continue;
        a.imageResource = arr[i].imageResource || '';
        A.repairActor(a);
      }
    };
    M.restoreActors.psAssets = true;
  }

  if (typeof ed.addResource === 'function' && !ed.addResource.psAssets) {
    var origAdd = ed.addResource;
    ed.addResource = function (name, dataUrl) {
      origAdd.apply(this, arguments);
      if (M.running) return;
      var r = findBySrc(M.resources, dataUrl);
      var a = M.getSelectedActor();
      if (a && r) {
        a.imageResource = r.id;
        a.image = r.dataUrl;
        M.invalidateSnapshot();
        if (ed.renderStage) ed.renderStage();
        if (ed.updateActorUI) ed.updateActorUI();
      }
      A.renderPanel(true);
    };
    ed.addResource.psAssets = true;
  }

  if (typeof ed.createActorDom === 'function' && !ed.createActorDom.psAssets) {
    var origDom = ed.createActorDom;
    ed.createActorDom = function (a) {
      origDom.apply(this, arguments);
      if (!a || !a.imgEl) return;
      a.imgEl.onerror = function () {
        var r = a.imageResource ? A.getResource(a.imageResource) : null;
        if (r && !isData(r.dataUrl)) {
          r.error = 'Картинка не открылась';
          r.errorHint = 'Адрес недоступен. Вшей через прокси или замени файлом.';
          r.errorCode = 'unreachable';
          A.renderPanel(true);
        }
      };
      a.imgEl.onload = function () {
        var r = a.imageResource ? A.getResource(a.imageResource) : null;
        if (r && r.error === 'Картинка не открылась') {
          r.error = ''; r.errorHint = ''; r.errorCode = '';
          A.renderPanel(true);
        }
      };
    };
    ed.createActorDom.psAssets = true;
  }

  function bindAssignButton() {
    var btn = U.$('assignBtn');
    if (!btn || btn.psAssetsBound) return;
    btn.psAssetsBound = true;
    U.addEvent(btn, 'click', function () {
      setTimeout(function () {
        if (M.running) return;
        var a = M.getSelectedActor();
        if (!a) return;
        var sel = U.$('resourceSelect');
        var idx = sel ? parseInt(sel.value, 10) : NaN;
        var r = !isNaN(idx) ? M.resources[idx] : null;
        if (!r) r = findBySrc(M.resources, a.image);
        if (r) {
          a.imageResource = r.id;
          a.image = r.dataUrl || a.image;
          M.invalidateSnapshot();
          if (ed.renderStage) ed.renderStage();
          if (ed.updateActorUI) ed.updateActorUI();
          A.renderPanel(true);
        }
      }, 0);
    });
  }

  /* ============================================================
     Стили
     ============================================================ */

  function injectStyles() {
    if (document.getElementById('ps-assets-style')) return;
    var css = [
      '#psAssetPanel{margin:10px 10px 0;border:1px solid #262b36;border-radius:12px;',
      'background:linear-gradient(180deg,rgba(18,21,29,.86),rgba(10,12,17,.7));overflow:hidden;font:12px Tahoma,Verdana,sans-serif}',
      '#psAssetPanel .ps-ap-head{display:flex;align-items:center;gap:8px;padding:8px 10px;',
      'border-bottom:1px solid #262b36;background:rgba(122,162,247,.07)}',
      '#psAssetPanel .ps-ap-title{flex:1;color:#b58b3d;font-weight:bold;font-size:11px;text-transform:uppercase;letter-spacing:.5px}',
      '#psAssetPanel .ps-ap-count{color:#7aa2f7;font-weight:bold}',
      '.ps-ap-line{display:flex;align-items:center;gap:6px;padding:7px 10px;border-bottom:1px solid #20242d;color:#9aa5b8;font-size:11px}',
      '.ps-ap-line label{display:flex;align-items:center;gap:6px;cursor:pointer;flex:1}',
      '.ps-ap-line input{margin:0;cursor:pointer}',
      '.ps-ap-line b{color:#cfd8ff}',
      '.ps-ap-line.ok{background:rgba(77,124,95,.1);color:#8fd0a8}',
      '.ps-ap-line.warn{background:rgba(207,106,94,.1);color:#ffb3aa}',
      '.ps-ap-dots{display:flex;gap:5px;align-items:center;flex:1;flex-wrap:wrap}',
      '.ps-ap-chip{display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border-radius:999px;',
      'border:1px solid #303644;background:rgba(12,15,22,.7);font-size:10px;color:#9aa5b8}',
      '.ps-ap-dot{width:7px;height:7px;border-radius:50%;flex:0 0 auto;background:#697184}',
      '.ps-ap-dot.ready{background:#4d7c5f;box-shadow:0 0 6px rgba(77,124,95,.85)}',
      '.ps-ap-dot.missing,.ps-ap-dot.error{background:#cf6a5e}',
      '.ps-ap-dot.off{background:#3a4152}',
      '.ps-ap-dot.unknown{background:#b58b3d}',
      '.ps-ap-mini{min-height:24px;padding:3px 7px;border-radius:6px;border:1px solid #34405d;',
      'background:rgba(29,36,51,.85);color:#dce5ff;cursor:pointer;font:10px Tahoma,Verdana,sans-serif}',
      '.ps-ap-mini:hover{background:rgba(39,48,68,.95);color:#fff}',
      '.ps-ap-scroll{max-height:320px;overflow-y:auto;overflow-x:hidden}',
      '.ps-ap-scroll::-webkit-scrollbar{width:9px}',
      '.ps-ap-scroll::-webkit-scrollbar-track{background:#0b0d12}',
      '.ps-ap-scroll::-webkit-scrollbar-thumb{background:#2f3a4f;border-radius:6px;border:2px solid #0b0d12}',
      '.ps-ap-scroll::-webkit-scrollbar-thumb:hover{background:#4776b7}',
      '.ps-ap-scroll{scrollbar-width:thin;scrollbar-color:#2f3a4f #0b0d12}',
      '.ps-ap-empty{padding:12px 10px;color:#697184;font-size:11px;line-height:1.55}',
      '.ps-ap-empty b{color:#cfd8ff}',
      '.ps-ap-row{padding:8px 10px;border-bottom:1px solid #20242d}',
      '.ps-ap-row:last-child{border-bottom:0}',
      '.ps-ap-row.dropping{background:rgba(122,162,247,.14);outline:2px dashed #7aa2f7;outline-offset:-3px}',
      '.ps-ap-top{display:flex;align-items:center;gap:8px}',
      '.ps-ap-thumb{width:38px;height:38px;flex:0 0 auto;border-radius:8px;border:1px solid #303644;',
      'background:#0b0d12 center/cover no-repeat;display:flex;align-items:center;justify-content:center;color:#4776b7;font-size:15px}',
      '.ps-ap-info{flex:1;min-width:0}',
      '.ps-ap-name{color:#d5d8df;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ps-ap-meta{margin-top:3px;display:flex;align-items:center;gap:5px;font-size:10px;color:#697184;overflow:hidden;white-space:nowrap}',
      '.ps-ap-badge{padding:1px 5px;border-radius:4px;font-weight:bold;letter-spacing:.3px;flex:0 0 auto}',
      '.ps-ap-badge.in{background:rgba(77,124,95,.22);color:#8fd0a8;border:1px solid rgba(77,124,95,.5)}',
      '.ps-ap-badge.url{background:rgba(181,139,61,.2);color:#ffe7b8;border:1px solid rgba(181,139,61,.5)}',
      '.ps-ap-badge.bad{background:rgba(207,106,94,.2);color:#ffb3aa;border:1px solid rgba(207,106,94,.5)}',
      '.ps-ap-users{color:#7aa2f7;overflow:hidden;text-overflow:ellipsis}',
      '.ps-ap-acts{display:flex;gap:4px;margin-top:6px;flex-wrap:wrap}',
      '.ps-ap-btn{min-height:28px;padding:5px 8px;border-radius:7px;border:1px solid #34405d;',
      'background:rgba(29,36,51,.85);color:#dce5ff;cursor:pointer;font:11px Tahoma,Verdana,sans-serif}',
      '.ps-ap-btn:hover{background:rgba(39,48,68,.95);color:#fff}',
      '.ps-ap-btn.gold{border-color:rgba(181,139,61,.6);background:rgba(181,139,61,.18);color:#ffe7b8}',
      '.ps-ap-btn.gold:hover{background:rgba(181,139,61,.34)}',
      '.ps-ap-btn.del{border-color:#7a3f48;background:rgba(93,47,53,.7);color:#ffb3aa;min-width:28px}',
      '.ps-ap-btn.del:hover{background:rgba(107,54,62,.9)}',
      '.ps-ap-btn[disabled]{opacity:.45;cursor:default}',
      '.ps-ap-err{margin-top:6px;padding:6px 8px;border-radius:7px;border:1px solid rgba(207,106,94,.35);',
      'background:rgba(207,106,94,.09);color:#ffb3aa;font-size:10px;line-height:1.45}',
      '.ps-ap-err b{color:#ffd7d0}',
      '.ps-ap-foot{display:flex;align-items:center;gap:8px;padding:8px 10px;border-top:1px solid #262b36;background:rgba(12,15,22,.72)}',
      '.ps-ap-status{flex:1;color:#697184;font-size:10px;line-height:1.4}',
      '.ps-ap-status b{color:#8fd0a8}.ps-ap-status i{color:#ffe7b8;font-style:normal}',
      '.ps-modal{position:fixed;inset:0;z-index:1600;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.74)}',
      '.ps-modal.open{display:flex}',
      '.ps-modal-box{width:660px;max-width:100%;max-height:calc(100vh - 32px);display:flex;flex-direction:column;',
      'background:#12151d;border:1px solid #394050;border-radius:14px;overflow:hidden;box-shadow:0 24px 70px rgba(0,0,0,.62);',
      'font:13px Tahoma,Verdana,sans-serif;color:#d5d8df}',
      '.ps-modal-head{padding:12px 14px;border-bottom:1px solid #262b36;background:#171b25;font-weight:bold;color:#fff}',
      '.ps-modal-close{float:right;background:none;border:0;color:#8e96a5;font-size:18px;cursor:pointer;padding:0}',
      '.ps-modal-close:hover{color:#fff}',
      '.ps-modal-body{flex:1;min-height:0;overflow:auto;padding:14px}',
      '.ps-modal-body::-webkit-scrollbar{width:10px}',
      '.ps-modal-body::-webkit-scrollbar-track{background:#0b0d12}',
      '.ps-modal-body::-webkit-scrollbar-thumb{background:#2f3a4f;border-radius:6px;border:2px solid #0b0d12}',
      '.ps-modal-foot{padding:12px 14px;border-top:1px solid #262b36;background:#151821;text-align:right}',
      '.ps-modal-foot button{margin-left:6px;min-height:34px;padding:8px 12px;border-radius:8px;border:1px solid #34405d;',
      'background:rgba(29,36,51,.85);color:#dce5ff;cursor:pointer;font:12px Tahoma,Verdana,sans-serif}',
      '.ps-modal-foot button:hover{background:rgba(39,48,68,.95)}',
      '.ps-modal-foot .gold{border-color:rgba(181,139,61,.6);background:rgba(181,139,61,.2);color:#ffe7b8}',
      '.ps-url{padding:8px 10px;border-radius:8px;background:#0b0d12;border:1px solid #262b36;color:#cfd8ff;',
      'font-family:Consolas,"Courier New",monospace;font-size:11px;word-break:break-all;margin-bottom:12px}',
      '.ps-h{margin:14px 0 6px;color:#b58b3d;font-size:11px;text-transform:uppercase;letter-spacing:.4px}',
      '.ps-log{margin:0;padding-left:18px;color:#9aa5b8;font-size:12px;line-height:1.6}',
      '.ps-note{padding:10px;border-radius:9px;border:1px solid rgba(207,106,94,.35);border-left:3px solid #cf6a5e;',
      'background:rgba(207,106,94,.09);color:#ffd7d0;font-size:12px;line-height:1.55}',
      '.ps-note.info{border-color:rgba(122,162,247,.35);border-left-color:#7aa2f7;background:rgba(122,162,247,.09);color:#cfd8ff}',
      '.ps-att{border:1px solid #262b36;border-radius:9px;padding:8px 10px;margin:6px 0;background:rgba(10,12,17,.6)}',
      '.ps-att-t{display:flex;align-items:center;gap:6px;font-size:12px;color:#d5d8df}',
      '.ps-att-t .ok{color:#8fd0a8;font-weight:bold}',
      '.ps-att-t .no{color:#ffb3aa;font-weight:bold}',
      '.ps-att-u{margin-top:4px;font-family:Consolas,"Courier New",monospace;font-size:10px;color:#7aa2f7;word-break:break-all}',
      '.ps-att-d{margin-top:3px;font-size:11px;color:#9aa5b8}',
      '.ps-prov{display:flex;align-items:center;gap:8px;padding:9px 10px;border:1px solid #262b36;border-radius:10px;',
      'margin:7px 0;background:rgba(10,12,17,.6)}',
      '.ps-prov-main{flex:1;min-width:0}',
      '.ps-prov-name{display:flex;align-items:center;gap:6px;color:#d5d8df;font-size:12px}',
      '.ps-prov-tag{padding:1px 5px;border-radius:4px;font-size:9px;border:1px solid rgba(181,139,61,.5);',
      'background:rgba(181,139,61,.16);color:#ffe7b8}',
      '.ps-prov-detail{margin-top:3px;font-size:10px;color:#9aa5b8}',
      '.ps-prov-url{width:100%;box-sizing:border-box;margin-top:5px;min-height:28px;padding:5px 7px;',
      'background:#0b0d12;border:1px solid #343b4a;color:#cfd8ff;border-radius:6px;font:11px Consolas,"Courier New",monospace}',
      '@media(max-width:700px){.ps-modal{padding:0}.ps-modal-box{width:100%;height:100%;max-height:100%;border-radius:0}}'
    ].join('');

    var style = document.createElement('style');
    style.id = 'ps-assets-style';
    style.type = 'text/css';
    if (style.styleSheet) style.styleSheet.cssText = css;
    else style.appendChild(document.createTextNode(css));
    document.head.appendChild(style);
  }

  /* ============================================================
     Модалка настроек прокси
     ============================================================ */

  var proxyModal = null;

  function closeProxyModal() {
    if (proxyModal) U.removeClass(proxyModal, 'open');
  }

  function renderProxyModal() {
    if (!proxyModal || !U.hasClass(proxyModal, 'open')) return;
    var body = U.$('psProvBody');
    if (!body) return;

    var html =
      '<div class="ps-note info">Прокси скачивает картинку за тебя и отдаёт её байты. ' +
      'Свой PHP работает только если хостинг выполняет PHP. ' +
      'Публичные прокси получают адрес картинки — включай те, которым доверяешь.</div>' +
      '<div class="ps-h">Провайдеры</div>';

    for (var i = 0; i < providers.length; i++) {
      var p = providers[i];
      html +=
        '<div class="ps-prov">' +
          '<input type="checkbox" data-pv-on="' + U.escapeHtml(p.id) + '"' + (p.enabled ? ' checked' : '') + '>' +
          '<span class="ps-ap-dot ' + (p.enabled ? p.state : 'off') + '"></span>' +
          '<div class="ps-prov-main">' +
            '<div class="ps-prov-name">' + U.escapeHtml(p.title) +
              (p.thirdParty ? '<span class="ps-prov-tag">внешний</span>' : '<span class="ps-prov-tag">свой</span>') +
            '</div>' +
            '<div class="ps-prov-detail">' +
              U.escapeHtml(p.enabled ? (p.detail || 'ещё не проверялся') : 'выключен') +
            '</div>' +
            (p.kind === 'php'
              ? '<input class="ps-prov-url" type="text" data-pv-url="' + U.escapeHtml(p.id) + '" value="' + U.escapeHtml(p.url) + '">'
              : '<div class="ps-prov-detail" style="color:#697184">' + U.escapeHtml(p.url) + '</div>') +
            (p.triedUrl ? '<div class="ps-att-u">' + U.escapeHtml(p.triedUrl) + '</div>' : '') +
          '</div>' +
          '<button type="button" class="ps-ap-mini" data-pv-test="' + U.escapeHtml(p.id) + '">Тест</button>' +
        '</div>';
    }

    html += '<div class="ps-h">Что делать, если свой PHP не найден</div>' +
      '<ul class="ps-log">' +
      '<li>Проверь, что файл лежит рядом: <b>api/fetch_image.php</b> относительно страницы редактора.</li>' +
      '<li>Открой его в браузере с <b>?probe=1</b> — должен вернуться JSON, а не HTML.</li>' +
      '<li>Если хостинг статический, PHP не запустится — оставь включённым <b>weserv.nl</b>.</li>' +
      '<li>Крайний надёжный вариант — кнопка <b>Файлом</b> у ресурса.</li>' +
      '</ul>';

    body.innerHTML = html;

    var ins = body.getElementsByTagName('input');
    for (var k = 0; k < ins.length; k++) {
      (function (el) {
        var onId = el.getAttribute('data-pv-on');
        var urlId = el.getAttribute('data-pv-url');
        if (onId) {
          U.addEvent(el, 'change', function () { A.setProviderEnabled(onId, !!el.checked); });
        }
        if (urlId) {
          U.addEvent(el, 'change', function () { A.setProviderUrl(urlId, el.value); });
        }
      })(ins[k]);
    }

    var btns = body.getElementsByTagName('button');
    for (var b = 0; b < btns.length; b++) {
      (function (btn) {
        var id = btn.getAttribute('data-pv-test');
        if (!id) return;
        U.addEvent(btn, 'click', function () {
          btn.disabled = true;
          btn.innerHTML = '…';
          A.checkProvider(id, function (ok, detail) {
            btn.disabled = false;
            btn.innerHTML = 'Тест';
            if (PS.qol && PS.qol.toast) PS.qol.toast((ok ? 'Готов: ' : 'Не работает: ') + detail);
          });
        });
      })(btns[b]);
    }
  }

  function openProxyModal() {
    injectStyles();
    if (!proxyModal) {
      proxyModal = document.createElement('div');
      proxyModal.id = 'psProxyModal';
      proxyModal.className = 'ps-modal';
      proxyModal.innerHTML =
        '<div class="ps-modal-box">' +
          '<div class="ps-modal-head"><button type="button" class="ps-modal-close" id="psProvClose">×</button>Прокси для вшивания</div>' +
          '<div class="ps-modal-body" id="psProvBody"></div>' +
          '<div class="ps-modal-foot">' +
            '<button type="button" id="psProvCloseB">Закрыть</button>' +
            '<button type="button" class="gold" id="psProvTestAll">Проверить все</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(proxyModal);

      U.addEvent(U.$('psProvClose'), 'click', closeProxyModal);
      U.addEvent(U.$('psProvCloseB'), 'click', closeProxyModal);
      U.addEvent(U.$('psProvTestAll'), 'click', function () {
        var btn = U.$('psProvTestAll');
        btn.disabled = true;
        btn.innerHTML = 'Проверяем…';
        A.checkProxy(function () {
          btn.disabled = false;
          btn.innerHTML = 'Проверить все';
          if (PS.qol && PS.qol.toast) PS.qol.toast('Проверка закончена');
        });
      });
      U.addEvent(proxyModal, 'click', function (e) { if (U.getTarget(e) === proxyModal) closeProxyModal(); });
      U.addEvent(document, 'keydown', function (e) {
        e = e || window.event;
        if (e.keyCode === 27 && U.hasClass(proxyModal, 'open')) closeProxyModal();
      });
    }
    U.addClass(proxyModal, 'open');
    renderProxyModal();
  }

  /* ============================================================
     Модалка диагностики ресурса
     ============================================================ */

  var diagModal = null;
  var diagId = null;

  function closeDiag() {
    if (diagModal) U.removeClass(diagModal, 'open');
    diagId = null;
  }

  function openDiag(id) {
    injectStyles();
    var r = A.getResource(id);
    if (!r) return;
    diagId = id;

    if (!diagModal) {
      diagModal = document.createElement('div');
      diagModal.id = 'psAssetDiag';
      diagModal.className = 'ps-modal';
      document.body.appendChild(diagModal);
      U.addEvent(diagModal, 'click', function (e) { if (U.getTarget(e) === diagModal) closeDiag(); });
      U.addEvent(document, 'keydown', function (e) {
        e = e || window.event;
        if (e.keyCode === 27 && U.hasClass(diagModal, 'open')) closeDiag();
      });
    }

    var info = reasonInfo(r.errorCode || 'unknown');
    var src = isData(r.dataUrl)
      ? '(картинка внутри проекта · ' + r.dataUrl.length + ' символов)'
      : absolutize(r.dataUrl);

    var html =
      '<div class="ps-modal-box">' +
        '<div class="ps-modal-head"><button type="button" class="ps-modal-close" id="psAdClose">×</button>' +
        'Картинка · ' + U.escapeHtml(r.id) + '</div>' +
        '<div class="ps-modal-body">' +
          '<div class="ps-url">' + U.escapeHtml(src) + '</div>' +
          '<div class="ps-note"><b>' + U.escapeHtml(r.error || info[0]) + '</b><br>' +
          U.escapeHtml(r.errorHint || info[1]) + '</div>';

    var atts = r.errorAttempts || [];
    if (atts.length) {
      html += '<div class="ps-h">Что пробовали</div>';
      for (var i = 0; i < atts.length; i++) {
        html +=
          '<div class="ps-att">' +
            '<div class="ps-att-t">' + U.escapeHtml(atts[i].title) +
              '<span class="' + (atts[i].ok ? 'ok' : 'no') + '">' + (atts[i].ok ? 'успех' : 'отказ') + '</span>' +
            '</div>' +
            '<div class="ps-att-u">' + U.escapeHtml(atts[i].url) + '</div>' +
            '<div class="ps-att-d">' + U.escapeHtml(atts[i].detail || '') + '</div>' +
          '</div>';
      }
    } else if (r.errorLog && r.errorLog.length) {
      html += '<div class="ps-h">Что пробовали</div><ul class="ps-log">';
      for (var j = 0; j < r.errorLog.length; j++) html += '<li>' + U.escapeHtml(r.errorLog[j]) + '</li>';
      html += '</ul>';
    }

    html +=
          '<div class="ps-h">Прокси сейчас</div><div class="ps-ap-dots">';
    for (var k = 0; k < providers.length; k++) {
      var p = providers[k];
      html += '<span class="ps-ap-chip"><span class="ps-ap-dot ' + (p.enabled ? p.state : 'off') + '"></span>' +
        U.escapeHtml(p.title) + '</span>';
    }
    html += '</div>' +
          '<div class="ps-h">Что делать</div><ul class="ps-log">' +
          '<li><b>Настроить прокси</b> — включить weserv/allorigins или поправить путь к своему PHP.</li>' +
          '<li><b>Файлом</b> — выбрать картинку с устройства или перетащить её на строку ресурса.</li>' +
          '<li><b>Восстановить</b> — перечитать байты из открытого архива.</li>' +
          '</ul>' +
        '</div>' +
        '<div class="ps-modal-foot">' +
          '<button type="button" id="psAdRepair">Восстановить</button>' +
          '<button type="button" id="psAdProxyCfg">Настроить прокси</button>' +
          '<button type="button" id="psAdFile">Файлом</button>' +
          '<button type="button" class="gold" id="psAdRetry">Вшить снова</button>' +
        '</div>' +
      '</div>';

    diagModal.innerHTML = html;
    U.addClass(diagModal, 'open');

    U.addEvent(U.$('psAdClose'), 'click', closeDiag);
    U.addEvent(U.$('psAdProxyCfg'), 'click', function () { closeDiag(); openProxyModal(); });
    U.addEvent(U.$('psAdFile'), 'click', function () { A.replaceWithFile(id); });
    U.addEvent(U.$('psAdRepair'), 'click', function () {
      r.dataUrl = '';
      var n = A.repairAll();
      A.forceRefresh();
      if (PS.qol && PS.qol.toast) PS.qol.toast(n ? 'Восстановлено' : 'В архиве этих байтов нет');
      if (isData(r.dataUrl)) closeDiag();
    });
    U.addEvent(U.$('psAdRetry'), 'click', function () {
      if (busy) return;
      busy = true; busyText = 'вшивание ' + id;
      A.renderPanel(true);
      A.embedResource(id, function (err, d, inf) {
        busy = false; busyText = '';
        A.renderPanel(true);
        if (err) { openDiag(id); return; }
        closeDiag();
        if (PS.qol && PS.qol.toast) PS.qol.toast('Вшито · ' + (inf && inf.how ? inf.how : 'готово'));
      });
    });
  }

  /* ============================================================
     Панель ресурсов
     ============================================================ */

  function signature() {
    var s = (A.embedEnabled() ? '1' : '0') + '|' + M.selectedActorId + '|' +
      (busy ? busyText : '') + '|' + (A.hasArchiveFiles() ? 'A' : '-');
    for (var i = 0; i < providers.length; i++) {
      s += '|P' + providers[i].id + providers[i].enabled + providers[i].state;
    }
    for (var j = 0; j < M.resources.length; j++) {
      var r = M.resources[j];
      s += '|' + r.id + ':' + (r.dataUrl ? r.dataUrl.length : 0) + ':' + kindOf(r.dataUrl) + ':' + (r.error || '');
    }
    for (var k = 0; k < M.actors.length; k++) {
      var a = M.actors[k];
      s += '|' + a.id + '=' + (a.imageResource || '') + ':' + (a.image ? a.image.length : 0);
    }
    return s;
  }

  function bindRowDrop(row, id) {
    function stop(e) {
      e = e || window.event;
      if (e.stopPropagation) e.stopPropagation();
      if (e.preventDefault) e.preventDefault();
      var ov = U.$('psSlopDrop');
      if (ov) U.removeClass(ov, 'open');
    }

    if (!row.addEventListener) return;

    row.addEventListener('dragenter', function (e) { stop(e); U.addClass(row, 'dropping'); }, true);
    row.addEventListener('dragover', function (e) { stop(e); U.addClass(row, 'dropping'); }, true);
    row.addEventListener('dragleave', function (e) { stop(e); U.removeClass(row, 'dropping'); }, true);
    row.addEventListener('drop', function (e) {
      stop(e);
      U.removeClass(row, 'dropping');
      var dt = e.dataTransfer;
      var f = dt && dt.files && dt.files[0];
      if (f) readImageFile(f, id);
    }, true);
  }

  A.renderPanel = function (force) {
    injectStyles();
    bindAssignButton();

    var host = U.$('psAssetPanel');
    if (!host) {
      var sel = U.$('resourceSelect');
      if (!sel || !sel.parentNode) return;
      host = document.createElement('div');
      host.id = 'psAssetPanel';
      sel.parentNode.appendChild(host);
    }

    var sig = signature();
    if (!force && panelSig === sig) return;
    panelSig = sig;

    var urlCount = 0, inCount = 0, errCount = 0, i;
    for (i = 0; i < M.resources.length; i++) {
      var kk = kindOf(M.resources[i].dataUrl);
      if (kk === 'url') urlCount++;
      else if (kk === 'data') inCount++;
      if (M.resources[i].error) errCount++;
    }

    var st = A.imageStats();
    var pstate = A.proxyState();

    var html =
      '<div class="ps-ap-head"><span class="ps-ap-title">Ресурсы</span>' +
      '<span class="ps-ap-count">' + M.resources.length + '</span></div>' +

      '<div class="ps-ap-line ' + (st.broken ? 'warn' : (st.total ? 'ok' : '')) + '">' +
        '<span style="flex:1">Картинки актёров: <b>' + st.ok + '/' + st.total + '</b>' +
        (st.broken ? ' · потеряно ' + st.broken : '') +
        (st.external ? ' · по URL ' + st.external : '') + '</span>' +
        '<button type="button" class="ps-ap-mini" id="psApRepair">Проверить</button>' +
      '</div>' +

      '<div class="ps-ap-line"><label>' +
        '<input type="checkbox" id="psApEmbed"' + (A.embedEnabled() ? ' checked' : '') + '>' +
        '<span>Вшивать URL-картинки в <b>.slop</b></span>' +
      '</label></div>' +

      '<div class="ps-ap-line"><span class="ps-ap-dots">';

    for (i = 0; i < providers.length; i++) {
      var pp = providers[i];
      html += '<span class="ps-ap-chip"><span class="ps-ap-dot ' + (pp.enabled ? pp.state : 'off') + '"></span>' +
        U.escapeHtml(pp.title) + '</span>';
    }

    html += '</span><button type="button" class="ps-ap-mini" id="psApProxy">Прокси</button></div>' +
      '<div class="ps-ap-scroll">';

    if (!M.resources.length) {
      html += '<div class="ps-ap-empty">Картинок пока нет.<br>' +
        'Загрузи файл или вставь URL — ресурс появится здесь.<br>' +
        'Картинку можно <b>перетащить прямо на строку</b> ресурса.</div>';
    }

    for (i = 0; i < M.resources.length; i++) {
      var r = M.resources[i];
      if (!r) continue;

      var kind = kindOf(r.dataUrl);
      var users = A.actorsUsing(r.id);
      var names = [];
      for (var j = 0; j < users.length; j++) names.push(users[j].name || users[j].id);

      var badge, thumb, acts = '';

      if (kind === 'data') {
        badge = '<span class="ps-ap-badge in">ВШИТО</span>';
        thumb = '<div class="ps-ap-thumb" style="background-image:url(\'' + r.dataUrl.replace(/'/g, '%27') + '\')"></div>';
      } else if (kind === 'url') {
        badge = '<span class="ps-ap-badge url">URL</span>';
        thumb = '<div class="ps-ap-thumb" style="background-image:url(\'' + String(r.dataUrl).replace(/'/g, '%27') + '\')">🌐</div>';
        acts += '<button type="button" class="ps-ap-btn gold" data-emb="' + U.escapeHtml(r.id) + '"' + (busy ? ' disabled' : '') + '>Вшить</button>';
        if (pstate === 'ready') {
          acts += '<button type="button" class="ps-ap-btn" data-prx="' + U.escapeHtml(r.id) + '"' + (busy ? ' disabled' : '') + '>Прокси</button>';
        }
        acts += '<button type="button" class="ps-ap-btn" data-file="' + U.escapeHtml(r.id) + '">Файлом</button>';
      } else {
        badge = '<span class="ps-ap-badge bad">ПУСТО</span>';
        thumb = '<div class="ps-ap-thumb">✕</div>';
        if (A.hasArchiveFiles()) {
          acts += '<button type="button" class="ps-ap-btn gold" data-fix="' + U.escapeHtml(r.id) + '">Восстановить</button>';
        }
        acts += '<button type="button" class="ps-ap-btn" data-file="' + U.escapeHtml(r.id) + '">Файлом</button>';
      }

      acts += '<button type="button" class="ps-ap-btn" data-use="' + U.escapeHtml(r.id) + '">Актёру</button>';
      acts += '<button type="button" class="ps-ap-btn del" data-del="' + U.escapeHtml(r.id) + '">×</button>';

      html +=
        '<div class="ps-ap-row" data-row="' + U.escapeHtml(r.id) + '">' +
          '<div class="ps-ap-top">' + thumb +
            '<div class="ps-ap-info">' +
              '<div class="ps-ap-name">' + U.escapeHtml(r.name || r.id) + '</div>' +
              '<div class="ps-ap-meta">' + badge +
                '<span class="ps-ap-users">' + (names.length ? U.escapeHtml(names.join(', ')) : 'свободен') + '</span>' +
                (r.embedHow ? '<span>· ' + U.escapeHtml(r.embedHow) + '</span>' : '') +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="ps-ap-acts">' + acts + '</div>' +
          (r.error
            ? '<div class="ps-ap-err"><b>' + U.escapeHtml(r.error) + '</b> · ' + U.escapeHtml(r.errorHint || '') +
              ' <button type="button" class="ps-ap-mini" data-diag="' + U.escapeHtml(r.id) + '">Подробнее</button></div>'
            : '') +
        '</div>';
    }

    html += '</div>';

    var statusText = busy ? U.escapeHtml(busyText || 'вшивание…')
      : urlCount ? '<i>' + urlCount + ' по URL</i> · вшито ' + inCount + (errCount ? ' · ошибок ' + errCount : '')
      : '<b>все картинки внутри проекта</b> · ' + inCount;

    html += '<div class="ps-ap-foot"><span class="ps-ap-status">' + statusText + '</span>' +
      (urlCount ? '<button type="button" class="ps-ap-btn gold" id="psApAll"' + (busy ? ' disabled' : '') + '>Вшить все</button>' : '') +
      '</div>';

    host.innerHTML = html;

    var rows = host.getElementsByTagName('div');
    for (var q = 0; q < rows.length; q++) {
      var rid = rows[q].getAttribute && rows[q].getAttribute('data-row');
      if (rid) bindRowDrop(rows[q], rid);
    }

    var chk = U.$('psApEmbed');
    if (chk) U.addEvent(chk, 'change', function () { A.setEmbedEnabled(!!chk.checked); });

    var rep = U.$('psApRepair');
    if (rep) {
      U.addEvent(rep, 'click', function () {
        var n = A.repairAll();
        A.forceRefresh();
        var s2 = A.imageStats();
        if (ed.updateStatus) ed.updateStatus('картинки ' + s2.ok + '/' + s2.total + (n ? ' · исправлено ' + n : ''));
        if (PS.qol && PS.qol.toast) {
          PS.qol.toast(s2.broken ? ('Потеряно: ' + s2.broken) : ('Картинки на месте: ' + s2.ok + '/' + s2.total));
        }
      });
    }

    var pbtn = U.$('psApProxy');
    if (pbtn) U.addEvent(pbtn, 'click', openProxyModal);

    var btns = host.getElementsByTagName('button');
    for (var b = 0; b < btns.length; b++) {
      (function (btn) {
        var emb = btn.getAttribute('data-emb');
        var prx = btn.getAttribute('data-prx');
        var fil = btn.getAttribute('data-file');
        var use = btn.getAttribute('data-use');
        var del = btn.getAttribute('data-del');
        var dg = btn.getAttribute('data-diag');
        var fix = btn.getAttribute('data-fix');

        if (!emb && !prx && !fil && !use && !del && !dg && !fix) return;

        U.addEvent(btn, 'click', function (e) {
          e = e || window.event;
          U.preventDefault(e);
          if (M.running) return;

          if (dg) { openDiag(dg); return; }
          if (busy) return;

          if (fix) {
            var fr = A.getResource(fix);
            if (fr) { fr.dataUrl = ''; A.repairResource(fr); }
            A.forceRefresh();
            if (PS.qol && PS.qol.toast) {
              PS.qol.toast(fr && isData(fr.dataUrl) ? 'Восстановлено из архива' : 'Байтов нет — замени файлом');
            }
            return;
          }

          if (fil) { A.replaceWithFile(fil); return; }

          if (use) {
            var res = A.getResource(use);
            var act = M.getSelectedActor();
            if (!res || !act) return;
            act.imageResource = res.id;
            act.image = res.dataUrl || '';
            M.invalidateSnapshot();
            A.forceRefresh();
            return;
          }

          if (del) {
            var rr = A.getResource(del);
            if (!rr) return;
            var used = A.actorsUsing(del);
            if (!window.confirm(used.length
              ? ('Ресурс используют ' + used.length + ' актёр(ов). Удалить и снять картинку?')
              : 'Удалить ресурс?')) return;
            for (var z = 0; z < used.length; z++) { used[z].image = ''; used[z].imageResource = ''; }
            for (var y = M.resources.length - 1; y >= 0; y--) {
              if (M.resources[y].id === del) M.resources.splice(y, 1);
            }
            M.invalidateSnapshot();
            if (ed.renderResources) ed.renderResources();
            A.forceRefresh();
            return;
          }

          if (prx) {
            busy = true; busyText = 'прокси ' + prx;
            A.renderPanel(true);
            A.embedViaProxyOnly(prx, function (err, d, inf) {
              busy = false; busyText = '';
              A.renderPanel(true);
              if (err) { openDiag(prx); return; }
              if (PS.qol && PS.qol.toast) PS.qol.toast('Вшито через прокси');
            });
            return;
          }

          if (emb) {
            busy = true; busyText = 'вшивание ' + emb;
            A.renderPanel(true);
            if (ed.updateStatus) ed.updateStatus('вшивание ' + emb + '…');
            A.embedResource(emb, function (err, d, inf) {
              busy = false; busyText = '';
              A.renderPanel(true);
              if (err) {
                if (ed.updateStatus) ed.updateStatus('не вшилось: ' + err);
                openDiag(emb);
              } else {
                if (ed.updateStatus) ed.updateStatus('вшито: ' + emb + (inf && inf.how ? ' · ' + inf.how : ''));
                if (PS.qol && PS.qol.toast) PS.qol.toast('Картинка внутри проекта');
              }
            });
          }
        });
      })(btns[b]);
    }

    var all = U.$('psApAll');
    if (all) {
      U.addEvent(all, 'click', function (e) {
        e = e || window.event;
        U.preventDefault(e);
        if (M.running || busy) return;

        var ids = [];
        for (var n = 0; n < M.resources.length; n++) {
          if (kindOf(M.resources[n].dataUrl) === 'url') ids.push(M.resources[n].id);
        }
        if (!ids.length) return;

        busy = true;
        var pos = 0, ok = 0, bad = 0, firstBad = '';

        function next() {
          if (pos >= ids.length) {
            busy = false; busyText = '';
            A.renderPanel(true);
            if (ed.updateStatus) ed.updateStatus('вшито ' + ok + ', не удалось ' + bad);
            if (PS.qol && PS.qol.toast) PS.qol.toast(bad ? ('Вшито ' + ok + ', ошибок ' + bad) : ('Вшито всё: ' + ok));
            if (firstBad) openDiag(firstBad);
            return;
          }
          var id = ids[pos++];
          busyText = 'вшивание ' + pos + '/' + ids.length;
          A.renderPanel(true);
          A.embedResource(id, function (err) {
            if (err) { bad++; if (!firstBad) firstBad = id; } else ok++;
            next();
          });
        }
        next();
      });
    }
  };

  /* ============================================================
     Init
     ============================================================ */

  function init() {
    bindAssignButton();
    A.repairAll();
    A.renderPanel(true);
  }

  loadProviders();
  init();

  setTimeout(function () {
    init();
    var list = enabledProviders();
    for (var i = 0; i < list.length; i++) {
      if (list[i].kind === 'php') probeProvider(list[i], null, null);
    }
  }, 400);

  setTimeout(init, 1200);

})(window.PS = window.PS || {});