(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;
  var rt = PS.runtime;
  var X = PS.expr;
  var io = PS.io;

  if (!U || !M || !ed || !rt || !X) return;
  if (M.__psGodPatched) return;

  M.__psGodPatched = true;
  M.exprFunctions = M.exprFunctions || {};

  var god = PS.god = {};

  function now() {
    return Date.now ? Date.now() : +new Date();
  }

  var gs = M.godState || {
    pen: {
      down: true,
      color: '#ffffff',
      size: 3,
      last: null,
      canvas: null,
      ctx: null
    },
    particles: [],
    nextParticleId: 1,
    particleGravityY: 0.08,
    camera: {
      x: 0,
      y: 0,
      zoom: 1,
      shake: 0,
      follow: null
    },
    sound: {
      ctx: null,
      master: null,
      volume: 0.18,
      active: []
    },
    stats: {
      started: now(),
      frames: 0,
      fps: 0,
      lastFps: now()
    },
    storagePrefix: 'pocket-slop:',
    frameTimer: null,
    listenersInstalled: false
  };

  M.godState = gs;

  function injectStyles() {
    if (document.getElementById('ps-god-style')) return;

    var catColors = {
      sensing: '#4d7c5f',
      string: '#b48ead',
      color: '#cf6a5e',
      pen: '#b58b3d',
      particles: '#a96a43',
      camera: '#3f6692',
      sound: '#665c94',
      storage: '#2f5d63',
      debug: '#5d2f35'
    };

    var css = [];

    for (var cat in catColors) {
      if (!Object.prototype.hasOwnProperty.call(catColors, cat)) continue;

      var color = catColors[cat];

      css.push('.block.cat-' + cat + ', .palette-block.cat-' + cat + ' { background: ' + color + ' !important; }');
      css.push('.block.cat-' + cat + ' .block-tab { background: ' + color + ' !important; }');
      css.push('.pc-' + cat + ' { border-left-color: ' + color + ' !important; }');
      css.push('');
    }

    css.push('#psPenCanvas { position: absolute; left: 0; top: 0; pointer-events: none; z-index: 5; }');
    css.push('#psParticleLayer { position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; z-index: 350; }');
    css.push('.ps-particle { position: absolute; border-radius: 50%; pointer-events: none; }');

    var style = document.createElement('style');
    style.id = 'ps-god-style';
    style.type = 'text/css';

    if (style.styleSheet) {
      style.styleSheet.cssText = css.join('\n');
    } else {
      style.appendChild(document.createTextNode(css.join('\n')));
    }

    document.head.appendChild(style);
  }

  injectStyles();

  function hasCategory(id) {
    for (var i = 0; i < M.CATEGORIES.length; i++) {
      if (M.CATEGORIES[i].id == id) return true;
    }
    return false;
  }

  function addCategory(id, title) {
    if (!hasCategory(id)) M.CATEGORIES.push({ id: id, title: title });
  }

  addCategory('sensing', 'Датчики');
  addCategory('string', 'Строки');
  addCategory('color', 'Цвета');
  addCategory('pen', 'Перо');
  addCategory('particles', 'Частицы');
  addCategory('camera', 'Камера');
  addCategory('sound', 'Звук');
  addCategory('storage', 'Хранилище');
  addCategory('debug', 'Отладка');

  function def(id, obj) {
    if (!M.BLOCK_DEFS[id]) M.BLOCK_DEFS[id] = obj;
  }

  god.handlers = {};

  function h(id, fn) {
    god.handlers[id] = fn;
  }

  // -----------------------------
  // Helpers
  // -----------------------------

  function toBool(v) {
    if (v === true || v === false) return v;
    if (typeof v === 'number') return v !== 0;
    if (typeof v === 'string') {
      var s = v.toLowerCase();
      return s !== '' && s !== 'false' && s !== '0';
    }
    if (U.isArray(v)) return v.length > 0;
    return !!v;
  }

  function val(b, key) {
    if (rt && rt.evalBlockValue) return rt.evalBlockValue(b, key);
    var actorId = (M.currentEnv && M.currentEnv.actorId) || b.actorId;
    return X.evalExpr(b.values[key], actorId);
  }

  function num(b, key) {
    return U.num(val(b, key));
  }

  function txt(b, key) {
    return U.displayValue(val(b, key));
  }

  function bool(b, key) {
    return toBool(val(b, key));
  }

  function actorSize(a) {
    return M.ACTOR_SIZE * ((a && a.size) || 100) / 100;
  }

  function actorCenter(a) {
    var s = actorSize(a);
    return {
      x: a.x + s / 2,
      y: a.y + s / 2
    };
  }

  function actorRect(a) {
    var s = actorSize(a);
    return {
      x: a.x,
      y: a.y,
      w: s,
      h: s,
      cx: a.x + s / 2,
      cy: a.y + s / 2
    };
  }

  function actorByName(name) {
    name = U.trim(String(name == null ? '' : name)).toLowerCase();

    for (var i = 0; i < M.actors.length; i++) {
      if (String(M.actors[i].name || '').toLowerCase() == name) {
        return M.actors[i];
      }
    }

    return null;
  }

  function overlap(a, b) {
    if (!a || !b || a == b) return false;

    var r1 = actorRect(a);
    var r2 = actorRect(b);

    return r1.x < r2.x + r2.w &&
           r1.x + r1.w > r2.x &&
           r1.y < r2.y + r2.h &&
           r1.y + r1.h > r2.y;
  }

  function renderActor(act) {
    ed.renderStage();
    if (act && act.id == M.selectedActorId) ed.updateActorUI();
  }

  function setVarValue(name, actorId, value) {
    if (!name) return;

    var v = M.findVarForActor(name, actorId);
    if (!v) return;

    v.value = value;
    ed.renderMonitors();
  }

  function getVarValue(name, actorId) {
    var v = M.findVarForActor(name, actorId);
    return v ? v.value : undefined;
  }

  function getList(name, actorId) {
    return M.findListForActor(name, actorId);
  }

  function toList(v, actorId) {
    if (U.isArray(v)) return v;

    if (typeof v === 'string') {
      var l = getList(v, actorId);
      if (l) return l.items;
    }

    return [];
  }

  function later(fn, ms, token) {
    var t = setTimeout(function () {
      if (M.running && token === M.runToken) fn();
    }, ms);

    M.timers.push(t);
  }

  function poll(condFn, done, token, interval) {
    interval = interval || 50;

    function check() {
      if (!M.running || token !== M.runToken) {
        done();
        return;
      }

      if (condFn()) {
        done();
        return;
      }

      var t = setTimeout(check, interval);
      M.timers.push(t);
    }

    check();
  }

  function normalizeKey(raw) {
    if (rt && rt.normalizeKeyToken) return rt.normalizeKeyToken(raw);

    var s = U.trim(String(raw == null ? '' : raw)).toLowerCase();

    if (!s) return '';
    if (s === ' ' || s === 'space' || s === 'пробел') return 'space';
    if (s === 'up' || s === 'вверх') return 'up';
    if (s === 'down' || s === 'вниз') return 'down';
    if (s === 'left' || s === 'влево') return 'left';
    if (s === 'right' || s === 'вправо') return 'right';
    if (s === 'enter' || s === 'ввод') return 'enter';
    if (s === 'esc' || s === 'escape') return 'esc';

    return s;
  }

  function isKeyDown(key) {
    var k = normalizeKey(key);
    return !!(M.input && M.input.keys && M.input.keys[k]);
  }

  function anyKeyDown() {
    if (!M.input || !M.input.keys) return false;

    for (var k in M.input.keys) {
      if (Object.prototype.hasOwnProperty.call(M.input.keys, k) && M.input.keys[k]) {
        return true;
      }
    }

    return false;
  }

  // -----------------------------
  // Pen layer
  // -----------------------------

  function ensurePen() {
    var stage = U.$('stage');
    if (!stage) return null;

    var canvas = U.$('psPenCanvas');

    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'psPenCanvas';
      canvas.width = M.STAGE_W;
      canvas.height = M.STAGE_H;
      canvas.style.width = M.STAGE_W + 'px';
      canvas.style.height = M.STAGE_H + 'px';

      var monitor = U.$('monitorLayer');
      if (monitor) stage.insertBefore(canvas, monitor);
      else stage.appendChild(canvas);
    }

    gs.pen.canvas = canvas;

    if (!gs.pen.ctx && canvas.getContext) {
      try {
        gs.pen.ctx = canvas.getContext('2d');
      } catch (e) {
        gs.pen.ctx = null;
      }
    }

    return gs.pen.ctx;
  }

  function clearPen() {
    var ctx = ensurePen();
    if (!ctx) return;

    try {
      ctx.clearRect(0, 0, M.STAGE_W, M.STAGE_H);
    } catch (e) {}

    gs.pen.last = null;
  }

  function drawDot(x, y, color, size) {
    var ctx = ensurePen();
    if (!ctx) return;

    try {
      ctx.fillStyle = color || gs.pen.color;
      ctx.beginPath();
      ctx.arc(U.num(x), U.num(y), Math.max(0.5, U.num(size) / 2), 0, Math.PI * 2, false);
      ctx.fill();
    } catch (e) {}
  }

  function drawLine(x1, y1, x2, y2, color, size) {
    var ctx = ensurePen();
    if (!ctx) return;

    try {
      ctx.strokeStyle = color || gs.pen.color;
      ctx.lineWidth = Math.max(0.5, U.num(size));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(U.num(x1), U.num(y1));
      ctx.lineTo(U.num(x2), U.num(y2));
      ctx.stroke();
    } catch (e) {}
  }

  function drawRect(x, y, w, hh, color) {
    var ctx = ensurePen();
    if (!ctx) return;

    try {
      ctx.fillStyle = color || gs.pen.color;
      ctx.fillRect(U.num(x), U.num(y), U.num(w), U.num(hh));
    } catch (e) {}
  }

  // -----------------------------
  // Particles
  // -----------------------------

  function ensureParticleLayer() {
    var stage = U.$('stage');
    if (!stage) return null;

    var layer = U.$('psParticleLayer');

    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'psParticleLayer';

      var monitor = U.$('monitorLayer');
      if (monitor) stage.insertBefore(layer, monitor);
      else stage.appendChild(layer);
    }

    return layer;
  }

  function spawnParticle(x, y, color, size, speed, angle, lifeSec) {
    var layer = ensureParticleLayer();
    if (!layer) return;

    color = color || '#ffffff';
    size = Math.max(1, U.num(size));
    speed = U.num(speed);
    angle = U.num(angle);
    lifeSec = Math.max(0.05, U.num(lifeSec));

    var rad = (angle - 90) * Math.PI / 180;
    var vx = Math.cos(rad) * speed;
    var vy = Math.sin(rad) * speed;
    var lifeFrames = Math.max(1, Math.round(lifeSec * 30));

    var el = document.createElement('div');
    el.className = 'ps-particle';
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
    el.style.width = size + 'px';
    el.style.height = size + 'px';
    el.style.background = color;
    el.style.opacity = '1';

    layer.appendChild(el);

    gs.particles.push({
      id: 'gp' + (gs.nextParticleId++),
      x: U.num(x),
      y: U.num(y),
      vx: vx,
      vy: vy,
      size: size,
      color: color,
      life: lifeFrames,
      maxLife: lifeFrames,
      el: el
    });
  }

  function updateParticles() {
    if (!gs.particles.length) return;

    for (var i = gs.particles.length - 1; i >= 0; i--) {
      var p = gs.particles[i];

      p.life--;

      if (p.life <= 0) {
        if (p.el && p.el.parentNode) p.el.parentNode.removeChild(p.el);
        gs.particles.splice(i, 1);
        continue;
      }

      p.vy += gs.particleGravityY;
      p.x += p.vx;
      p.y += p.vy;

      if (p.el) {
        p.el.style.left = Math.round(p.x) + 'px';
        p.el.style.top = Math.round(p.y) + 'px';
        p.el.style.opacity = String(Math.max(0, p.life / p.maxLife));
      }
    }
  }

  function clearParticles(render) {
    for (var i = 0; i < gs.particles.length; i++) {
      var p = gs.particles[i];
      if (p.el && p.el.parentNode) p.el.parentNode.removeChild(p.el);
    }

    gs.particles = [];

    if (render !== false) {
      // nothing else
    }
  }

  // -----------------------------
  // Camera
  // -----------------------------

  function applyCamera() {
    var stage = U.$('stage');
    if (!stage) return;

    var sx = 0;
    var sy = 0;

    if (gs.camera.shake > 0) {
      sx = (Math.random() * 2 - 1) * gs.camera.shake;
      sy = (Math.random() * 2 - 1) * gs.camera.shake;
    }

    stage.style.transformOrigin = '0 0';
    stage.style.transform =
      'translate(' + sx + 'px,' + sy + 'px) ' +
      'scale(' + gs.camera.zoom + ') ' +
      'translate(' + (-gs.camera.x) + 'px,' + (-gs.camera.y) + 'px)';
  }

  function resetCamera() {
    gs.camera.x = 0;
    gs.camera.y = 0;
    gs.camera.zoom = 1;
    gs.camera.shake = 0;
    gs.camera.follow = null;
    applyCamera();
  }

  // -----------------------------
  // Sound
  // -----------------------------

  function audioCtx() {
    if (gs.sound.ctx) return gs.sound.ctx;

    var AC = window.AudioContext || window.webkitAudioContext || window.mozAudioContext;
    if (!AC) return null;

    try {
      gs.sound.ctx = new AC();
      gs.sound.master = gs.sound.ctx.createGain();
      gs.sound.master.gain.value = gs.sound.volume;
      gs.sound.master.connect(gs.sound.ctx.destination);
    } catch (e) {
      gs.sound.ctx = null;
      gs.sound.master = null;
    }

    return gs.sound.ctx;
  }

  function beep(freq, dur, type, vol) {
    var ctx = audioCtx();
    if (!ctx) return;

    try {
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();

      var o = ctx.createOscillator();
      var g = ctx.createGain();

      o.type = type || 'sine';
      o.frequency.value = Math.max(20, U.num(freq));

      g.gain.value = Math.max(0, U.num(vol));

      o.connect(g);
      g.connect(gs.sound.master || ctx.destination);

      o.start();

      var durSec = Math.max(0.01, U.num(dur));
      var stopAt = ctx.currentTime + durSec;

      o.stop(stopAt);

      gs.sound.active.push({ o: o, g: g });

      later(function () {
        try {
          o.disconnect();
          g.disconnect();
        } catch (e2) {}
      }, durSec * 1000 + 80, M.runToken);
    } catch (e) {}
  }

  function stopSounds() {
    for (var i = 0; i < gs.sound.active.length; i++) {
      var s = gs.sound.active[i];

      try {
        if (s.o) s.o.stop();
      } catch (e) {}

      try {
        if (s.o) s.o.disconnect();
        if (s.g) s.g.disconnect();
      } catch (e2) {}
    }

    gs.sound.active = [];
  }

  // -----------------------------
  // Storage
  // -----------------------------

  function ls() {
    try {
      return window.localStorage;
    } catch (e) {
      return null;
    }
  }

  function lsKey(key) {
    return gs.storagePrefix + U.trim(String(key == null ? '' : key));
  }

  function lsSet(key, value) {
    var s = ls();
    if (!s) return false;

    try {
      s.setItem(lsKey(key), U.displayValue(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function lsGet(key) {
    var s = ls();
    if (!s) return '';

    try {
      var v = s.getItem(lsKey(key));
      return v === null ? '' : v;
    } catch (e) {
      return '';
    }
  }

  function lsRemove(key) {
    var s = ls();
    if (!s) return false;

    try {
      s.removeItem(lsKey(key));
      return true;
    } catch (e) {
      return false;
    }
  }

  function lsClearPocket() {
    var s = ls();
    if (!s) return;

    try {
      var toRemove = [];

      for (var i = 0; i < s.length; i++) {
        var k = s.key(i);
        if (k && String(k).indexOf(gs.storagePrefix) === 0) {
          toRemove.push(k);
        }
      }

      for (var j = 0; j < toRemove.length; j++) {
        s.removeItem(toRemove[j]);
      }
    } catch (e) {}
  }

  // -----------------------------
  // Reset extras
  // -----------------------------

  function resetExtras() {
    clearParticles(false);
    stopSounds();
    clearPen();

    gs.pen.down = true;
    gs.pen.color = '#ffffff';
    gs.pen.size = 3;
    gs.pen.last = null;

    gs.particleGravityY = 0.08;

    gs.camera = {
      x: 0,
      y: 0,
      zoom: 1,
      shake: 0,
      follow: null
    };

    applyCamera();
  }

  // -----------------------------
  // Frame loop
  // -----------------------------

  function startLoops() {
    stopLoops();

    gs.stats.started = now();
    gs.stats.frames = 0;
    gs.stats.fps = 0;
    gs.stats.lastFps = now();

    function tick() {
      if (!M.running) {
        gs.frameTimer = null;
        return;
      }

      gs.stats.frames++;

      var t = now();
      if (t - gs.stats.lastFps >= 1000) {
        gs.stats.fps = Math.round((gs.stats.frames * 1000) / (t - gs.stats.lastFps));
        gs.stats.frames = 0;
        gs.stats.lastFps = t;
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
    }

    tick();
  }

  function stopLoops() {
    if (gs.frameTimer) {
      clearTimeout(gs.frameTimer);
      gs.frameTimer = null;
    }
  }

  // -----------------------------
  // Mouse hats
  // -----------------------------

  function triggerGodHat(defId) {
    if (!M.running || !M.hatCache || !M.hatCache[defId]) return;

    var ids = M.hatCache[defId];

    for (var i = 0; i < ids.length; i++) {
      if (rt.startScript) rt.startScript(ids[i]);
    }
  }

  function installGodListeners() {
    if (gs.listenersInstalled) return;
    gs.listenersInstalled = true;

    var stage = U.$('stage');
    if (!stage) return;

    function onDown(e) {
      if (!M.running) return;

      e = e || window.event;
      var target = e.target || e.srcElement;

      // only stage presses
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

  function containsNode(parent, node) {
    while (node) {
      if (node == parent) return true;
      node = node.parentNode;
    }
    return false;
  }

  // -----------------------------
  // Block definitions
  // -----------------------------

  // Sensing hats
  def('whenMouseDown', {
    cat: 'sensing',
    cls: 'cat-sensing',
    hat: true,
    parts: ['когда нажата мышь на сцене']
  });

  def('afterMouseUp', {
    cat: 'sensing',
    cls: 'cat-sensing',
    hat: true,
    parts: ['после отпускания мыши']
  });

  def('whileMouseDown', {
    cat: 'sensing',
    cls: 'cat-sensing',
    hat: true,
    parts: ['пока мышь нажата']
  });

  def('waitMouse', {
    cat: 'sensing',
    cls: 'cat-sensing',
    parts: ['ждать нажатие мыши']
  });

  def('waitKeyBlock', {
    cat: 'sensing',
    cls: 'cat-sensing',
    parts: [
      'ждать клавишу ',
      { key: 'key', type: 'text', value: 'space', size: 80 }
    ]
  });

  // Motion extra
  def('wrapEdges', {
    cat: 'motion',
    cls: 'cat-motion',
    parts: ['обернуть по краям']
  });

  def('keepInStage', {
    cat: 'motion',
    cls: 'cat-motion',
    parts: ['удерживать в сцене']
  });

  def('moveRandom', {
    cat: 'motion',
    cls: 'cat-motion',
    parts: [
      'идти в случайном направлении ',
      { key: 'steps', type: 'text', value: '10', size: 54 },
      ' шагов'
    ]
  });

  def('pointAwayFromMouse', {
    cat: 'motion',
    cls: 'cat-motion',
    parts: ['повернуть от мыши']
  });

  def('pointAwayFromActor', {
    cat: 'motion',
    cls: 'cat-motion',
    parts: [
      'повернуть от актёра ',
      { key: 'actor', type: 'text', value: 'Актёр 2', size: 100 }
    ]
  });

  def('goToPercent', {
    cat: 'motion',
    cls: 'cat-motion',
    parts: [
      'в x % ',
      { key: 'xp', type: 'text', value: '50', size: 48 },
      ' y % ',
      { key: 'yp', type: 'text', value: '50', size: 48 }
    ]
  });

  // Looks extra
  def('flash', {
    cat: 'looks',
    cls: 'cat-looks',
    parts: [
      'мигнуть ',
      { key: 'times', type: 'text', value: '3', size: 48 },
      ' раз'
    ]
  });

  def('pulse', {
    cat: 'looks',
    cls: 'cat-looks',
    parts: [
      'пульс ',
      { key: 'times', type: 'text', value: '3', size: 48 },
      ' размер на ',
      { key: 'delta', type: 'text', value: '15', size: 48 },
      ' %'
    ]
  });

  def('shakeActor', {
    cat: 'looks',
    cls: 'cat-looks',
    parts: [
      'тряхнуть ',
      { key: 'times', type: 'text', value: '8', size: 48 },
      ' раз'
    ]
  });

  def('setLayerNumber', {
    cat: 'looks',
    cls: 'cat-looks',
    parts: [
      'слой ',
      { key: 'layer', type: 'text', value: '0', size: 54 }
    ]
  });

  def('goForwardLayers', {
    cat: 'looks',
    cls: 'cat-looks',
    parts: [
      'вперёд на ',
      { key: 'n', type: 'text', value: '1', size: 48 },
      ' слоёв'
    ]
  });

  def('goBackLayers', {
    cat: 'looks',
    cls: 'cat-looks',
    parts: [
      'назад на ',
      { key: 'n', type: 'text', value: '1', size: 48 },
      ' слоёв'
    ]
  });

  // Pen
  def('penDown', {
    cat: 'pen',
    cls: 'cat-pen',
    parts: ['перо вниз']
  });

  def('penUp', {
    cat: 'pen',
    cls: 'cat-pen',
    parts: ['перо вверх']
  });

  def('penClear', {
    cat: 'pen',
    cls: 'cat-pen',
    parts: ['очистить перо']
  });

  def('penSetColor', {
    cat: 'pen',
    cls: 'cat-pen',
    parts: [
      'цвет пера ',
      { key: 'color', type: 'color', value: '#ffffff' }
    ]
  });

  def('penSetSize', {
    cat: 'pen',
    cls: 'cat-pen',
    parts: [
      'размер пера ',
      { key: 'size', type: 'text', value: '3', size: 54 }
    ]
  });

  def('penDotActor', {
    cat: 'pen',
    cls: 'cat-pen',
    parts: ['точка пера на актёре']
  });

  def('penDotXY', {
    cat: 'pen',
    cls: 'cat-pen',
    parts: [
      'точка пера x ',
      { key: 'x', type: 'text', value: '50', size: 48 },
      ' y ',
      { key: 'y', type: 'text', value: '50', size: 48 }
    ]
  });

  def('penLineActor', {
    cat: 'pen',
    cls: 'cat-pen',
    parts: ['линия пера к актёру']
  });

  def('penLineXY', {
    cat: 'pen',
    cls: 'cat-pen',
    parts: [
      'линия пера x ',
      { key: 'x', type: 'text', value: '100', size: 48 },
      ' y ',
      { key: 'y', type: 'text', value: '100', size: 48 }
    ]
  });

  def('penStampRect', {
    cat: 'pen',
    cls: 'cat-pen',
    parts: [
      'штамп пера ширина ',
      { key: 'w', type: 'text', value: '20', size: 48 },
      ' высота ',
      { key: 'h', type: 'text', value: '20', size: 48 }
    ]
  });

  // Particles
  def('spawnParticleActor', {
    cat: 'particles',
    cls: 'cat-particles',
    parts: [
      'частица от актёра цвет ',
      { key: 'color', type: 'color', value: '#b58b3d' },
      ' размер ',
      { key: 'size', type: 'text', value: '4', size: 44 },
      ' скорость ',
      { key: 'speed', type: 'text', value: '2', size: 44 },
      ' жизнь ',
      { key: 'life', type: 'text', value: '1', size: 44 },
      ' сек'
    ]
  });

  def('spawnParticleXY', {
    cat: 'particles',
    cls: 'cat-particles',
    parts: [
      'частица x ',
      { key: 'x', type: 'text', value: '100', size: 44 },
      ' y ',
      { key: 'y', type: 'text', value: '80', size: 44 },
      ' угол ',
      { key: 'angle', type: 'text', value: '90', size: 44 },
      ' цвет ',
      { key: 'color', type: 'color', value: '#7aa2f7' },
      ' размер ',
      { key: 'size', type: 'text', value: '4', size: 44 },
      ' скорость ',
      { key: 'speed', type: 'text', value: '2', size: 44 },
      ' жизнь ',
      { key: 'life', type: 'text', value: '1', size: 44 },
      ' сек'
    ]
  });

  def('clearParticles', {
    cat: 'particles',
    cls: 'cat-particles',
    parts: ['очистить частицы']
  });

  def('setParticleGravity', {
    cat: 'particles',
    cls: 'cat-particles',
    parts: [
      'гравитация частиц y ',
      { key: 'gy', type: 'text', value: '0.08', size: 54 }
    ]
  });

  // Camera
  def('cameraSet', {
    cat: 'camera',
    cls: 'cat-camera',
    parts: [
      'камера x ',
      { key: 'x', type: 'text', value: '0', size: 48 },
      ' y ',
      { key: 'y', type: 'text', value: '0', size: 48 }
    ]
  });

  def('cameraZoom', {
    cat: 'camera',
    cls: 'cat-camera',
    parts: [
      'камера зум ',
      { key: 'zoom', type: 'text', value: '1', size: 54 }
    ]
  });

  def('cameraFollowActor', {
    cat: 'camera',
    cls: 'cat-camera',
    parts: [
      'камера следовать за актёром ',
      { key: 'actor', type: 'text', value: 'Актёр 1', size: 100 }
    ]
  });

  def('cameraFollowSelf', {
    cat: 'camera',
    cls: 'cat-camera',
    parts: ['камера следовать за этим актёром']
  });

  def('cameraShake', {
    cat: 'camera',
    cls: 'cat-camera',
    parts: [
      'тряска камеры ',
      { key: 'power', type: 'text', value: '8', size: 54 }
    ]
  });

  def('cameraReset', {
    cat: 'camera',
    cls: 'cat-camera',
    parts: ['сбросить камеру']
  });

  // Sound
  def('soundBeep', {
    cat: 'sound',
    cls: 'cat-sound',
    parts: [
      'звук частота ',
      { key: 'freq', type: 'text', value: '440', size: 54 },
      ' длительность ',
      { key: 'dur', type: 'text', value: '0.15', size: 54 },
      ' сек тип ',
      {
        key: 'type',
        type: 'select',
        value: 'sine',
        options: ['sine', 'square', 'sawtooth', 'triangle']
      },
      ' громкость ',
      { key: 'vol', type: 'text', value: '0.2', size: 54 }
    ]
  });

  def('soundSetVolume', {
    cat: 'sound',
    cls: 'cat-sound',
    parts: [
      'громкость звука ',
      { key: 'vol', type: 'text', value: '0.2', size: 54 }
    ]
  });

  def('soundStopAll', {
    cat: 'sound',
    cls: 'cat-sound',
    parts: ['остановить звуки']
  });

  // Storage
  def('storageSaveText', {
    cat: 'storage',
    cls: 'cat-storage',
    parts: [
      'сохранить ключ ',
      { key: 'key', type: 'text', value: 'slot1', size: 80 },
      ' текст ',
      { key: 'value', type: 'text', value: '"привет"', size: 110 }
    ]
  });

  def('storageLoadText', {
    cat: 'storage',
    cls: 'cat-storage',
    parts: [
      'загрузить ключ ',
      { key: 'key', type: 'text', value: 'slot1', size: 80 },
      ' в переменную ',
      { key: 'var', type: 'varSelectOptional', value: '' }
    ]
  });

  def('storageDeleteKey', {
    cat: 'storage',
    cls: 'cat-storage',
    parts: [
      'удалить ключ ',
      { key: 'key', type: 'text', value: 'slot1', size: 80 }
    ]
  });

  def('storageClearPocket', {
    cat: 'storage',
    cls: 'cat-storage',
    parts: ['очистить хранилище Pocket Slop']
  });

  def('storageSaveVar', {
    cat: 'storage',
    cls: 'cat-storage',
    parts: [
      'сохранить переменную ',
      { key: 'var', type: 'varSelect', value: '' },
      ' в ключ ',
      { key: 'key', type: 'text', value: 'slot1', size: 80 }
    ]
  });

  def('storageLoadVar', {
    cat: 'storage',
    cls: 'cat-storage',
    parts: [
      'загрузить ключ ',
      { key: 'key', type: 'text', value: 'slot1', size: 80 },
      ' в переменную ',
      { key: 'var', type: 'varSelect', value: '' }
    ]
  });

  // Debug
  def('debugLog', {
    cat: 'debug',
    cls: 'cat-debug',
    parts: [
      'записать в консоль ',
      { key: 'value', type: 'text', value: '"Pocket Slop"', size: 130 }
    ]
  });

  def('debugAlert', {
    cat: 'debug',
    cls: 'cat-debug',
    parts: [
      'показать окно ',
      { key: 'text', type: 'text', value: '"На блессе"', size: 130 }
    ]
  });

  def('debugPrompt', {
    cat: 'debug',
    cls: 'cat-debug',
    parts: [
      'спросить ',
      { key: 'text', type: 'text', value: '"Введите имя"', size: 120 },
      ' в переменную ',
      { key: 'var', type: 'varSelectOptional', value: '' }
    ]
  });

  // Lists extra
  def('listSort', {
    cat: 'lists',
    cls: 'cat-lists',
    parts: [
      'сортировать список ',
      { key: 'list', type: 'listSelect', value: '' },
      ' ',
      {
        key: 'order',
        type: 'select',
        value: 'asc',
        options: ['asc', 'desc']
      }
    ]
  });

  def('listReverse', {
    cat: 'lists',
    cls: 'cat-lists',
    parts: [
      'перевернуть список ',
      { key: 'list', type: 'listSelect', value: '' }
    ]
  });

  def('listShuffle', {
    cat: 'lists',
    cls: 'cat-lists',
    parts: [
      'перемешать список ',
      { key: 'list', type: 'listSelect', value: '' }
    ]
  });

  def('listUnique', {
    cat: 'lists',
    cls: 'cat-lists',
    parts: [
      'уникальные в списке ',
      { key: 'list', type: 'listSelect', value: '' }
    ]
  });

  def('listAddSplit', {
    cat: 'lists',
    cls: 'cat-lists',
    parts: [
      'добавить в список ',
      { key: 'list', type: 'listSelect', value: '' },
      ' строку ',
      { key: 'text', type: 'text', value: '"a,b,c"', size: 100 },
      ' по разделителю ',
      { key: 'sep', type: 'text', value: '","', size: 54 }
    ]
  });

  // Variables extra
  def('toggleVar', {
    cat: 'variables',
    cls: 'cat-variables',
    parts: [
      'переключить переменную ',
      { key: 'var', type: 'varSelect', value: '' }
    ]
  });

  // Physics extra
  def('physicsSpringTo', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: [
      'пружина к x ',
      { key: 'x', type: 'text', value: '100', size: 48 },
      ' y ',
      { key: 'y', type: 'text', value: '60', size: 48 },
      ' жёсткость ',
      { key: 'k', type: 'text', value: '0.08', size: 54 }
    ]
  });

  def('physicsOrbit', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: [
      'орбита вокруг x ',
      { key: 'x', type: 'text', value: '100', size: 48 },
      ' y ',
      { key: 'y', type: 'text', value: '60', size: 48 },
      ' скорость ',
      { key: 'speed', type: 'text', value: '1.5', size: 54 }
    ]
  });

  def('physicsImpulseDirection', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: [
      'импульс в направлении ',
      { key: 'force', type: 'text', value: '3', size: 54 }
    ]
  });

  // -----------------------------
  // Handlers
  // -----------------------------

  h('whenMouseDown', function (b, act, token, done) { done(); });
  h('afterMouseUp', function (b, act, token, done) { done(); });
  h('whileMouseDown', function (b, act, token, done) { done(); });

  h('waitMouse', function (b, act, token, done) {
    poll(function () {
      return !!(M.mouse && M.mouse.pressed);
    }, done, token, 40);
  });

  h('waitKeyBlock', function (b, act, token, done) {
    var key = txt(b, 'key');
    poll(function () {
      return isKeyDown(key);
    }, done, token, 40);
  });

  h('wrapEdges', function (b, act, token, done) {
    var s = actorSize(act);

    if (act.x + s < 0) act.x = M.STAGE_W;
    if (act.x > M.STAGE_W) act.x = -s;
    if (act.y + s < 0) act.y = M.STAGE_H;
    if (act.y > M.STAGE_H) act.y = -s;

    renderActor(act);
    done();
  });

  h('keepInStage', function (b, act, token, done) {
    var s = actorSize(act);
    act.x = U.clamp(act.x, 0, M.STAGE_W - s);
    act.y = U.clamp(act.y, 0, M.STAGE_H - s);
    renderActor(act);
    done();
  });

  h('moveRandom', function (b, act, token, done) {
    var steps = num(b, 'steps');
    var dir = Math.random() * 360;
    var rad = (dir - 90) * Math.PI / 180;

    act.direction = U.normDir(dir);
    act.x += Math.cos(rad) * steps;
    act.y += Math.sin(rad) * steps;

    renderActor(act);
    done();
  });

  h('pointAwayFromMouse', function (b, act, token, done) {
    if (!M.mouse) {
      done();
      return;
    }

    var c = actorCenter(act);
    var dx = c.x - M.mouse.x;
    var dy = c.y - M.mouse.y;

    if (dx !== 0 || dy !== 0) {
      act.direction = U.normDir(Math.atan2(dy, dx) * 180 / Math.PI + 90);
    }

    renderActor(act);
    done();
  });

  h('pointAwayFromActor', function (b, act, token, done) {
    var other = actorByName(txt(b, 'actor'));

    if (!other) {
      done();
      return;
    }

    var c1 = actorCenter(act);
    var c2 = actorCenter(other);
    var dx = c1.x - c2.x;
    var dy = c1.y - c2.y;

    if (dx !== 0 || dy !== 0) {
      act.direction = U.normDir(Math.atan2(dy, dx) * 180 / Math.PI + 90);
    }

    renderActor(act);
    done();
  });

  h('goToPercent', function (b, act, token, done) {
    act.x = (U.clamp(num(b, 'xp'), 0, 100) / 100) * M.STAGE_W;
    act.y = (U.clamp(num(b, 'yp'), 0, 100) / 100) * M.STAGE_H;
    renderActor(act);
    done();
  });

  h('flash', function (b, act, token, done) {
    var rem = Math.max(0, Math.floor(num(b, 'times')));
    var original = act.visible;

    function step() {
      if (!M.running || token !== M.runToken || rem <= 0) {
        act.visible = original;
        renderActor(act);
        ed.renderActorList();
        done();
        return;
      }

      rem--;
      act.visible = false;
      renderActor(act);
      ed.renderActorList();

      later(function () {
        act.visible = true;
        renderActor(act);
        ed.renderActorList();

        later(step, 90, token);
      }, 90, token);
    }

    step();
  });

  h('pulse', function (b, act, token, done) {
    var rem = Math.max(0, Math.floor(num(b, 'times')));
    var delta = num(b, 'delta');
    var original = act.size || 100;

    function step() {
      if (!M.running || token !== M.runToken || rem <= 0) {
        act.size = original;
        renderActor(act);
        done();
        return;
      }

      rem--;
      act.size = U.clamp(original + delta, 10, 500);
      renderActor(act);

      later(function () {
        act.size = original;
        renderActor(act);

        later(step, 100, token);
      }, 100, token);
    }

    step();
  });

  h('shakeActor', function (b, act, token, done) {
    var rem = Math.max(0, Math.floor(num(b, 'times')));
    var ox = act.x;
    var oy = act.y;

    function step() {
      if (!M.running || token !== M.runToken || rem <= 0) {
        act.x = ox;
        act.y = oy;
        renderActor(act);
        done();
        return;
      }

      rem--;
      act.x = ox + (Math.random() * 2 - 1) * 5;
      act.y = oy + (Math.random() * 2 - 1) * 5;
      renderActor(act);

      later(step, 30, token);
    }

    step();
  });

  h('setLayerNumber', function (b, act, token, done) {
    act.layer = num(b, 'layer');
    renderActor(act);
    done();
  });

  h('goForwardLayers', function (b, act, token, done) {
    act.layer = (act.layer || 0) + num(b, 'n');
    renderActor(act);
    done();
  });

  h('goBackLayers', function (b, act, token, done) {
    act.layer = (act.layer || 0) - num(b, 'n');
    renderActor(act);
    done();
  });

  h('penDown', function (b, act, token, done) {
    gs.pen.down = true;
    gs.pen.last = actorCenter(act);
    done();
  });

  h('penUp', function (b, act, token, done) {
    gs.pen.down = false;
    gs.pen.last = null;
    done();
  });

  h('penClear', function (b, act, token, done) {
    clearPen();
    done();
  });

  h('penSetColor', function (b, act, token, done) {
    gs.pen.color = U.trim(String(b.values.color || '#ffffff'));
    done();
  });

  h('penSetSize', function (b, act, token, done) {
    gs.pen.size = U.clamp(num(b, 'size'), 0.5, 80);
    done();
  });

  h('penDotActor', function (b, act, token, done) {
    var c = actorCenter(act);
    drawDot(c.x, c.y, gs.pen.color, gs.pen.size);
    gs.pen.last = c;
    done();
  });

  h('penDotXY', function (b, act, token, done) {
    var x = num(b, 'x');
    var y = num(b, 'y');
    drawDot(x, y, gs.pen.color, gs.pen.size);
    gs.pen.last = { x: x, y: y };
    done();
  });

  h('penLineActor', function (b, act, token, done) {
    var c = actorCenter(act);

    if (gs.pen.down) {
      var from = gs.pen.last || c;
      drawLine(from.x, from.y, c.x, c.y, gs.pen.color, gs.pen.size);
    }

    gs.pen.last = c;
    done();
  });

  h('penLineXY', function (b, act, token, done) {
    var x = num(b, 'x');
    var y = num(b, 'y');

    if (gs.pen.down) {
      var from = gs.pen.last || actorCenter(act);
      drawLine(from.x, from.y, x, y, gs.pen.color, gs.pen.size);
    }

    gs.pen.last = { x: x, y: y };
    done();
  });

  h('penStampRect', function (b, act, token, done) {
    var c = actorCenter(act);
    var w = num(b, 'w');
    var hh = num(b, 'h');

    drawRect(c.x - w / 2, c.y - hh / 2, w, hh, gs.pen.color);
    done();
  });

  h('spawnParticleActor', function (b, act, token, done) {
    var c = actorCenter(act);
    spawnParticle(
      c.x,
      c.y,
      String(b.values.color || '#ffffff'),
      num(b, 'size'),
      num(b, 'speed'),
      act.direction || 90,
      num(b, 'life')
    );
    done();
  });

  h('spawnParticleXY', function (b, act, token, done) {
    spawnParticle(
      num(b, 'x'),
      num(b, 'y'),
      String(b.values.color || '#ffffff'),
      num(b, 'size'),
      num(b, 'speed'),
      num(b, 'angle'),
      num(b, 'life')
    );
    done();
  });

  h('clearParticles', function (b, act, token, done) {
    clearParticles(true);
    done();
  });

  h('setParticleGravity', function (b, act, token, done) {
    gs.particleGravityY = num(b, 'gy');
    done();
  });

  h('cameraSet', function (b, act, token, done) {
    gs.camera.x = num(b, 'x');
    gs.camera.y = num(b, 'y');
    applyCamera();
    done();
  });

  h('cameraZoom', function (b, act, token, done) {
    gs.camera.zoom = U.clamp(num(b, 'zoom'), 0.2, 4);
    applyCamera();
    done();
  });

  h('cameraFollowActor', function (b, act, token, done) {
    var other = actorByName(txt(b, 'actor'));
    gs.camera.follow = other ? other.id : null;
    done();
  });

  h('cameraFollowSelf', function (b, act, token, done) {
    gs.camera.follow = act.id;
    done();
  });

  h('cameraShake', function (b, act, token, done) {
    gs.camera.shake = Math.max(0, num(b, 'power'));
    done();
  });

  h('cameraReset', function (b, act, token, done) {
    resetCamera();
    done();
  });

  h('soundBeep', function (b, act, token, done) {
    beep(
      num(b, 'freq'),
      num(b, 'dur'),
      String(b.values.type || 'sine'),
      U.clamp(num(b, 'vol'), 0, 1)
    );
    done();
  });

  h('soundSetVolume', function (b, act, token, done) {
    gs.sound.volume = U.clamp(num(b, 'vol'), 0, 1);

    if (gs.sound.master) {
      try {
        gs.sound.master.gain.value = gs.sound.volume;
      } catch (e) {}
    }

    done();
  });

  h('soundStopAll', function (b, act, token, done) {
    stopSounds();
    done();
  });

  h('storageSaveText', function (b, act, token, done) {
    lsSet(txt(b, 'key'), txt(b, 'value'));
    done();
  });

  h('storageLoadText', function (b, act, token, done) {
    var v = lsGet(txt(b, 'key'));
    var varName = U.trim(String(b.values.var || ''));

    if (varName) {
      setVarValue(varName, act.id, v);
    }

    done();
  });

  h('storageDeleteKey', function (b, act, token, done) {
    lsRemove(txt(b, 'key'));
    done();
  });

  h('storageClearPocket', function (b, act, token, done) {
    lsClearPocket();
    done();
  });

  h('storageSaveVar', function (b, act, token, done) {
    var varName = U.trim(String(b.values.var || ''));
    var key = txt(b, 'key');

    if (varName) {
      lsSet(key, U.displayValue(getVarValue(varName, act.id)));
    }

    done();
  });

  h('storageLoadVar', function (b, act, token, done) {
    var varName = U.trim(String(b.values.var || ''));
    var key = txt(b, 'key');

    if (varName) {
      setVarValue(varName, act.id, lsGet(key));
    }

    done();
  });

  h('debugLog', function (b, act, token, done) {
    try {
      if (window.console && console.log) {
        console.log('[Pocket Slop]', txt(b, 'value'));
      }
    } catch (e) {}

    done();
  });

  h('debugAlert', function (b, act, token, done) {
    try {
      alert(txt(b, 'text'));
    } catch (e) {}

    done();
  });

  h('debugPrompt', function (b, act, token, done) {
    var ans = '';

    try {
      ans = window.prompt(txt(b, 'text'), '') || '';
    } catch (e) {
      ans = '';
    }

    var varName = U.trim(String(b.values.var || ''));
    if (varName) setVarValue(varName, act.id, ans);

    done();
  });

  h('listSort', function (b, act, token, done) {
    var l = getList(txt(b, 'list'), act.id);

    if (l) {
      var order = String(b.values.order || 'asc');

      l.items.sort(function (a, bb) {
        var na = parseFloat(a);
        var nb = parseFloat(bb);

        if (!isNaN(na) && !isNaN(nb)) {
          return order == 'desc' ? nb - na : na - nb;
        }

        var sa = U.displayValue(a);
        var sb = U.displayValue(bb);

        if (sa < sb) return order == 'desc' ? 1 : -1;
        if (sa > sb) return order == 'desc' ? -1 : 1;
        return 0;
      });

      ed.renderLists();
    }

    done();
  });

  h('listReverse', function (b, act, token, done) {
    var l = getList(txt(b, 'list'), act.id);

    if (l) {
      l.items.reverse();
      ed.renderLists();
    }

    done();
  });

  h('listShuffle', function (b, act, token, done) {
    var l = getList(txt(b, 'list'), act.id);

    if (l) {
      for (var i = l.items.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = l.items[i];
        l.items[i] = l.items[j];
        l.items[j] = tmp;
      }

      ed.renderLists();
    }

    done();
  });

  h('listUnique', function (b, act, token, done) {
    var l = getList(txt(b, 'list'), act.id);

    if (l) {
      var out = [];

      for (var i = 0; i < l.items.length; i++) {
        if (U.inArray(out, l.items[i]) < 0) {
          out.push(l.items[i]);
        }
      }

      l.items = out;
      ed.renderLists();
    }

    done();
  });

  h('listAddSplit', function (b, act, token, done) {
    var l = getList(txt(b, 'list'), act.id);

    if (l) {
      var text = txt(b, 'text');
      var sep = txt(b, 'sep') || ',';
      var parts = text.split(sep);

      for (var i = 0; i < parts.length; i++) {
        l.items.push(parts[i]);
      }

      ed.renderLists();
    }

    done();
  });

  h('toggleVar', function (b, act, token, done) {
    var name = U.trim(String(b.values.var || ''));
    var v = M.findVarForActor(name, act.id);

    if (v) {
      v.value = !toBool(v.value);
      ed.renderMonitors();
    }

    done();
  });

  h('physicsSpringTo', function (b, act, token, done) {
    var p = act;

    if (PS.blockPack && PS.blockPack.phys) {
      p = PS.blockPack.phys(act);
      p.physicsEnabled = true;
    }

    var mass = U.num(p.mass) > 0 ? U.num(p.mass) : 1;
    var c = actorCenter(act);
    var tx = num(b, 'x');
    var ty = num(b, 'y');
    var k = num(b, 'k');

    var dx = tx - c.x;
    var dy = ty - c.y;

    p.vx = U.num(p.vx) + (dx * k) / mass;
    p.vy = U.num(p.vy) + (dy * k) / mass;

    renderActor(act);
    done();
  });

  h('physicsOrbit', function (b, act, token, done) {
    var p = act;

    if (PS.blockPack && PS.blockPack.phys) {
      p = PS.blockPack.phys(act);
      p.physicsEnabled = true;
    }

    var mass = U.num(p.mass) > 0 ? U.num(p.mass) : 1;
    var c = actorCenter(act);
    var tx = num(b, 'x');
    var ty = num(b, 'y');
    var speed = num(b, 'speed');

    var dx = c.x - tx;
    var dy = c.y - ty;
    var len = Math.sqrt(dx * dx + dy * dy);

    if (len > 0) {
      var nx = -dy / len;
      var ny = dx / len;

      p.vx = U.num(p.vx) + (nx * speed) / mass;
      p.vy = U.num(p.vy) + (ny * speed) / mass;
    }

    renderActor(act);
    done();
  });

  h('physicsImpulseDirection', function (b, act, token, done) {
    var p = act;

    if (PS.blockPack && PS.blockPack.phys) {
      p = PS.blockPack.phys(act);
      p.physicsEnabled = true;
    }

    var mass = U.num(p.mass) > 0 ? U.num(p.mass) : 1;
    var force = num(b, 'force');
    var rad = ((act.direction || 90) - 90) * Math.PI / 180;

    p.vx = U.num(p.vx) + (Math.cos(rad) * force) / mass;
    p.vy = U.num(p.vy) + (Math.sin(rad) * force) / mass;

    renderActor(act);
    done();
  });

  // -----------------------------
  // Expression functions
  // -----------------------------

  function ef(name, fn) {
    M.exprFunctions[String(name).toLowerCase()] = fn;
  }

  function argNum(args, i) {
    return U.num(args[i]);
  }

  function argStr(args, i) {
    return U.displayValue(args[i]);
  }

  function argList(args, i, actorId) {
    return toList(args[i], actorId);
  }

  function getPath(obj, path) {
    path = U.trim(String(path == null ? '' : path));

    if (!path || obj == null) return undefined;

    var normalized = path
      .replace(/\[(\w+)\]/g, '.$1')
      .replace(/^\./, '');

    var parts = normalized.split('.');
    var cur = obj;

    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return undefined;
      cur = cur[parts[i]];
    }

    return cur;
  }

  function godStringify(v) {
    if (v === null || v === undefined) return 'null';

    var t = typeof v;

    if (t === 'number') return isFinite(v) ? String(v) : 'null';
    if (t === 'boolean') return String(v);
    if (t === 'string') {
      return '"' + v
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\n/g, '\\n')
        .replace(/\r/g, '\\r')
        .replace(/\t/g, '\\t') + '"';
    }

    if (U.isArray(v)) {
      var parts = [];
      for (var i = 0; i < v.length; i++) parts.push(godStringify(v[i]));
      return '[' + parts.join(',') + ']';
    }

    if (t === 'object') {
      var objParts = [];
      for (var k in v) {
        if (Object.prototype.hasOwnProperty.call(v, k)) {
          objParts.push('"' + k + '":' + godStringify(v[k]));
        }
      }
      return '{' + objParts.join(',') + '}';
    }

    return 'null';
  }

  function parseColor(c) {
    c = U.trim(String(c == null ? '' : c)).toLowerCase();

    if (c.indexOf('#') === 0) {
      var hex = c.substring(1);

      if (hex.length === 3) {
        return {
          r: parseInt(hex.charAt(0) + hex.charAt(0), 16),
          g: parseInt(hex.charAt(1) + hex.charAt(1), 16),
          b: parseInt(hex.charAt(2) + hex.charAt(2), 16)
        };
      }

      if (hex.length >= 6) {
        return {
          r: parseInt(hex.substring(0, 2), 16),
          g: parseInt(hex.substring(2, 4), 16),
          b: parseInt(hex.substring(4, 6), 16)
        };
      }
    }

    var m = c.match(/rgba?\s*\(\s*([\d\.]+)\s*,\s*([\d\.]+)\s*,\s*([\d\.]+)/i);
    if (m) {
      return {
        r: U.num(m[1]),
        g: U.num(m[2]),
        b: U.num(m[3])
      };
    }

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
    s = U.clamp(U.num(s) / 100, 0, 1);
    l = U.clamp(U.num(l) / 100, 0, 1);

    var c = (1 - Math.abs(2 * l - 1)) * s;
    var x = c * (1 - Math.abs((h / 60) % 2 - 1));
    var m = l - c / 2;

    var r = 0, g = 0, b = 0;

    if (h < 60) { r = c; g = x; b = 0; }
    else if (h < 120) { r = x; g = c; b = 0; }
    else if (h < 180) { r = 0; g = c; b = x; }
    else if (h < 240) { r = 0; g = x; b = c; }
    else if (h < 300) { r = x; g = 0; b = c; }
    else { r = c; g = 0; b = x; }

    return colorToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
  }

  // Math
  ef('pi', function () { return Math.PI; });
  ef('e', function () { return Math.E; });
  ef('phi', function () { return (1 + Math.sqrt(5)) / 2; });
  ef('sqrt', function (args) { return Math.sqrt(argNum(args, 0)); });
  ef('pow', function (args) { return Math.pow(argNum(args, 0), argNum(args, 1)); });
  ef('log', function (args) { return Math.log(argNum(args, 0)); });
  ef('log10', function (args) { return Math.log(argNum(args, 0)) / Math.LN10; });
  ef('sin', function (args) { return Math.sin(argNum(args, 0) * Math.PI / 180); });
  ef('cos', function (args) { return Math.cos(argNum(args, 0) * Math.PI / 180); });
  ef('tan', function (args) { return Math.tan(argNum(args, 0) * Math.PI / 180); });
  ef('asin', function (args) { return Math.asin(argNum(args, 0)) * 180 / Math.PI; });
  ef('acos', function (args) { return Math.acos(argNum(args, 0)) * 180 / Math.PI; });
  ef('atan', function (args) { return Math.atan(argNum(args, 0)) * 180 / Math.PI; });
  ef('atan2', function (args) { return Math.atan2(argNum(args, 0), argNum(args, 1)) * 180 / Math.PI; });
  ef('deg2rad', function (args) { return argNum(args, 0) * Math.PI / 180; });
  ef('rad2deg', function (args) { return argNum(args, 0) * 180 / Math.PI; });
  ef('sign', function (args) {
    var n = argNum(args, 0);
    return n > 0 ? 1 : (n < 0 ? -1 : 0);
  });
  ef('trunc', function (args) {
    var n = argNum(args, 0);
    return n < 0 ? Math.ceil(n) : Math.floor(n);
  });
  ef('mod', function (args) {
    var a = argNum(args, 0);
    var b = argNum(args, 1);
    return b === 0 ? 0 : a % b;
  });
  ef('clamp', function (args) {
    return U.clamp(argNum(args, 0), argNum(args, 1), argNum(args, 2));
  });
  ef('lerp', function (args) {
    var a = argNum(args, 0);
    var b = argNum(args, 1);
    var t = argNum(args, 2);
    return a + (b - a) * t;
  });
  ef('map', function (args) {
    var v = argNum(args, 0);
    var inMin = argNum(args, 1);
    var inMax = argNum(args, 2);
    var outMin = argNum(args, 3);
    var outMax = argNum(args, 4);

    if (inMax === inMin) return outMin;

    return outMin + ((v - inMin) / (inMax - inMin)) * (outMax - outMin);
  });
  ef('factorial', function (args) {
    var n = Math.max(0, Math.floor(argNum(args, 0)));
    var res = 1;
    for (var i = 2; i <= n; i++) res *= i;
    return res;
  });
  ef('gcd', function (args) {
    var a = Math.abs(Math.floor(argNum(args, 0)));
    var b = Math.abs(Math.floor(argNum(args, 1)));

    while (b) {
      var t = b;
      b = a % b;
      a = t;
    }

    return a;
  });
  ef('lcm', function (args) {
    var a = Math.abs(Math.floor(argNum(args, 0)));
    var b = Math.abs(Math.floor(argNum(args, 1)));
    if (!a || !b) return 0;
    return Math.abs(a * b) / M.exprFunctions.gcd([a, b]);
  });
  ef('randomFloat', function (args) {
    var mn = args.length >= 2 ? argNum(args, 0) : 0;
    var mx = args.length >= 2 ? argNum(args, 1) : argNum(args, 0);
    if (mn > mx) {
      var tmp = mn;
      mn = mx;
      mx = tmp;
    }
    return mn + Math.random() * (mx - mn);
  });

  // Strings
  ef('upper', function (args) { return argStr(args, 0).toUpperCase(); });
  ef('lower', function (args) { return argStr(args, 0).toLowerCase(); });
  ef('trimStr', function (args) { return U.trim(argStr(args, 0)); });
  ef('replace', function (args) {
    return argStr(args, 0).split(argStr(args, 1)).join(argStr(args, 2));
  });
  ef('split', function (args) {
    return argStr(args, 0).split(argStr(args, 1) || ',');
  });
  ef('substring', function (args) {
    var s = argStr(args, 0);
    var start = Math.max(1, Math.floor(argNum(args, 1)));
    var len = args.length > 2 ? Math.floor(argNum(args, 2)) : (s.length - start + 1);

    return s.substring(start - 1, start - 1 + len);
  });
  ef('charAt', function (args) {
    var s = argStr(args, 0);
    var i = Math.floor(argNum(args, 1));
    return (i >= 1 && i <= s.length) ? s.charAt(i - 1) : '';
  });
  ef('charCode', function (args) {
    var s = argStr(args, 0);
    var i = Math.floor(argNum(args, 1));
    return (i >= 1 && i <= s.length) ? s.charCodeAt(i - 1) : 0;
  });
  ef('fromCharCode', function (args) {
    return String.fromCharCode(Math.floor(argNum(args, 0)));
  });
  ef('repeatStr', function (args) {
    var s = argStr(args, 0);
    var n = Math.max(0, Math.floor(argNum(args, 1)));
    var out = '';
    for (var i = 0; i < n; i++) out += s;
    return out;
  });
  ef('reverseStr', function (args) {
    var s = argStr(args, 0);
    var out = '';
    for (var i = s.length - 1; i >= 0; i--) out += s.charAt(i);
    return out;
  });
  ef('startsWith', function (args) {
    return argStr(args, 0).indexOf(argStr(args, 1)) === 0;
  });
  ef('endsWith', function (args) {
    var s = argStr(args, 0);
    var p = argStr(args, 1);
    return p === '' || s.substring(s.length - p.length) === p;
  });
  ef('containsStr', function (args) {
    return argStr(args, 0).indexOf(argStr(args, 1)) >= 0;
  });
  ef('strLength', function (args) {
    return argStr(args, 0).length;
  });
  ef('padLeft', function (args) {
    var s = argStr(args, 0);
    var len = Math.floor(argNum(args, 1));
    var ch = argStr(args, 2) || ' ';

    while (s.length < len) s = ch + s;

    return s;
  });
  ef('padRight', function (args) {
    var s = argStr(args, 0);
    var len = Math.floor(argNum(args, 1));
    var ch = argStr(args, 2) || ' ';

    while (s.length < len) s = s + ch;

    return s;
  });
  ef('countSub', function (args) {
    var s = argStr(args, 0);
    var sub = argStr(args, 1);

    if (!sub) return 0;

    var count = 0;
    var idx = 0;

    while (true) {
      idx = s.indexOf(sub, idx);
      if (idx < 0) break;
      count++;
      idx += sub.length;
    }

    return count;
  });

  // Lists
  ef('listSum', function (args, actorId) {
    var arr = argList(args, 0, actorId);
    var sum = 0;
    for (var i = 0; i < arr.length; i++) sum += U.num(arr[i]);
    return sum;
  });
  ef('listAvg', function (args, actorId) {
    var arr = argList(args, 0, actorId);
    if (!arr.length) return 0;

    var sum = 0;
    for (var i = 0; i < arr.length; i++) sum += U.num(arr[i]);

    return sum / arr.length;
  });
  ef('listMin', function (args, actorId) {
    var arr = argList(args, 0, actorId);
    if (!arr.length) return 0;

    var min = Infinity;
    for (var i = 0; i < arr.length; i++) min = Math.min(min, U.num(arr[i]));

    return min === Infinity ? 0 : min;
  });
  ef('listMax', function (args, actorId) {
    var arr = argList(args, 0, actorId);
    if (!arr.length) return 0;

    var max = -Infinity;
    for (var i = 0; i < arr.length; i++) max = Math.max(max, U.num(arr[i]));

    return max === -Infinity ? 0 : max;
  });
  ef('listSorted', function (args, actorId) {
    var arr = argList(args, 0, actorId).slice();

    arr.sort(function (a, b) {
      var na = parseFloat(a);
      var nb = parseFloat(b);

      if (!isNaN(na) && !isNaN(nb)) return na - nb;

      var sa = U.displayValue(a);
      var sb = U.displayValue(b);

      if (sa < sb) return -1;
      if (sa > sb) return 1;
      return 0;
    });

    return arr;
  });
  ef('listReversed', function (args, actorId) {
    return argList(args, 0, actorId).slice().reverse();
  });
  ef('listShuffled', function (args, actorId) {
    var arr = argList(args, 0, actorId).slice();

    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }

    return arr;
  });
  ef('listUnique', function (args, actorId) {
    var arr = argList(args, 0, actorId);
    var out = [];

    for (var i = 0; i < arr.length; i++) {
      if (U.inArray(out, arr[i]) < 0) out.push(arr[i]);
    }

    return out;
  });
  ef('listFirst', function (args, actorId) {
    var arr = argList(args, 0, actorId);
    return arr.length ? arr[0] : '';
  });
  ef('listLast', function (args, actorId) {
    var arr = argList(args, 0, actorId);
    return arr.length ? arr[arr.length - 1] : '';
  });
  ef('listSlice', function (args, actorId) {
    var arr = argList(args, 0, actorId);
    var start = Math.max(1, Math.floor(argNum(args, 1)));
    var count = args.length > 2 ? Math.floor(argNum(args, 2)) : (arr.length - start + 1);

    return arr.slice(start - 1, start - 1 + count);
  });
  ef('listJoin', function (args, actorId) {
    var arr = argList(args, 0, actorId);
    var sep = args.length > 1 ? argStr(args, 1) : ', ';

    var out = '';

    for (var i = 0; i < arr.length; i++) {
      if (i > 0) out += sep;
      out += U.displayValue(arr[i]);
    }

    return out;
  });
  ef('listFromString', function (args) {
    return argStr(args, 0).split(argStr(args, 1) || ',');
  });

  // Colors
  ef('rgb', function (args) {
    return colorToHex(argNum(args, 0), argNum(args, 1), argNum(args, 2));
  });
  ef('hsl', function (args) {
    return hslToHex(argNum(args, 0), argNum(args, 1), argNum(args, 2));
  });
  ef('colorMix', function (args) {
    var a = parseColor(args[0]);
    var b = parseColor(args[1]);
    var t = U.clamp(argNum(args, 2), 0, 1);

    return colorToHex(
      a.r + (b.r - a.r) * t,
      a.g + (b.g - a.g) * t,
      a.b + (b.b - a.b) * t
    );
  });
  ef('lighten', function (args) {
    var c = parseColor(args[0]);
    var amt = argNum(args, 1) / 100;

    return colorToHex(
      c.r + (255 - c.r) * amt,
      c.g + (255 - c.g) * amt,
      c.b + (255 - c.b) * amt
    );
  });
  ef('darken', function (args) {
    var c = parseColor(args[0]);
    var amt = argNum(args, 1) / 100;

    return colorToHex(
      c.r * (1 - amt),
      c.g * (1 - amt),
      c.b * (1 - amt)
    );
  });
  ef('invert', function (args) {
    var c = parseColor(args[0]);
    return colorToHex(255 - c.r, 255 - c.g, 255 - c.b);
  });
  ef('grayscale', function (args) {
    var c = parseColor(args[0]);
    var g = c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
    return colorToHex(g, g, g);
  });
  ef('randomColor', function () {
    return colorToHex(
      Math.floor(Math.random() * 256),
      Math.floor(Math.random() * 256),
      Math.floor(Math.random() * 256)
    );
  });

  // Sensing
  ef('keyAnyPressed', function () {
    return anyKeyDown();
  });
  ef('mouseOnStage', function () {
    return !!(M.mouse && M.mouse.x >= 0 && M.mouse.y >= 0 && M.mouse.x <= M.STAGE_W && M.mouse.y <= M.STAGE_H);
  });
  ef('distanceToMouse', function (args, actorId) {
    var act = M.getActorById(actorId);
    if (!act || !M.mouse) return 0;

    var c = actorCenter(act);
    var dx = c.x - M.mouse.x;
    var dy = c.y - M.mouse.y;

    return Math.sqrt(dx * dx + dy * dy);
  });
  ef('angleToMouse', function (args, actorId) {
    var act = M.getActorById(actorId);
    if (!act || !M.mouse) return 0;

    var c = actorCenter(act);
    var dx = M.mouse.x - c.x;
    var dy = M.mouse.y - c.y;

    return U.normDir(Math.atan2(dy, dx) * 180 / Math.PI + 90);
  });
  ef('isTouchingEdge', function (args, actorId) {
    var act = M.getActorById(actorId);
    if (!act) return false;

    var r = actorRect(act);

    return r.x <= 0 ||
           r.y <= 0 ||
           r.x + r.w >= M.STAGE_W ||
           r.y + r.h >= M.STAGE_H;
  });
  ef('isTouchingActor', function (args, actorId) {
    var act = M.getActorById(actorId);
    var other = actorByName(args[0]);
    return overlap(act, other);
  });
  ef('distanceToActor', function (args, actorId) {
    var act = M.getActorById(actorId);
    var other = actorByName(args[0]);

    if (!act || !other) return 0;

    var a = actorCenter(act);
    var b = actorCenter(other);
    var dx = a.x - b.x;
    var dy = a.y - b.y;

    return Math.sqrt(dx * dx + dy * dy);
  });
  ef('angleToActor', function (args, actorId) {
    var act = M.getActorById(actorId);
    var other = actorByName(args[0]);

    if (!act || !other) return 0;

    var a = actorCenter(act);
    var b = actorCenter(other);

    return U.normDir(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI + 90);
  });
  ef('actorCount', function () {
    return M.actors.length;
  });
  ef('stageWidth', function () {
    return M.STAGE_W;
  });
  ef('stageHeight', function () {
    return M.STAGE_H;
  });
  ef('millis', function () {
    return now() - gs.stats.started;
  });
  ef('frameCount', function () {
    return gs.stats.frames;
  });
  ef('fps', function () {
    return gs.stats.fps;
  });
  ef('time', function () {
    return Math.floor(now() / 1000);
  });
  ef('year', function () {
    return new Date().getFullYear();
  });
  ef('month', function () {
    return new Date().getMonth() + 1;
  });
  ef('day', function () {
    return new Date().getDate();
  });
  ef('hour', function () {
    return new Date().getHours();
  });
  ef('minute', function () {
    return new Date().getMinutes();
  });
  ef('second', function () {
    return new Date().getSeconds();
  });

  // Data
  ef('jsonParse', function (args) {
    var text = argStr(args, 0);

    try {
      if (window.JSON && JSON.parse) return JSON.parse(text);
      return (new Function('return (' + text + ')'))();
    } catch (e) {
      return null;
    }
  });
  ef('jsonString', function (args) {
    var v = args[0];

    try {
      if (window.JSON && JSON.stringify) return JSON.stringify(v);
    } catch (e) {}

    return godStringify(v);
  });
  ef('jsonGet', function (args) {
    var v = getPath(args[0], args[1]);
    return v === undefined ? '' : v;
  });
  ef('base64Encode', function (args) {
    try {
      return btoa(unescape(encodeURIComponent(argStr(args, 0))));
    } catch (e) {
      return '';
    }
  });
  ef('base64Decode', function (args) {
    try {
      return decodeURIComponent(escape(atob(argStr(args, 0))));
    } catch (e) {
      return '';
    }
  });
  ef('uuid', function () {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      var v = c == 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  });
  ef('randomId', function (args) {
    var prefix = argStr(args, 0) || 'id';
    return prefix + '_' + Math.floor(Math.random() * 1000000);
  });

  // Storage expressions
  ef('storageGet', function (args) {
    return lsGet(argStr(args, 0));
  });
  ef('storageExists', function (args) {
    var s = ls();
    if (!s) return false;

    try {
      return s.getItem(lsKey(argStr(args, 0))) !== null;
    } catch (e) {
      return false;
    }
  });

  // Pen expressions
  ef('penDown', function () {
    return !!gs.pen.down;
  });
  ef('penColor', function () {
    return gs.pen.color;
  });
  ef('penSize', function () {
    return gs.pen.size;
  });

  // Particles expressions
  ef('particleCount', function () {
    return gs.particles.length;
  });

  // Sound expressions
  ef('soundVolume', function () {
    return gs.sound.volume;
  });
  
    // -----------------------------
  // Expression editor UI groups
  // -----------------------------

  function regExpr(title, items) {
    if (PS.exprEditor && PS.exprEditor.registerGroup) {
      PS.exprEditor.registerGroup(title, items);
    }
  }

  regExpr('Математика', [
    { label: 'pi()', snippet: 'pi()', className: 'func-btn' },
    { label: 'e()', snippet: 'e()', className: 'func-btn' },
    { label: 'phi()', snippet: 'phi()', className: 'func-btn' },
    { label: 'sqrt()', snippet: 'sqrt()', caret: 5, className: 'func-btn' },
    { label: 'pow(,)', snippet: 'pow(,)', caret: 4, className: 'func-btn' },
    { label: 'log()', snippet: 'log()', caret: 4, className: 'func-btn' },
    { label: 'log10()', snippet: 'log10()', caret: 6, className: 'func-btn' },
    { label: 'sin()', snippet: 'sin()', caret: 4, className: 'func-btn' },
    { label: 'cos()', snippet: 'cos()', caret: 4, className: 'func-btn' },
    { label: 'tan()', snippet: 'tan()', caret: 4, className: 'func-btn' },
    { label: 'asin()', snippet: 'asin()', caret: 5, className: 'func-btn' },
    { label: 'acos()', snippet: 'acos()', caret: 5, className: 'func-btn' },
    { label: 'atan()', snippet: 'atan()', caret: 5, className: 'func-btn' },
    { label: 'atan2(,)', snippet: 'atan2(,)', caret: 6, className: 'func-btn' },
    { label: 'deg2rad()', snippet: 'deg2rad()', caret: 8, className: 'func-btn' },
    { label: 'rad2deg()', snippet: 'rad2deg()', caret: 8, className: 'func-btn' },
    { label: 'sign()', snippet: 'sign()', caret: 5, className: 'func-btn' },
    { label: 'trunc()', snippet: 'trunc()', caret: 6, className: 'func-btn' },
    { label: 'mod(,)', snippet: 'mod(,)', caret: 4, className: 'func-btn' },
    { label: 'clamp(,,)', snippet: 'clamp(,,)', caret: 6, className: 'func-btn' },
    { label: 'lerp(,,)', snippet: 'lerp(,,)', caret: 5, className: 'func-btn' },
    { label: 'map(,,,,)', snippet: 'map(,,,,)', caret: 4, className: 'func-btn' },
    { label: 'factorial()', snippet: 'factorial()', caret: 10, className: 'func-btn' },
    { label: 'gcd(,)', snippet: 'gcd(,)', caret: 4, className: 'func-btn' },
    { label: 'lcm(,)', snippet: 'lcm(,)', caret: 4, className: 'func-btn' },
    { label: 'randomFloat(,)', snippet: 'randomFloat(,)', caret: 12, className: 'func-btn' }
  ]);

  regExpr('Строки', [
    { label: 'upper("")', snippet: 'upper("")', caret: 7, className: 'func-btn' },
    { label: 'lower("")', snippet: 'lower("")', caret: 7, className: 'func-btn' },
    { label: 'trimStr("")', snippet: 'trimStr("")', caret: 9, className: 'func-btn' },
    { label: 'replace("", "", "")', snippet: 'replace("", "", "")', caret: 9, className: 'func-btn' },
    { label: 'split("", ",")', snippet: 'split("", ",")', caret: 7, className: 'func-btn' },
    { label: 'substring("", 1, 3)', snippet: 'substring("", 1, 3)', caret: 11, className: 'func-btn' },
    { label: 'charAt("", 1)', snippet: 'charAt("", 1)', caret: 8, className: 'func-btn' },
    { label: 'charCode("", 1)', snippet: 'charCode("", 1)', caret: 10, className: 'func-btn' },
    { label: 'fromCharCode(65)', snippet: 'fromCharCode(65)', caret: 14, className: 'func-btn' },
    { label: 'repeatStr("", 3)', snippet: 'repeatStr("", 3)', caret: 11, className: 'func-btn' },
    { label: 'reverseStr("")', snippet: 'reverseStr("")', caret: 12, className: 'func-btn' },
    { label: 'startsWith("", "")', snippet: 'startsWith("", "")', caret: 12, className: 'func-btn' },
    { label: 'endsWith("", "")', snippet: 'endsWith("", "")', caret: 10, className: 'func-btn' },
    { label: 'containsStr("", "")', snippet: 'containsStr("", "")', caret: 13, className: 'func-btn' },
    { label: 'strLength("")', snippet: 'strLength("")', caret: 11, className: 'func-btn' },
    { label: 'padLeft("", 3, "0")', snippet: 'padLeft("", 3, "0")', caret: 9, className: 'func-btn' },
    { label: 'padRight("", 3, "0")', snippet: 'padRight("", 3, "0")', caret: 10, className: 'func-btn' },
    { label: 'countSub("", "")', snippet: 'countSub("", "")', caret: 10, className: 'func-btn' }
  ]);

  regExpr('Списки', [
    { label: 'listSum("")', snippet: 'listSum("")', caret: 9, className: 'func-btn' },
    { label: 'listAvg("")', snippet: 'listAvg("")', caret: 9, className: 'func-btn' },
    { label: 'listMin("")', snippet: 'listMin("")', caret: 9, className: 'func-btn' },
    { label: 'listMax("")', snippet: 'listMax("")', caret: 9, className: 'func-btn' },
    { label: 'listSorted("")', snippet: 'listSorted("")', caret: 12, className: 'func-btn' },
    { label: 'listReversed("")', snippet: 'listReversed("")', caret: 14, className: 'func-btn' },
    { label: 'listShuffled("")', snippet: 'listShuffled("")', caret: 14, className: 'func-btn' },
    { label: 'listUnique("")', snippet: 'listUnique("")', caret: 12, className: 'func-btn' },
    { label: 'listFirst("")', snippet: 'listFirst("")', caret: 11, className: 'func-btn' },
    { label: 'listLast("")', snippet: 'listLast("")', caret: 10, className: 'func-btn' },
    { label: 'listSlice("", 1, 3)', snippet: 'listSlice("", 1, 3)', caret: 11, className: 'func-btn' },
    { label: 'listJoin("", ", ")', snippet: 'listJoin("", ", ")', caret: 10, className: 'func-btn' },
    { label: 'listFromString("", ",")', snippet: 'listFromString("", ",")', caret: 15, className: 'func-btn' }
  ]);

  regExpr('Цвета', [
    { label: 'rgb(255, 255, 255)', snippet: 'rgb(255, 255, 255)', caret: 4, className: 'func-btn' },
    { label: 'hsl(36, 70, 50)', snippet: 'hsl(36, 70, 50)', caret: 4, className: 'func-btn' },
    { label: 'colorMix("", "", 0.5)', snippet: 'colorMix("", "", 0.5)', caret: 10, className: 'func-btn' },
    { label: 'lighten("", 20)', snippet: 'lighten("", 20)', caret: 9, className: 'func-btn' },
    { label: 'darken("", 20)', snippet: 'darken("", 20)', caret: 8, className: 'func-btn' },
    { label: 'invert("")', snippet: 'invert("")', caret: 8, className: 'func-btn' },
    { label: 'grayscale("")', snippet: 'grayscale("")', caret: 11, className: 'func-btn' },
    { label: 'randomColor()', snippet: 'randomColor()', className: 'func-btn' }
  ]);

  regExpr('Датчики', [
    { label: 'keyAnyPressed()', snippet: 'keyAnyPressed()', className: 'logic-btn' },
    { label: 'mouseOnStage()', snippet: 'mouseOnStage()', className: 'logic-btn' },
    { label: 'distanceToMouse()', snippet: 'distanceToMouse()', className: 'func-btn' },
    { label: 'angleToMouse()', snippet: 'angleToMouse()', className: 'func-btn' },
    { label: 'isTouchingEdge()', snippet: 'isTouchingEdge()', className: 'logic-btn' },
    { label: 'isTouchingActor("")', snippet: 'isTouchingActor("")', caret: 16, className: 'logic-btn' },
    { label: 'distanceToActor("")', snippet: 'distanceToActor("")', caret: 16, className: 'func-btn' },
    { label: 'angleToActor("")', snippet: 'angleToActor("")', caret: 13, className: 'func-btn' },
    { label: 'actorCount()', snippet: 'actorCount()', className: 'func-btn' },
    { label: 'stageWidth()', snippet: 'stageWidth()', className: 'func-btn' },
    { label: 'stageHeight()', snippet: 'stageHeight()', className: 'func-btn' },
    { label: 'millis()', snippet: 'millis()', className: 'func-btn' },
    { label: 'frameCount()', snippet: 'frameCount()', className: 'func-btn' },
    { label: 'fps()', snippet: 'fps()', className: 'func-btn' },
    { label: 'time()', snippet: 'time()', className: 'func-btn' },
    { label: 'year()', snippet: 'year()', className: 'func-btn' },
    { label: 'month()', snippet: 'month()', className: 'func-btn' },
    { label: 'day()', snippet: 'day()', className: 'func-btn' },
    { label: 'hour()', snippet: 'hour()', className: 'func-btn' },
    { label: 'minute()', snippet: 'minute()', className: 'func-btn' },
    { label: 'second()', snippet: 'second()', className: 'func-btn' }
  ]);

  regExpr('Данные', [
    { label: 'jsonParse("")', snippet: 'jsonParse("")', caret: 11, className: 'func-btn' },
    { label: 'jsonString("")', snippet: 'jsonString("")', caret: 12, className: 'func-btn' },
    { label: 'jsonGet("", "")', snippet: 'jsonGet("", "")', caret: 10, className: 'func-btn' },
    { label: 'base64Encode("")', snippet: 'base64Encode("")', caret: 15, className: 'func-btn' },
    { label: 'base64Decode("")', snippet: 'base64Decode("")', caret: 15, className: 'func-btn' },
    { label: 'uuid()', snippet: 'uuid()', className: 'func-btn' },
    { label: 'randomId("")', snippet: 'randomId("")', caret: 11, className: 'func-btn' },
    { label: 'storageGet("")', snippet: 'storageGet("")', caret: 13, className: 'func-btn' },
    { label: 'storageExists("")', snippet: 'storageExists("")', caret: 16, className: 'logic-btn' }
  ]);

  regExpr('Перо / Частицы / Звук', [
    { label: 'penDown()', snippet: 'penDown()', className: 'logic-btn' },
    { label: 'penColor()', snippet: 'penColor()', className: 'func-btn' },
    { label: 'penSize()', snippet: 'penSize()', className: 'func-btn' },
    { label: 'particleCount()', snippet: 'particleCount()', className: 'func-btn' },
    { label: 'soundVolume()', snippet: 'soundVolume()', className: 'func-btn' }
  ]);
  
    // -----------------------------
  // String / Color statement blocks
  // -----------------------------

  function raw(b, key) {
    return U.trim(String(b.values[key] == null ? '' : b.values[key]));
  }

  function callExpr(name, args, actorId) {
    var f = M.exprFunctions && M.exprFunctions[String(name).toLowerCase()];
    return f ? f(args, actorId) : '';
  }

  def('strToUpper', {
    cat: 'string',
    cls: 'cat-string',
    parts: [
      'переменная ',
      { key: 'var', type: 'varSelect', value: '' },
      ' = upper(',
      { key: 'text', type: 'text', value: '"text"', size: 110 },
      ')'
    ]
  });

  def('strToLower', {
    cat: 'string',
    cls: 'cat-string',
    parts: [
      'переменная ',
      { key: 'var', type: 'varSelect', value: '' },
      ' = lower(',
      { key: 'text', type: 'text', value: '"TEXT"', size: 110 },
      ')'
    ]
  });

  def('strReplace', {
    cat: 'string',
    cls: 'cat-string',
    parts: [
      'переменная ',
      { key: 'var', type: 'varSelect', value: '' },
      ' = replace(',
      { key: 'text', type: 'text', value: '"text"', size: 90 },
      ', найти ',
      { key: 'find', type: 'text', value: '"a"', size: 60 },
      ', на ',
      { key: 'replace', type: 'text', value: '"b"', size: 60 },
      ')'
    ]
  });

  def('strSplitToList', {
    cat: 'string',
    cls: 'cat-string',
    parts: [
      'список ',
      { key: 'list', type: 'listSelect', value: '' },
      ' = split(',
      { key: 'text', type: 'text', value: '"a,b,c"', size: 100 },
      ', разделитель ',
      { key: 'sep', type: 'text', value: '","', size: 54 },
      ')'
    ]
  });

  def('strJoinList', {
    cat: 'string',
    cls: 'cat-string',
    parts: [
      'переменная ',
      { key: 'var', type: 'varSelect', value: '' },
      ' = listJoin(',
      { key: 'list', type: 'listSelect', value: '' },
      ', ',
      { key: 'sep', type: 'text', value: '", "', size: 60 },
      ')'
    ]
  });

  def('strLengthVar', {
    cat: 'string',
    cls: 'cat-string',
    parts: [
      'переменная ',
      { key: 'var', type: 'varSelect', value: '' },
      ' = strLength(',
      { key: 'text', type: 'text', value: '"text"', size: 110 },
      ')'
    ]
  });

  def('strTrimVar', {
    cat: 'string',
    cls: 'cat-string',
    parts: [
      'переменная ',
      { key: 'var', type: 'varSelect', value: '' },
      ' = trimStr(',
      { key: 'text', type: 'text', value: '"  text  "', size: 110 },
      ')'
    ]
  });

  def('strReverseVar', {
    cat: 'string',
    cls: 'cat-string',
    parts: [
      'переменная ',
      { key: 'var', type: 'varSelect', value: '' },
      ' = reverseStr(',
      { key: 'text', type: 'text', value: '"abc"', size: 110 },
      ')'
    ]
  });

  def('colorRgbVar', {
    cat: 'color',
    cls: 'cat-color',
    parts: [
      'переменная ',
      { key: 'var', type: 'varSelect', value: '' },
      ' = rgb(r ',
      { key: 'r', type: 'text', value: '122', size: 44 },
      ', g ',
      { key: 'g', type: 'text', value: '162', size: 44 },
      ', b ',
      { key: 'b', type: 'text', value: '247', size: 44 },
      ')'
    ]
  });

  def('colorHslVar', {
    cat: 'color',
    cls: 'cat-color',
    parts: [
      'переменная ',
      { key: 'var', type: 'varSelect', value: '' },
      ' = hsl(h ',
      { key: 'h', type: 'text', value: '36', size: 44 },
      ', s ',
      { key: 's', type: 'text', value: '70', size: 44 },
      ', l ',
      { key: 'l', type: 'text', value: '50', size: 44 },
      ')'
    ]
  });

  def('colorMixVar', {
    cat: 'color',
    cls: 'cat-color',
    parts: [
      'переменная ',
      { key: 'var', type: 'varSelect', value: '' },
      ' = смешать ',
      { key: 'color1', type: 'color', value: '#ffffff' },
      ' и ',
      { key: 'color2', type: 'color', value: '#000000' },
      ' на ',
      { key: 't', type: 'text', value: '0.5', size: 54 }
    ]
  });

  def('colorLightenVar', {
    cat: 'color',
    cls: 'cat-color',
    parts: [
      'переменная ',
      { key: 'var', type: 'varSelect', value: '' },
      ' = осветлить ',
      { key: 'color', type: 'color', value: '#7aa2f7' },
      ' на ',
      { key: 'amount', type: 'text', value: '20', size: 54 },
      ' %'
    ]
  });

  def('colorDarkenVar', {
    cat: 'color',
    cls: 'cat-color',
    parts: [
      'переменная ',
      { key: 'var', type: 'varSelect', value: '' },
      ' = затемнить ',
      { key: 'color', type: 'color', value: '#7aa2f7' },
      ' на ',
      { key: 'amount', type: 'text', value: '20', size: 54 },
      ' %'
    ]
  });

  def('colorInvertVar', {
    cat: 'color',
    cls: 'cat-color',
    parts: [
      'переменная ',
      { key: 'var', type: 'varSelect', value: '' },
      ' = инвертировать ',
      { key: 'color', type: 'color', value: '#ffffff' }
    ]
  });

  def('colorRandomVar', {
    cat: 'color',
    cls: 'cat-color',
    parts: [
      'переменная ',
      { key: 'var', type: 'varSelect', value: '' },
      ' = случайный цвет'
    ]
  });

  h('strToUpper', function (b, act, token, done) {
    setVarValue(raw(b, 'var'), act.id, callExpr('upper', [txt(b, 'text')], act.id));
    done();
  });

  h('strToLower', function (b, act, token, done) {
    setVarValue(raw(b, 'var'), act.id, callExpr('lower', [txt(b, 'text')], act.id));
    done();
  });

  h('strReplace', function (b, act, token, done) {
    setVarValue(
      raw(b, 'var'),
      act.id,
      callExpr('replace', [txt(b, 'text'), txt(b, 'find'), txt(b, 'replace')], act.id)
    );
    done();
  });

  h('strSplitToList', function (b, act, token, done) {
    var l = getList(raw(b, 'list'), act.id);

    if (l) {
      var parts = callExpr('split', [txt(b, 'text'), txt(b, 'sep')], act.id);
      l.items = U.isArray(parts) ? parts : [];
      ed.renderLists();
    }

    done();
  });

  h('strJoinList', function (b, act, token, done) {
    var l = getList(raw(b, 'list'), act.id);
    var arr = l ? l.items : [];

    setVarValue(
      raw(b, 'var'),
      act.id,
      callExpr('listJoin', [arr, txt(b, 'sep')], act.id)
    );

    done();
  });

  h('strLengthVar', function (b, act, token, done) {
    setVarValue(raw(b, 'var'), act.id, callExpr('strLength', [txt(b, 'text')], act.id));
    done();
  });

  h('strTrimVar', function (b, act, token, done) {
    setVarValue(raw(b, 'var'), act.id, callExpr('trimStr', [txt(b, 'text')], act.id));
    done();
  });

  h('strReverseVar', function (b, act, token, done) {
    setVarValue(raw(b, 'var'), act.id, callExpr('reverseStr', [txt(b, 'text')], act.id));
    done();
  });

  h('colorRgbVar', function (b, act, token, done) {
    setVarValue(
      raw(b, 'var'),
      act.id,
      callExpr('rgb', [num(b, 'r'), num(b, 'g'), num(b, 'b')], act.id)
    );
    done();
  });

  h('colorHslVar', function (b, act, token, done) {
    setVarValue(
      raw(b, 'var'),
      act.id,
      callExpr('hsl', [num(b, 'h'), num(b, 's'), num(b, 'l')], act.id)
    );
    done();
  });

  h('colorMixVar', function (b, act, token, done) {
    setVarValue(
      raw(b, 'var'),
      act.id,
      callExpr('colorMix', [raw(b, 'color1'), raw(b, 'color2'), num(b, 't')], act.id)
    );
    done();
  });

  h('colorLightenVar', function (b, act, token, done) {
    setVarValue(
      raw(b, 'var'),
      act.id,
      callExpr('lighten', [raw(b, 'color'), num(b, 'amount')], act.id)
    );
    done();
  });

  h('colorDarkenVar', function (b, act, token, done) {
    setVarValue(
      raw(b, 'var'),
      act.id,
      callExpr('darken', [raw(b, 'color'), num(b, 'amount')], act.id)
    );
    done();
  });

  h('colorInvertVar', function (b, act, token, done) {
    setVarValue(
      raw(b, 'var'),
      act.id,
      callExpr('invert', [raw(b, 'color')], act.id)
    );
    done();
  });

  h('colorRandomVar', function (b, act, token, done) {
    setVarValue(
      raw(b, 'var'),
      act.id,
      callExpr('randomColor', [], act.id)
    );
    done();
  });

  // -----------------------------
  // Runtime patches
  // -----------------------------

  var origBuildHatCache = rt.buildHatCache;

  rt.buildHatCache = function () {
    if (origBuildHatCache) origBuildHatCache();

    var cache = M.hatCache || {};
    M.hatCache = cache;

    var extras = ['whenMouseDown', 'afterMouseUp', 'whileMouseDown'];
    var i, id;

    for (i = 0; i < extras.length; i++) {
      if (!cache[extras[i]]) cache[extras[i]] = [];
    }

    for (id in M.blocks) {
      var b = M.blocks[id];

      if (!b) continue;

      if (cache[b.defId]) {
        // avoid duplicates if orig already added
        if (U.inArray(cache[b.defId], id) < 0) {
          cache[b.defId].push(id);
        }
      }
    }

    M.eventMode =
      M.eventMode ||
      (cache.whenMouseDown && cache.whenMouseDown.length > 0) ||
      (cache.afterMouseUp && cache.afterMouseUp.length > 0);

    M.whileMode =
      M.whileMode ||
      (cache.whileMouseDown && cache.whileMouseDown.length > 0);
  };

  var origProcessWhileHats = rt.processWhileHats;

  rt.processWhileHats = function () {
    if (origProcessWhileHats) origProcessWhileHats();

    if (!M.running || !M.hatCache || !M.hatCache.whileMouseDown) return;

    var ids = M.hatCache.whileMouseDown;

    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];

      if (M.runningScripts[id]) continue;
      if (!M.mouse || !M.mouse.pressed) continue;

      if (rt.startScript) rt.startScript(id);
    }
  };

  var origExecuteSimple = rt.executeSimple;

  rt.executeSimple = function (b, act, token, done) {
    var handler = god.handlers[b.defId];

    if (handler) {
      handler(b, act, token, done);
      return;
    }

    origExecuteSimple(b, act, token, done);
  };

  var origStartRun = rt.startRun;

  rt.startRun = function () {
    origStartRun();

    installGodListeners();
    startLoops();
  };

  var origStopExecutionOnly = rt.stopExecutionOnly;

  rt.stopExecutionOnly = function () {
    origStopExecutionOnly();

    stopLoops();
    stopSounds();
  };

  var origRestoreBaseline = rt.restoreBaseline;

  rt.restoreBaseline = function () {
    origRestoreBaseline();
    resetExtras();
  };

  if (io) {
    var origImportProjectData = io.importProjectData;

    io.importProjectData = function (obj, silent) {
      var ok = origImportProjectData(obj, silent);

      if (ok) {
        resetExtras();
      }

      return ok;
    };
  }

  // -----------------------------
  // Init
  // -----------------------------

  function init() {
    ensurePen();
    ensureParticleLayer();
    applyCamera();
  }
  
  god.resetExtras = resetExtras;

  god.init = init;
  init();

})(window.PS = window.PS || {});