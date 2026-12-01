/* ============================================================
   Pocket Slop — slop-io.js  (v6, отказоустойчивый)
   .slop = ZIP: manifest.json / project.slop / resources/ /
   preview.png / README.txt
   • экспорт не залипает: watchdog + гарантированный сброс флага
   • работает без PS.assets и без PS.zip (встроенные фолбэки)
   • скачивание переживает потерю жеста пользователя
   ============================================================ */
(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;
  var io = PS.io = {};

  var FORMAT = 'pocket-slop-project';
  var VERSION = 1;
  var ARCHIVE_FORMAT = 'pocket-slop-archive';
  var ARCHIVE_VERSION = 6;
  var SCHEMA_VERSION = '1.0.0';
  var APP_VERSION = '0.11.5';
  var ENTRY = 'project.slop';

  var topbarBound = false;
  var dropBound = false;
  var exporting = false;
  var exportWatchdog = null;
  var lastArchiveInfo = null;
  var lastExport = null;
  var archiveBytes = {};

  /* ============================================================
     Utils
     ============================================================ */

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function isoDate() {
    try { return new Date().toISOString(); } catch (e) { return String(new Date()); }
  }

  function stamp() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      '_' + pad(d.getHours()) + '-' + pad(d.getMinutes()) + '-' + pad(d.getSeconds());
  }

  function kb(n) {
    if (n < 1024) return n + ' Б';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' КБ';
    return (n / 1048576).toFixed(2) + ' МБ';
  }

  function status(t) { if (ed && ed.updateStatus) ed.updateStatus(t); }

  function toast(t) {
    if (PS.qol && PS.qol.toast) PS.qol.toast(t);
    else status(t);
  }

  function idNumber(prefix, id) {
    var s = String(id || '');
    if (s.indexOf(prefix) === 0) {
      var n = parseInt(s.substring(prefix.length), 10);
      if (!isNaN(n)) return n;
    }
    return 0;
  }

  function bump(cur, prefix, id) {
    var n = idNumber(prefix, id);
    return n >= cur ? n + 1 : cur;
  }

  function parseJson(text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    if (window.JSON && JSON.parse) return JSON.parse(text);
    return (new Function('return (' + text + ')'))();
  }

  function toJson(obj, pretty) {
    if (window.JSON && JSON.stringify) return JSON.stringify(obj, null, pretty ? 2 : 0);
    throw new Error('JSON недоступен в этом браузере');
  }

  function deepClone(obj) { return parseJson(toJson(obj, false)); }

  function isDataUrl(s) { return typeof s === 'string' && s.indexOf('data:') === 0; }
  function isRef(s) { return typeof s === 'string' && s.indexOf('res://') === 0; }
  function isUrl(s) { return typeof s === 'string' && !!s && !isDataUrl(s) && !isRef(s); }
  function refBody(s) { return isRef(s) ? s.substring(6) : ''; }

  function stemOf(p) {
    return String(p || '').replace(/^resources\//i, '').replace(/\.[a-z0-9]+$/i, '').toLowerCase();
  }

  /* ============================================================
     Кодирование / ZIP — свой фолбэк, если slop-zip.js не загружен
     ============================================================ */

  function utf8(str) {
    if (PS.zip && PS.zip.encode) return PS.zip.encode(str);
    str = String(str == null ? '' : str);
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
        var c2 = str.charCodeAt(i + 1);
        if (c2 >= 0xDC00 && c2 <= 0xDFFF) { c = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00); i++; }
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return new Uint8Array(out);
  }

  function unUtf8(buf) {
    if (PS.zip && PS.zip.decode) return PS.zip.decode(buf);
    var s = '', i = 0, n = buf.length;
    if (n >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) i = 3;
    while (i < n) {
      var b = buf[i++], cp;
      if (b < 0x80) cp = b;
      else if (b >= 0xC0 && b < 0xE0) cp = ((b & 31) << 6) | (buf[i++] & 63);
      else if (b >= 0xE0 && b < 0xF0) cp = ((b & 15) << 12) | ((buf[i++] & 63) << 6) | (buf[i++] & 63);
      else cp = ((b & 7) << 18) | ((buf[i++] & 63) << 12) | ((buf[i++] & 63) << 6) | (buf[i++] & 63);
      if (cp > 0xFFFF) { cp -= 0x10000; s += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 1023)); }
      else s += String.fromCharCode(cp);
    }
    return s;
  }

  function b64ToBytes(b64) {
    if (PS.zip && PS.zip.fromBase64) return PS.zip.fromBase64(b64);
    var bin = atob(String(b64 || '').replace(/[^A-Za-z0-9+/=]/g, ''));
    var u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }

  function bytesToB64(buf) {
    if (PS.zip && PS.zip.toBase64) return PS.zip.toBase64(buf);
    var s = '', chunk = 0x8000;
    for (var i = 0; i < buf.length; i += chunk) {
      s += String.fromCharCode.apply(null, buf.subarray(i, Math.min(i + chunk, buf.length)));
    }
    return btoa(s);
  }

  var CRC = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(u) {
    if (PS.zip && PS.zip.crc32) return PS.zip.crc32(u);
    var c = 0xFFFFFFFF;
    for (var i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function zipStore(files) {
    var list = [], i;
    for (i = 0; i < files.length; i++) {
      list.push({
        name: files[i].name,
        data: files[i].data instanceof Uint8Array ? files[i].data : utf8(files[i].data)
      });
    }
    for (i = 0; i < list.length; i++) { list[i].nb = utf8(list[i].name); list[i].crc = crc32(list[i].data); }

    var local = 0, central = 0;
    for (i = 0; i < list.length; i++) {
      local += 30 + list[i].nb.length + list[i].data.length;
      central += 46 + list[i].nb.length;
    }
    var buf = new Uint8Array(local + central + 22);
    var dv = new DataView(buf.buffer);
    var d = new Date();
    var time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() >> 1) & 31);
    var date = (((Math.max(1980, d.getFullYear()) - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    var off = 0;

    for (i = 0; i < list.length; i++) {
      var f = list[i];
      f.off = off;
      dv.setUint32(off, 0x04034b50, true); dv.setUint16(off + 4, 20, true); dv.setUint16(off + 6, 0x0800, true);
      dv.setUint16(off + 8, 0, true); dv.setUint16(off + 10, time, true); dv.setUint16(off + 12, date, true);
      dv.setUint32(off + 14, f.crc, true); dv.setUint32(off + 18, f.data.length, true); dv.setUint32(off + 22, f.data.length, true);
      dv.setUint16(off + 26, f.nb.length, true); dv.setUint16(off + 28, 0, true);
      off += 30; buf.set(f.nb, off); off += f.nb.length; buf.set(f.data, off); off += f.data.length;
    }
    var cd = off;
    for (i = 0; i < list.length; i++) {
      var g = list[i];
      dv.setUint32(off, 0x02014b50, true); dv.setUint16(off + 4, 20, true); dv.setUint16(off + 6, 20, true);
      dv.setUint16(off + 8, 0x0800, true); dv.setUint16(off + 10, 0, true); dv.setUint16(off + 12, time, true); dv.setUint16(off + 14, date, true);
      dv.setUint32(off + 16, g.crc, true); dv.setUint32(off + 20, g.data.length, true); dv.setUint32(off + 24, g.data.length, true);
      dv.setUint16(off + 28, g.nb.length, true); dv.setUint16(off + 30, 0, true); dv.setUint16(off + 32, 0, true);
      dv.setUint16(off + 34, 0, true); dv.setUint16(off + 36, 0, true); dv.setUint32(off + 38, 0, true); dv.setUint32(off + 42, g.off, true);
      off += 46; buf.set(g.nb, off); off += g.nb.length;
    }
    dv.setUint32(off, 0x06054b50, true); dv.setUint16(off + 4, 0, true); dv.setUint16(off + 6, 0, true);
    dv.setUint16(off + 8, list.length, true); dv.setUint16(off + 10, list.length, true);
    dv.setUint32(off + 12, off - cd, true); dv.setUint32(off + 16, cd, true); dv.setUint16(off + 20, 0, true);
    return buf;
  }

  function packFiles(files, cb) {
    if (PS.zip && PS.zip.packAsync) {
      var fired = false;
      var guard = setTimeout(function () {
        if (fired) return;
        fired = true;
        try { cb(null, zipStore(files)); } catch (e) { cb(e); }
      }, 8000);
      try {
        PS.zip.packAsync(files, function (err, bytes) {
          if (fired) return;
          fired = true;
          clearTimeout(guard);
          if (err || !bytes) {
            try { cb(null, zipStore(files)); } catch (e2) { cb(e2); }
            return;
          }
          cb(null, bytes);
        });
      } catch (e3) {
        if (fired) return;
        fired = true;
        clearTimeout(guard);
        try { cb(null, zipStore(files)); } catch (e4) { cb(e4); }
      }
      return;
    }
    try { cb(null, zipStore(files)); } catch (e5) { cb(e5); }
  }

  function unpackFiles(u8) {
    if (PS.zip && PS.zip.unpack) return PS.zip.unpack(u8);
    throw new Error('Не загружен js/slop-zip.js — архив не распаковать.');
  }

  function looksZip(u8) {
    if (PS.zip && PS.zip.isZip) return PS.zip.isZip(u8);
    return u8 && u8.length > 4 && u8[0] === 0x50 && u8[1] === 0x4B;
  }

  /* ============================================================
     MIME / dataURL
     ============================================================ */

  var MIME_EXT = {
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif',
    'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/bmp': 'bmp',
    'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico', 'image/avif': 'avif',
    'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav'
  };

  var EXT_MIME = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
    webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp', ico: 'image/x-icon',
    avif: 'image/avif', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav'
  };

  function extOf(mime) { return MIME_EXT[String(mime || '').toLowerCase()] || 'bin'; }

  function mimeOfPath(p) {
    var m = /\.([a-z0-9]+)$/i.exec(String(p || '').split('#')[0].split('?')[0]);
    return m ? (EXT_MIME[m[1].toLowerCase()] || 'application/octet-stream') : 'application/octet-stream';
  }

  function parseDataUrl(url) {
    var s = String(url || '');
    if (s.indexOf('data:') !== 0) return null;
    var comma = s.indexOf(',');
    if (comma < 0) return null;
    var head = s.substring(5, comma);
    var payload = s.substring(comma + 1);
    var b64 = /;base64$/i.test(head);
    var mime = head.replace(/;base64$/i, '').split(';')[0] || 'application/octet-stream';
    try {
      if (b64) return { mime: mime, bytes: b64ToBytes(payload) };
      return { mime: mime, bytes: utf8(decodeURIComponent(payload)) };
    } catch (e) { return null; }
  }

  function makeDataUrl(mime, bytes) {
    return 'data:' + mime + ';base64,' + bytesToB64(bytes);
  }

  function slug(s) {
    s = String(s || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '');
    return s.substring(0, 40);
  }

  /* байты ресурса: dataURL → архив → PS.assets */
  function resourceBytes(r) {
    if (!r) return null;
    if (isDataUrl(r.dataUrl)) return parseDataUrl(r.dataUrl);
    if (isRef(r.dataUrl)) {
      var p = refBody(r.dataUrl);
      if (archiveBytes[p]) return { mime: mimeOfPath(p), bytes: archiveBytes[p] };
    }
    if (r.file && archiveBytes[r.file]) return { mime: mimeOfPath(r.file), bytes: archiveBytes[r.file] };
    if (PS.assets && PS.assets.dataForPath) {
      var u = PS.assets.dataForPath(r.file || ('resources/' + r.id));
      if (u) return parseDataUrl(u);
    }
    return null;
  }

  /* ============================================================
     Serialize
     ============================================================ */

  function cleanActor(a) {
    return {
      id: a.id, name: a.name, x: a.x, y: a.y, direction: a.direction,
      visible: a.visible, image: a.image, imageResource: a.imageResource || '',
      say: a.say, artOffset: a.artOffset, size: a.size, layer: a.layer
    };
  }

  function cleanBlock(b) {
    return {
      id: b.id, defId: b.defId, actorId: b.actorId, x: b.x, y: b.y,
      values: b.values, next: b.next, prev: b.prev
    };
  }

  function cleanVar(v) { return { id: v.id, name: v.name, value: v.value, visible: v.visible, owner: v.owner }; }
  function cleanList(l) { return { id: l.id, name: l.name, items: l.items, owner: l.owner }; }
  function cleanResource(r) { return { id: r.id, name: r.name, dataUrl: r.dataUrl, file: r.file || '' }; }

  io.serializeProject = function () {
    var actors = [], blocks = [], vars = [], lists = [], resources = [];
    var i, id;

    if (PS.assets && PS.assets.repairAll) { try { PS.assets.repairAll(); } catch (e) {} }

    for (i = 0; i < M.actors.length; i++) actors.push(cleanActor(M.actors[i]));
    for (id in M.blocks) if (M.blocks[id]) blocks.push(cleanBlock(M.blocks[id]));
    for (i = 0; i < M.vars.length; i++) vars.push(cleanVar(M.vars[i]));
    for (i = 0; i < M.lists.length; i++) lists.push(cleanList(M.lists[i]));
    for (i = 0; i < M.resources.length; i++) resources.push(cleanResource(M.resources[i]));

    return {
      format: FORMAT,
      version: VERSION,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: isoDate(),
      app: { name: 'Pocket Slop', version: APP_VERSION },
      state: { actors: actors, blocks: blocks, vars: vars, lists: lists, resources: resources }
    };
  };

  /* ============================================================
     Нормализация — своя, если PS.assets нет
     ============================================================ */

  function fallbackNormalize(project) {
    var st = project.state || {};
    if (!st.resources) st.resources = [];
    if (!st.actors) st.actors = [];

    var max = 0, i, j;
    for (i = 0; i < st.resources.length; i++) {
      var m = /^r(\d+)$/.exec(String(st.resources[i].id || ''));
      if (m && parseInt(m[1], 10) > max) max = parseInt(m[1], 10);
    }

    for (i = 0; i < st.actors.length; i++) {
      var a = st.actors[i];
      if (!a) continue;
      if (!a.image) {
        if (a.imageResource) {
          var keep = null;
          for (j = 0; j < st.resources.length; j++) if (st.resources[j].id == a.imageResource) keep = st.resources[j];
          if (!keep) a.imageResource = '';
        }
        continue;
      }
      if (isRef(a.image)) {
        var body = refBody(a.image);
        for (j = 0; j < st.resources.length; j++) {
          var rr = st.resources[j];
          if (rr.id == body || stemOf(rr.file) == stemOf(body)) { a.imageResource = rr.id; break; }
        }
        continue;
      }
      var found = null;
      for (j = 0; j < st.resources.length; j++) {
        if (st.resources[j] && st.resources[j].dataUrl === a.image) { found = st.resources[j]; break; }
      }
      if (!found) {
        max++;
        found = {
          id: 'r' + max,
          name: isDataUrl(a.image) ? ('actor-' + String(a.id || i)) : 'url-image',
          dataUrl: a.image, file: ''
        };
        st.resources.push(found);
      }
      a.imageResource = found.id;
    }
    return project;
  }

  function normalize(project) {
    if (PS.assets && PS.assets.normalizeProject) {
      try { return PS.assets.normalizeProject(project); } catch (e) {}
    }
    return fallbackNormalize(project);
  }

  /* ============================================================
     Упаковка ресурсов
     ============================================================ */

  function prepareArchive(project) {
    normalize(project);

    var st = project.state || {};
    var resources = st.resources || [];
    var actors = st.actors || [];

    var assets = [], used = {}, byId = {}, external = [], skipped = [];
    var i;

    function uniquePath(base, ext) {
      var name = base || 'asset';
      var path = 'resources/' + name + '.' + ext;
      var n = 1;
      while (used[path]) { n++; path = 'resources/' + name + '-' + n + '.' + ext; }
      used[path] = true;
      return path;
    }

    for (i = 0; i < resources.length; i++) {
      var r = resources[i];
      if (!r) continue;

      var oldFile = r.file || '';
      r.file = ''; r.mime = ''; r.size = 0;

      if (isUrl(r.dataUrl)) {
        r.external = true;
        if (U.inArray(external, r.dataUrl) < 0) external.push(r.dataUrl);
        byId[r.id] = { external: true, url: r.dataUrl };
        continue;
      }

      r.external = false;

      var parsed = resourceBytes(r);
      if (!parsed || !parsed.bytes || !parsed.bytes.length) {
        if (oldFile || r.dataUrl) skipped.push(r.id);
        r.dataUrl = '';
        continue;
      }

      var path = uniquePath(slug(r.id) || ('asset' + (i + 1)), extOf(parsed.mime));
      var rec = { path: path, mime: parsed.mime, bytes: parsed.bytes, size: parsed.bytes.length };
      assets.push(rec);
      byId[r.id] = rec;
      r.file = path;
      r.mime = parsed.mime;
      r.size = parsed.bytes.length;
      r.dataUrl = '';
    }

    for (i = 0; i < actors.length; i++) {
      var a = actors[i];
      if (!a) continue;

      if (a.imageResource && byId[a.imageResource]) {
        a.image = 'res://' + a.imageResource;
        continue;
      }

      if (isUrl(a.image)) {
        if (U.inArray(external, a.image) < 0) external.push(a.image);
        a.imageResource = '';
        continue;
      }

      if (isDataUrl(a.image)) {
        var p2 = parseDataUrl(a.image);
        if (p2 && p2.bytes.length) {
          var path2 = uniquePath('actor-' + slug(a.id || i), extOf(p2.mime));
          assets.push({ path: path2, mime: p2.mime, bytes: p2.bytes, size: p2.bytes.length });
          a.image = 'res://' + path2;
        } else {
          a.image = '';
        }
        a.imageResource = '';
        continue;
      }

      if (isRef(a.image)) continue;

      a.image = '';
      a.imageResource = '';
    }

    return { project: project, assets: assets, external: external, skipped: skipped };
  }

  /* ============================================================
     Превью — размер сцены берётся реальный
     ============================================================ */

  function stageSize() {
    var w = U.num(M.STAGE_W) || 288;
    var h = U.num(M.STAGE_H) || 216;
    var el = U.$('stage');
    if (el) {
      if (el.offsetWidth > w) w = el.offsetWidth;
      if (el.offsetHeight > h) h = el.offsetHeight;
    }
    for (var i = 0; i < M.actors.length; i++) {
      var a = M.actors[i];
      var s = (U.num(M.ACTOR_SIZE) || 80) * ((a.size || 100) / 100);
      if (a.x + s + 40 > w) w = Math.ceil(a.x + s + 40);
      if (a.y + s + 60 > h) h = Math.ceil(a.y + s + 60);
    }
    var texts = M.texts || [];
    for (i = 0; i < texts.length; i++) {
      if (texts[i].x + 260 > w) w = Math.ceil(texts[i].x + 260);
      if (texts[i].y + 60 > h) h = Math.ceil(texts[i].y + 60);
    }
    return { w: Math.min(4096, Math.max(288, w)), h: Math.min(4096, Math.max(216, h)) };
  }

  function buildPreview(cb) {
    var done = false;
    function finish(b) { if (done) return; done = true; cb(b); }

    var canvas, g, size;
    try {
      size = stageSize();
      canvas = document.createElement('canvas');
      canvas.width = size.w;
      canvas.height = size.h;
      g = canvas.getContext('2d');
      if (!g) return finish(null);
    } catch (e) { return finish(null); }

    try {
      var bg = g.createLinearGradient(0, 0, size.w, size.h);
      bg.addColorStop(0, '#0b0d12');
      bg.addColorStop(0.55, '#12151d');
      bg.addColorStop(1, '#090b10');
      g.fillStyle = bg;
      g.fillRect(0, 0, size.w, size.h);
      g.strokeStyle = 'rgba(122,162,247,0.07)';
      g.lineWidth = 1;
      for (var gx = 0; gx <= size.w; gx += 64) { g.beginPath(); g.moveTo(gx + 0.5, 0); g.lineTo(gx + 0.5, size.h); g.stroke(); }
      for (var gy = 0; gy <= size.h; gy += 64) { g.beginPath(); g.moveTo(0, gy + 0.5); g.lineTo(size.w, gy + 0.5); g.stroke(); }
    } catch (e2) {}

    var pending = 0, settled = false;

    function tryFinish() {
      if (settled || pending > 0) return;
      settled = true;
      try {
        var texts = M.texts || [];
        for (var t = 0; t < texts.length; t++) {
          var tx = texts[t];
          if (!tx || !tx.visible) continue;
          g.save();
          g.globalAlpha = Math.max(0, Math.min(1, (tx.opacity === undefined ? 100 : tx.opacity) / 100));
          g.translate(tx.x, tx.y);
          if (tx.rotation) g.rotate(tx.rotation * Math.PI / 180);
          g.font = Math.round(tx.size || 16) + 'px ' + (tx.font || 'Tahoma, Verdana, sans-serif');
          g.textBaseline = 'top';
          g.textAlign = tx.align || 'left';
          if (tx.shadow) { g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 8; g.shadowOffsetY = 2; }
          g.fillStyle = tx.color || '#ffffff';
          g.fillText(String(tx.content || ''), 0, 0);
          g.restore();
        }
        g.fillStyle = 'rgba(105,113,132,0.8)';
        g.font = '12px Tahoma, Verdana, sans-serif';
        g.textAlign = 'right';
        g.textBaseline = 'bottom';
        g.fillText('Pocket Slop · preview', size.w - 12, size.h - 10);
        var parsed = parseDataUrl(canvas.toDataURL('image/png'));
        finish(parsed ? parsed.bytes : null);
      } catch (e3) { finish(null); }
    }

    for (var i = 0; i < M.actors.length; i++) {
      (function (a) {
        if (!a || !a.visible) return;
        var s = (U.num(M.ACTOR_SIZE) || 80) * ((a.size || 100) / 100);
        var cx = a.x + s / 2, cy = a.y + s / 2;

        function place(img) {
          try {
            g.save();
            g.translate(cx, cy);
            g.rotate(((a.direction - 90 + (a.artOffset || 0)) * Math.PI) / 180);
            if (img) g.drawImage(img, -s / 2, -s / 2, s, s);
            else {
              g.fillStyle = '#3f6692';
              g.fillRect(-s / 2, -s / 2, s, s);
              g.strokeStyle = 'rgba(255,255,255,0.22)';
              g.lineWidth = 2;
              g.strokeRect(-s / 2 + 1, -s / 2 + 1, s - 2, s - 2);
            }
            g.restore();
            if (!img) {
              g.fillStyle = 'rgba(230,235,247,0.85)';
              g.font = '12px Tahoma, Verdana, sans-serif';
              g.textAlign = 'center';
              g.textBaseline = 'top';
              g.fillText(String(a.name || ''), cx, a.y + s + 6);
            }
          } catch (e) {}
        }

        if (isDataUrl(a.image) && a.image.indexOf('data:image/') === 0) {
          pending++;
          var img = new Image();
          var fired = false;
          img.onload = function () { if (fired) return; fired = true; place(img); pending--; tryFinish(); };
          img.onerror = function () { if (fired) return; fired = true; place(null); pending--; tryFinish(); };
          img.src = a.image;
        } else {
          place(null);
        }
      })(M.actors[i]);
    }

    setTimeout(function () { if (!settled) { pending = 0; tryFinish(); } }, 1600);
    tryFinish();
  }

  /* ============================================================
     README
     ============================================================ */

  function buildReadme(manifest, pack) {
    var total = 0, i;
    for (i = 0; i < pack.assets.length; i++) total += pack.assets[i].size;

    var lines = [
      'Pocket Slop — .slop',
      '===================',
      '',
      'Это ZIP-контейнер. Переименуй в .zip и открой любым архиватором.',
      '',
      '  manifest.json   — описание архива, файлы, crc32',
      '  project.slop    — проект (обычный JSON)',
      '  resources/      — картинки отдельными файлами',
      '  preview.png     — снимок сцены',
      '  README.txt      — этот файл',
      '',
      'Как связаны картинки:',
      '  actor.imageResource = id ресурса',
      '  actor.image         = res://<id ресурса>',
      '  resource.file       = путь внутри архива',
      '  При импорте байты читаются из resources/ и связь',
      '  восстанавливается по id, пути или имени файла.',
      '',
      'Проект:',
      '  schemaVersion : ' + SCHEMA_VERSION,
      '  создано       : ' + manifest.createdAt,
      '  генератор     : ' + manifest.app.name + ' ' + manifest.app.version,
      '  сжатие        : ' + manifest.compression,
      '  сцена         : ' + manifest.stage.w + 'x' + manifest.stage.h,
      '',
      'Состав:',
      '  актёры     : ' + manifest.counts.actors,
      '  блоки      : ' + manifest.counts.blocks,
      '  переменные : ' + manifest.counts.vars,
      '  списки     : ' + manifest.counts.lists,
      '  картинки   : ' + pack.assets.length + ' (' + kb(total) + ')',
      '  тексты     : ' + manifest.counts.texts,
      '  свои блоки : ' + manifest.counts.customBlocks,
      ''
    ];

    if (pack.skipped && pack.skipped.length) {
      lines.push('Ресурсы без байтов (пропущены): ' + pack.skipped.join(', '));
      lines.push('Открой панель «Ресурсы» и вшей их заново.');
      lines.push('');
    }
    if (pack.external.length) {
      lines.push('Внешние ссылки (нужен интернет при загрузке):');
      for (i = 0; i < pack.external.length; i++) lines.push('  ' + pack.external[i]);
      lines.push('');
    }
    if (manifest.counts.customBlocks) {
      lines.push('ВНИМАНИЕ: проект содержит свои блоки на JavaScript.');
      lines.push('Загружай только то, чему доверяешь.');
      lines.push('');
    }
    lines.push('Что-то на нелегальном. Но формат — честный.');
    return lines.join('\n');
  }

  /* ============================================================
     Скачивание — переживает потерю жеста
     ============================================================ */

  function injectDownloadStyles() {
    if (document.getElementById('ps-slop-dl-style')) return;
    var css = [
      '#psSlopDownload {',
      '  position: fixed; left: 50%; bottom: 96px; transform: translateX(-50%);',
      '  z-index: 2600; display: none; align-items: center; gap: 10px;',
      '  max-width: 92vw; padding: 11px 14px; border-radius: 12px;',
      '  border: 1px solid rgba(181,139,61,0.6);',
      '  background: linear-gradient(180deg, rgba(30,25,16,0.98), rgba(18,15,10,0.98));',
      '  box-shadow: 0 18px 44px rgba(0,0,0,0.55);',
      '  color: #ffe7b8; font: 12px Tahoma, Verdana, sans-serif;',
      '}',
      '#psSlopDownload.open { display: flex; }',
      '#psSlopDownload .ps-dl-name {',
      '  max-width: 46vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;',
      '  font-family: Consolas, "Courier New", monospace; color: #ffe7b8;',
      '}',
      '#psSlopDownload a, #psSlopDownload button {',
      '  min-height: 32px; padding: 7px 12px; border-radius: 8px; cursor: pointer;',
      '  border: 1px solid rgba(181,139,61,0.7); background: rgba(181,139,61,0.24);',
      '  color: #fff8e8; font: bold 12px Tahoma, Verdana, sans-serif; text-decoration: none;',
      '  display: inline-flex; align-items: center; white-space: nowrap;',
      '}',
      '#psSlopDownload a:hover, #psSlopDownload button:hover { background: rgba(181,139,61,0.42); }',
      '#psSlopDownload .ps-dl-close {',
      '  border-color: #3a4152; background: rgba(58,65,82,0.4); color: #aab3c5; min-width: 32px;',
      '}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'ps-slop-dl-style';
    st.type = 'text/css';
    if (st.styleSheet) st.styleSheet.cssText = css;
    else st.appendChild(document.createTextNode(css));
    document.head.appendChild(st);
  }

  function downloadBar() {
    injectDownloadStyles();
    var el = U.$('psSlopDownload');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'psSlopDownload';
    el.innerHTML =
      '<span class="ps-dl-name" id="psDlName">файл</span>' +
      '<a id="psDlLink" href="#" download>Скачать</a>' +
      '<button type="button" class="ps-dl-close" id="psDlClose">×</button>';
    document.body.appendChild(el);
    U.addEvent(U.$('psDlClose'), 'click', function () {
      U.removeClass(el, 'open');
    });
    return el;
  }

  function triggerClick(a) {
    try {
      if (typeof a.click === 'function') { a.click(); return true; }
      var evt = document.createEvent('HTMLEvents');
      evt.initEvent('click', true, false);
      a.dispatchEvent(evt);
      return true;
    } catch (e) { return false; }
  }

  function offerDownload(filename, payload, mime) {
    var isBytes = payload && payload.BYTES_PER_ELEMENT === 1;
    var bar = downloadBar();
    var link = U.$('psDlLink');
    var nameEl = U.$('psDlName');
    var size = isBytes ? payload.length : utf8(payload).length;

    if (lastExport && lastExport.url && window.URL && URL.revokeObjectURL) {
      try { URL.revokeObjectURL(lastExport.url); } catch (e) {}
    }
    lastExport = { name: filename, payload: payload, mime: mime, url: null, size: size };

    var blobUrl = null;
    try {
      if (window.Blob && window.URL && URL.createObjectURL) {
        var blob = isBytes
          ? new Blob([payload], { type: mime || 'application/zip' })
          : new Blob([payload], { type: (mime || 'application/json') + ';charset=utf-8' });
        blobUrl = URL.createObjectURL(blob);
        lastExport.url = blobUrl;
      }
    } catch (e2) {}

    if (!blobUrl) {
      try {
        blobUrl = isBytes
          ? 'data:application/zip;base64,' + bytesToB64(payload)
          : 'data:application/json;charset=utf-8,' + encodeURIComponent(payload);
      } catch (e3) {
        blobUrl = null;
      }
    }

    if (nameEl) nameEl.innerHTML = U.escapeHtml(filename + ' · ' + kb(size));

    if (blobUrl && link) {
      link.href = blobUrl;
      link.setAttribute('download', filename);
      U.addClass(bar, 'open');
      triggerClick(link);
      return true;
    }

    if (link) { link.removeAttribute('href'); link.innerHTML = 'Недоступно'; }
    U.addClass(bar, 'open');
    return false;
  }

  io.downloadLast = function () {
    if (!lastExport) { toast('Нечего скачивать'); return false; }
    return offerDownload(lastExport.name, lastExport.payload, lastExport.mime);
  };

  io.getLastExport = function () { return lastExport; };

  /* ============================================================
     EXPORT
     ============================================================ */

  function beginExport() {
    if (exporting) return false;
    exporting = true;
    if (exportWatchdog) clearTimeout(exportWatchdog);
    exportWatchdog = setTimeout(function () {
      exportWatchdog = null;
      if (!exporting) return;
      exporting = false;
      status('экспорт завис — сброшено, попробуй снова');
      toast('Экспорт не успел завершиться. Флаг сброшен.');
    }, 90000);
    return true;
  }

  function endExport() {
    exporting = false;
    if (exportWatchdog) { clearTimeout(exportWatchdog); exportWatchdog = null; }
  }

  function embedStep(project, cb) {
    var fired = false;
    function once(rep) { if (fired) return; fired = true; cb(rep); }

    var empty = { total: 0, embedded: 0, failed: 0, urls: [], reasons: [], skipped: true };

    var on = !PS.assets || !PS.assets.embedEnabled || PS.assets.embedEnabled();
    if (!on || !PS.assets || !PS.assets.embedProjectExternals) { once(empty); return; }

    var guard = setTimeout(function () { once(empty); }, 25000);
    try {
      PS.assets.embedProjectExternals(project, function (i, n) {
        status('вшивание картинок ' + i + '/' + n + '…');
      }, function (rep) {
        clearTimeout(guard);
        once(rep || empty);
      });
    } catch (e) {
      clearTimeout(guard);
      once(empty);
    }
  }

  io.exportProjectJSON = function () {
    if (M.running) { status('сначала останови запуск'); return; }
    if (!beginExport()) { status('экспорт уже идёт'); return; }

    var project;
    try {
      project = deepClone(io.serializeProject());
      normalize(project);
    } catch (e) {
      endExport();
      status('ошибка подготовки');
      alert('Ошибка подготовки: ' + e.message);
      return;
    }

    status('подготовка JSON…');
    embedStep(project, function () {
      try {
        var json = toJson(project, true);
        var ok = offerDownload('pocket-slop_' + stamp() + '.json', json, 'application/json');
        status(ok ? ('plain-JSON · ' + kb(utf8(json).length)) : 'нажми «Скачать» внизу');
      } catch (e2) {
        status('ошибка экспорта');
        alert('Ошибка экспорта: ' + e2.message);
      }
      endExport();
    });
  };

  io.exportProject = function (opts) {
    opts = opts || {};
    if (opts.json) return io.exportProjectJSON();

    if (M.running) { status('сначала останови запуск'); return; }
    if (!beginExport()) { status('экспорт уже идёт'); return; }

    var project;
    try {
      project = deepClone(io.serializeProject());
      normalize(project);
    } catch (e) {
      endExport();
      status('ошибка подготовки архива');
      alert('Ошибка подготовки: ' + e.message);
      return;
    }

    status('проверка картинок…');

    embedStep(project, function (embedReport) {
      var pack;
      try {
        pack = prepareArchive(project);
      } catch (e2) {
        endExport();
        status('ошибка упаковки');
        alert('Ошибка упаковки: ' + e2.message);
        return;
      }

      status('упаковка .slop…');

      buildPreview(function (previewBytes) {
        try {
          var st = pack.project.state || {};
          var size = stageSize();
          var counts = {
            actors: (st.actors || []).length,
            blocks: (st.blocks || []).length,
            vars: (st.vars || []).length,
            lists: (st.lists || []).length,
            resources: pack.assets.length,
            texts: (st.texts || []).length,
            customBlocks: (st.customBlocks || []).length
          };

          var body = [{ name: ENTRY, data: utf8(toJson(pack.project, true)), deflate: true }];
          if (previewBytes && previewBytes.length) body.push({ name: 'preview.png', data: previewBytes });
          for (var i = 0; i < pack.assets.length; i++) {
            body.push({ name: pack.assets[i].path, data: pack.assets[i].bytes });
          }

          var canDef = !!(PS.zip && PS.zip.canDeflate && PS.zip.canDeflate());
          var manifest = {
            format: ARCHIVE_FORMAT,
            archiveVersion: ARCHIVE_VERSION,
            schemaVersion: SCHEMA_VERSION,
            projectFormat: FORMAT,
            projectVersion: VERSION,
            entry: ENTRY,
            compression: canDef ? 'deflate/store' : 'store',
            createdAt: isoDate(),
            app: { name: 'Pocket Slop', version: APP_VERSION },
            stage: size,
            counts: counts,
            externalUrls: pack.external,
            skippedResources: pack.skipped,
            embedReport: {
              total: embedReport.total, embedded: embedReport.embedded,
              failed: embedReport.failed, skipped: !!embedReport.skipped
            },
            hasPreview: !!(previewBytes && previewBytes.length),
            files: []
          };

          for (var j = 0; j < body.length; j++) {
            manifest.files.push({
              path: body[j].name,
              size: body[j].data.length,
              crc32: crc32(body[j].data).toString(16)
            });
          }

          var files = [
            { name: 'manifest.json', data: utf8(toJson(manifest, true)), deflate: true },
            body[0]
          ];
          for (var k = 1; k < body.length; k++) files.push(body[k]);
          files.push({ name: 'README.txt', data: utf8(buildReadme(manifest, pack)), deflate: true });

          packFiles(files, function (err, bytes) {
            if (err || !bytes) {
              endExport();
              status('ошибка упаковки');
              alert('Ошибка упаковки: ' + (err ? err.message : 'пустой архив'));
              return;
            }

            var name = 'pocket-slop_' + stamp() + '.slop';
            var ok = offerDownload(name, bytes, 'application/zip');

            lastArchiveInfo = { kind: 'archive', files: files.length, size: bytes.length };

            var msg = '.slop · ' + kb(bytes.length) + ' · картинок ' + pack.assets.length;
            if (embedReport.embedded) msg += ' · вшито ' + embedReport.embedded;
            if (pack.external.length) msg += ' · ссылок ' + pack.external.length;
            if (pack.skipped.length) msg += ' · без байтов ' + pack.skipped.length;
            status(ok ? msg : (msg + ' · нажми «Скачать»'));

            if (!ok) toast('Браузер не пустил автоскачивание — жми «Скачать»');
            else if (pack.skipped.length) toast('Ресурсы без байтов: ' + pack.skipped.length);
            else if (pack.external.length) toast('Осталось ссылок: ' + pack.external.length);
            else toast('Архив собран: ' + kb(bytes.length));

            endExport();
          });
        } catch (e3) {
          endExport();
          status('ошибка экспорта');
          alert('Ошибка экспорта: ' + e3.message);
        }
      });
    });
  };

  /* ============================================================
     Разбор архива
     ============================================================ */

  function findProjectEntry(entries) {
    var i;
    for (i = 0; i < entries.length; i++) {
      if (entries[i].name === ENTRY || entries[i].name === 'project.json') return entries[i];
    }
    for (i = 0; i < entries.length; i++) {
      if (/^[^/]*\.(slop|json)$/i.test(entries[i].name) && entries[i].name !== 'manifest.json') return entries[i];
    }
    for (i = 0; i < entries.length; i++) {
      if (/\.(slop|json)$/i.test(entries[i].name) && !/manifest\.json$/i.test(entries[i].name)) return entries[i];
    }
    return null;
  }

  function fallbackResolve(project, fileMap) {
    var st = project.state || {};
    var resources = st.resources || [];
    var actors = st.actors || [];
    var byPath = {}, byStem = {}, i;

    if (fileMap) {
      for (var p in fileMap) {
        if (!Object.prototype.hasOwnProperty.call(fileMap, p)) continue;
        if (!/^resources\//i.test(p)) continue;
        byPath[p] = makeDataUrl(mimeOfPath(p), fileMap[p]);
        byStem[stemOf(p)] = byPath[p];
      }
    }

    for (i = 0; i < resources.length; i++) {
      var r = resources[i];
      if (!r) continue;
      if (isDataUrl(r.dataUrl) || isUrl(r.dataUrl)) continue;
      var got = '';
      if (isRef(r.dataUrl)) got = byPath[refBody(r.dataUrl)] || byStem[stemOf(refBody(r.dataUrl))] || '';
      if (!got && r.file) got = byPath[r.file] || byStem[stemOf(r.file)] || '';
      if (!got) got = byStem[stemOf(r.id)] || byStem[stemOf(r.name)] || '';
      if (got) r.dataUrl = got;
    }

    for (i = 0; i < actors.length; i++) {
      var a = actors[i];
      if (!a) continue;
      if (isDataUrl(a.image) || isUrl(a.image)) continue;
      var val = '';
      if (a.imageResource) {
        for (var j = 0; j < resources.length; j++) {
          if (resources[j].id == a.imageResource && resources[j].dataUrl) { val = resources[j].dataUrl; break; }
        }
      }
      if (!val && isRef(a.image)) {
        var body = refBody(a.image);
        val = byPath[body] || byStem[stemOf(body)] || '';
        if (!val) {
          for (var k = 0; k < resources.length; k++) {
            if (resources[k].id == body || stemOf(resources[k].file) == stemOf(body)) {
              val = resources[k].dataUrl || '';
              if (val) a.imageResource = resources[k].id;
              break;
            }
          }
        }
      }
      a.image = val || '';
    }
    return project;
  }

  io.parseArchiveBuffer = function (buffer, cb) {
    var u8 = buffer && buffer.BYTES_PER_ELEMENT === 1 ? buffer : new Uint8Array(buffer);

    if (!looksZip(u8)) {
      try {
        var obj = parseJson(unUtf8(u8));
        archiveBytes = {};
        if (PS.assets && PS.assets.setArchiveFiles) PS.assets.setArchiveFiles(null);
        if (PS.assets && PS.assets.resolveProject) PS.assets.resolveProject(obj, null);
        else fallbackResolve(obj, null);
        cb(null, obj, { kind: 'json', files: 1, size: u8.length, resources: 0 });
      } catch (e) {
        cb('Не удалось прочитать файл: ни ZIP-архив, ни JSON.');
      }
      return;
    }

    var entries;
    try { entries = unpackFiles(u8); }
    catch (e2) { return cb('Архив повреждён: ' + e2.message); }

    var entry = findProjectEntry(entries);
    if (!entry) return cb('В архиве нет project.slop.');

    var project;
    try { project = parseJson(unUtf8(entry.data)); }
    catch (e3) { return cb('project.slop внутри архива не является корректным JSON.'); }

    var fileMap = {}, resCount = 0;
    archiveBytes = {};
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].name === entry.name) continue;
      fileMap[entries[i].name] = entries[i].data;
      if (/^resources\//i.test(entries[i].name)) {
        resCount++;
        archiveBytes[entries[i].name] = entries[i].data;
      }
    }

    var manifest = null;
    if (fileMap['manifest.json']) {
      try { manifest = parseJson(unUtf8(fileMap['manifest.json'])); } catch (e4) {}
    }

    try {
      if (PS.assets && PS.assets.setArchiveFiles) PS.assets.setArchiveFiles(fileMap);
      if (PS.assets && PS.assets.resolveProject) PS.assets.resolveProject(project, fileMap);
      else fallbackResolve(project, fileMap);
    } catch (e5) {
      return cb('Не удалось восстановить ресурсы: ' + e5.message);
    }

    cb(null, project, {
      kind: 'archive', files: entries.length, size: u8.length,
      resources: resCount, manifest: manifest, hasPreview: !!fileMap['preview.png']
    });
  };

  /* ============================================================
     Reset / load
     ============================================================ */

  function resetProject() {
    if (M.running) return false;
    if (ed.cancelDrag) ed.cancelDrag();

    if (M.dragState) {
      if (ed.onDragMove) U.removeEvent(document, 'mousemove', ed.onDragMove);
      if (ed.onDragUp) U.removeEvent(document, 'mouseup', ed.onDragUp);
      M.dragState = null;
    }
    if (PS.runtime && PS.runtime.clearTimers) PS.runtime.clearTimers();

    var i, id, b;
    for (i = 0; i < M.actors.length; i++) ed.removeActorDom(M.actors[i]);
    for (id in M.blocks) {
      b = M.blocks[id];
      if (b && b.el && b.el.parentNode) b.el.parentNode.removeChild(b.el);
    }

    var ws = U.$('workspace');
    if (ws) U.clearChildren(ws);

    var stage = U.$('stage');
    if (stage) {
      U.clearChildren(stage);
      var monitorLayer = document.createElement('div');
      monitorLayer.id = 'monitorLayer';
      stage.appendChild(monitorLayer);
    }

    M.actors = [];
    M.blocks = {};
    M.vars = [];
    M.lists = [];
    M.resources = [];
    M.selectedActorId = null;
    M.selectedBlockId = null;
    M.selectedListId = null;
    M.snapshot = null;

    if (ed.invalidateMetrics) ed.invalidateMetrics();
    return true;
  }

  function ensureBlockValues(b, def) {
    for (var i = 0; i < def.parts.length; i++) {
      var p = def.parts[i];
      if (typeof p !== 'string' && b.values[p.key] === undefined) b.values[p.key] = p.value;
    }
  }

  function loadResource(data) {
    var r = {
      id: String(data.id || ('r' + M.nextResourceId)),
      name: data.name || 'resource',
      dataUrl: data.dataUrl || '',
      file: data.file || ''
    };
    M.resources.push(r);
    M.nextResourceId = bump(M.nextResourceId, 'r', r.id);
    return r;
  }

  function loadActor(data) {
    var a = {
      id: String(data.id || ('a' + M.nextActorId)),
      name: data.name || 'Актёр',
      x: U.num(data.x), y: U.num(data.y),
      direction: U.normDir(U.num(data.direction || 90)),
      visible: data.visible !== false,
      image: data.image || '',
      imageResource: data.imageResource || '',
      say: data.say || '',
      artOffset: U.num(data.artOffset),
      size: U.clamp(U.num(data.size || 100), 10, 500),
      layer: U.num(data.layer),
      pressed: false,
      el: null, imgEl: null, fallbackEl: null, speechEl: null
    };
    M.actors.push(a);
    ed.createActorDom(a);
    if (!M.selectedActorId) M.selectedActorId = a.id;
    M.nextActorId = bump(M.nextActorId, 'a', a.id);
    return a;
  }

  function loadBlock(data) {
    var def = M.BLOCK_DEFS[data.defId];
    if (!def) return null;
    var id = String(data.id || ('b' + M.nextBlockId));

    var b = {
      id: id, defId: data.defId, actorId: String(data.actorId || ''),
      x: U.num(data.x), y: U.num(data.y), values: data.values || {},
      next: data.next || null, prev: data.prev || null, el: null
    };

    if (!M.getActorById(b.actorId)) {
      b.actorId = M.selectedActorId || (M.actors.length ? M.actors[0].id : '');
    }

    ensureBlockValues(b, def);
    M.blocks[id] = b;

    var el = document.createElement('div');
    el.id = id;
    el.setAttribute('data-block-id', id);
    el.className = 'block ' + def.cls + (def.hat ? ' hat' : '');
    el.style.left = b.x + 'px';
    el.style.top = b.y + 'px';
    el.innerHTML = ed.buildBlockHtml(b);
    if (b.actorId != M.selectedActorId) el.style.display = 'none';

    b.el = el;
    var ws = U.$('workspace');
    if (ws) ws.appendChild(el);

    ed.bindBlockInputs(b);
    ed.bindBlockMouse(b);

    M.nextBlockId = bump(M.nextBlockId, 'b', id);
    return b;
  }

  function loadVar(data) {
    var v = {
      id: String(data.id || ('v' + M.nextVarId)),
      name: data.name || 'var',
      value: data.value === undefined ? 0 : data.value,
      visible: data.visible !== false,
      owner: data.owner || 'global'
    };
    M.vars.push(v);
    M.nextVarId = bump(M.nextVarId, 'v', v.id);
    return v;
  }

  function loadList(data) {
    var l = {
      id: String(data.id || ('l' + M.nextListId)),
      name: data.name || 'list',
      items: U.isArray(data.items) ? data.items : [],
      owner: data.owner || 'global'
    };
    M.lists.push(l);
    M.nextListId = bump(M.nextListId, 'l', l.id);
    return l;
  }

  function validateProject(obj) {
    return !!(obj && obj.format === FORMAT && obj.state);
  }

  function sanitizeBlockLinks() {
    var id, b;
    for (id in M.blocks) {
      b = M.blocks[id];
      if (!b) continue;
      b.next = (b.next && M.blocks[b.next] && M.blocks[b.next].actorId == b.actorId) ? M.blocks[b.next].id : null;
      b.prev = (b.prev && M.blocks[b.prev] && M.blocks[b.prev].actorId == b.actorId) ? M.blocks[b.prev].id : null;
    }
    for (id in M.blocks) if (M.blocks[id]) M.blocks[id].prev = null;
    for (id in M.blocks) {
      b = M.blocks[id];
      if (b && b.next && M.blocks[b.next]) M.blocks[b.next].prev = b.id;
    }
  }

  io.importProjectData = function (obj, silent) {
    if (M.running) { status('сначала останови запуск'); return false; }

    if (!validateProject(obj)) {
      if (!silent) alert('Это не проект Pocket Slop (.slop).');
      return false;
    }
    if (!resetProject()) return false;

    var st = obj.state || {};
    var i, j;

    if (st.resources) for (i = 0; i < st.resources.length; i++) loadResource(st.resources[i]);
    if (st.actors) for (i = 0; i < st.actors.length; i++) loadActor(st.actors[i]);

    if (!M.actors.length) {
      loadActor({ id: 'a1', name: 'Актёр 1', x: 80, y: 60, direction: 90, visible: true });
    }

    if (st.vars) for (i = 0; i < st.vars.length; i++) loadVar(st.vars[i]);
    if (st.lists) for (i = 0; i < st.lists.length; i++) loadList(st.lists[i]);
    if (st.blocks) for (i = 0; i < st.blocks.length; i++) loadBlock(st.blocks[i]);

    sanitizeBlockLinks();

    if (!M.selectedActorId && M.actors.length) M.selectedActorId = M.actors[0].id;

    /* привязка картинок по id до первой отрисовки */
    for (i = 0; i < M.actors.length; i++) {
      var a = M.actors[i];
      if (!a.imageResource) continue;
      for (j = 0; j < M.resources.length; j++) {
        if (M.resources[j].id == a.imageResource && M.resources[j].dataUrl) {
          a.image = M.resources[j].dataUrl;
          break;
        }
      }
    }

    if (PS.assets && PS.assets.repairAll) { try { PS.assets.repairAll(); } catch (e) {} }

    ed.renderResources();
    ed.renderActorList();
    if (M.selectedActorId) ed.selectActor(M.selectedActorId);

    if (PS.assets && PS.assets.forceRefresh) PS.assets.forceRefresh();
    else ed.renderStage();

    ed.renderMonitors();
    M.captureBaseline();

    return true;
  };

  /* ============================================================
     Чтение
     ============================================================ */

  io.readProjectFile = function (file, cb) {
    if (!file) return;
    if (!window.FileReader) return cb('Браузер не умеет читать файлы. Нужен Firefox 52 ESR или новее.');

    var fr = new FileReader();
    fr.onload = function (ev) {
      var buf = ev && ev.target ? ev.target.result : fr.result;
      io.parseArchiveBuffer(buf, cb);
    };
    fr.onerror = function () { cb('Ошибка чтения файла.'); };

    try { fr.readAsArrayBuffer(file); }
    catch (e) { cb('Не удалось прочитать файл: ' + e.message); }
  };

  io.readFileAsText = function (file, cb) {
    io.readProjectFile(file, function (err, obj) { cb(err, obj); });
  };

  function applyImport(obj, info, silent) {
    var ok = io.importProjectData(obj, silent);
    if (!ok) return false;

    lastArchiveInfo = info || null;

    var stats = (PS.assets && PS.assets.imageStats)
      ? PS.assets.imageStats()
      : { total: M.actors.length, ok: 0, broken: 0, external: 0 };

    if (!PS.assets || !PS.assets.imageStats) {
      stats.ok = 0;
      for (var i = 0; i < M.actors.length; i++) if (M.actors[i].image) stats.ok++;
      stats.broken = stats.total - stats.ok;
    }

    var imgPart = stats.total ? (' · картинки ' + stats.ok + '/' + stats.total) : '';

    if (info && info.kind === 'archive') {
      status('архив · ' + info.files + ' файлов · ресурсов ' + info.resources + imgPart);
    } else {
      status('plain-JSON .slop' + imgPart);
    }

    if (!silent) {
      if (info && info.kind === 'archive') toast('Архив загружен: ' + kb(info.size));
      else toast('Проект загружен');
    }

    setTimeout(function () {
      if (PS.assets && PS.assets.repairAll) {
        var n = PS.assets.repairAll();
        if (n) {
          if (ed.renderStage) ed.renderStage();
          if (PS.assets.renderPanel) PS.assets.renderPanel(true);
          M.captureBaseline();
        }
      }
    }, 60);

    return true;
  }

  io.bindImportFile = function (input) {
    if (!input) return;
    U.addEvent(input, 'change', function (e) {
      var t = U.getTarget(e);
      var files = t.files;
      if (!files || !files.length) return;
      if (M.running) { status('сначала останови запуск'); t.value = ''; return; }

      status('чтение .slop…');
      io.readProjectFile(files[0], function (err, obj, info) {
        if (err) { alert(err); status('импорт не удался'); t.value = ''; return; }
        applyImport(obj, info, false);
        t.value = '';
      });
    });
  };

  io.loadProjectUrl = function (url, cb) {
    var finished = false;
    function finish(ok) { if (finished) return; finished = true; if (cb) cb(ok); }

    var xhr = null;
    try {
      if (window.XMLHttpRequest) xhr = new XMLHttpRequest();
      else if (window.ActiveXObject) xhr = new ActiveXObject('Microsoft.XMLHTTP');
    } catch (e) { return finish(false); }
    if (!xhr) return finish(false);

    var binary = false;
    try {
      xhr.open('GET', url, true);
      if ('responseType' in xhr) {
        try { xhr.responseType = 'arraybuffer'; binary = true; } catch (e2) { binary = false; }
      }
      if (!binary && xhr.overrideMimeType) xhr.overrideMimeType('text/plain; charset=x-user-defined');

      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        var okStatus = (xhr.status >= 200 && xhr.status < 300) || xhr.status === 0;
        if (!okStatus) return finish(false);

        var u8 = null;
        try {
          if (binary && xhr.response) u8 = new Uint8Array(xhr.response);
          else if (xhr.responseText) {
            var s = xhr.responseText;
            u8 = new Uint8Array(s.length);
            for (var i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i) & 0xFF;
          }
        } catch (e3) { u8 = null; }

        if (!u8 || !u8.length) return finish(false);

        io.parseArchiveBuffer(u8, function (err, obj, info) {
          if (err) return finish(false);
          finish(applyImport(obj, info, true));
        });
      };
      xhr.send(null);
    } catch (e4) { finish(false); }
  };

  /* ============================================================
     Очистка
     ============================================================ */

  io.clearProject = function () {
    if (M.running) { status('сначала останови запуск'); return false; }
    if (!confirm('Очистить весь проект?\n\nБудут удалены:\n- актёры\n- блоки\n- переменные\n- списки\n- тексты\n- изображения\n- текущая сцена')) return false;

    if (PS.runtime && PS.runtime.stopExecutionOnly) PS.runtime.stopExecutionOnly();
    if (!resetProject()) return false;

    archiveBytes = {};
    if (PS.assets && PS.assets.setArchiveFiles) PS.assets.setArchiveFiles(null);
    if (PS.blockPack && PS.blockPack.clearTexts) PS.blockPack.clearTexts(false);
    if (PS.functions && PS.functions.clearEnvs) PS.functions.clearEnvs();
    if (PS.god && PS.god.resetExtras) PS.god.resetExtras();
    if (PS.qol && PS.qol.clearClipboard) PS.qol.clearClipboard();

    M.http = M.http || { byActor: {}, active: [] };
    M.http.byActor = {};
    M.http.active = [];

    M.nextActorId = 1; M.nextBlockId = 1; M.nextVarId = 1;
    M.nextListId = 1; M.nextResourceId = 1;
    if (typeof M.nextTextId !== 'undefined') M.nextTextId = 1;
    if (typeof M.nextEnvId !== 'undefined') M.nextEnvId = 1;

    M.running = false; M.runToken = 0; M.activeRuns = 0; M.timers = [];
    M.snapshot = null; M.suppressBaselineUpdate = false;
    M.selectedActorId = null; M.selectedBlockId = null; M.selectedListId = null;
    M.dragState = null;

    M.input = M.input || { keys: {} };
    M.input.keys = {};
    M.mouse = M.mouse || { x: 0, y: 0, pressed: false };
    M.mouse.x = 0; M.mouse.y = 0; M.mouse.pressed = false;

    M.runningScripts = {};
    M.frameTimer = null;
    M.initialRemaining = 0;
    M.eventMode = false;
    M.whileMode = false;
    M.hatCache = null;

    lastArchiveInfo = null;

    var newActor = ed.createActor('Актёр 1', 80, 60, 0);
    M.selectedActorId = newActor.id;

    ed.renderActorList();
    ed.renderVars();
    ed.renderLists();
    ed.updateActorUI();
    ed.updateWorkspaceVisibility();
    ed.layoutActorStacks(M.selectedActorId);
    ed.renderStage();
    ed.renderMonitors();
    ed.renderResources();

    if (PS.blockPack) {
      if (PS.blockPack.renderTexts) PS.blockPack.renderTexts();
      if (PS.blockPack.renderTextList) PS.blockPack.renderTextList();
      if (PS.blockPack.refreshTextSelects) PS.blockPack.refreshTextSelects();
    }
    if (PS.assets && PS.assets.renderPanel) PS.assets.renderPanel(true);

    M.captureBaseline();
    ed.setStageVisible(false);
    status('проект полностью очищен');
    return true;
  };

  /* ============================================================
     Drag & drop импорт
     ============================================================ */

  function injectDropStyles() {
    if (document.getElementById('ps-slop-drop-style')) return;
    var css = [
      '#psSlopDrop{position:fixed;inset:0;z-index:2400;display:none;align-items:center;justify-content:center;',
      'background:radial-gradient(circle at 50% 45%,rgba(122,162,247,.16),rgba(7,9,13,.9) 62%)}',
      '#psSlopDrop.open{display:flex}',
      '#psSlopDrop .ps-drop-card{padding:26px 34px;border:2px dashed #7aa2f7;border-radius:20px;',
      'background:rgba(18,21,29,.94);box-shadow:0 26px 70px rgba(0,0,0,.55);text-align:center;color:#e6ebf7;',
      'font:14px Tahoma,Verdana,sans-serif;max-width:88vw}',
      '#psSlopDrop .ps-drop-mark{display:inline-block;margin-bottom:12px;padding:7px 14px;border-radius:999px;',
      'border:1px solid rgba(181,139,61,.5);background:rgba(181,139,61,.16);color:#ffe7b8;font-weight:bold;letter-spacing:.6px}',
      '#psSlopDrop .ps-drop-title{font-size:19px;font-weight:bold;margin-bottom:7px}',
      '#psSlopDrop .ps-drop-sub{color:#9aa5b8;font-size:13px;line-height:1.5}',
      '#psSlopDrop .ps-drop-sub b{color:#cfd8ff}',
      '.ps-slop-hint{margin:6px 10px 0;padding:7px 9px;border:1px solid #262b36;border-left:3px solid #b58b3d;',
      'border-radius:8px;background:rgba(12,15,22,.7);color:#8e96a5;font:11px Tahoma,Verdana,sans-serif;line-height:1.45}',
      '.ps-slop-hint b{color:#cfd8ff}'
    ].join('');
    var style = document.createElement('style');
    style.id = 'ps-slop-drop-style';
    style.type = 'text/css';
    if (style.styleSheet) style.styleSheet.cssText = css;
    else style.appendChild(document.createTextNode(css));
    document.head.appendChild(style);
  }

  function ensureDropOverlay() {
    var el = U.$('psSlopDrop');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'psSlopDrop';
    el.innerHTML =
      '<div class="ps-drop-card">' +
        '<div class="ps-drop-mark">.SLOP</div>' +
        '<div class="ps-drop-title">Отпусти — проект откроется</div>' +
        '<div class="ps-drop-sub">ZIP-контейнер или старый JSON.<br>' +
        'Картинки достанутся из <b>resources/</b> и привяжутся по id.</div>' +
      '</div>';
    document.body.appendChild(el);
    return el;
  }

  function hasFiles(dt) {
    if (!dt) return false;
    if (dt.types) {
      for (var i = 0; i < dt.types.length; i++) if (String(dt.types[i]) === 'Files') return true;
      return false;
    }
    return !!(dt.files && dt.files.length);
  }

  function bindDropImport() {
    if (dropBound) return;
    dropBound = true;
    injectDropStyles();

    var overlay = ensureDropOverlay();
    var depth = 0;

    function show() { U.addClass(overlay, 'open'); }
    function hide() { depth = 0; U.removeClass(overlay, 'open'); }

    U.addEvent(window, 'dragenter', function (e) {
      e = e || window.event;
      if (!hasFiles(e.dataTransfer)) return;
      depth++; show();
    });
    U.addEvent(window, 'dragover', function (e) {
      e = e || window.event;
      if (!hasFiles(e.dataTransfer)) return;
      U.preventDefault(e);
      try { e.dataTransfer.dropEffect = 'copy'; } catch (err) {}
      show();
    });
    U.addEvent(window, 'dragleave', function () { depth--; if (depth <= 0) hide(); });

    U.addEvent(window, 'drop', function (e) {
      e = e || window.event;
      var dt = e.dataTransfer;
      if (!hasFiles(dt)) { hide(); return; }

      var files = dt.files, target = null;
      for (var i = 0; i < files.length; i++) {
        if (/\.(slop|zip|json)$/i.test(files[i].name || '')) { target = files[i]; break; }
      }
      if (!target) { hide(); return; }

      U.preventDefault(e);
      hide();

      if (M.running) { status('сначала останови запуск'); return; }
      status('чтение ' + (target.name || '.slop') + '…');
      io.readProjectFile(target, function (err, obj, info) {
        if (err) { alert(err); status('импорт не удался'); return; }
        applyImport(obj, info, false);
      });
    });

    U.addEvent(window, 'blur', hide);
  }

  function injectArchiveHint() {
    if (U.$('psSlopHint')) return;
    var sel = U.$('resourceSelect');
    if (!sel || !sel.parentNode) return;
    var hint = document.createElement('div');
    hint.id = 'psSlopHint';
    hint.className = 'ps-slop-hint';
    hint.innerHTML =
      '<b>.slop</b> — ZIP: manifest, project.slop, resources/, preview.png.<br>' +
      'Если файл не скачался сам — внизу появится кнопка <b>Скачать</b>.<br>' +
      '<b>Shift + Экспорт</b> — старый plain-JSON.';
    sel.parentNode.appendChild(hint);
  }

  /* ============================================================
     Topbar
     ============================================================ */

  io.setupTopbar = function () {
    if (topbarBound) return;

    var exportBtn = U.$('exportBtn');
    var importBtn = U.$('importBtn');
    var importFile = U.$('importFile');
    var clearProjectBtn = U.$('clearProjectBtn');

    if (exportBtn) {
      exportBtn.title = 'Экспорт .slop (ZIP). Shift + клик — plain-JSON';
      U.addEvent(exportBtn, 'click', function (e) {
        e = e || window.event;
        U.preventDefault(e);
        io.exportProject({ json: !!e.shiftKey });
      });
    }

    if (importBtn && importFile) {
      importBtn.title = 'Импорт .slop (ZIP или JSON). Можно перетащить файл в окно';
      U.addEvent(importBtn, 'click', function (e) {
        e = e || window.event;
        U.preventDefault(e);
        if (M.running) { status('сначала останови запуск'); return; }
        importFile.click();
      });
    }

    if (importFile) {
      importFile.setAttribute('accept', '.slop,.zip,.json,application/zip,application/json,text/plain');
      io.bindImportFile(importFile);
    }

    if (clearProjectBtn) {
      U.addEvent(clearProjectBtn, 'click', function (e) {
        e = e || window.event;
        U.preventDefault(e);
        io.clearProject();
      });
    }

    bindDropImport();
    injectDropStyles();
    injectDownloadStyles();
    injectArchiveHint();

    topbarBound = true;
  };

  io.getArchiveInfo = function () { return lastArchiveInfo; };
  io.isExporting = function () { return exporting; };
  io.resetExportLock = function () { endExport(); status('блокировка экспорта снята'); };
  io.ARCHIVE_FORMAT = ARCHIVE_FORMAT;
  io.ARCHIVE_VERSION = ARCHIVE_VERSION;
  io.SCHEMA_VERSION = SCHEMA_VERSION;

})(window.PS = window.PS || {});