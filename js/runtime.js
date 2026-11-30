(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;
  var X = PS.expr;
  var rt = PS.runtime = {};

  if (!M.input) M.input = { keys: {} };
  if (!M.runningScripts) M.runningScripts = {};
  if (typeof M.frameTimer === 'undefined') M.frameTimer = null;
  if (typeof M.initialRemaining === 'undefined') M.initialRemaining = 0;
  if (typeof M.eventMode === 'undefined') M.eventMode = false;
  if (typeof M.whileMode === 'undefined') M.whileMode = false;
  if (!M.hatCache) M.hatCache = null;
  if (typeof M.inputListenersInstalled === 'undefined') M.inputListenersInstalled = false;

  rt.evalBlockValue = function (b, key) {
    return X.evalExpr(b.values[key], b.actorId);
  };

  rt.evalBlockNumber = function (b, key) {
    return U.num(X.evalExpr(b.values[key], b.actorId));
  };

  rt.evalBlockText = function (b, key) {
    return U.displayValue(X.evalExpr(b.values[key], b.actorId));
  };

  rt.evalBlockBool = function (b, key) {
    var v = X.evalExpr(b.values[key], b.actorId);

    if (v === true || v === false) return v;
    if (typeof v === 'number') return v !== 0;

    if (typeof v === 'string') {
      var s = v.toLowerCase();
      return s !== '' && s !== 'false' && s !== '0';
    }

    if (U.isArray(v)) return v.length > 0;

    return !!v;
  };

  rt.normalizeKeyToken = function (raw) {
    var s = U.trim(String(raw == null ? '' : raw)).toLowerCase();

    if (!s) return '';

    if (s === ' ' || s === 'space' || s === 'spacebar' || s === 'пробел') return 'space';

    if (s === 'up' || s === 'arrowup' || s === 'вверх') return 'up';
    if (s === 'down' || s === 'arrowdown' || s === 'вниз') return 'down';
    if (s === 'left' || s === 'arrowleft' || s === 'влево') return 'left';
    if (s === 'right' || s === 'arrowright' || s === 'вправо') return 'right';

    if (s === 'enter' || s === 'return' || s === 'ввод' || s === 'возврат') return 'enter';
    if (s === 'shift' || s === 'сдвиг') return 'shift';
    if (s === 'ctrl' || s === 'control' || s === 'ctl' || s === 'контрол') return 'ctrl';
    if (s === 'alt' || s === 'альт') return 'alt';
    if (s === 'esc' || s === 'escape' || s === 'выход') return 'esc';

    if (s.indexOf('arrow') === 0) {
      if (s === 'arrowup') return 'up';
      if (s === 'arrowdown') return 'down';
      if (s === 'arrowleft') return 'left';
      if (s === 'arrowright') return 'right';
    }

    if (s.indexOf('key') === 0 && s.length === 4) {
      return s.charAt(3);
    }

    if (s.indexOf('digit') === 0 && s.length > 5) {
      return s.substring(5);
    }

    return s;
  };

  rt.keyFromEvent = function (e) {
    e = e || window.event;

    var raw = e.key || e.code || '';
    var k = rt.normalizeKeyToken(raw);

    if (k) return k;

    var c = e.keyCode || e.which;

    if (c === 32) return 'space';
    if (c === 13) return 'enter';
    if (c === 16) return 'shift';
    if (c === 17) return 'ctrl';
    if (c === 18) return 'alt';
    if (c === 27) return 'esc';

    if (c === 37) return 'left';
    if (c === 38) return 'up';
    if (c === 39) return 'right';
    if (c === 40) return 'down';

    if (c >= 65 && c <= 90) return String.fromCharCode(c + 32);
    if (c >= 48 && c <= 57) return String.fromCharCode(c);
    if (c >= 96 && c <= 105) return String.fromCharCode(c - 48);

    return '';
  };

  rt.buildHatCache = function () {
    var cache = {
      whenRun: [],
      whenActorPressed: [],
      afterActorPressed: [],
      whileActorPressed: [],
      whenKeyPressed: [],
      afterKeyPressed: [],
      whileKeyPressed: []
    };

    for (var id in M.blocks) {
      var b = M.blocks[id];
      if (b && cache[b.defId]) {
        cache[b.defId].push(id);
      }
    }

    M.hatCache = cache;

    M.eventMode =
      cache.whenActorPressed.length > 0 ||
      cache.afterActorPressed.length > 0 ||
      cache.whileActorPressed.length > 0 ||
      cache.whenKeyPressed.length > 0 ||
      cache.afterKeyPressed.length > 0 ||
      cache.whileKeyPressed.length > 0;

    M.whileMode =
      cache.whileActorPressed.length > 0 ||
      cache.whileKeyPressed.length > 0;
  };

  rt.findLoopEnd = function (id) {
    var b = M.blocks[id];
    if (!b) return null;

    var startType = b.defId;
    var endType = startType == 'repeatStart' ? 'repeatEnd' : 'whileEnd';
    var depth = 1;
    var cur = b.next ? M.blocks[b.next] : null;

    while (cur) {
      if (cur.defId == startType) depth++;
      else if (cur.defId == endType) {
        depth--;
        if (depth == 0) return cur.id;
      }

      cur = cur.next ? M.blocks[cur.next] : null;
    }

    return null;
  };

  rt.findIfEnd = function (id) {
    var b = M.blocks[id];
    if (!b) return null;

    var depth = 1;
    var elseId = null;
    var cur = b.next ? M.blocks[b.next] : null;

    while (cur) {
      if (cur.defId == 'ifStart') depth++;
      else if (cur.defId == 'ifEnd') {
        depth--;
        if (depth == 0) return { end: cur.id, elseId: elseId };
      } else if (cur.defId == 'else' && depth == 1) {
        elseId = cur.id;
      }

      cur = cur.next ? M.blocks[cur.next] : null;
    }

    return null;
  };

  rt.clearTimers = function () {
    for (var i = 0; i < M.timers.length; i++) clearTimeout(M.timers[i]);
    M.timers = [];
  };

  rt.stopFrameLoop = function () {
    if (M.frameTimer) {
      clearTimeout(M.frameTimer);
      M.frameTimer = null;
    }
  };

  rt.clearInputState = function () {
    M.input.keys = {};

    for (var i = 0; i < M.actors.length; i++) {
      M.actors[i].pressed = false;
    }

    M.runningScripts = {};
    rt.stopFrameLoop();
  };

  rt.startScript = function (topId, done) {
    if (!M.running) return false;
    if (M.runningScripts[topId]) return false;

    M.runningScripts[topId] = true;

    rt.runScript(topId, null, M.runToken, function () {
      delete M.runningScripts[topId];
      if (done) done();
    });

    return true;
  };

  rt.triggerActorPress = function (actorId) {
    if (!M.running || !M.hatCache) return;

    var ids = M.hatCache.whenActorPressed;

    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var b = M.blocks[id];

      if (b && b.actorId == actorId) {
        rt.startScript(id);
      }
    }
  };

  rt.triggerActorRelease = function (actorId) {
    if (!M.running || !M.hatCache) return;

    var ids = M.hatCache.afterActorPressed;

    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var b = M.blocks[id];

      if (b && b.actorId == actorId) {
        rt.startScript(id);
      }
    }
  };

  rt.triggerKeyEvent = function (defId, key) {
    if (!M.running || !M.hatCache) return;

    var ids = M.hatCache[defId];
    if (!ids) return;

    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var b = M.blocks[id];

      if (!b) continue;

      var blockKey = rt.normalizeKeyToken(b.values.key);

      if (blockKey == key) {
        rt.startScript(id);
      }
    }
  };

  rt.processWhileHats = function () {
    if (!M.running || !M.hatCache) return;

    var i;
    var id;
    var b;

    var actorWhileIds = M.hatCache.whileActorPressed;

    for (i = 0; i < actorWhileIds.length; i++) {
      id = actorWhileIds[i];
      b = M.blocks[id];

      if (!b) continue;
      if (M.runningScripts[id]) continue;

      var act = M.getActorById(b.actorId);

      if (act && act.pressed) {
        rt.startScript(id);
      }
    }

    var keyWhileIds = M.hatCache.whileKeyPressed;

    for (i = 0; i < keyWhileIds.length; i++) {
      id = keyWhileIds[i];
      b = M.blocks[id];

      if (!b) continue;
      if (M.runningScripts[id]) continue;

      var key = rt.normalizeKeyToken(b.values.key);

      if (key && M.input.keys[key]) {
        rt.startScript(id);
      }
    }
  };

  rt.startFrameLoop = function () {
    rt.stopFrameLoop();

    if (!M.whileMode) return;

    function tick() {
      if (!M.running || !M.whileMode) {
        M.frameTimer = null;
        return;
      }

      rt.processWhileHats();

      M.frameTimer = setTimeout(tick, 33);
    }

    tick();
  };

  rt.installInputListeners = function () {
    if (M.inputListenersInstalled) return;
    M.inputListenersInstalled = true;

    U.addEvent(document, 'keydown', function (e) {
      if (!M.running) return;

      var tag = U.getTagName(e);
      if (tag == 'INPUT' || tag == 'TEXTAREA' || tag == 'SELECT') return;

      var key = rt.keyFromEvent(e);
      if (!key) return;

      if (
        key == 'space' ||
        key == 'up' ||
        key == 'down' ||
        key == 'left' ||
        key == 'right' ||
        key == 'enter'
      ) {
        U.preventDefault(e);
      }

      if (M.input.keys[key]) return;

      M.input.keys[key] = true;

      rt.triggerKeyEvent('whenKeyPressed', key);
    });

    U.addEvent(document, 'keyup', function (e) {
      if (!M.running) return;

      var key = rt.keyFromEvent(e);
      if (!key) return;

      if (!M.input.keys[key]) return;

      rt.triggerKeyEvent('afterKeyPressed', key);

      M.input.keys[key] = false;
    });

    U.addEvent(document, 'mouseup', function () {
      if (!M.running) return;

      for (var i = 0; i < M.actors.length; i++) {
        var a = M.actors[i];

        if (a.pressed) {
          a.pressed = false;
          rt.triggerActorRelease(a.id);
        }
      }
    });

    U.addEvent(window, 'blur', function () {
      if (!M.running) return;

      M.input.keys = {};

      for (var i = 0; i < M.actors.length; i++) {
        M.actors[i].pressed = false;
      }
    });
  };

  rt.runRange = function (fromId, toId, times, token, done) {
    if (!M.running || token !== M.runToken) {
      done();
      return;
    }

    var rem = times;

    function loop() {
      if (!M.running || token !== M.runToken || rem <= 0) {
        done();
        return;
      }

      rem--;

      rt.runScript(fromId, toId, token, function () {
        setTimeout(loop, 0);
      });
    }

    loop();
  };

  rt.runScript = function (startId, stopId, token, done) {
    function step(id) {
      if (!M.running || token !== M.runToken || !id || id === stopId) {
        done();
        return;
      }

      var b = M.blocks[id];
      if (!b) {
        done();
        return;
      }

      if (b.defId == 'repeatStart' || b.defId == 'whileStart') {
        var match = rt.findLoopEnd(b.id);

        if (!match) {
          step(b.next);
          return;
        }

        var endBlock = M.blocks[match];

        if (b.defId == 'repeatStart') {
          var times = Math.floor(rt.evalBlockNumber(b, 'times'));
          if (times < 0) times = 0;

          rt.runRange(b.next, match, times, token, function () {
            step(endBlock.next);
          });
        } else {
          function check() {
            if (!M.running || token !== M.runToken) {
              done();
              return;
            }

            if (rt.evalBlockBool(b, 'cond')) {
              rt.runRange(b.next, match, 1, token, function () {
                setTimeout(check, 0);
              });
            } else {
              step(endBlock.next);
            }
          }

          check();
        }

        return;
      }

      if (b.defId == 'ifStart') {
        var info = rt.findIfEnd(b.id);

        if (!info) {
          step(b.next);
          return;
        }

        var endB = M.blocks[info.end];
        var cond = rt.evalBlockBool(b, 'cond');

        if (cond) {
          var to = info.elseId || info.end;

          rt.runRange(b.next, to, 1, token, function () {
            step(endB.next);
          });
        } else if (info.elseId) {
          rt.runRange(M.blocks[info.elseId].next, info.end, 1, token, function () {
            step(endB.next);
          });
        } else {
          step(endB.next);
        }

        return;
      }

      if (b.defId == 'stopAll') {
        rt.stopRun(true);
        done();
        return;
      }

      if (
        b.defId == 'repeatEnd' ||
        b.defId == 'whileEnd' ||
        b.defId == 'ifEnd' ||
        b.defId == 'else'
      ) {
        step(b.next);
        return;
      }

      var act = M.getActorById(b.actorId);

      if (!act) {
        step(b.next);
        return;
      }

      rt.executeSimple(b, act, token, function () {
        step(b.next);
      });
    }

    step(startId);
  };

  rt.executeSimple = function (b, act, token, done) {
    var v = b.values;

    switch (b.defId) {
      case 'whenRun':
      case 'whenActorPressed':
      case 'afterActorPressed':
      case 'whileActorPressed':
      case 'whenKeyPressed':
      case 'afterKeyPressed':
      case 'whileKeyPressed':
        done();
        break;

      case 'move':
        var steps = rt.evalBlockNumber(b, 'steps');
        var rad = (act.direction - 90) * Math.PI / 180;

        act.x += Math.cos(rad) * steps;
        act.y += Math.sin(rad) * steps;

        ed.renderStage();

        if (act.id == M.selectedActorId) ed.updateActorUI();

        done();
        break;

      case 'turnRight':
        act.direction = U.normDir(act.direction + rt.evalBlockNumber(b, 'deg'));

        ed.renderStage();

        if (act.id == M.selectedActorId) ed.updateActorUI();

        done();
        break;

      case 'turnLeft':
        act.direction = U.normDir(act.direction - rt.evalBlockNumber(b, 'deg'));

        ed.renderStage();

        if (act.id == M.selectedActorId) ed.updateActorUI();

        done();
        break;

      case 'setDirection':
        act.direction = U.normDir(rt.evalBlockNumber(b, 'dir'));

        ed.renderStage();

        if (act.id == M.selectedActorId) ed.updateActorUI();

        done();
        break;

      case 'pointTowards':
        var px = rt.evalBlockNumber(b, 'x');
        var py = rt.evalBlockNumber(b, 'y');
        var size = M.ACTOR_SIZE * (act.size || 100) / 100;
        var dx = px - (act.x + size / 2);
        var dy = py - (act.y + size / 2);

        if (dx !== 0 || dy !== 0) {
          act.direction = U.normDir(Math.atan2(dy, dx) * 180 / Math.PI + 90);
        }

        ed.renderStage();

        if (act.id == M.selectedActorId) ed.updateActorUI();

        done();
        break;

      case 'goTo':
        act.x = rt.evalBlockNumber(b, 'x');
        act.y = rt.evalBlockNumber(b, 'y');

        ed.renderStage();

        if (act.id == M.selectedActorId) ed.updateActorUI();

        done();
        break;

      case 'changeX':
        act.x += rt.evalBlockNumber(b, 'dx');

        ed.renderStage();

        if (act.id == M.selectedActorId) ed.updateActorUI();

        done();
        break;

      case 'changeY':
        act.y += rt.evalBlockNumber(b, 'dy');

        ed.renderStage();

        if (act.id == M.selectedActorId) ed.updateActorUI();

        done();
        break;

      case 'setX':
        act.x = rt.evalBlockNumber(b, 'x');

        ed.renderStage();

        if (act.id == M.selectedActorId) ed.updateActorUI();

        done();
        break;

      case 'setY':
        act.y = rt.evalBlockNumber(b, 'y');

        ed.renderStage();

        if (act.id == M.selectedActorId) ed.updateActorUI();

        done();
        break;

      case 'bounceAtEdge':
        var sz = M.ACTOR_SIZE * (act.size || 100) / 100;
        var rr = (act.direction - 90) * Math.PI / 180;
        var vx = Math.cos(rr);
        var vy = Math.sin(rr);
        var changed = false;

        if (act.x < 0) {
          act.x = 0;
          vx = -vx;
          changed = true;
        }

        if (act.x + sz > M.STAGE_W) {
          act.x = M.STAGE_W - sz;
          vx = -vx;
          changed = true;
        }

        if (act.y < 0) {
          act.y = 0;
          vy = -vy;
          changed = true;
        }

        if (act.y + sz > M.STAGE_H) {
          act.y = M.STAGE_H - sz;
          vy = -vy;
          changed = true;
        }

        if (changed) {
          act.direction = U.normDir(Math.atan2(vy, vx) * 180 / Math.PI + 90);
        }

        ed.renderStage();

        if (act.id == M.selectedActorId) ed.updateActorUI();

        done();
        break;

      case 'say':
        act.say = rt.evalBlockText(b, 'text');
        ed.renderStage();
        done();
        break;

      case 'think':
        act.say = rt.evalBlockText(b, 'text');
        ed.renderStage();
        done();
        break;

      case 'show':
        act.visible = true;

        ed.renderStage();

        if (act.id == M.selectedActorId) {
          ed.updateActorUI();
          ed.renderActorList();
        }

        done();
        break;

      case 'hide':
        act.visible = false;

        ed.renderStage();

        if (act.id == M.selectedActorId) {
          ed.updateActorUI();
          ed.renderActorList();
        }

        done();
        break;

      case 'setSize':
        act.size = U.clamp(rt.evalBlockNumber(b, 'size'), 10, 500);

        ed.renderStage();

        if (act.id == M.selectedActorId) ed.updateActorUI();

        done();
        break;

      case 'changeSize':
        act.size = U.clamp((act.size || 100) + rt.evalBlockNumber(b, 'delta'), 10, 500);

        ed.renderStage();

        if (act.id == M.selectedActorId) ed.updateActorUI();

        done();
        break;

      case 'goFront':
        act.layer = 100;
        ed.renderStage();
        done();
        break;

      case 'goBack':
        act.layer = -100;
        ed.renderStage();
        done();
        break;

      case 'wait':
        var ms = rt.evalBlockNumber(b, 'sec') * 1000;

        if (ms <= 0) {
          done();
        } else {
          var t = setTimeout(function () {
            if (M.running && token === M.runToken) done();
          }, ms);

          M.timers.push(t);
        }

        break;

      case 'waitUntil':
        (function () {
          function poll() {
            if (!M.running || token !== M.runToken) {
              done();
              return;
            }

            if (rt.evalBlockBool(b, 'cond')) {
              done();
            } else {
              var pt = setTimeout(poll, 50);
              M.timers.push(pt);
            }
          }

          poll();
        })();

        break;

      case 'setVar':
        var variable = M.findVarForActor(v['var'], act.id);

        if (!variable) {
          done();
          return;
        }

        variable.value = rt.evalBlockValue(b, 'value');
        ed.renderMonitors();
        done();
        break;

      case 'changeVar':
        var cv = M.findVarForActor(v['var'], act.id);

        if (!cv) {
          done();
          return;
        }

        cv.value = U.num(cv.value) + rt.evalBlockNumber(b, 'delta');
        ed.renderMonitors();
        done();
        break;

      case 'showVar':
        var sv = M.findVarForActor(v['var'], act.id);

        if (sv) {
          sv.visible = true;
          ed.renderMonitors();
        }

        done();
        break;

      case 'hideVar':
        var hv = M.findVarForActor(v['var'], act.id);

        if (hv) {
          hv.visible = false;
          ed.renderMonitors();
        }

        done();
        break;

      case 'addToList':
        var al = M.findListForActor(v['list'], act.id);

        if (!al) {
          done();
          return;
        }

        al.items.push(rt.evalBlockValue(b, 'item'));
        if (!M.running) ed.renderLists();
        done();
        break;

      case 'deleteListItem':
        var dl = M.findListForActor(v['list'], act.id);

        if (dl) {
          var di = rt.evalBlockNumber(b, 'index');

          if (di <= 0) dl.items = [];
          else if (di >= 1 && di <= dl.items.length) dl.items.splice(di - 1, 1);

          if (!M.running) ed.renderLists();
        }

        done();
        break;

      case 'insertListItem':
        var il = M.findListForActor(v['list'], act.id);

        if (il) {
          var ip = rt.evalBlockNumber(b, 'pos');

          if (ip < 1) ip = 1;
          if (ip > il.items.length + 1) ip = il.items.length + 1;

          il.items.splice(ip - 1, 0, rt.evalBlockValue(b, 'item'));
          if (!M.running) ed.renderLists();
        }

        done();
        break;

      case 'replaceListItem':
        var rl = M.findListForActor(v['list'], act.id);

        if (rl) {
          var ri = rt.evalBlockNumber(b, 'index');

          if (ri >= 1 && ri <= rl.items.length) {
            rl.items[ri - 1] = rt.evalBlockValue(b, 'value');
          }

          if (!M.running) ed.renderLists();
        }

        done();
        break;

      case 'clearList':
        var cl = M.findListForActor(v['list'], act.id);

        if (cl) {
          cl.items = [];
          if (!M.running) ed.renderLists();
        }

        done();
        break;

      default:
        done();
        break;
    }
  };

  rt.clearSpeech = function () {
    for (var i = 0; i < M.actors.length; i++) {
      var a = M.actors[i];

      a.say = '';

      if (a.speechEl) {
        a.speechEl.innerHTML = '';
        a.speechEl.style.display = 'none';
      }
    }
  };

  rt.captureBaseline = function () {
    M.captureBaseline();
  };

  rt.restoreBaseline = function () {
    if (!M.snapshot) {
      M.captureBaseline();
    }

    M.restoreState(M.snapshot);
    rt.clearSpeech();
    rt.clearInputState();
  };

  rt.stopExecutionOnly = function () {
    M.running = false;
    M.runToken++;
    rt.clearTimers();
    rt.clearInputState();
    M.initialRemaining = 0;
  };

  rt.syncRuntimeUI = function () {
    M.suppressBaselineUpdate = true;

    try {
      if (!M.selectedActorId && M.actors.length) {
        M.selectedActorId = M.actors[0].id;
      }

      ed.renderVars();
      ed.renderLists();
      ed.renderMonitors();
      ed.renderStage();
      ed.updateActorUI();
      ed.renderActorList();
    } finally {
      M.suppressBaselineUpdate = false;
    }
  };

  rt.onInitialFinished = function () {
    M.initialRemaining--;

    if (M.initialRemaining > 0) return;

    M.initialRemaining = 0;

    if (M.eventMode) {
      ed.updateStatus('ожидание событий');
    } else {
      M.running = false;
      rt.stopFrameLoop();
      ed.updateStatus('завершено');
      rt.syncRuntimeUI();
    }
  };

  rt.startRun = function () {
    if (M.running) {
      rt.stopExecutionOnly();
    }

    if (!M.snapshot) {
      M.captureBaseline();
    }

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
    var token = M.runToken;

    M.running = true;
    ed.setStageVisible(true);
    ed.updateStatus('выполняется');

    var tops = M.hatCache.whenRun;
    M.initialRemaining = tops.length;

    for (var i = 0; i < tops.length; i++) {
      rt.startScript(tops[i], rt.onInitialFinished);
    }

    if (M.whileMode) {
      rt.startFrameLoop();
    }

    if (M.initialRemaining === 0 && M.eventMode) {
      ed.updateStatus('ожидание событий');
    }
  };

  rt.stopRun = function (restore) {
    rt.stopExecutionOnly();

    if (restore !== false) {
      rt.restoreBaseline();
    } else {
      rt.clearSpeech();
    }

    ed.updateStatus('остановлено');
    ed.setStageVisible(false);
    rt.syncRuntimeUI();
  };

  rt.installInputListeners();
})(window.PS = window.PS || {});