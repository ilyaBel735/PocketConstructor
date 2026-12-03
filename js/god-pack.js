/* ============================================================
   Pocket Slop — god-pack.js  (compact rewrite)
   Датчики, строки, цвета, перо, частицы, камера, звук,
   хранилище, отладка + расширения списков/физики.
   ES5, без модулей. Windows 7. API PS.god сохранён.
   ============================================================ */
(function (PS) {
  var U = PS.util, M = PS.model, ed = PS.editor, rt = PS.runtime, X = PS.expr, io = PS.io;
  if (!U || !M || !ed || !rt || !X) return;
  if (M.__psGodPatched) return;
  M.__psGodPatched = true;
  M.exprFunctions = M.exprFunctions || {};

  var god = PS.god = {};
  function now() { return Date.now ? Date.now() : +new Date(); }

  var gs = M.godState || {
    pen: { down: true, color: '#ffffff', size: 3, last: null, canvas: null, ctx: null },
    particles: [], nextParticleId: 1, particleGravityY: 0.08,
    camera: { x: 0, y: 0, zoom: 1, shake: 0, follow: null },
    sound: { ctx: null, master: null, volume: 0.18, active: [] },
    stats: { started: now(), frames: 0, total: 0, fps: 0, lastFps: now() },
    storagePrefix: 'pocket-slop:', frameTimer: null, listenersInstalled: false
  };
  if (typeof gs.stats.total === 'undefined') gs.stats.total = 0;
  M.godState = gs;

  /* ---------- styles / categories ---------- */
  var CAT_COLORS = {
    sensing: '#4d7c5f', string: '#b48ead', color: '#cf6a5e', pen: '#b58b3d',
    particles: '#a96a43', camera: '#3f6692', sound: '#665c94', storage: '#2f5d63', debug: '#5d2f35'
  };
  function injectStyles() {
    if (document.getElementById('ps-god-style')) return;
    var css = [];
    for (var cat in CAT_COLORS) {
      if (!Object.prototype.hasOwnProperty.call(CAT_COLORS, cat)) continue;
      var c = CAT_COLORS[cat];
      css.push('.block.cat-' + cat + ', .palette-block.cat-' + cat + ' { background: ' + c + ' !important; }');
      css.push('.block.cat-' + cat + ' .block-tab { background: ' + c + ' !important; }');
      css.push('.pc-' + cat + ' { border-left-color: ' + c + ' !important; }');
    }
    css.push('#psPenCanvas { position: absolute; left: 0; top: 0; pointer-events: none; z-index: 5; }');
    css.push('#psParticleLayer { position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; z-index: 350; }');
    css.push('.ps-particle { position: absolute; border-radius: 50%; pointer-events: none; }');
    var style = document.createElement('style');
    style.id = 'ps-god-style'; style.type = 'text/css';
    if (style.styleSheet) style.styleSheet.cssText = css.join('\n');
    else style.appendChild(document.createTextNode(css.join('\n')));
    document.head.appendChild(style);
  }
  injectStyles();

  function addCategory(id, title) {
    for (var i = 0; i < M.CATEGORIES.length; i++) if (M.CATEGORIES[i].id == id) return;
    M.CATEGORIES.push({ id: id, title: title });
  }
  addCategory('sensing', 'Датчики'); addCategory('string', 'Строки'); addCategory('color', 'Цвета');
  addCategory('pen', 'Перо'); addCategory('particles', 'Частицы'); addCategory('camera', 'Камера');
  addCategory('sound', 'Звук'); addCategory('storage', 'Хранилище'); addCategory('debug', 'Отладка');

  /* ---------- definition helpers ---------- */
  function def(id, cat, hat, parts) {
    if (!M.BLOCK_DEFS[id]) M.BLOCK_DEFS[id] = { cat: cat, cls: 'cat-' + cat, hat: !!hat, parts: parts };
  }
  function txt(key, value, size) { return { key: key, type: 'text', value: value, size: size }; }
  function sel(key, value, options) { return { key: key, type: 'select', value: value, options: options }; }
  function col(key, value) { return { key: key, type: 'color', value: value }; }
  function vSel(key) { return { key: key || 'var', type: 'varSelect', value: '' }; }
  function vOpt(key) { return { key: key || 'var', type: 'varSelectOptional', value: '' }; }
  function lSel() { return { key: 'list', type: 'listSelect', value: '' }; }

  god.handlers = {};
  function h(id, fn) { god.handlers[id] = fn; }

  /* ---------- value helpers ---------- */
  var toBool = M.toBool || function (v) {
    if (v === true || v === false) return v;
    if (typeof v === 'number') return v !== 0;
    if (typeof v === 'string') { var s = v.toLowerCase(); return s !== '' && s !== 'false' && s !== '0'; }
    if (U.isArray(v)) return v.length > 0;
    return !!v;
  };
  function val(b, key) {
    if (rt && rt.evalBlockValue) return rt.evalBlockValue(b, key);
    return X.evalExpr(b.values[key], (M.currentEnv && M.currentEnv.actorId) || b.actorId);
  }
  function num(b, key) { return U.num(val(b, key)); }
  function txtv(b, key) { return U.displayValue(val(b, key)); }
  function raw(b, key) { return U.trim(String(b.values[key] == null ? '' : b.values[key])); }

  function actorSize(a) { return M.ACTOR_SIZE * ((a && a.size) || 100) / 100; }
  function actorCenter(a) { var s = actorSize(a); return { x: a.x + s / 2, y: a.y + s / 2 }; }
  function actorRect(a) { var s = actorSize(a); return { x: a.x, y: a.y, w: s, h: s, cx: a.x + s / 2, cy: a.y + s / 2 }; }
  function actorByName(name) {
    name = U.trim(String(name == null ? '' : name)).toLowerCase();
    for (var i = 0; i < M.actors.length; i++) if (String(M.actors[i].name || '').toLowerCase() == name) return M.actors[i];
    return null;
  }
  function overlap(a, b) {
    if (!a || !b || a == b) return false;
    var r1 = actorRect(a), r2 = actorRect(b);
    return r1.x < r2.x + r2.w && r1.x + r1.w > r2.x && r1.y < r2.y + r2.h && r1.y + r1.h > r2.y;
  }
  function renderActor(act) { ed.renderStage(); if (act && act.id == M.selectedActorId) ed.updateActorUI(); }
  function setVarValue(name, actorId, value) {
    if (!name) return;
    var v = M.findVarForActor(name, actorId); if (!v) return;
    v.value = value; ed.renderMonitors();
  }
  function getVarValue(name, actorId) { var v = M.findVarForActor(name, actorId); return v ? v.value : undefined; }
  function getList(name, actorId) { return M.findListForActor(name, actorId); }
  function toList(v, actorId) {
    if (U.isArray(v)) return v;
    if (typeof v === 'string') { var l = getList(v, actorId); if (l) return l.items; }
    return [];
  }
  function later(fn, ms, token) {
    var t = setTimeout(function () { if (M.running && token === M.runToken) fn(); }, ms);
    M.timers.push(t);
  }
  function poll(condFn, done, token, interval) {
    interval = interval || 50;
    (function check() {
      if (!M.running || token !== M.runToken || condFn()) { done(); return; }
      var t = setTimeout(check, interval);
      M.timers.push(t);
    })();
  }
  function normalizeKey(k) {
    if (rt && rt.normalizeKeyToken) return rt.normalizeKeyToken(k);
    return U.trim(String(k == null ? '' : k)).toLowerCase();
  }
  function isKeyDown(key) { var k = normalizeKey(key); return !!(M.input && M.input.keys && M.input.keys[k]); }
  function anyKeyDown() {
    if (!M.input || !M.input.keys) return false;
    for (var k in M.input.keys) if (Object.prototype.hasOwnProperty.call(M.input.keys, k) && M.input.keys[k]) return true;
    return false;
  }
  function physOf(act) {
    var p = act;
    if (PS.blockPack && PS.blockPack.phys) { p = PS.blockPack.phys(act); p.physicsEnabled = true; }
    return { p: p, mass: U.num(p.mass) > 0 ? U.num(p.mass) : 1 };
  }
  function cmpItems(a, b) {
    var na = parseFloat(a), nb = parseFloat(b);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    var sa = U.displayValue(a), sb = U.displayValue(b);
    return sa < sb ? -1 : (sa > sb ? 1 : 0);
  }
  function shuffled(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = arr[i];
      arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function unique(arr) {
    var out = [];
    for (var i = 0; i < arr.length; i++) if (U.inArray(out, arr[i]) < 0) out.push(arr[i]);
    return out;
  }

  /* ---------- pen ---------- */
  function ensurePen() {
    var stage = U.$('stage'); if (!stage) return null;
    var canvas = U.$('psPenCanvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'psPenCanvas';
      canvas.width = M.STAGE_W; canvas.height = M.STAGE_H;
      canvas.style.width = M.STAGE_W + 'px'; canvas.style.height = M.STAGE_H + 'px';
      var monitor = U.$('monitorLayer');
      if (monitor) stage.insertBefore(canvas, monitor); else stage.appendChild(canvas);
    }
    // фикс: после импорта/очистки canvas пересоздан — контекст надо взять заново
    if (gs.pen.canvas !== canvas) { gs.pen.canvas = canvas; gs.pen.ctx = null; }
    if (!gs.pen.ctx && canvas.getContext) { try { gs.pen.ctx = canvas.getContext('2d'); } catch (e) { gs.pen.ctx = null; } }
    return gs.pen.ctx;
  }
  function clearPen() {
    var ctx = ensurePen(); if (!ctx) return;
    try { ctx.clearRect(0, 0, M.STAGE_W, M.STAGE_H); } catch (e) {}
    gs.pen.last = null;
  }
  function drawDot(x, y, color, size) {
    var ctx = ensurePen(); if (!ctx) return;
    try {
      ctx.fillStyle = color || gs.pen.color;
      ctx.beginPath();
      ctx.arc(U.num(x), U.num(y), Math.max(0.5, U.num(size) / 2), 0, Math.PI * 2, false);
      ctx.fill();
    } catch (e) {}
  }
  function drawLine(x1, y1, x2, y2, color, size) {
    var ctx = ensurePen(); if (!ctx) return;
    try {
      ctx.strokeStyle = color || gs.pen.color;
      ctx.lineWidth = Math.max(0.5, U.num(size));
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(U.num(x1), U.num(y1)); ctx.lineTo(U.num(x2), U.num(y2)); ctx.stroke();
    } catch (e) {}
  }
  function drawRect(x, y, w, hh, color) {
    var ctx = ensurePen(); if (!ctx) return;
    try { ctx.fillStyle = color || gs.pen.color; ctx.fillRect(U.num(x), U.num(y), U.num(w), U.num(hh)); } catch (e) {}
  }

  /* ---------- particles ---------- */
  function ensureParticleLayer() {
    var stage = U.$('stage'); if (!stage) return null;
    var layer = U.$('psParticleLayer');
    if (!layer) {
      layer = document.createElement('div'); layer.id = 'psParticleLayer';
      var monitor = U.$('monitorLayer');
      if (monitor) stage.insertBefore(layer, monitor); else stage.appendChild(layer);
    }
    return layer;
  }
  function spawnParticle(x, y, color, size, speed, angle, lifeSec) {
    var layer = ensureParticleLayer(); if (!layer) return;
    color = color || '#ffffff';
    size = Math.max(1, U.num(size)); speed = U.num(speed); angle = U.num(angle);
    lifeSec = Math.max(0.05, U.num(lifeSec));
    var rad = (angle - 90) * Math.PI / 180;
    var lifeFrames = Math.max(1, Math.round(lifeSec * 30));
    var el = document.createElement('div');
    el.className = 'ps-particle';
    el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px';
    el.style.width = size + 'px'; el.style.height = size + 'px';
    el.style.background = color; el.style.opacity = '1';
    layer.appendChild(el);
    gs.particles.push({
      id: 'gp' + (gs.nextParticleId++), x: U.num(x), y: U.num(y),
      vx: Math.cos(rad) * speed, vy: Math.sin(rad) * speed,
      size: size, color: color, life: lifeFrames, maxLife: lifeFrames, el: el
    });
  }
  function updateParticles() {
    for (var i = gs.particles.length - 1; i >= 0; i--) {
      var p = gs.particles[i];
      p.life--;
      if (p.life <= 0) {
        if (p.el && p.el.parentNode) p.el.parentNode.removeChild(p.el);
        gs.particles.splice(i, 1);
        continue;
      }
      p.vy += gs.particleGravityY; p.x += p.vx; p.y += p.vy;
      if (p.el) {
        p.el.style.left = Math.round(p.x) + 'px';
        p.el.style.top = Math.round(p.y) + 'px';
        p.el.style.opacity = String(Math.max(0, p.life / p.maxLife));
      }
    }
  }
  function clearParticles() {
    for (var i = 0; i < gs.particles.length; i++) {
      var p = gs.particles[i];
      if (p.el && p.el.parentNode) p.el.parentNode.removeChild(p.el);
    }
    gs.particles = [];
  }

  /* ---------- camera ---------- */
  function applyCamera() {
    var stage = U.$('stage'); if (!stage) return;
    var sx = 0, sy = 0;
    if (gs.camera.shake > 0) {
      sx = (Math.random() * 2 - 1) * gs.camera.shake;
      sy = (Math.random() * 2 - 1) * gs.camera.shake;
    }
    stage.style.transformOrigin = '0 0';
    stage.style.transform = 'translate(' + sx + 'px,' + sy + 'px) scale(' + gs.camera.zoom + ') translate(' + (-gs.camera.x) + 'px,' + (-gs.camera.y) + 'px)';
  }
  function resetCamera() {
    gs.camera = { x: 0, y: 0, zoom: 1, shake: 0, follow: null };
    applyCamera();
  }

  /* ---------- sound ---------- */
  function audioCtx() {
    if (gs.sound.ctx) return gs.sound.ctx;
    var AC = window.AudioContext || window.webkitAudioContext || window.mozAudioContext;
    if (!AC) return null;
    try {
      gs.sound.ctx = new AC();
      gs.sound.master = gs.sound.ctx.createGain();
      gs.sound.master.gain.value = gs.sound.volume;
      gs.sound.master.connect(gs.sound.ctx.destination);
    } catch (e) { gs.sound.ctx = null; gs.sound.master = null; }
    return gs.sound.ctx;
  }
  function beep(freq, dur, type, vol) {
    var ctx = audioCtx(); if (!ctx) return;
    try {
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.value = Math.max(20, U.num(freq));
      g.gain.value = Math.max(0, U.num(vol));
      o.connect(g); g.connect(gs.sound.master || ctx.destination);
      o.start();
      var durSec = Math.max(0.01, U.num(dur));
      o.stop(ctx.currentTime + durSec);
      gs.sound.active.push({ o: o, g: g });
      later(function () { try { o.disconnect(); g.disconnect(); } catch (e2) {} }, durSec * 1000 + 80, M.runToken);
    } catch (e) {}
  }
  function stopSounds() {
    for (var i = 0; i < gs.sound.active.length; i++) {
      var s = gs.sound.active[i];
      try { if (s.o) s.o.stop(); } catch (e) {}
      try { if (s.o) s.o.disconnect(); if (s.g) s.g.disconnect(); } catch (e2) {}
    }
    gs.sound.active = [];
  }

  /* ---------- storage ---------- */
  function ls() { try { return window.localStorage; } catch (e) { return null; } }
  function lsKey(key) { return gs.storagePrefix + U.trim(String(key == null ? '' : key)); }
  function lsSet(key, value) {
    var s = ls(); if (!s) return false;
    try { s.setItem(lsKey(key), U.displayValue(value)); return true; } catch (e) { return false; }
  }
  function lsGet(key) {
    var s = ls(); if (!s) return '';
    try { var v = s.getItem(lsKey(key)); return v === null ? '' : v; } catch (e) { return ''; }
  }
  function lsRemove(key) {
    var s = ls(); if (!s) return false;
    try { s.removeItem(lsKey(key)); return true; } catch (e) { return false; }
  }
  function lsClearPocket() {
    var s = ls(); if (!s) return;
    try {
      var kill = [];
      for (var i = 0; i < s.length; i++) {
        var k = s.key(i);
        if (k && String(k).indexOf(gs.storagePrefix) === 0) kill.push(k);
      }
      for (var j = 0; j < kill.length; j++) s.removeItem(kill[j]);
    } catch (e) {}
  }

  /* ---------- reset / loops ---------- */
  function resetExtras() {
    clearParticles(); stopSounds(); clearPen();
    gs.pen.down = true; gs.pen.color = '#ffffff'; gs.pen.size = 3; gs.pen.last = null;
    gs.particleGravityY = 0.08;
    resetCamera();
  }
  function stopLoops() { if (gs.frameTimer) { clearTimeout(gs.frameTimer); gs.frameTimer = null; } }
  function startLoops() {
    stopLoops();
    gs.stats.started = now(); gs.stats.frames = 0; gs.stats.total = 0;
    gs.stats.fps = 0; gs.stats.lastFps = now();
    (function tick() {
      if (!M.running) { gs.frameTimer = null; return; }
      gs.stats.frames++; gs.stats.total++;
      var t = now();
      if (t - gs.stats.lastFps >= 1000) {
        gs.stats.fps = Math.round((gs.stats.frames * 1000) / (t - gs.stats.lastFps));
        gs.stats.frames = 0; gs.stats.lastFps = t;
      }
      updateParticles();
      if (gs.camera.shake > 0) {
        gs.camera.shake *= 0.88;
        if (gs.camera.shake < 0.1) gs.camera.shake = 0;
      }
      if (gs.camera.follow) {
        var a = M.getActorById(gs.camera.follow);
        if (a) {
          var c = actorCenter(a);
          gs.camera.x = c.x - M.STAGE_W / (2 * (gs.camera.zoom || 1));
          gs.camera.y = c.y - M.STAGE_H / (2 * (gs.camera.zoom || 1));
        }
      }
      applyCamera();
      gs.frameTimer = setTimeout(tick, 33);
    })();
  }

  /* ---------- mouse hats ---------- */
  function containsNode(parent, node) { while (node) { if (node == parent) return true; node = node.parentNode; } return false; }
  function triggerGodHat(defId) {
    if (!M.running || !M.hatCache || !M.hatCache[defId]) return;
    var ids = M.hatCache[defId];
    for (var i = 0; i < ids.length; i++) if (rt.startScript) rt.startScript(ids[i]);
  }
  function installGodListeners() {
    if (gs.listenersInstalled) return;
    var stage = U.$('stage');
    if (!stage) return; // фикс: флаг ставим только когда реально повесили
    gs.listenersInstalled = true;
    function onDown(e) {
      if (!M.running) return;
      e = e || window.event;
      var target = e.target || e.srcElement;
      if (target != stage && !containsNode(stage, target)) return;
      if (M.mouse) M.mouse.pressed = true;
      triggerGodHat('whenMouseDown');
    }
    function onUp() {
      if (!M.running) return;
      if (M.mouse) M.mouse.pressed = false;
      triggerGodHat('afterMouseUp');
    }
    U.addEvent(stage, 'mousedown', onDown);
    U.addEvent(stage, 'touchstart', onDown);
    U.addEvent(document, 'mouseup', onUp);
    U.addEvent(document, 'touchend', onUp);
    U.addEvent(document, 'touchcancel', onUp);
    U.addEvent(window, 'blur', onUp);
  }

  /* ============================================================
     Block definitions
     ============================================================ */
  def('whenMouseDown', 'sensing', true, ['когда нажата мышь на сцене']);
  def('afterMouseUp', 'sensing', true, ['после отпускания мыши']);
  def('whileMouseDown', 'sensing', true, ['пока мышь нажата']);
  def('waitMouse', 'sensing', false, ['ждать нажатие мыши']);
  def('waitKeyBlock', 'sensing', false, ['ждать клавишу ', txt('key', 'space', 80)]);

  def('wrapEdges', 'motion', false, ['обернуть по краям']);
  def('keepInStage', 'motion', false, ['удерживать в сцене']);
  def('moveRandom', 'motion', false, ['идти в случайном направлении ', txt('steps', '10', 54), ' шагов']);
  def('pointAwayFromMouse', 'motion', false, ['повернуть от мыши']);
  def('pointAwayFromActor', 'motion', false, ['повернуть от актёра ', txt('actor', 'Актёр 2', 100)]);
  def('goToPercent', 'motion', false, ['в x % ', txt('xp', '50', 48), ' y % ', txt('yp', '50', 48)]);

  def('flash', 'looks', false, ['мигнуть ', txt('times', '3', 48), ' раз']);
  def('pulse', 'looks', false, ['пульс ', txt('times', '3', 48), ' размер на ', txt('delta', '15', 48), ' %']);
  def('shakeActor', 'looks', false, ['тряхнуть ', txt('times', '8', 48), ' раз']);
  def('setLayerNumber', 'looks', false, ['слой ', txt('layer', '0', 54)]);
  def('goForwardLayers', 'looks', false, ['вперёд на ', txt('n', '1', 48), ' слоёв']);
  def('goBackLayers', 'looks', false, ['назад на ', txt('n', '1', 48), ' слоёв']);

  def('penDown', 'pen', false, ['перо вниз']);
  def('penUp', 'pen', false, ['перо вверх']);
  def('penClear', 'pen', false, ['очистить перо']);
  def('penSetColor', 'pen', false, ['цвет пера ', col('color', '#ffffff')]);
  def('penSetSize', 'pen', false, ['размер пера ', txt('size', '3', 54)]);
  def('penDotActor', 'pen', false, ['точка пера на актёре']);
  def('penDotXY', 'pen', false, ['точка пера x ', txt('x', '50', 48), ' y ', txt('y', '50', 48)]);
  def('penLineActor', 'pen', false, ['линия пера к актёру']);
  def('penLineXY', 'pen', false, ['линия пера x ', txt('x', '100', 48), ' y ', txt('y', '100', 48)]);
  def('penStampRect', 'pen', false, ['штамп пера ширина ', txt('w', '20', 48), ' высота ', txt('h', '20', 48)]);

  def('spawnParticleActor', 'particles', false, ['частица от актёра цвет ', col('color', '#b58b3d'),
    ' размер ', txt('size', '4', 44), ' скорость ', txt('speed', '2', 44), ' жизнь ', txt('life', '1', 44), ' сек']);
  def('spawnParticleXY', 'particles', false, ['частица x ', txt('x', '100', 44), ' y ', txt('y', '80', 44),
    ' угол ', txt('angle', '90', 44), ' цвет ', col('color', '#7aa2f7'), ' размер ', txt('size', '4', 44),
    ' скорость ', txt('speed', '2', 44), ' жизнь ', txt('life', '1', 44), ' сек']);
  def('clearParticles', 'particles', false, ['очистить частицы']);
  def('setParticleGravity', 'particles', false, ['гравитация частиц y ', txt('gy', '0.08', 54)]);

  def('cameraSet', 'camera', false, ['камера x ', txt('x', '0', 48), ' y ', txt('y', '0', 48)]);
  def('cameraZoom', 'camera', false, ['камера зум ', txt('zoom', '1', 54)]);
  def('cameraFollowActor', 'camera', false, ['камера следовать за актёром ', txt('actor', 'Актёр 1', 100)]);
  def('cameraFollowSelf', 'camera', false, ['камера следовать за этим актёром']);
  def('cameraShake', 'camera', false, ['тряска камеры ', txt('power', '8', 54)]);
  def('cameraReset', 'camera', false, ['сбросить камеру']);

  def('soundBeep', 'sound', false, ['звук частота ', txt('freq', '440', 54), ' длительность ', txt('dur', '0.15', 54),
    ' сек тип ', sel('type', 'sine', ['sine', 'square', 'sawtooth', 'triangle']), ' громкость ', txt('vol', '0.2', 54)]);
  def('soundSetVolume', 'sound', false, ['громкость звука ', txt('vol', '0.2', 54)]);
  def('soundStopAll', 'sound', false, ['остановить звуки']);

  def('storageSaveText', 'storage', false, ['сохранить ключ ', txt('key', 'slot1', 80), ' текст ', txt('value', '"привет"', 110)]);
  def('storageLoadText', 'storage', false, ['загрузить ключ ', txt('key', 'slot1', 80), ' в переменную ', vOpt()]);
  def('storageDeleteKey', 'storage', false, ['удалить ключ ', txt('key', 'slot1', 80)]);
  def('storageClearPocket', 'storage', false, ['очистить хранилище Pocket Slop']);
  def('storageSaveVar', 'storage', false, ['сохранить переменную ', vSel(), ' в ключ ', txt('key', 'slot1', 80)]);
  def('storageLoadVar', 'storage', false, ['загрузить ключ ', txt('key', 'slot1', 80), ' в переменную ', vSel()]);

  def('debugLog', 'debug', false, ['записать в консоль ', txt('value', '"Pocket Slop"', 130)]);
  def('debugAlert', 'debug', false, ['показать окно ', txt('text', '"На блессе"', 130)]);
  def('debugPrompt', 'debug', false, ['спросить ', txt('text', '"Введите имя"', 120), ' в переменную ', vOpt()]);

  def('listSort', 'lists', false, ['сортировать список ', lSel(), ' ', sel('order', 'asc', ['asc', 'desc'])]);
  def('listReverse', 'lists', false, ['перевернуть список ', lSel()]);
  def('listShuffle', 'lists', false, ['перемешать список ', lSel()]);
  def('listUnique', 'lists', false, ['уникальные в списке ', lSel()]);
  def('listAddSplit', 'lists', false, ['добавить в список ', lSel(), ' строку ', txt('text', '"a,b,c"', 100), ' по разделителю ', txt('sep', '","', 54)]);

  def('toggleVar', 'variables', false, ['переключить переменную ', vSel()]);

  def('physicsSpringTo', 'physics', false, ['пружина к x ', txt('x', '100', 48), ' y ', txt('y', '60', 48), ' жёсткость ', txt('k', '0.08', 54)]);
  def('physicsOrbit', 'physics', false, ['орбита вокруг x ', txt('x', '100', 48), ' y ', txt('y', '60', 48), ' скорость ', txt('speed', '1.5', 54)]);
  def('physicsImpulseDirection', 'physics', false, ['импульс в направлении ', txt('force', '3', 54)]);

  /* ============================================================
     Handlers
     ============================================================ */
  h('whenMouseDown', function (b, a, t, done) { done(); });
  h('afterMouseUp', function (b, a, t, done) { done(); });
  h('whileMouseDown', function (b, a, t, done) { done(); });
  h('waitMouse', function (b, a, t, done) { poll(function () { return !!(M.mouse && M.mouse.pressed); }, done, t, 40); });
  h('waitKeyBlock', function (b, a, t, done) { var k = txtv(b, 'key'); poll(function () { return isKeyDown(k); }, done, t, 40); });

  h('wrapEdges', function (b, act, t, done) {
    var s = actorSize(act);
    if (act.x + s < 0) act.x = M.STAGE_W;
    if (act.x > M.STAGE_W) act.x = -s;
    if (act.y + s < 0) act.y = M.STAGE_H;
    if (act.y > M.STAGE_H) act.y = -s;
    renderActor(act); done();
  });
  h('keepInStage', function (b, act, t, done) {
    var s = actorSize(act);
    act.x = U.clamp(act.x, 0, M.STAGE_W - s);
    act.y = U.clamp(act.y, 0, M.STAGE_H - s);
    renderActor(act); done();
  });
  h('moveRandom', function (b, act, t, done) {
    var steps = num(b, 'steps'), dir = Math.random() * 360, rad = (dir - 90) * Math.PI / 180;
    act.direction = U.normDir(dir);
    act.x += Math.cos(rad) * steps; act.y += Math.sin(rad) * steps;
    renderActor(act); done();
  });
  function awayFrom(act, px, py) {
    var c = actorCenter(act), dx = c.x - px, dy = c.y - py;
    if (dx !== 0 || dy !== 0) act.direction = U.normDir(Math.atan2(dy, dx) * 180 / Math.PI + 90);
  }
  h('pointAwayFromMouse', function (b, act, t, done) {
    if (M.mouse) awayFrom(act, M.mouse.x, M.mouse.y);
    renderActor(act); done();
  });
  h('pointAwayFromActor', function (b, act, t, done) {
    var other = actorByName(txtv(b, 'actor'));
    if (other) { var c2 = actorCenter(other); awayFrom(act, c2.x, c2.y); }
    renderActor(act); done();
  });
  h('goToPercent', function (b, act, t, done) {
    act.x = (U.clamp(num(b, 'xp'), 0, 100) / 100) * M.STAGE_W;
    act.y = (U.clamp(num(b, 'yp'), 0, 100) / 100) * M.STAGE_H;
    renderActor(act); done();
  });

  h('flash', function (b, act, token, done) {
    var rem = Math.max(0, Math.floor(num(b, 'times'))), original = act.visible;
    function paint() { renderActor(act); ed.renderActorList(); }
    (function step() {
      if (!M.running || token !== M.runToken || rem <= 0) { act.visible = original; paint(); done(); return; }
      rem--;
      act.visible = false; paint();
      later(function () { act.visible = true; paint(); later(step, 90, token); }, 90, token);
    })();
  });
  h('pulse', function (b, act, token, done) {
    var rem = Math.max(0, Math.floor(num(b, 'times'))), delta = num(b, 'delta'), original = act.size || 100;
    (function step() {
      if (!M.running || token !== M.runToken || rem <= 0) { act.size = original; renderActor(act); done(); return; }
      rem--;
      act.size = U.clamp(original + delta, 10, 500); renderActor(act);
      later(function () { act.size = original; renderActor(act); later(step, 100, token); }, 100, token);
    })();
  });
  h('shakeActor', function (b, act, token, done) {
    var rem = Math.max(0, Math.floor(num(b, 'times'))), ox = act.x, oy = act.y;
    (function step() {
      if (!M.running || token !== M.runToken || rem <= 0) { act.x = ox; act.y = oy; renderActor(act); done(); return; }
      rem--;
      act.x = ox + (Math.random() * 2 - 1) * 5;
      act.y = oy + (Math.random() * 2 - 1) * 5;
      renderActor(act); later(step, 30, token);
    })();
  });
  h('setLayerNumber', function (b, act, t, done) { act.layer = num(b, 'layer'); renderActor(act); done(); });
  h('goForwardLayers', function (b, act, t, done) { act.layer = (act.layer || 0) + num(b, 'n'); renderActor(act); done(); });
  h('goBackLayers', function (b, act, t, done) { act.layer = (act.layer || 0) - num(b, 'n'); renderActor(act); done(); });

  h('penDown', function (b, act, t, done) { gs.pen.down = true; gs.pen.last = actorCenter(act); done(); });
  h('penUp', function (b, act, t, done) { gs.pen.down = false; gs.pen.last = null; done(); });
  h('penClear', function (b, act, t, done) { clearPen(); done(); });
  h('penSetColor', function (b, act, t, done) { gs.pen.color = U.trim(String(b.values.color || '#ffffff')); done(); });
  h('penSetSize', function (b, act, t, done) { gs.pen.size = U.clamp(num(b, 'size'), 0.5, 80); done(); });
  h('penDotActor', function (b, act, t, done) {
    var c = actorCenter(act); drawDot(c.x, c.y, gs.pen.color, gs.pen.size); gs.pen.last = c; done();
  });
  h('penDotXY', function (b, act, t, done) {
    var x = num(b, 'x'), y = num(b, 'y');
    drawDot(x, y, gs.pen.color, gs.pen.size); gs.pen.last = { x: x, y: y }; done();
  });
  h('penLineActor', function (b, act, t, done) {
    var c = actorCenter(act);
    if (gs.pen.down) { var f = gs.pen.last || c; drawLine(f.x, f.y, c.x, c.y, gs.pen.color, gs.pen.size); }
    gs.pen.last = c; done();
  });
  h('penLineXY', function (b, act, t, done) {
    var x = num(b, 'x'), y = num(b, 'y');
    if (gs.pen.down) { var f = gs.pen.last || actorCenter(act); drawLine(f.x, f.y, x, y, gs.pen.color, gs.pen.size); }
    gs.pen.last = { x: x, y: y }; done();
  });
  h('penStampRect', function (b, act, t, done) {
    var c = actorCenter(act), w = num(b, 'w'), hh = num(b, 'h');
    drawRect(c.x - w / 2, c.y - hh / 2, w, hh, gs.pen.color); done();
  });

  h('spawnParticleActor', function (b, act, t, done) {
    var c = actorCenter(act);
    spawnParticle(c.x, c.y, String(b.values.color || '#ffffff'), num(b, 'size'), num(b, 'speed'), act.direction || 90, num(b, 'life'));
    done();
  });
  h('spawnParticleXY', function (b, act, t, done) {
    spawnParticle(num(b, 'x'), num(b, 'y'), String(b.values.color || '#ffffff'), num(b, 'size'), num(b, 'speed'), num(b, 'angle'), num(b, 'life'));
    done();
  });
  h('clearParticles', function (b, act, t, done) { clearParticles(); done(); });
  h('setParticleGravity', function (b, act, t, done) { gs.particleGravityY = num(b, 'gy'); done(); });

  h('cameraSet', function (b, act, t, done) { gs.camera.x = num(b, 'x'); gs.camera.y = num(b, 'y'); applyCamera(); done(); });
  h('cameraZoom', function (b, act, t, done) { gs.camera.zoom = U.clamp(num(b, 'zoom'), 0.2, 4); applyCamera(); done(); });
  h('cameraFollowActor', function (b, act, t, done) { var o = actorByName(txtv(b, 'actor')); gs.camera.follow = o ? o.id : null; done(); });
  h('cameraFollowSelf', function (b, act, t, done) { gs.camera.follow = act.id; done(); });
  h('cameraShake', function (b, act, t, done) { gs.camera.shake = Math.max(0, num(b, 'power')); done(); });
  h('cameraReset', function (b, act, t, done) { resetCamera(); done(); });

  h('soundBeep', function (b, act, t, done) {
    beep(num(b, 'freq'), num(b, 'dur'), String(b.values.type || 'sine'), U.clamp(num(b, 'vol'), 0, 1)); done();
  });
  h('soundSetVolume', function (b, act, t, done) {
    gs.sound.volume = U.clamp(num(b, 'vol'), 0, 1);
    if (gs.sound.master) { try { gs.sound.master.gain.value = gs.sound.volume; } catch (e) {} }
    done();
  });
  h('soundStopAll', function (b, act, t, done) { stopSounds(); done(); });

  h('storageSaveText', function (b, act, t, done) { lsSet(txtv(b, 'key'), txtv(b, 'value')); done(); });
  h('storageLoadText', function (b, act, t, done) {
    var v = lsGet(txtv(b, 'key')), n = raw(b, 'var');
    if (n) setVarValue(n, act.id, v);
    done();
  });
  h('storageDeleteKey', function (b, act, t, done) { lsRemove(txtv(b, 'key')); done(); });
  h('storageClearPocket', function (b, act, t, done) { lsClearPocket(); done(); });
  h('storageSaveVar', function (b, act, t, done) {
    var n = raw(b, 'var');
    if (n) lsSet(txtv(b, 'key'), U.displayValue(getVarValue(n, act.id)));
    done();
  });
  h('storageLoadVar', function (b, act, t, done) {
    var n = raw(b, 'var');
    if (n) setVarValue(n, act.id, lsGet(txtv(b, 'key')));
    done();
  });

  h('debugLog', function (b, act, t, done) {
    try { if (window.console && console.log) console.log('[Pocket Slop]', txtv(b, 'value')); } catch (e) {}
    done();
  });
  h('debugAlert', function (b, act, t, done) { try { alert(txtv(b, 'text')); } catch (e) {} done(); });
  h('debugPrompt', function (b, act, t, done) {
    var ans = '';
    try { ans = window.prompt(txtv(b, 'text'), '') || ''; } catch (e) { ans = ''; }
    var n = raw(b, 'var');
    if (n) setVarValue(n, act.id, ans);
    done();
  });

  function listOp(b, act, done, fn) {
    var l = getList(txtv(b, 'list'), act.id);
    if (l) { fn(l); ed.renderLists(); }
    done();
  }
  h('listSort', function (b, act, t, done) {
    var desc = String(b.values.order || 'asc') === 'desc';
    listOp(b, act, done, function (l) {
      l.items.sort(desc ? function (a, c) { return -cmpItems(a, c); } : cmpItems);
    });
  });
  h('listReverse', function (b, act, t, done) { listOp(b, act, done, function (l) { l.items.reverse(); }); });
  h('listShuffle', function (b, act, t, done) { listOp(b, act, done, function (l) { shuffled(l.items); }); });
  h('listUnique', function (b, act, t, done) { listOp(b, act, done, function (l) { l.items = unique(l.items); }); });
  h('listAddSplit', function (b, act, t, done) {
    var text = txtv(b, 'text'), sep = txtv(b, 'sep') || ',';
    listOp(b, act, done, function (l) {
      var parts = text.split(sep);
      for (var i = 0; i < parts.length; i++) l.items.push(parts[i]);
    });
  });
  h('toggleVar', function (b, act, t, done) {
    var v = M.findVarForActor(raw(b, 'var'), act.id);
    if (v) { v.value = !toBool(v.value); ed.renderMonitors(); }
    done();
  });

  h('physicsSpringTo', function (b, act, t, done) {
    var ph = physOf(act), c = actorCenter(act);
    ph.p.vx = U.num(ph.p.vx) + ((num(b, 'x') - c.x) * num(b, 'k')) / ph.mass;
    ph.p.vy = U.num(ph.p.vy) + ((num(b, 'y') - c.y) * num(b, 'k')) / ph.mass;
    renderActor(act); done();
  });
  h('physicsOrbit', function (b, act, t, done) {
    var ph = physOf(act), c = actorCenter(act);
    var dx = c.x - num(b, 'x'), dy = c.y - num(b, 'y');
    var speed = num(b, 'speed'), len = Math.sqrt(dx * dx + dy * dy);
    if (len > 0) {
      ph.p.vx = U.num(ph.p.vx) + ((-dy / len) * speed) / ph.mass;
      ph.p.vy = U.num(ph.p.vy) + ((dx / len) * speed) / ph.mass;
    }
    renderActor(act); done();
  });
  h('physicsImpulseDirection', function (b, act, t, done) {
    var ph = physOf(act), force = num(b, 'force');
    var rad = ((act.direction || 90) - 90) * Math.PI / 180;
    ph.p.vx = U.num(ph.p.vx) + (Math.cos(rad) * force) / ph.mass;
    ph.p.vy = U.num(ph.p.vy) + (Math.sin(rad) * force) / ph.mass;
    renderActor(act); done();
  });

  /* ============================================================
     Expression functions
     ============================================================ */
  function ef(name, fn) { M.exprFunctions[String(name).toLowerCase()] = fn; }
  function aN(args, i) { return U.num(args[i]); }
  function aS(args, i) { return U.displayValue(args[i]); }
  function aL(args, i, actorId) { return toList(args[i], actorId); }
  var RAD = Math.PI / 180, DEG = 180 / Math.PI;

  function getPath(obj, path) {
    path = U.trim(String(path == null ? '' : path));
    if (!path || obj == null) return undefined;
    var parts = path.replace(/\[(\w+)\]/g, '.$1').replace(/^\./, '').split('.');
    var cur = obj;
    for (var i = 0; i < parts.length; i++) { if (cur == null) return undefined; cur = cur[parts[i]]; }
    return cur;
  }
  function godStringify(v) {
    if (v === null || v === undefined) return 'null';
    var t = typeof v;
    if (t === 'number') return isFinite(v) ? String(v) : 'null';
    if (t === 'boolean') return String(v);
    if (t === 'string') {
      return '"' + v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
        .replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t') + '"';
    }
    if (U.isArray(v)) {
      var p = [];
      for (var i = 0; i < v.length; i++) p.push(godStringify(v[i]));
      return '[' + p.join(',') + ']';
    }
    if (t === 'object') {
      var o = [];
      for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) o.push('"' + k + '":' + godStringify(v[k]));
      return '{' + o.join(',') + '}';
    }
    return 'null';
  }
  function parseColor(c) {
    c = U.trim(String(c == null ? '' : c)).toLowerCase();
    if (c.indexOf('#') === 0) {
      var hex = c.substring(1);
      if (hex.length === 3) return {
        r: parseInt(hex.charAt(0) + hex.charAt(0), 16),
        g: parseInt(hex.charAt(1) + hex.charAt(1), 16),
        b: parseInt(hex.charAt(2) + hex.charAt(2), 16)
      };
      if (hex.length >= 6) return {
        r: parseInt(hex.substring(0, 2), 16), g: parseInt(hex.substring(2, 4), 16), b: parseInt(hex.substring(4, 6), 16)
      };
    }
    var m = c.match(/rgba?\s*\(\s*([\d\.]+)\s*,\s*([\d\.]+)\s*,\s*([\d\.]+)/i);
    if (m) return { r: U.num(m[1]), g: U.num(m[2]), b: U.num(m[3]) };
    return { r: 255, g: 255, b: 255 };
  }
  function colorToHex(r, g, b) {
    function hx(n) {
      n = Math.max(0, Math.min(255, Math.round(n)));
      var s = n.toString(16);
      return s.length == 1 ? '0' + s : s;
    }
    return '#' + hx(r) + hx(g) + hx(b);
  }
  function hslToHex(h, s, l) {
    h = ((U.num(h) % 360) + 360) % 360;
    s = U.clamp(U.num(s) / 100, 0, 1); l = U.clamp(U.num(l) / 100, 0, 1);
    var c = (1 - Math.abs(2 * l - 1)) * s;
    var x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
    var r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return colorToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
  }

  /* math */
  ef('pi', function () { return Math.PI; });
  ef('e', function () { return Math.E; });
  ef('phi', function () { return (1 + Math.sqrt(5)) / 2; });
  ef('sqrt', function (a) { return Math.sqrt(aN(a, 0)); });
  ef('pow', function (a) { return Math.pow(aN(a, 0), aN(a, 1)); });
  ef('log', function (a) { return Math.log(aN(a, 0)); });
  ef('log10', function (a) { return Math.log(aN(a, 0)) / Math.LN10; });
  ef('sin', function (a) { return Math.sin(aN(a, 0) * RAD); });
  ef('cos', function (a) { return Math.cos(aN(a, 0) * RAD); });
  ef('tan', function (a) { return Math.tan(aN(a, 0) * RAD); });
  ef('asin', function (a) { return Math.asin(aN(a, 0)) * DEG; });
  ef('acos', function (a) { return Math.acos(aN(a, 0)) * DEG; });
  ef('atan', function (a) { return Math.atan(aN(a, 0)) * DEG; });
  ef('atan2', function (a) { return Math.atan2(aN(a, 0), aN(a, 1)) * DEG; });
  ef('deg2rad', function (a) { return aN(a, 0) * RAD; });
  ef('rad2deg', function (a) { return aN(a, 0) * DEG; });
  ef('sign', function (a) { var n = aN(a, 0); return n > 0 ? 1 : (n < 0 ? -1 : 0); });
  ef('trunc', function (a) { var n = aN(a, 0); return n < 0 ? Math.ceil(n) : Math.floor(n); });
  ef('mod', function (a) { var b = aN(a, 1); return b === 0 ? 0 : aN(a, 0) % b; });
  ef('clamp', function (a) { return U.clamp(aN(a, 0), aN(a, 1), aN(a, 2)); });
  ef('lerp', function (a) { return aN(a, 0) + (aN(a, 1) - aN(a, 0)) * aN(a, 2); });
  ef('map', function (a) {
    var v = aN(a, 0), i0 = aN(a, 1), i1 = aN(a, 2), o0 = aN(a, 3), o1 = aN(a, 4);
    return i1 === i0 ? o0 : o0 + ((v - i0) / (i1 - i0)) * (o1 - o0);
  });
  ef('factorial', function (a) {
    var n = Math.max(0, Math.floor(aN(a, 0))), r = 1;
    for (var i = 2; i <= n; i++) r *= i;
    return r;
  });
  ef('gcd', function (a) {
    var x = Math.abs(Math.floor(aN(a, 0))), y = Math.abs(Math.floor(aN(a, 1)));
    while (y) { var t = y; y = x % y; x = t; }
    return x;
  });
  ef('lcm', function (a) {
    var x = Math.abs(Math.floor(aN(a, 0))), y = Math.abs(Math.floor(aN(a, 1)));
    if (!x || !y) return 0;
    return Math.abs(x * y) / M.exprFunctions.gcd([x, y]);
  });
  ef('randomFloat', function (a) {
    var mn = a.length >= 2 ? aN(a, 0) : 0, mx = a.length >= 2 ? aN(a, 1) : aN(a, 0);
    if (mn > mx) { var t = mn; mn = mx; mx = t; }
    return mn + Math.random() * (mx - mn);
  });

  /* strings */
  ef('upper', function (a) { return aS(a, 0).toUpperCase(); });
  ef('lower', function (a) { return aS(a, 0).toLowerCase(); });
  ef('trimStr', function (a) { return U.trim(aS(a, 0)); });
  ef('replace', function (a) { return aS(a, 0).split(aS(a, 1)).join(aS(a, 2)); });
  ef('split', function (a) { return aS(a, 0).split(aS(a, 1) || ','); });
  ef('substring', function (a) {
    var s = aS(a, 0), start = Math.max(1, Math.floor(aN(a, 1)));
    var len = a.length > 2 ? Math.floor(aN(a, 2)) : (s.length - start + 1);
    return s.substring(start - 1, start - 1 + len);
  });
  ef('charAt', function (a) { var s = aS(a, 0), i = Math.floor(aN(a, 1)); return (i >= 1 && i <= s.length) ? s.charAt(i - 1) : ''; });
  ef('charCode', function (a) { var s = aS(a, 0), i = Math.floor(aN(a, 1)); return (i >= 1 && i <= s.length) ? s.charCodeAt(i - 1) : 0; });
  ef('fromCharCode', function (a) { return String.fromCharCode(Math.floor(aN(a, 0))); });
  ef('repeatStr', function (a) {
    var s = aS(a, 0), n = Math.max(0, Math.floor(aN(a, 1))), out = '';
    for (var i = 0; i < n; i++) out += s;
    return out;
  });
  ef('reverseStr', function (a) {
    var s = aS(a, 0), out = '';
    for (var i = s.length - 1; i >= 0; i--) out += s.charAt(i);
    return out;
  });
  ef('startsWith', function (a) { return aS(a, 0).indexOf(aS(a, 1)) === 0; });
  ef('endsWith', function (a) { var s = aS(a, 0), p = aS(a, 1); return p === '' || s.substring(s.length - p.length) === p; });
  ef('containsStr', function (a) { return aS(a, 0).indexOf(aS(a, 1)) >= 0; });
  ef('strLength', function (a) { return aS(a, 0).length; });
  ef('padLeft', function (a) {
    var s = aS(a, 0), len = Math.floor(aN(a, 1)), ch = aS(a, 2) || ' ';
    while (s.length < len) s = ch + s;
    return s;
  });
  ef('padRight', function (a) {
    var s = aS(a, 0), len = Math.floor(aN(a, 1)), ch = aS(a, 2) || ' ';
    while (s.length < len) s = s + ch;
    return s;
  });
  ef('countSub', function (a) {
    var s = aS(a, 0), sub = aS(a, 1);
    if (!sub) return 0;
    var count = 0, idx = 0;
    while (true) { idx = s.indexOf(sub, idx); if (idx < 0) break; count++; idx += sub.length; }
    return count;
  });

  /* lists */
  function reduceList(args, actorId, fn, empty) {
    var arr = aL(args, 0, actorId);
    if (!arr.length) return empty;
    var r = arr[0];
    for (var i = 0; i < arr.length; i++) r = fn(r, U.num(arr[i]), i);
    return r;
  }
  ef('listSum', function (a, id) { var arr = aL(a, 0, id), s = 0; for (var i = 0; i < arr.length; i++) s += U.num(arr[i]); return s; });
  ef('listAvg', function (a, id) { var arr = aL(a, 0, id); if (!arr.length) return 0; var s = 0; for (var i = 0; i < arr.length; i++) s += U.num(arr[i]); return s / arr.length; });
  ef('listMin', function (a, id) { return reduceList(a, id, function (r, n) { return Math.min(r, n); }, 0); });
  ef('listMax', function (a, id) { return reduceList(a, id, function (r, n) { return Math.max(r, n); }, 0); });
  ef('listSorted', function (a, id) { return aL(a, 0, id).slice().sort(cmpItems); });
  ef('listReversed', function (a, id) { return aL(a, 0, id).slice().reverse(); });
  ef('listShuffled', function (a, id) { return shuffled(aL(a, 0, id).slice()); });
  ef('listUnique', function (a, id) { return unique(aL(a, 0, id)); });
  ef('listFirst', function (a, id) { var arr = aL(a, 0, id); return arr.length ? arr[0] : ''; });
  ef('listLast', function (a, id) { var arr = aL(a, 0, id); return arr.length ? arr[arr.length - 1] : ''; });
  ef('listSlice', function (a, id) {
    var arr = aL(a, 0, id), start = Math.max(1, Math.floor(aN(a, 1)));
    var count = a.length > 2 ? Math.floor(aN(a, 2)) : (arr.length - start + 1);
    return arr.slice(start - 1, start - 1 + count);
  });
  ef('listJoin', function (a, id) {
    var arr = aL(a, 0, id), sep = a.length > 1 ? aS(a, 1) : ', ', out = '';
    for (var i = 0; i < arr.length; i++) { if (i > 0) out += sep; out += U.displayValue(arr[i]); }
    return out;
  });
  ef('listFromString', function (a) { return aS(a, 0).split(aS(a, 1) || ','); });

  /* colors */
  ef('rgb', function (a) { return colorToHex(aN(a, 0), aN(a, 1), aN(a, 2)); });
  ef('hsl', function (a) { return hslToHex(aN(a, 0), aN(a, 1), aN(a, 2)); });
  ef('colorMix', function (a) {
    var x = parseColor(a[0]), y = parseColor(a[1]), t = U.clamp(aN(a, 2), 0, 1);
    return colorToHex(x.r + (y.r - x.r) * t, x.g + (y.g - x.g) * t, x.b + (y.b - x.b) * t);
  });
  ef('lighten', function (a) {
    var c = parseColor(a[0]), k = aN(a, 1) / 100;
    return colorToHex(c.r + (255 - c.r) * k, c.g + (255 - c.g) * k, c.b + (255 - c.b) * k);
  });
  ef('darken', function (a) {
    var c = parseColor(a[0]), k = 1 - aN(a, 1) / 100;
    return colorToHex(c.r * k, c.g * k, c.b * k);
  });
  ef('invert', function (a) { var c = parseColor(a[0]); return colorToHex(255 - c.r, 255 - c.g, 255 - c.b); });
  ef('grayscale', function (a) { var c = parseColor(a[0]), g = c.r * 0.299 + c.g * 0.587 + c.b * 0.114; return colorToHex(g, g, g); });
  ef('randomColor', function () {
    return colorToHex(Math.floor(Math.random() * 256), Math.floor(Math.random() * 256), Math.floor(Math.random() * 256));
  });

  /* sensing */
  function me(id) { return M.getActorById(id); }
  ef('keyAnyPressed', function () { return anyKeyDown(); });
  ef('mouseOnStage', function () {
    return !!(M.mouse && M.mouse.x >= 0 && M.mouse.y >= 0 && M.mouse.x <= M.STAGE_W && M.mouse.y <= M.STAGE_H);
  });
  ef('distanceToMouse', function (a, id) {
    var act = me(id); if (!act || !M.mouse) return 0;
    var c = actorCenter(act), dx = c.x - M.mouse.x, dy = c.y - M.mouse.y;
    return Math.sqrt(dx * dx + dy * dy);
  });
  ef('angleToMouse', function (a, id) {
    var act = me(id); if (!act || !M.mouse) return 0;
    var c = actorCenter(act);
    return U.normDir(Math.atan2(M.mouse.y - c.y, M.mouse.x - c.x) * DEG + 90);
  });
  ef('isTouchingEdge', function (a, id) {
    var act = me(id); if (!act) return false;
    var r = actorRect(act);
    return r.x <= 0 || r.y <= 0 || r.x + r.w >= M.STAGE_W || r.y + r.h >= M.STAGE_H;
  });
  ef('isTouchingActor', function (a, id) { return overlap(me(id), actorByName(a[0])); });
  ef('distanceToActor', function (a, id) {
    var act = me(id), o = actorByName(a[0]); if (!act || !o) return 0;
    var p = actorCenter(act), q = actorCenter(o), dx = p.x - q.x, dy = p.y - q.y;
    return Math.sqrt(dx * dx + dy * dy);
  });
  ef('angleToActor', function (a, id) {
    var act = me(id), o = actorByName(a[0]); if (!act || !o) return 0;
    var p = actorCenter(act), q = actorCenter(o);
    return U.normDir(Math.atan2(q.y - p.y, q.x - p.x) * DEG + 90);
  });
  ef('actorCount', function () { return M.actors.length; });
  ef('stageWidth', function () { return M.STAGE_W; });
  ef('stageHeight', function () { return M.STAGE_H; });
  ef('millis', function () { return now() - gs.stats.started; });
  ef('frameCount', function () { return gs.stats.total; });
  ef('fps', function () { return gs.stats.fps; });
  ef('time', function () { return Math.floor(now() / 1000); });
  ef('year', function () { return new Date().getFullYear(); });
  ef('month', function () { return new Date().getMonth() + 1; });
  ef('day', function () { return new Date().getDate(); });
  ef('hour', function () { return new Date().getHours(); });
  ef('minute', function () { return new Date().getMinutes(); });
  ef('second', function () { return new Date().getSeconds(); });

  /* data */
  ef('jsonParse', function (a) {
    var text = aS(a, 0);
    try {
      if (window.JSON && JSON.parse) return JSON.parse(text);
      return (new Function('return (' + text + ')'))();
    } catch (e) { return null; }
  });
  ef('jsonString', function (a) {
    try { if (window.JSON && JSON.stringify) return JSON.stringify(a[0]); } catch (e) {}
    return godStringify(a[0]);
  });
  ef('jsonGet', function (a) { var v = getPath(a[0], a[1]); return v === undefined ? '' : v; });
  ef('base64Encode', function (a) { try { return btoa(unescape(encodeURIComponent(aS(a, 0)))); } catch (e) { return ''; } });
  ef('base64Decode', function (a) { try { return decodeURIComponent(escape(atob(aS(a, 0)))); } catch (e) { return ''; } });
  ef('uuid', function () {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c == 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  });
  ef('randomId', function (a) { return (aS(a, 0) || 'id') + '_' + Math.floor(Math.random() * 1000000); });
  ef('storageGet', function (a) { return lsGet(aS(a, 0)); });
  ef('storageExists', function (a) {
    var s = ls(); if (!s) return false;
    try { return s.getItem(lsKey(aS(a, 0))) !== null; } catch (e) { return false; }
  });
  ef('penDown', function () { return !!gs.pen.down; });
  ef('penColor', function () { return gs.pen.color; });
  ef('penSize', function () { return gs.pen.size; });
  ef('particleCount', function () { return gs.particles.length; });
  ef('soundVolume', function () { return gs.sound.volume; });

  /* ============================================================
     Expression editor groups: [snippet, caret, cls]
     ============================================================ */
  function regGroup(title, rows) {
    if (!PS.exprEditor || !PS.exprEditor.registerGroup) return;
    var items = [];
    for (var i = 0; i < rows.length; i++) {
      items.push({ label: rows[i][0], snippet: rows[i][0], caret: rows[i][1], className: rows[i][2] || 'func-btn' });
    }
    PS.exprEditor.registerGroup(title, items);
  }
  regGroup('Математика', [
    ['pi()'], ['e()'], ['phi()'], ['sqrt()', 5], ['pow(,)', 4], ['log()', 4], ['log10()', 6],
    ['sin()', 4], ['cos()', 4], ['tan()', 4], ['asin()', 5], ['acos()', 5], ['atan()', 5], ['atan2(,)', 6],
    ['deg2rad()', 8], ['rad2deg()', 8], ['sign()', 5], ['trunc()', 6], ['mod(,)', 4], ['clamp(,,)', 6],
    ['lerp(,,)', 5], ['map(,,,,)', 4], ['factorial()', 10], ['gcd(,)', 4], ['lcm(,)', 4], ['randomFloat(,)', 12]
  ]);
  regGroup('Строки', [
    ['upper(" ")', 7], ['lower(" ")', 7], ['trimStr(" ")', 9], ['replace(" ", " ", " ")', 9],
    ['split(" ", ",")', 7], ['substring(" ", 1, 3)', 11], ['charAt(" ", 1)', 8], ['charCode(" ", 1)', 10],
    ['fromCharCode(65)', 14], ['repeatStr(" ", 3)', 11], ['reverseStr(" ")', 12], ['startsWith(" ", " ")', 12],
    ['endsWith(" ", " ")', 10], ['containsStr(" ", " ")', 13], ['strLength(" ")', 11],
    ['padLeft(" ", 3, "0")', 9], ['padRight(" ", 3, "0")', 10], ['countSub(" ", " ")', 10]
  ]);
  regGroup('Списки', [
    ['listSum(" ")', 9], ['listAvg(" ")', 9], ['listMin(" ")', 9], ['listMax(" ")', 9],
    ['listSorted(" ")', 12], ['listReversed(" ")', 14], ['listShuffled(" ")', 14], ['listUnique(" ")', 12],
    ['listFirst(" ")', 11], ['listLast(" ")', 10], ['listSlice(" ", 1, 3)', 11],
    ['listJoin(" ", ", ")', 10], ['listFromString(" ", ",")', 15]
  ]);
  regGroup('Цвета', [
    ['rgb(255, 255, 255)', 4], ['hsl(36, 70, 50)', 4], ['colorMix(" ", " ", 0.5)', 10],
    ['lighten(" ", 20)', 9], ['darken(" ", 20)', 8], ['invert(" ")', 8], ['grayscale(" ")', 11], ['randomColor()']
  ]);
  regGroup('Датчики', [
    ['keyAnyPressed()', null, 'logic-btn'], ['mouseOnStage()', null, 'logic-btn'],
    ['distanceToMouse()'], ['angleToMouse()'], ['isTouchingEdge()', null, 'logic-btn'],
    ['isTouchingActor(" ")', 16, 'logic-btn'], ['distanceToActor(" ")', 16], ['angleToActor(" ")', 13],
    ['actorCount()'], ['stageWidth()'], ['stageHeight()'], ['millis()'], ['frameCount()'], ['fps()'], ['time()'],
    ['year()'], ['month()'], ['day()'], ['hour()'], ['minute()'], ['second()']
  ]);
  regGroup('Данные', [
    ['jsonParse(" ")', 11], ['jsonString(" ")', 12], ['jsonGet(" ", " ")', 10],
    ['base64Encode(" ")', 15], ['base64Decode(" ")', 15], ['uuid()'], ['randomId(" ")', 11],
    ['storageGet(" ")', 13], ['storageExists(" ")', 16, 'logic-btn']
  ]);
  regGroup('Перо / Частицы / Звук', [
    ['penDown()', null, 'logic-btn'], ['penColor()'], ['penSize()'], ['particleCount()'], ['soundVolume()']
  ]);

  /* ============================================================
     String / Color statement blocks (фабрика)
     ============================================================ */
  function callExpr(name, args, actorId) {
    var f = M.exprFunctions && M.exprFunctions[String(name).toLowerCase()];
    return f ? f(args, actorId) : '';
  }
  // args: [key, mode] где 't'=текст, 'n'=число, 'r'=сырое значение
  function varExprBlock(id, cat, parts, fnName, args) {
    def(id, cat, false, parts);
    h(id, function (b, act, token, done) {
      var a = [];
      for (var i = 0; i < args.length; i++) {
        var k = args[i][0], m = args[i][1];
        a.push(m === 'n' ? num(b, k) : (m === 'r' ? raw(b, k) : txtv(b, k)));
      }
      setVarValue(raw(b, 'var'), act.id, callExpr(fnName, a, act.id));
      done();
    });
  }
  varExprBlock('strToUpper', 'string', ['переменная ', vSel(), ' = upper(', txt('text', '"text"', 110), ')'], 'upper', [['text', 't']]);
  varExprBlock('strToLower', 'string', ['переменная ', vSel(), ' = lower(', txt('text', '"TEXT"', 110), ')'], 'lower', [['text', 't']]);
  varExprBlock('strReplace', 'string', ['переменная ', vSel(), ' = replace(', txt('text', '"text"', 90),
    ', найти ', txt('find', '"a"', 60), ', на ', txt('replace', '"b"', 60), ')'], 'replace', [['text', 't'], ['find', 't'], ['replace', 't']]);
  varExprBlock('strLengthVar', 'string', ['переменная ', vSel(), ' = strLength(', txt('text', '"text"', 110), ')'], 'strLength', [['text', 't']]);
  varExprBlock('strTrimVar', 'string', ['переменная ', vSel(), ' = trimStr(', txt('text', '"  text  "', 110), ')'], 'trimStr', [['text', 't']]);
  varExprBlock('strReverseVar', 'string', ['переменная ', vSel(), ' = reverseStr(', txt('text', '"abc"', 110), ')'], 'reverseStr', [['text', 't']]);
  varExprBlock('colorRgbVar', 'color', ['переменная ', vSel(), ' = rgb(r ', txt('r', '122', 44), ', g ', txt('g', '162', 44), ', b ', txt('b', '247', 44), ')'],
    'rgb', [['r', 'n'], ['g', 'n'], ['b', 'n']]);
  varExprBlock('colorHslVar', 'color', ['переменная ', vSel(), ' = hsl(h ', txt('h', '36', 44), ', s ', txt('s', '70', 44), ', l ', txt('l', '50', 44), ')'],
    'hsl', [['h', 'n'], ['s', 'n'], ['l', 'n']]);
  varExprBlock('colorMixVar', 'color', ['переменная ', vSel(), ' = смешать ', col('color1', '#ffffff'), ' и ', col('color2', '#000000'), ' на ', txt('t', '0.5', 54)],
    'colorMix', [['color1', 'r'], ['color2', 'r'], ['t', 'n']]);
  varExprBlock('colorLightenVar', 'color', ['переменная ', vSel(), ' = осветлить ', col('color', '#7aa2f7'), ' на ', txt('amount', '20', 54), ' %'],
    'lighten', [['color', 'r'], ['amount', 'n']]);
  varExprBlock('colorDarkenVar', 'color', ['переменная ', vSel(), ' = затемнить ', col('color', '#7aa2f7'), ' на ', txt('amount', '20', 54), ' %'],
    'darken', [['color', 'r'], ['amount', 'n']]);
  varExprBlock('colorInvertVar', 'color', ['переменная ', vSel(), ' = инвертировать ', col('color', '#ffffff')], 'invert', [['color', 'r']]);
  varExprBlock('colorRandomVar', 'color', ['переменная ', vSel(), ' = случайный цвет'], 'randomColor', []);

  def('strSplitToList', 'string', false, ['список ', lSel(), ' = split(', txt('text', '"a,b,c"', 100), ', разделитель ', txt('sep', '","', 54), ')']);
  h('strSplitToList', function (b, act, token, done) {
    var l = getList(raw(b, 'list'), act.id);
    if (l) {
      var parts = callExpr('split', [txtv(b, 'text'), txtv(b, 'sep')], act.id);
      l.items = U.isArray(parts) ? parts : [];
      ed.renderLists();
    }
    done();
  });
  def('strJoinList', 'string', false, ['переменная ', vSel(), ' = listJoin(', lSel(), ', ', txt('sep', '", "', 60), ')']);
  h('strJoinList', function (b, act, token, done) {
    var l = getList(raw(b, 'list'), act.id);
    setVarValue(raw(b, 'var'), act.id, callExpr('listJoin', [l ? l.items : [], txtv(b, 'sep')], act.id));
    done();
  });

  /* ============================================================
     Runtime patches
     ============================================================ */
  var origBuildHatCache = rt.buildHatCache;
  rt.buildHatCache = function () {
    if (origBuildHatCache) origBuildHatCache();
    var cache = M.hatCache || {};
    M.hatCache = cache;
    var extras = ['whenMouseDown', 'afterMouseUp', 'whileMouseDown'], i, id;
    for (i = 0; i < extras.length; i++) if (!cache[extras[i]]) cache[extras[i]] = [];
    for (id in M.blocks) {
      var b = M.blocks[id];
      if (b && cache[b.defId] && U.inArray(cache[b.defId], id) < 0) cache[b.defId].push(id);
    }
    M.eventMode = M.eventMode || cache.whenMouseDown.length > 0 || cache.afterMouseUp.length > 0;
    M.whileMode = M.whileMode || cache.whileMouseDown.length > 0;
  };
  var origProcessWhileHats = rt.processWhileHats;
  rt.processWhileHats = function () {
    if (origProcessWhileHats) origProcessWhileHats();
    if (!M.running || !M.hatCache || !M.hatCache.whileMouseDown) return;
    if (!M.mouse || !M.mouse.pressed) return;
    var ids = M.hatCache.whileMouseDown;
    for (var i = 0; i < ids.length; i++) if (!M.runningScripts[ids[i]]) rt.startScript(ids[i]);
  };
  var origExecuteSimple = rt.executeSimple;
  rt.executeSimple = function (b, act, token, done) {
    var handler = god.handlers[b.defId];
    if (handler) { handler(b, act, token, done); return; }
    origExecuteSimple(b, act, token, done);
  };
  var origStartRun = rt.startRun;
  rt.startRun = function () { origStartRun(); installGodListeners(); startLoops(); };
  var origStopExecutionOnly = rt.stopExecutionOnly;
  rt.stopExecutionOnly = function () { origStopExecutionOnly(); stopLoops(); stopSounds(); };
  var origRestoreBaseline = rt.restoreBaseline;
  rt.restoreBaseline = function () { origRestoreBaseline(); resetExtras(); };
  if (io) {
    var origImport = io.importProjectData;
    io.importProjectData = function (obj, silent) {
      var ok = origImport(obj, silent);
      if (ok) resetExtras();
      return ok;
    };
  }

  /* ---------- init ---------- */
  function init() { ensurePen(); ensureParticleLayer(); applyCamera(); }
  god.resetExtras = resetExtras;
  god.init = init;
  init();
})(window.PS = window.PS || {});