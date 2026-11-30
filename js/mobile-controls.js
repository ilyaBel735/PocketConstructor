(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var rt = PS.runtime;

  if (!U || !M) return;
  if (M.__psMobileControlsPatchedV2) return;

  M.__psMobileControlsPatchedV2 = true;

  var mc = PS.mobileControls = {};

  var root = null;
  var pollTimer = null;
  var stageTouchBound = false;
  var supportsPointer = !!window.PointerEvent;

  var config = {
    enabled: false,
    dpad: true,
    buttons: 'P',
    show: 'running'
  };

  var pressedKeys = {};

  var keyCodeMap = {
    space: 32,
    up: 38,
    down: 40,
    left: 37,
    right: 39,
    enter: 13,
    shift: 16,
    ctrl: 17,
    alt: 18,
    esc: 27,
    escape: 27,
    a: 65,
    b: 66,
    c: 67,
    d: 68,
    e: 69,
    f: 70,
    g: 71,
    h: 72,
    i: 73,
    j: 74,
    k: 75,
    l: 76,
    m: 77,
    n: 78,
    o: 79,
    p: 80,
    q: 81,
    r: 82,
    s: 83,
    t: 84,
    u: 85,
    v: 86,
    w: 87,
    x: 88,
    y: 89,
    z: 90
  };

  function now() {
    return Date.now ? Date.now() : +new Date();
  }

  function isMobileShell() {
    return document.body && U.hasClass(document.body, 'mobile');
  }

  function isProbablyMobile() {
    if (isMobileShell()) return true;

    var hasTouch = ('ontouchstart' in window) ||
      (navigator.maxTouchPoints > 0) ||
      (navigator.msMaxTouchPoints > 0);

    var small = Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 900;

    return hasTouch && small;
  }

  function injectStyles() {
    if (document.getElementById('ps-mobile-controls-style-v2')) return;

    var css = [
      '#psMobileControls {',
      '  position: fixed;',
      '  left: 0;',
      '  right: 0;',
      '  bottom: calc(56px + env(safe-area-inset-bottom));',
      '  z-index: 3005;',
      '  display: none;',
      '  pointer-events: none;',
      '  font-family: Tahoma, Verdana, sans-serif;',
      '}',
      '',
      '#psMobileControls.open {',
      '  display: block;',
      '}',
      '',
      '.ps-mc-dpad {',
      '  position: absolute;',
      '  left: 12px;',
      '  bottom: 12px;',
      '  width: 174px;',
      '  height: 174px;',
      '  pointer-events: auto;',
      '  display: grid;',
      '  grid-template-columns: repeat(3, 1fr);',
      '  grid-template-rows: repeat(3, 1fr);',
      '  gap: 6px;',
      '}',
      '',
      '.ps-mc-actions {',
      '  position: absolute;',
      '  right: 16px;',
      '  bottom: 24px;',
      '  pointer-events: auto;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '  align-items: flex-end;',
      '  max-width: 42vw;',
      '}',
      '',
      '.ps-mc-btn {',
      '  -webkit-appearance: none;',
      '  appearance: none;',
      '  border: 1px solid rgba(122, 162, 247, 0.42);',
      '  background: rgba(18, 22, 31, 0.72);',
      '  color: #dce5ff;',
      '  border-radius: 12px;',
      '  min-width: 48px;',
      '  min-height: 48px;',
      '  font-size: 20px;',
      '  line-height: 1;',
      '  cursor: pointer;',
      '  touch-action: none;',
      '  -webkit-user-select: none;',
      '  user-select: none;',
      '  -webkit-touch-callout: none;',
      '  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.28);',
      '  opacity: 0.88;',
      '}',
      '',
      '.ps-mc-btn.active,',
      '.ps-mc-btn:active {',
      '  background: rgba(47, 64, 96, 0.92);',
      '  border-color: rgba(122, 162, 247, 0.82);',
      '  color: #ffffff;',
      '  opacity: 1;',
      '  transform: scale(0.97);',
      '}',
      '',
      '.ps-mc-up {',
      '  grid-column: 2;',
      '  grid-row: 1;',
      '}',
      '',
      '.ps-mc-left {',
      '  grid-column: 1;',
      '  grid-row: 2;',
      '}',
      '',
      '.ps-mc-right {',
      '  grid-column: 3;',
      '  grid-row: 2;',
      '}',
      '',
      '.ps-mc-down {',
      '  grid-column: 2;',
      '  grid-row: 3;',
      '}',
      '',
      '.ps-mc-action {',
      '  min-width: 62px;',
      '  min-height: 62px;',
      '  border-radius: 18px;',
      '  font-size: 18px;',
      '  font-weight: bold;',
      '  background: rgba(181, 139, 61, 0.22);',
      '  border-color: rgba(181, 139, 61, 0.62);',
      '  color: #ffe7b8;',
      '  padding: 8px 12px;',
      '}',
      '',
      '.ps-mc-action.active,',
      '.ps-mc-action:active {',
      '  background: rgba(181, 139, 61, 0.52);',
      '  border-color: rgba(255, 220, 150, 0.88);',
      '  color: #ffffff;',
      '}',
      '',
      '.ps-mc-caption {',
      '  display: block;',
      '  margin-top: 2px;',
      '  font-size: 10px;',
      '  line-height: 10px;',
      '  color: rgba(220, 229, 255, 0.72);',
      '  font-weight: normal;',
      '}',
      '',
      '@media (max-width: 420px) {',
      '  .ps-mc-dpad {',
      '    width: 150px;',
      '    height: 150px;',
      '    left: 8px;',
      '    bottom: 8px;',
      '  }',
      '',
      '  .ps-mc-btn {',
      '    min-width: 42px;',
      '    min-height: 42px;',
      '    font-size: 17px;',
      '    border-radius: 10px;',
      '  }',
      '',
      '  .ps-mc-actions {',
      '    right: 10px;',
      '    bottom: 18px;',
      '  }',
      '',
      '  .ps-mc-action {',
      '    min-width: 54px;',
      '    min-height: 54px;',
      '    font-size: 16px;',
      '    border-radius: 15px;',
      '  }',
      '}',
      '',
      '@media (orientation: landscape) and (max-height: 520px) {',
      '  #psMobileControls {',
      '    bottom: calc(48px + env(safe-area-inset-bottom));',
      '  }',
      '',
      '  .ps-mc-dpad {',
      '    width: 138px;',
      '    height: 138px;',
      '  }',
      '',
      '  .ps-mc-action {',
      '    min-width: 48px;',
      '    min-height: 48px;',
      '    font-size: 15px;',
      '  }',
      '}'
    ].join('\n');

    var style = document.createElement('style');
    style.id = 'ps-mobile-controls-style-v2';
    style.type = 'text/css';

    if (style.styleSheet) {
      style.styleSheet.cssText = css;
    } else {
      style.appendChild(document.createTextNode(css));
    }

    document.head.appendChild(style);
  }

  function normalizeKeyName(raw) {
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
  }

  function getKeyCode(name) {
    name = normalizeKeyName(name);

    if (keyCodeMap[name]) return keyCodeMap[name];

    if (name.length === 1) {
      return name.toUpperCase().charCodeAt(0);
    }

    return 0;
  }

  function ensureInputState() {
    if (!M.input) M.input = { keys: {} };
    if (!M.input.keys) M.input.keys = {};
  }

  function setKeyState(name, down) {
    name = normalizeKeyName(name);
    if (!name) return;

    ensureInputState();

    if (down) {
      pressedKeys[name] = true;
    } else {
      delete pressedKeys[name];
    }

    M.input.keys[name] = !!down;
  }

  function dispatchSyntheticKey(name, down) {
    var keyCode = getKeyCode(name);
    if (!keyCode) return;

    try {
      var type = down ? 'keydown' : 'keyup';
      var ev;

      if (window.KeyboardEvent) {
        try {
          ev = new KeyboardEvent(type, {
            bubbles: true,
            cancelable: true,
            key: name,
            code: name.length === 1 ? 'Key' + name.toUpperCase() : name,
            keyCode: keyCode,
            which: keyCode
          });
        } catch (e1) {
          ev = document.createEvent('Events');
          ev.initEvent(type, true, true);
          ev.keyCode = keyCode;
          ev.which = keyCode;
          ev.key = name;
        }
      } else {
        ev = document.createEvent('Events');
        ev.initEvent(type, true, true);
        ev.keyCode = keyCode;
        ev.which = keyCode;
        ev.key = name;
      }

      ev.psMobileSynthetic = true;

      if (window.dispatchEvent) {
        window.dispatchEvent(ev);
      }

      if (document.dispatchEvent) {
        document.dispatchEvent(ev);
      }
    } catch (e) {}
  }

  function triggerKeyHats(defId, keyName) {
    if (!M.running) return;

    keyName = normalizeKeyName(keyName);

    if (!M.hatCache && rt && rt.buildHatCache) {
      try {
        rt.buildHatCache();
      } catch (e) {}
    }

    if (!M.hatCache) return;

    var ids = M.hatCache[defId];
    if (!ids || !ids.length) return;

    var canStart = rt && typeof rt.startScript === 'function';

    if (!canStart) {
      dispatchSyntheticKey(keyName, defId === 'whenKeyPressed');
      return;
    }

    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var b = M.blocks[id];

      if (!b) continue;

      var hatKey = normalizeKeyName(b.values && b.values.key);

      if (hatKey === keyName) {
        try {
          rt.startScript(id);
        } catch (e) {}
      }
    }
  }

  function pressKeys(keys) {
    for (var i = 0; i < keys.length; i++) {
      var key = normalizeKeyName(keys[i]);
      if (!key) continue;

      setKeyState(key, true);
      triggerKeyHats('whenKeyPressed', key);
    }
  }

  function releaseKeys(keys) {
    for (var i = 0; i < keys.length; i++) {
      var key = normalizeKeyName(keys[i]);
      if (!key) continue;

      setKeyState(key, false);
      triggerKeyHats('afterKeyPressed', key);
    }
  }

  function releaseAll() {
    var keys = [];

    for (var k in pressedKeys) {
      if (Object.prototype.hasOwnProperty.call(pressedKeys, k)) {
        keys.push(k);
      }
    }

    for (var i = 0; i < keys.length; i++) {
      setKeyState(keys[i], false);
    }

    pressedKeys = {};
  }

  function parseButtons(raw) {
    raw = U.trim(String(raw == null ? '' : raw));

    if (!raw) return [];

    var parts = raw.split(',');
    var out = [];

    for (var i = 0; i < parts.length; i++) {
      var token = U.trim(parts[i]);

      if (!token) continue;

      var label = token;
      var key = token;

      var colon = token.indexOf(':');

      if (colon >= 0) {
        label = U.trim(token.substring(0, colon));
        key = U.trim(token.substring(colon + 1));
      }

      key = normalizeKeyName(key);

      if (!key) continue;
      if (!label) label = key.toUpperCase();

      out.push({
        label: label,
        key: key
      });
    }

    return out;
  }

  function hasControls() {
    return !!config.dpad || parseButtons(config.buttons).length > 0;
  }

  function createRoot() {
    if (root) return root;

    root = document.createElement('div');
    root.id = 'psMobileControls';
    document.body.appendChild(root);

    return root;
  }

  function bindButton(btn) {
    var keysAttr = btn.getAttribute('data-ps-keys');
    var keys = keysAttr ? String(keysAttr).split(',') : [];

    if (!keys.length) return;

    var pressed = false;
    var pointerId = null;

    function down(e) {
      if (pressed) return;

      if (e && e.preventDefault) e.preventDefault();
      if (e && e.stopPropagation) e.stopPropagation();

      pressed = true;
      U.addClass(btn, 'active');
      pressKeys(keys);

      if (supportsPointer && e && typeof e.pointerId !== 'undefined') {
        pointerId = e.pointerId;

        try {
          if (btn.setPointerCapture) {
            btn.setPointerCapture(pointerId);
          }
        } catch (err) {}
      }
    }

    function up(e) {
      if (!pressed) return;

      if (e && e.preventDefault) e.preventDefault();

      pressed = false;
      pointerId = null;

      U.removeClass(btn, 'active');
      releaseKeys(keys);
    }

    if (supportsPointer) {
      btn.addEventListener('pointerdown', down, false);
      btn.addEventListener('pointerup', up, false);
      btn.addEventListener('pointercancel', up, false);
      btn.addEventListener('lostpointercapture', up, false);
    } else {
      btn.addEventListener('touchstart', function (e) {
        window.__psMobileLastTouch = now();
        down(e);
      }, false);

      btn.addEventListener('touchend', function (e) {
        window.__psMobileLastTouch = now();
        up(e);
      }, false);

      btn.addEventListener('touchcancel', function (e) {
        window.__psMobileLastTouch = now();
        up(e);
      }, false);

      btn.addEventListener('mousedown', function (e) {
        if (window.__psMobileLastTouch && now() - window.__psMobileLastTouch < 700) {
          return;
        }

        down(e);
      }, false);

      btn.addEventListener('mouseup', function (e) {
        if (window.__psMobileLastTouch && now() - window.__psMobileLastTouch < 700) {
          return;
        }

        up(e);
      }, false);

      btn.addEventListener('mouseleave', function (e) {
        if (window.__psMobileLastTouch && now() - window.__psMobileLastTouch < 700) {
          return;
        }

        up(e);
      }, false);
    }

    btn.addEventListener('contextmenu', function (e) {
      if (e.preventDefault) e.preventDefault();
      return false;
    }, false);
  }

  function renderControls() {
    if (!root) createRoot();

    if (!hasControls()) {
      root.innerHTML = '';
      return;
    }

    var html = '';

    if (config.dpad) {
      html +=
        '<div class="ps-mc-dpad">' +
          '<button type="button" class="ps-mc-btn ps-mc-up" data-ps-keys="up,w" aria-label="Вверх">▲</button>' +
          '<button type="button" class="ps-mc-btn ps-mc-left" data-ps-keys="left,a" aria-label="Влево">◀</button>' +
          '<button type="button" class="ps-mc-btn ps-mc-right" data-ps-keys="right,d" aria-label="Вправо">▶</button>' +
          '<button type="button" class="ps-mc-btn ps-mc-down" data-ps-keys="down,s" aria-label="Вниз">▼</button>' +
        '</div>';
    }

    var buttons = parseButtons(config.buttons);

    if (buttons.length) {
      html += '<div class="ps-mc-actions">';

      for (var i = 0; i < buttons.length; i++) {
        var b = buttons[i];

        html +=
          '<button type="button" class="ps-mc-btn ps-mc-action" data-ps-keys="' +
          U.escapeHtml(b.key) +
          '" aria-label="' +
          U.escapeHtml(b.label) +
          '">' +
          U.escapeHtml(b.label) +
          '</button>';
      }

      html += '</div>';
    }

    root.innerHTML = html;

    var all = root.getElementsByTagName('button');

    for (var j = 0; j < all.length; j++) {
      bindButton(all[j]);
    }
  }

  function updateStageMouseFromEvent(e) {
    if (!M.mouse) {
      M.mouse = { x: 0, y: 0, pressed: false };
    }

    var p = null;

    if (U.stagePointFromEvent) {
      p = U.stagePointFromEvent(e);
    } else {
      var stage = U.$('stage');
      if (!stage) return;

      var rect = stage.getBoundingClientRect();
      var src = e;

      if (src && src.touches && src.touches.length) {
        src = src.touches[0];
      } else if (src && src.changedTouches && src.changedTouches.length) {
        src = src.changedTouches[0];
      }

      if (!src) return;

      var scaleX = rect.width / (M.STAGE_W || 1);
      var scaleY = rect.height / (M.STAGE_H || 1);

      if (!scaleX || !isFinite(scaleX)) scaleX = 1;
      if (!scaleY || !isFinite(scaleY)) scaleY = 1;

      p = {
        x: Math.round((src.clientX - rect.left) / scaleX),
        y: Math.round((src.clientY - rect.top) / scaleY)
      };
    }

    if (p) {
      M.mouse.x = p.x;
      M.mouse.y = p.y;
    }
  }

  function bindStageTouchCoordinates() {
    if (stageTouchBound) return;

    var stage = U.$('stage');
    if (!stage) return;

    stageTouchBound = true;

    function onStart(e) {
      updateStageMouseFromEvent(e);

      if (M.mouse) {
        M.mouse.pressed = true;
      }
    }

    function onMove(e) {
      updateStageMouseFromEvent(e);
    }

    function onEnd(e) {
      if (e && e.touches && e.touches.length > 0) {
        return;
      }

      if (M.mouse) {
        M.mouse.pressed = false;
      }
    }

    if (stage.addEventListener) {
      stage.addEventListener('touchstart', onStart, true);
      stage.addEventListener('touchmove', onMove, true);
      stage.addEventListener('touchend', onEnd, true);
      stage.addEventListener('touchcancel', onEnd, true);

      stage.addEventListener('pointerdown', onStart, true);
      stage.addEventListener('pointermove', onMove, true);
      stage.addEventListener('pointerup', onEnd, true);
      stage.addEventListener('pointercancel', onEnd, true);
    }
  }

  function showRoot() {
    if (!root) return;
    U.addClass(root, 'open');
  }

  function hideRoot() {
    if (!root) return;
    U.removeClass(root, 'open');
    releaseAll();
  }

  function updateVisibility() {
    if (!config.enabled || !hasControls()) {
      hideRoot();
      return;
    }

    if (config.show === 'always') {
      showRoot();
      return;
    }

    if (M.running) {
      showRoot();
      return;
    }

    hideRoot();
  }

  function patchRuntime() {
    if (!rt || rt.__psMobileControlsPatchedV2) return;

    rt.__psMobileControlsPatchedV2 = true;

    if (typeof rt.startRun === 'function') {
      var origStartRun = rt.startRun;

      rt.startRun = function () {
        origStartRun.apply(this, arguments);

        setTimeout(function () {
          bindStageTouchCoordinates();
          updateVisibility();
        }, 0);
      };
    }

    if (typeof rt.stopRun === 'function') {
      var origStopRun = rt.stopRun;

      rt.stopRun = function (restore) {
        origStopRun.apply(this, arguments);

        setTimeout(function () {
          releaseAll();
          updateVisibility();
        }, 0);
      };
    }

    if (typeof rt.stopExecutionOnly === 'function') {
      var origStopExecutionOnly = rt.stopExecutionOnly;

      rt.stopExecutionOnly = function () {
        origStopExecutionOnly.apply(this, arguments);

        setTimeout(function () {
          releaseAll();
          updateVisibility();
        }, 0);
      };
    }
  }

  function bindGlobalEvents() {
    U.addEvent(window, 'blur', function () {
      releaseAll();
    });

    U.addEvent(document, 'visibilitychange', function () {
      if (document.hidden) {
        releaseAll();
      }
    });

    U.addEvent(window, 'resize', function () {
      updateVisibility();
    });

    U.addEvent(window, 'orientationchange', function () {
      setTimeout(function () {
        bindStageTouchCoordinates();
        updateVisibility();
      }, 120);
    });
  }

  mc.enable = function (cfg) {
    config.enabled = true;

    if (cfg) {
      if (typeof cfg.dpad !== 'undefined') config.dpad = !!cfg.dpad;
      if (typeof cfg.buttons !== 'undefined') config.buttons = cfg.buttons;
      if (cfg.show) config.show = cfg.show;
    }

    injectStyles();
    renderControls();
    bindStageTouchCoordinates();
    updateVisibility();
  };

  mc.disable = function () {
    config.enabled = false;
    releaseAll();
    hideRoot();
  };

  mc.show = function () {
    renderControls();
    bindStageTouchCoordinates();
    updateVisibility();
  };

  mc.hide = function () {
    releaseAll();
    hideRoot();
  };

  mc.setConfig = function (cfg) {
    mc.enable(cfg);
  };

  mc.getConfig = function () {
    return {
      enabled: config.enabled,
      dpad: config.dpad,
      buttons: config.buttons,
      show: config.show
    };
  };

  mc.init = function () {
    injectStyles();
    patchRuntime();
    bindGlobalEvents();

    pollTimer = setInterval(function () {
      updateVisibility();

      if (!stageTouchBound) {
        bindStageTouchCoordinates();
      }
    }, 250);

    setTimeout(function () {
      bindStageTouchCoordinates();
      updateVisibility();
    }, 120);

    setTimeout(function () {
      bindStageTouchCoordinates();
      updateVisibility();
    }, 450);
  };

  mc.init();

})(window.PS = window.PS || {});