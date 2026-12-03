/* ============================================================
   Pocket Slop — runtime.js  (compact rewrite)
   Исполнение скриптов: события, циклы, условия, блоки.
   ES5, без модулей. Windows 7 (IE9-11, старый Chrome/Firefox).
   Публичный API PS.runtime сохранён полностью.
   ============================================================ */
(function (PS) {
  var U = PS.util, M = PS.model, ed = PS.editor, X = PS.expr;
  var rt = PS.runtime = {};

  if (!M.input) M.input = { keys: {} };
  if (!M.runningScripts) M.runningScripts = {};

  /* ---------- block value eval ---------- */
  rt.evalBlockValue = function (b, key) { return X.evalExpr(b.values[key], b.actorId); };
  rt.evalBlockNumber = function (b, key) { return U.num(X.evalExpr(b.values[key], b.actorId)); };
  rt.evalBlockText = function (b, key) { return U.displayValue(X.evalExpr(b.values[key], b.actorId)); };
  rt.evalBlockBool = function (b, key) { return M.toBool(X.evalExpr(b.values[key], b.actorId)); };

  /* ---------- keys (reuse model normalizer) ---------- */
  rt.normalizeKeyToken = function (raw) { return M.normalizeKeyName(raw); };
  var KEYCODES = { 32: 'space', 13: 'enter', 16: 'shift', 17: 'ctrl', 18: 'alt', 27: 'esc', 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
  rt.keyFromEvent = function (e) {
    e = e || window.event;
    var k = rt.normalizeKeyToken(e.key || e.code || '');
    if (k) return k;
    var c = e.keyCode || e.which;
    if (KEYCODES[c]) return KEYCODES[c];
    if (c >= 65 && c <= 90) return String.fromCharCode(c + 32);
    if (c >= 48 && c <= 57) return String.fromCharCode(c);
    if (c >= 96 && c <= 105) return String.fromCharCode(c - 48);
    return '';
  };

  /* ---------- hat cache ---------- */
  var HAT_TYPES = ['whenRun', 'whenActorPressed', 'afterActorPressed', 'whileActorPressed', 'whenKeyPressed', 'afterKeyPressed', 'whileKeyPressed'];
  rt.buildHatCache = function () {
    var cache = {}, i;
    for (i = 0; i < HAT_TYPES.length; i++) cache[HAT_TYPES[i]] = [];
    for (var id in M.blocks) { var b = M.blocks[id]; if (b && cache[b.defId]) cache[b.defId].push(id); }
    M.hatCache = cache;
    M.eventMode = cache.whenActorPressed.length > 0 || cache.afterActorPressed.length > 0 || cache.whileActorPressed.length > 0 ||
      cache.whenKeyPressed.length > 0 || cache.afterKeyPressed.length > 0 || cache.whileKeyPressed.length > 0;
    M.whileMode = cache.whileActorPressed.length > 0 || cache.whileKeyPressed.length > 0;
  };

  /* ---------- control-flow matching ---------- */
  rt.findLoopEnd = function (id) {
    var b = M.blocks[id]; if (!b) return null;
    var startType = b.defId, endType = startType == 'repeatStart' ? 'repeatEnd' : 'whileEnd', depth = 1;
    var cur = b.next ? M.blocks[b.next] : null;
    while (cur) {
      if (cur.defId == startType) depth++;
      else if (cur.defId == endType) { depth--; if (depth == 0) return cur.id; }
      cur = cur.next ? M.blocks[cur.next] : null;
    }
    return null;
  };
  rt.findIfEnd = function (id) {
    var b = M.blocks[id]; if (!b) return null;
    var depth = 1, elseId = null, cur = b.next ? M.blocks[b.next] : null;
    while (cur) {
      if (cur.defId == 'ifStart') depth++;
      else if (cur.defId == 'ifEnd') { depth--; if (depth == 0) return { end: cur.id, elseId: elseId }; }
      else if (cur.defId == 'else' && depth == 1) elseId = cur.id;
      cur = cur.next ? M.blocks[cur.next] : null;
    }
    return null;
  };

  /* ---------- lifecycle helpers ---------- */
  rt.clearTimers = function () { for (var i = 0; i < M.timers.length; i++) clearTimeout(M.timers[i]); M.timers = []; };
  rt.stopFrameLoop = function () { if (M.frameTimer) { clearTimeout(M.frameTimer); M.frameTimer = null; } };
  rt.clearInputState = function () {
    M.input.keys = {};
    for (var i = 0; i < M.actors.length; i++) M.actors[i].pressed = false;
    M.runningScripts = {};
    rt.stopFrameLoop();
  };

  /* ---------- script launching ---------- */
  rt.startScript = function (topId, done) {
    if (!M.running || M.runningScripts[topId]) return false;
    M.runningScripts[topId] = true;
    rt.runScript(topId, null, M.runToken, function () { delete M.runningScripts[topId]; if (done) done(); });
    return true;
  };
  function triggerHats(defId, actorId) {
    if (!M.running || !M.hatCache) return;
    var ids = M.hatCache[defId];
    for (var i = 0; i < ids.length; i++) { var b = M.blocks[ids[i]]; if (b && b.actorId == actorId) rt.startScript(ids[i]); }
  }
  rt.triggerActorPress = function (actorId) { triggerHats('whenActorPressed', actorId); };
  rt.triggerActorRelease = function (actorId) { triggerHats('afterActorPressed', actorId); };
  rt.triggerKeyEvent = function (defId, key) {
    if (!M.running || !M.hatCache) return;
    var ids = M.hatCache[defId]; if (!ids) return;
    for (var i = 0; i < ids.length; i++) {
      var b = M.blocks[ids[i]]; if (!b) continue;
      if (rt.normalizeKeyToken(b.values.key) == key) rt.startScript(ids[i]);
    }
  };
  rt.processWhileHats = function () {
    if (!M.running || !M.hatCache) return;
    var i, id, b, ids = M.hatCache.whileActorPressed;
    for (i = 0; i < ids.length; i++) {
      id = ids[i]; b = M.blocks[id];
      if (!b || M.runningScripts[id]) continue;
      var a = M.getActorById(b.actorId);
      if (a && a.pressed) rt.startScript(id);
    }
    ids = M.hatCache.whileKeyPressed;
    for (i = 0; i < ids.length; i++) {
      id = ids[i]; b = M.blocks[id];
      if (!b || M.runningScripts[id]) continue;
      var key = rt.normalizeKeyToken(b.values.key);
      if (key && M.input.keys[key]) rt.startScript(id);
    }
  };
  rt.startFrameLoop = function () {
    rt.stopFrameLoop();
    if (!M.whileMode) return;
    function tick() {
      if (!M.running || !M.whileMode) { M.frameTimer = null; return; }
      rt.processWhileHats();
      M.frameTimer = setTimeout(tick, 33);
    }
    tick();
  };

  /* ---------- input listeners ---------- */
  rt.installInputListeners = function () {
    if (M.inputListenersInstalled) return;
    M.inputListenersInstalled = true;
    var PREVENT = { space: 1, up: 1, down: 1, left: 1, right: 1, enter: 1 };
    U.addEvent(document, 'keydown', function (e) {
      if (!M.running) return;
      var tag = U.getTagName(e);
      if (tag == 'INPUT' || tag == 'TEXTAREA' || tag == 'SELECT') return;
      var key = rt.keyFromEvent(e); if (!key) return;
      if (PREVENT[key]) U.preventDefault(e);
      if (M.input.keys[key]) return;
      M.input.keys[key] = true;
      rt.triggerKeyEvent('whenKeyPressed', key);
    });
    U.addEvent(document, 'keyup', function (e) {
      if (!M.running) return;
      var key = rt.keyFromEvent(e);
      if (!key || !M.input.keys[key]) return;
      rt.triggerKeyEvent('afterKeyPressed', key);
      M.input.keys[key] = false;
    });
    U.addEvent(document, 'mouseup', function () {
      if (!M.running) return;
      for (var i = 0; i < M.actors.length; i++) { var a = M.actors[i]; if (a.pressed) { a.pressed = false; rt.triggerActorRelease(a.id); } }
    });
    U.addEvent(window, 'blur', function () {
      if (!M.running) return;
      M.input.keys = {};
      for (var i = 0; i < M.actors.length; i++) M.actors[i].pressed = false;
    });
  };

  /* ---------- script execution ---------- */
  rt.runRange = function (fromId, toId, times, token, done) {
    if (!M.running || token !== M.runToken) { done(); return; }
    var rem = times;
    function loop() {
      if (!M.running || token !== M.runToken || rem <= 0) { done(); return; }
      rem--;
      rt.runScript(fromId, toId, token, function () { setTimeout(loop, 0); });
    }
    loop();
  };
  rt.runScript = function (startId, stopId, token, done) {
    function step(id) {
      if (!M.running || token !== M.runToken || !id || id === stopId) { done(); return; }
      var b = M.blocks[id]; if (!b) { done(); return; }

      if (b.defId == 'repeatStart' || b.defId == 'whileStart') {
        var match = rt.findLoopEnd(b.id);
        if (!match) { step(b.next); return; }
        var endBlock = M.blocks[match];
        if (b.defId == 'repeatStart') {
          var times = Math.floor(rt.evalBlockNumber(b, 'times')); if (times < 0) times = 0;
          rt.runRange(b.next, match, times, token, function () { step(endBlock.next); });
        } else {
          function check() {
            if (!M.running || token !== M.runToken) { done(); return; }
            if (rt.evalBlockBool(b, 'cond')) rt.runRange(b.next, match, 1, token, function () { setTimeout(check, 0); });
            else step(endBlock.next);
          }
          check();
        }
        return;
      }
      if (b.defId == 'ifStart') {
        var info = rt.findIfEnd(b.id);
        if (!info) { step(b.next); return; }
        var endB = M.blocks[info.end];
        if (rt.evalBlockBool(b, 'cond')) {
          rt.runRange(b.next, info.elseId || info.end, 1, token, function () { step(endB.next); });
        } else if (info.elseId) {
          rt.runRange(M.blocks[info.elseId].next, info.end, 1, token, function () { step(endB.next); });
        } else step(endB.next);
        return;
      }
      if (b.defId == 'stopAll') { rt.stopRun(true); done(); return; }
      if (b.defId == 'repeatEnd' || b.defId == 'whileEnd' || b.defId == 'ifEnd' || b.defId == 'else') { step(b.next); return; }

      var act = M.getActorById(b.actorId); if (!act) { step(b.next); return; }
      rt.executeSimple(b, act, token, function () { step(b.next); });
    }
    step(startId);
  };

  /* ---------- render refresh helpers ---------- */
  function refreshStage() { ed.renderStage(); }
  function refreshActor(act) { ed.renderStage(); if (act.id == M.selectedActorId) ed.updateActorUI(); }
  function refreshVis(act) { ed.renderStage(); if (act.id == M.selectedActorId) { ed.updateActorUI(); ed.renderActorList(); } }
  function monitors() { ed.renderMonitors(); }
  function lists() { if (!M.running) ed.renderLists(); }
  function actorSize(act) { return M.ACTOR_SIZE * (act.size || 100) / 100; }

  /* ---------- simple block execution ---------- */
  rt.executeSimple = function (b, act, token, done) {
    var v = b.values;
    switch (b.defId) {
      case 'whenRun': case 'whenActorPressed': case 'afterActorPressed': case 'whileActorPressed':
      case 'whenKeyPressed': case 'afterKeyPressed': case 'whileKeyPressed':
        done(); break;

      case 'move':
        var steps = rt.evalBlockNumber(b, 'steps'), rad = (act.direction - 90) * Math.PI / 180;
        act.x += Math.cos(rad) * steps; act.y += Math.sin(rad) * steps;
        refreshActor(act); done(); break;
      case 'turnRight': act.direction = U.normDir(act.direction + rt.evalBlockNumber(b, 'deg')); refreshActor(act); done(); break;
      case 'turnLeft': act.direction = U.normDir(act.direction - rt.evalBlockNumber(b, 'deg')); refreshActor(act); done(); break;
      case 'setDirection': act.direction = U.normDir(rt.evalBlockNumber(b, 'dir')); refreshActor(act); done(); break;
      case 'pointTowards':
        var px = rt.evalBlockNumber(b, 'x'), py = rt.evalBlockNumber(b, 'y'), sz = actorSize(act);
        var dx = px - (act.x + sz / 2), dy = py - (act.y + sz / 2);
        if (dx !== 0 || dy !== 0) act.direction = U.normDir(Math.atan2(dy, dx) * 180 / Math.PI + 90);
        refreshActor(act); done(); break;
      case 'goTo': act.x = rt.evalBlockNumber(b, 'x'); act.y = rt.evalBlockNumber(b, 'y'); refreshActor(act); done(); break;
      case 'changeX': act.x += rt.evalBlockNumber(b, 'dx'); refreshActor(act); done(); break;
      case 'changeY': act.y += rt.evalBlockNumber(b, 'dy'); refreshActor(act); done(); break;
      case 'setX': act.x = rt.evalBlockNumber(b, 'x'); refreshActor(act); done(); break;
      case 'setY': act.y = rt.evalBlockNumber(b, 'y'); refreshActor(act); done(); break;
      case 'bounceAtEdge':
        var s = actorSize(act), rr = (act.direction - 90) * Math.PI / 180;
        var vx = Math.cos(rr), vy = Math.sin(rr), changed = false;
        if (act.x < 0) { act.x = 0; vx = -vx; changed = true; }
        if (act.x + s > M.STAGE_W) { act.x = M.STAGE_W - s; vx = -vx; changed = true; }
        if (act.y < 0) { act.y = 0; vy = -vy; changed = true; }
        if (act.y + s > M.STAGE_H) { act.y = M.STAGE_H - s; vy = -vy; changed = true; }
        if (changed) act.direction = U.normDir(Math.atan2(vy, vx) * 180 / Math.PI + 90);
        refreshActor(act); done(); break;

      case 'say': case 'think': act.say = rt.evalBlockText(b, 'text'); refreshStage(); done(); break;
      case 'show': act.visible = true; refreshVis(act); done(); break;
      case 'hide': act.visible = false; refreshVis(act); done(); break;
      case 'setSize': act.size = U.clamp(rt.evalBlockNumber(b, 'size'), 10, 500); refreshActor(act); done(); break;
      case 'changeSize': act.size = U.clamp((act.size || 100) + rt.evalBlockNumber(b, 'delta'), 10, 500); refreshActor(act); done(); break;
      case 'goFront': act.layer = 100; refreshStage(); done(); break;
      case 'goBack': act.layer = -100; refreshStage(); done(); break;

      case 'wait':
        var ms = rt.evalBlockNumber(b, 'sec') * 1000;
        if (ms <= 0) done();
        else { var t = setTimeout(function () { if (M.running && token === M.runToken) done(); }, ms); M.timers.push(t); }
        break;
      case 'waitUntil':
        (function () {
          function poll() {
            if (!M.running || token !== M.runToken) { done(); return; }
            if (rt.evalBlockBool(b, 'cond')) done();
            else { var pt = setTimeout(poll, 50); M.timers.push(pt); }
          }
          poll();
        })();
        break;

      case 'setVar':
        var sv = M.findVarForActor(v['var'], act.id);
        if (sv) { sv.value = rt.evalBlockValue(b, 'value'); monitors(); }
        done(); break;
      case 'changeVar':
        var cv = M.findVarForActor(v['var'], act.id);
        if (cv) { cv.value = U.num(cv.value) + rt.evalBlockNumber(b, 'delta'); monitors(); }
        done(); break;
      case 'showVar':
        var shv = M.findVarForActor(v['var'], act.id);
        if (shv) { shv.visible = true; monitors(); }
        done(); break;
      case 'hideVar':
        var hdv = M.findVarForActor(v['var'], act.id);
        if (hdv) { hdv.visible = false; monitors(); }
        done(); break;

      case 'addToList':
        var al = M.findListForActor(v['list'], act.id);
        if (al) { al.items.push(rt.evalBlockValue(b, 'item')); lists(); }
        done(); break;
      case 'deleteListItem':
        var dl = M.findListForActor(v['list'], act.id);
        if (dl) {
          var di = rt.evalBlockNumber(b, 'index');
          if (di <= 0) dl.items = [];
          else if (di >= 1 && di <= dl.items.length) dl.items.splice(di - 1, 1);
          lists();
        }
        done(); break;
      case 'insertListItem':
        var il = M.findListForActor(v['list'], act.id);
        if (il) {
          var ip = rt.evalBlockNumber(b, 'pos');
          if (ip < 1) ip = 1;
          if (ip > il.items.length + 1) ip = il.items.length + 1;
          il.items.splice(ip - 1, 0, rt.evalBlockValue(b, 'item')); lists();
        }
        done(); break;
      case 'replaceListItem':
        var rl = M.findListForActor(v['list'], act.id);
        if (rl) {
          var ri = rt.evalBlockNumber(b, 'index');
          if (ri >= 1 && ri <= rl.items.length) rl.items[ri - 1] = rt.evalBlockValue(b, 'value');
          lists();
        }
        done(); break;
      case 'clearList':
        var cl = M.findListForActor(v['list'], act.id);
        if (cl) { cl.items = []; lists(); }
        done(); break;

      default: done(); break;
    }
  };

  /* ---------- baseline / run control ---------- */
  rt.clearSpeech = function () {
    for (var i = 0; i < M.actors.length; i++) {
      var a = M.actors[i]; a.say = '';
      if (a.speechEl) { a.speechEl.innerHTML = ''; a.speechEl.style.display = 'none'; }
    }
  };
  rt.captureBaseline = function () { M.captureBaseline(); };
  rt.restoreBaseline = function () {
    if (!M.snapshot) M.captureBaseline();
    M.restoreState(M.snapshot);
    rt.clearSpeech(); rt.clearInputState();
  };
  rt.stopExecutionOnly = function () {
    M.running = false; M.runToken++;
    rt.clearTimers(); rt.clearInputState();
    M.initialRemaining = 0;
  };
  rt.syncRuntimeUI = function () {
    M.suppressBaselineUpdate = true;
    try {
      if (!M.selectedActorId && M.actors.length) M.selectedActorId = M.actors[0].id;
      ed.renderVars(); ed.renderLists(); ed.renderMonitors(); ed.renderStage(); ed.updateActorUI(); ed.renderActorList();
    } finally { M.suppressBaselineUpdate = false; }
  };
  rt.onInitialFinished = function () {
    M.initialRemaining--;
    if (M.initialRemaining > 0) return;
    M.initialRemaining = 0;
    if (M.eventMode) ed.updateStatus('ожидание событий');
    else { M.running = false; rt.stopFrameLoop(); ed.updateStatus('завершено'); rt.syncRuntimeUI(); }
  };
  rt.startRun = function () {
    if (M.running) rt.stopExecutionOnly();
    if (!M.snapshot) M.captureBaseline();
    rt.restoreBaseline();
    M.captureBaseline();
    rt.buildHatCache();
    rt.clearInputState();
    rt.installInputListeners();
    if (!M.hatCache.whenRun.length && !M.eventMode) {
      alert('Добавьте блок «когда запущено» или событийный блок.');
      rt.stopRun(true);
      return;
    }
    M.runToken++;
    M.running = true;
    ed.setStageVisible(true);
    ed.updateStatus('выполняется');
    var tops = M.hatCache.whenRun;
    M.initialRemaining = tops.length;
    for (var i = 0; i < tops.length; i++) rt.startScript(tops[i], rt.onInitialFinished);
    if (M.whileMode) rt.startFrameLoop();
    if (M.initialRemaining === 0 && M.eventMode) ed.updateStatus('ожидание событий');
  };
  rt.stopRun = function (restore) {
    rt.stopExecutionOnly();
    if (restore !== false) rt.restoreBaseline(); else rt.clearSpeech();
    ed.updateStatus('остановлено');
    ed.setStageVisible(false);
    rt.syncRuntimeUI();
  };

  rt.installInputListeners();
})(window.PS = window.PS || {});