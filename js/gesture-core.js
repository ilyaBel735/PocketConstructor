/* ============================================================
   Pocket Slop — gesture-core.js  (v4)
   Единый владелец жестов + компактная прокручиваемая лента «ВИД».
   • меню действий — ТОЛЬКО одиночный тап / клик / ПКМ
   • удержание = захват стека
   • свайп по блоку = нативный скролл рабочей области
   • лента «ВИД» крутится всегда: инерция, стрелки, колесо, скроллбар
   Загружать ПОСЛЕДНИМ, после main.js (mobile-nav.js — после него).
   ============================================================ */

(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;

  if (!U || !M || !ed) return;
  if (M.__psGestureCoreV4) return;
  M.__psGestureCoreV4 = true;

  var gc = PS.gestureCore = {};

  /* ============================================================
     Helpers
     ============================================================ */

  function now() { return Date.now ? Date.now() : +new Date(); }

  var raf = window.requestAnimationFrame || window.webkitRequestAnimationFrame ||
    function (fn) { return setTimeout(function () { fn(now()); }, 16); };
  var caf = window.cancelAnimationFrame || window.webkitCancelAnimationFrame || clearTimeout;

  var passiveOK = false;
  try {
    var probe = Object.defineProperty({}, 'passive', { get: function () { passiveOK = true; } });
    window.addEventListener('psGcProbe', null, probe);
    window.removeEventListener('psGcProbe', null, probe);
  } catch (e) {}

  function on(el, type, fn, cap) {
    if (!el || !el.addEventListener) return;
    var np = (type === 'touchstart' || type === 'touchmove' || type === 'wheel');
    if (passiveOK && np) el.addEventListener(type, fn, { passive: false, capture: !!cap });
    else el.addEventListener(type, fn, !!cap);
  }
  function off(el, type, fn, cap) {
    if (!el || !el.removeEventListener) return;
    el.removeEventListener(type, fn, !!cap);
  }
  function pd(e) { if (e && e.preventDefault) e.preventDefault(); else if (e) e.returnValue = false; }
  function sp(e) { if (e && e.stopPropagation) e.stopPropagation(); }
  function clampN(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function mobile() { return document.body && U.hasClass(document.body, 'mobile'); }
  function wsEl() { return U.$('workspace'); }
  function wrapEl() { return U.$('workspaceWrap'); }

  function inside(el, root) {
    var g = 0;
    while (el && el.nodeType === 1 && g < 40) {
      if (el === root) return true;
      el = el.parentNode; g++;
    }
    return false;
  }

  function closestClass(el, cls, stopAt) {
    var g = 0;
    while (el && el.nodeType === 1 && g < 40) {
      if (U.hasClass(el, cls)) return el;
      if (stopAt && el === stopAt) return null;
      el = el.parentNode; g++;
    }
    return null;
  }

  function isControl(target) {
    var el = target, g = 0;
    while (el && el.nodeType === 1 && g < 8) {
      var t = String(el.tagName || '').toUpperCase();
      if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA' || t === 'BUTTON' ||
          t === 'OPTION' || t === 'LABEL') return true;
      el = el.parentNode; g++;
    }
    return false;
  }

  function isField(target) {
    var el = target, g = 0;
    while (el && el.nodeType === 1 && g < 40) {
      var t = String(el.tagName || '').toUpperCase();
      if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA' || t === 'BUTTON' ||
          t === 'OPTION' || t === 'LABEL') return true;
      if (U.hasClass(el, 'block-fx')) return true;
      if (U.hasClass(el, 'ps-block-menu')) return true;
      if (U.hasClass(el, 'ps-dock')) return true;
      el = el.parentNode; g++;
    }
    return false;
  }

  function idFromEl(el) {
    if (!el) return '';
    return (el.getAttribute && el.getAttribute('data-block-id')) || el.id || '';
  }
  function hasId(arr, id) {
    for (var i = 0; i < arr.length; i++) if (arr[i] == id) return true;
    return false;
  }

  /* ============================================================
     View state
     ============================================================ */

  var KEY = 'pocket-slop:view:v3';

  var view = {
    scale: 1, grabMode: 'hold', holdMs: 240,
    panFinger: true, pinch: true,
    autoscroll: true, aspeed: 16,
    snap: true, snapRadius: 34,
    grid: true, gridSize: 40,
    compact: false, guides: true, sound: true
  };

  var listeners = [];
  var firstRun = true;

  function defaults() {
    return {
      scale: mobile() ? 0.8 : 1,
      grabMode: 'hold', holdMs: 240, panFinger: true, pinch: true,
      autoscroll: true, aspeed: 16, snap: true, snapRadius: 34,
      grid: true, gridSize: 40, compact: false, guides: true, sound: true
    };
  }

  function normalize() {
    view.scale = clampN(Number(view.scale) || 1, 0.35, 2.5);
    view.holdMs = clampN(parseInt(view.holdMs, 10) || 0, 80, 800);
    view.aspeed = clampN(parseInt(view.aspeed, 10) || 4, 4, 48);
    view.snapRadius = clampN(parseInt(view.snapRadius, 10) || 14, 12, 90);
    view.gridSize = clampN(parseInt(view.gridSize, 10) || 16, 16, 160);
    if (view.grabMode !== 'hold' && view.grabMode !== 'instant') view.grabMode = 'hold';
  }

  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (raw) {
        var o = JSON.parse(raw);
        for (var k in view) {
          if (Object.prototype.hasOwnProperty.call(view, k) && o[k] !== undefined) view[k] = o[k];
        }
        firstRun = false;
      }
    } catch (e) {}
    if (firstRun && mobile()) view.scale = 0.8;
    normalize();
  }
  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(view)); } catch (e) {}
  }

  load();
  M.ui = M.ui || {};
  M.ui.view = view;

  ed.getView = gc.getView = function () {
    var o = {};
    for (var k in view) if (Object.prototype.hasOwnProperty.call(view, k)) o[k] = view[k];
    return o;
  };
  ed.getViewDefaults = defaults;
  ed.onViewChange = function (fn) { if (typeof fn === 'function') listeners.push(fn); };

  function notify() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](ed.getView()); } catch (e) {}
    }
  }

  ed.setView = function (patch, opts) {
    opts = opts || {};
    var old = view.scale;
    var compactChanged = false;
    for (var k in patch) {
      if (!Object.prototype.hasOwnProperty.call(view, k)) continue;
      if (k === 'compact' && !!patch[k] !== !!view[k]) compactChanged = true;
      view[k] = patch[k];
    }
    normalize();
    var anchor = (view.scale !== old) ? (opts.anchor || centerAnchor()) : null;
    applyView();
    if (anchor) restoreAnchor(anchor);
    if (compactChanged) {
      if (ed.invalidateMetrics) ed.invalidateMetrics();
      if (M.selectedActorId) ed.layoutActorStacks(M.selectedActorId);
    }
    if (!opts.silent) save();
    notify();
  };
  ed.resetView = function () { ed.setView(defaults()); };

  /* ============================================================
     Sound
     ============================================================ */

  var actx = null, lastTick = 0;
  function ac() {
    if (!view.sound) return null;
    if (actx) return actx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { actx = new AC(); } catch (e) { actx = null; }
    return actx;
  }

  ed.blip = function (kind) {
    if (!view.sound) return;
    if (kind === 'tick') {
      var t = now();
      if (t - lastTick < 70) return;
      lastTick = t;
    }
    var c = ac();
    if (!c) return;
    try {
      if (c.state === 'suspended' && c.resume) c.resume();
      var map = {
        grab: [540, 0.06, 'triangle', 0.05],
        snap: [800, 0.07, 'sine', 0.06],
        drop: [300, 0.05, 'sine', 0.04],
        tick: [960, 0.022, 'square', 0.02],
        tidy: [660, 0.09, 'triangle', 0.05],
        menu: [420, 0.035, 'sine', 0.03]
      };
      var p = map[kind] || map.tick;
      var o = c.createOscillator(), g = c.createGain();
      o.type = p[2]; o.frequency.value = p[0];
      g.gain.value = p[3];
      o.connect(g); g.connect(c.destination);
      var t0 = c.currentTime;
      g.gain.setValueAtTime(p[3], t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + p[1]);
      o.start(t0); o.stop(t0 + p[1] + 0.01);
    } catch (e) {}
  };

  /* ============================================================
     Styles
     ============================================================ */

  function injectStyles() {
    if (document.getElementById('ps-gc-style')) return;
    var css = [
      '#workspace .block {',
      '  touch-action: pan-x pan-y; contain: layout style;',
      '  -webkit-tap-highlight-color: rgba(0,0,0,0); -webkit-touch-callout: none;',
      '}',
      '#workspace.ps-grabbing .block,',
      '#workspace .block.ps-hold-live { touch-action: none; }',
      '#workspace .block.ps-armed {',
      '  outline: 2px solid #b58b3d; outline-offset: 2px;',
      '  box-shadow: 0 0 0 4px rgba(181,139,61,0.18), 0 12px 28px rgba(0,0,0,0.5);',
      '}',
      '#workspace .block.ps-dragging { z-index: 60 !important; }',
      '#workspace .block.ps-drag-top { outline: 2px solid rgba(122,162,247,0.95); outline-offset: 1px; }',
      '#workspace .block.ps-drop-target { outline: 2px dashed #7aa2f7; outline-offset: 2px; }',
      '#workspace .block.ps-drop-target::after {',
      '  content: ""; position: absolute; left: 10px; right: 10px; bottom: -5px;',
      '  height: 3px; border-radius: 3px; background: #7aa2f7;',
      '  box-shadow: 0 0 10px rgba(122,162,247,0.8);',
      '}',
      '#workspace.ps-no-guides .block.ps-drop-target { outline: 0; }',
      '#workspace.ps-no-guides .block.ps-drop-target::after { display: none; }',
      '#workspace.ps-no-guides .block.ps-armed { outline-color: rgba(181,139,61,0.45); box-shadow: none; }',
      '#workspace.ps-grabbing .block-input { pointer-events: none; }',
      'body.ps-no-select { -webkit-user-select: none; user-select: none; }',

      '#workspace.ps-compact .block { padding: 6px 9px !important; font-size: 11px !important; }',
      '#workspace.ps-compact .block-content { line-height: 17px !important; }',
      '#workspace.ps-compact .block-input { min-height: 22px !important; font-size: 11px !important; padding: 2px 5px !important; }',
      '#workspace.ps-compact .block-fx { min-height: 22px !important; padding: 2px 5px !important; font-size: 10px !important; }',
      '#workspace.ps-compact select.block-input { min-width: 74px !important; }',

      '#psSizer { position: relative; }',
      '#workspace { transform-origin: 0 0; }',

      '#workspaceWrap {',
      '  overflow: auto !important; overscroll-behavior: contain;',
      '  -webkit-overflow-scrolling: touch;',
      '  scrollbar-width: thin; scrollbar-color: #3f5473 #0a0c11;',
      '}',
      '#workspaceWrap::-webkit-scrollbar { width: 13px; height: 13px; }',
      '#workspaceWrap::-webkit-scrollbar-track { background: #0a0c11; border-top: 1px solid #1b2130; }',
      '#workspaceWrap::-webkit-scrollbar-thumb {',
      '  background: linear-gradient(180deg,#3a4c6b,#26314a); border-radius: 8px; border: 3px solid #0a0c11; }',
      '#workspaceWrap::-webkit-scrollbar-thumb:hover { background: linear-gradient(180deg,#4776b7,#7aa2f7); }',
      '#workspaceWrap::-webkit-scrollbar-thumb:horizontal { background: linear-gradient(90deg,#3a4c6b,#26314a); }',
      '#workspaceWrap::-webkit-scrollbar-thumb:horizontal:hover { background: linear-gradient(90deg,#4776b7,#7aa2f7); }',
      '#workspaceWrap::-webkit-scrollbar-corner { background: #0a0c11; }',

      '#psGrabHint, #psScrollHint {',
      '  position: fixed; z-index: 3200; display: none; pointer-events: none;',
      '  transform: translate(-50%,-150%); padding: 7px 12px; border-radius: 999px;',
      '  font: bold 11px Tahoma, Verdana, sans-serif; white-space: nowrap;',
      '  box-shadow: 0 10px 26px rgba(0,0,0,0.5);',
      '}',
      '#psGrabHint { background: rgba(181,139,61,0.95); color: #1a1408; }',
      '#psScrollHint { background: rgba(31,38,52,0.95); color: #cfd8ff; border: 1px solid #4776b7; font-weight: normal; }',
      '#psGrabHint.open, #psScrollHint.open { display: block; }',

      '.ps-sound-btn {',
      '  min-height: 30px; padding: 6px 10px; margin-left: 8px; flex: 0 0 auto;',
      '  border-radius: 8px; cursor: pointer; white-space: nowrap;',
      '  border: 1px solid rgba(122,162,247,0.42); background: rgba(122,162,247,0.16);',
      '  color: #cfd8ff; font: 12px Tahoma, Verdana, sans-serif;',
      '}',
      '.ps-sound-btn:hover { background: rgba(122,162,247,0.3); color: #fff; }',
      '.ps-sound-btn.off { border-color: #4a5162; background: rgba(74,81,98,0.2); color: #8e96a5; }',
      'body.mobile .ps-sound-btn { min-width: 40px; font-size: 11px; padding: 6px 7px; margin-left: 4px; }',

      /* ---------- ЛЕНТА «ВИД» ---------- */
      '#psViewDock {',
      '  position: fixed; left: 0; right: 0; bottom: 0; z-index: 1180;',
      '  display: flex; align-items: stretch; width: 100%; max-width: 100%;',
      '  box-sizing: border-box; overflow: hidden;',
      '  background: linear-gradient(180deg, rgba(20,24,33,0.98), rgba(10,12,17,0.99));',
      '  border-top: 1px solid #2b3346; box-shadow: 0 -8px 24px rgba(0,0,0,0.45);',
      '  font: 12px Tahoma, Verdana, sans-serif; color: #d5d8df;',
      '  touch-action: none;',
      '}',
      'body.mobile #psViewDock { bottom: calc(44px + env(safe-area-inset-bottom, 0px)); }',

      '#psViewDock .ps-dock-tag {',
      '  flex: 0 0 auto; display: flex; align-items: center; gap: 4px;',
      '  padding: 0 7px; border-right: 1px solid #2b3346;',
      '  background: linear-gradient(160deg, rgba(122,162,247,0.2), rgba(181,139,61,0.14));',
      '}',
      '#psViewDock .ps-dock-tag b { color: #ffe7b8; font-size: 10px; letter-spacing: 1.1px; }',

      '#psViewDock .ps-dock-nav {',
      '  flex: 0 0 auto; width: 22px; min-height: 26px; padding: 0;',
      '  border: 1px solid #3a4763; border-radius: 6px;',
      '  background: rgba(29,36,51,0.92); color: #cfd8ff;',
      '  cursor: pointer; font: bold 12px Tahoma, Verdana, sans-serif; line-height: 1;',
      '}',
      '#psViewDock .ps-dock-nav:hover { background: rgba(71,118,183,0.5); color: #fff; }',
      '#psViewDock .ps-dock-nav[disabled] { opacity: 0.3; cursor: default; }',

      '#psViewDock .ps-dock-view {',
      '  position: relative; flex: 1 1 auto; min-width: 0; width: 0;',
      '  overflow: hidden; display: block;',
      '}',
      '#psViewDock .ps-dock-scroll {',
      '  display: flex; align-items: center; gap: 7px;',
      '  box-sizing: border-box; width: 100%; max-width: 100%; min-width: 0;',
      '  height: 100%; padding: 4px 8px 7px 8px;',
      '  overflow-x: scroll; overflow-y: hidden;',
      '  touch-action: none; overscroll-behavior: contain;',
      '  -webkit-overflow-scrolling: auto;',
      '  cursor: grab;',
      '  scrollbar-width: thin; scrollbar-color: #54709c #0a0c11;',
      '}',
      '#psViewDock .ps-dock-scroll.ps-panning { cursor: grabbing; }',
      '#psViewDock .ps-dock-scroll::-webkit-scrollbar { height: 6px; }',
      '#psViewDock .ps-dock-scroll::-webkit-scrollbar-track { background: #0a0c11; }',
      '#psViewDock .ps-dock-scroll::-webkit-scrollbar-thumb {',
      '  background: linear-gradient(90deg,#3a4c6b,#54709c); border-radius: 4px; }',
      '#psViewDock .ps-dock-scroll::-webkit-scrollbar-thumb:hover { background: linear-gradient(90deg,#4776b7,#7aa2f7); }',

      '#psViewDock .ps-dock-fade {',
      '  position: absolute; top: 0; bottom: 7px; width: 18px; pointer-events: none;',
      '  opacity: 0; transition: opacity 0.18s ease;',
      '}',
      '#psViewDock .ps-dock-fade.l { left: 0; background: linear-gradient(90deg, rgba(12,15,22,0.95), rgba(12,15,22,0)); }',
      '#psViewDock .ps-dock-fade.r { right: 0; background: linear-gradient(270deg, rgba(12,15,22,0.95), rgba(12,15,22,0)); }',
      '#psViewDock .ps-dock-fade.on { opacity: 1; }',

      '#psViewDock .ps-ctl {',
      '  flex: 0 0 auto; display: flex; flex-direction: row; align-items: center; gap: 6px;',
      '  padding: 3px 8px; border: 1px solid #262e3e; border-radius: 8px;',
      '  background: rgba(14,17,24,0.75); white-space: nowrap;',
      '  position: static !important; left: auto !important; top: auto !important;',
      '}',
      '#psViewDock .ps-ctl.ps-zoom { border-color: #3a4763; background: #131722; }',
      '#psViewDock .ps-ctl-l { color: #8e96a5; font-size: 9px; text-transform: uppercase; letter-spacing: 0.6px; }',
      '#psViewDock .ps-ctl-r { display: flex; align-items: center; gap: 5px; }',
      '#psViewDock .ps-ctl-v {',
      '  min-width: 38px; text-align: center; color: #ffe7b8;',
      '  font: bold 11px Consolas, "Courier New", monospace;',
      '}',
      '#psViewDock .ps-dock-btn {',
      '  min-width: 24px; min-height: 24px; padding: 2px 7px; border-radius: 6px;',
      '  border: 1px solid #34405d; background: rgba(29,36,51,0.9); color: #dce5ff;',
      '  cursor: pointer; font: bold 11px Tahoma, Verdana, sans-serif; white-space: nowrap; line-height: 1.2;',
      '}',
      '#psViewDock .ps-dock-btn:hover { background: rgba(45,56,80,0.98); color: #fff; border-color: #4776b7; }',
      '#psViewDock .ps-dock-btn:active { transform: translateY(1px); }',
      '#psViewDock .ps-dock-btn.gold { border-color: rgba(181,139,61,0.6); background: rgba(181,139,61,0.18); color: #ffe7b8; }',
      '#psViewDock .ps-dock-btn.gold:hover { background: rgba(181,139,61,0.34); }',
      '#psViewDock .ps-dock-btn.danger { border-color: #7a3f48; background: rgba(93,47,53,0.7); color: #ffb3aa; }',
      '#psViewDock .ps-dock-btn.danger:hover { background: rgba(107,54,62,0.92); }',
      '#psViewDock .ps-dock-btn[disabled] { opacity: 0.4; cursor: default; }',
      '#psViewDock .ps-dock-range {',
      '  -webkit-appearance: none; appearance: none; width: 92px; height: 16px;',
      '  background: transparent; cursor: pointer; margin: 0; touch-action: none;',
      '}',
      '#psViewDock .ps-dock-range::-webkit-slider-runnable-track { height: 4px; border-radius: 3px;',
      '  background: linear-gradient(90deg,#315f9d,#7aa2f7,#b58b3d); }',
      '#psViewDock .ps-dock-range::-webkit-slider-thumb { -webkit-appearance: none; width: 13px; height: 13px;',
      '  margin-top: -4.5px; border-radius: 50%; background: #e6ebf7; border: 2px solid #4776b7;',
      '  box-shadow: 0 2px 6px rgba(0,0,0,0.5); }',
      '#psViewDock .ps-dock-range::-moz-range-track { height: 4px; border-radius: 3px;',
      '  background: linear-gradient(90deg,#315f9d,#7aa2f7,#b58b3d); }',
      '#psViewDock .ps-dock-range::-moz-range-thumb { width: 11px; height: 11px; border-radius: 50%;',
      '  background: #e6ebf7; border: 2px solid #4776b7; }',
      '#psViewDock .ps-dock-range[disabled] { opacity: 0.4; }',
      '#psViewDock .ps-dock-sel {',
      '  min-height: 24px; padding: 2px 5px; border-radius: 6px; border: 1px solid #34405d;',
      '  background: #10131a; color: #dce5ff; font: 11px Tahoma, Verdana, sans-serif; cursor: pointer;',
      '}',
      '#psViewDock .ps-dock-chk {',
      '  display: flex; align-items: center; gap: 4px; cursor: pointer; color: #c7cedd;',
      '  font-size: 11px; white-space: nowrap;',
      '}',
      '#psViewDock .ps-dock-chk input { margin: 0; width: 14px; height: 14px; cursor: pointer; }',
      '#psViewDock .ps-dock-sep { flex: 0 0 auto; width: 1px; align-self: stretch; background: #262e3e; margin: 3px 1px; }',

      '.ps-block-menu { max-height: calc(100vh - 160px); overflow-y: auto;',
      '  scrollbar-width: thin; scrollbar-color: #3f5473 #12151d; }',
      '.ps-block-menu::-webkit-scrollbar { width: 9px; }',
      '.ps-block-menu::-webkit-scrollbar-track { background: #12151d; }',
      '.ps-block-menu::-webkit-scrollbar-thumb { background: #3f5473; border-radius: 6px; border: 2px solid #12151d; }',
      '.ps-block-menu::-webkit-scrollbar-thumb:hover { background: #4776b7; }',

      '@media (max-width: 700px) {',
      '  #psViewDock .ps-dock-tag { padding: 0 5px; gap: 3px; }',
      '  #psViewDock .ps-dock-nav { width: 24px; min-height: 30px; }',
      '  #psViewDock .ps-dock-scroll { padding: 4px 6px 7px 6px; gap: 6px; }',
      '  #psViewDock .ps-ctl { padding: 3px 7px; gap: 5px; }',
      '  #psViewDock .ps-dock-range { width: 80px; }',
      '  #psViewDock .ps-dock-btn { min-height: 28px; min-width: 28px; }',
      '  #psViewDock .ps-dock-sel { min-height: 28px; }',
      '  #psViewDock .ps-dock-chk input { width: 15px; height: 15px; }',
      '}'
    ].join('\n');

    var st = document.createElement('style');
    st.id = 'ps-gc-style';
    st.type = 'text/css';
    if (st.styleSheet) st.styleSheet.cssText = css;
    else st.appendChild(document.createTextNode(css));
    document.head.appendChild(st);
  }

  injectStyles();

  /* ============================================================
     Sizer + scale
     ============================================================ */

  var LW = 0, LH = 0, sizer = null, tail = 0;

  function ensureSizer() {
    var w = wsEl(), wrap = wrapEl();
    if (!w || !wrap) return false;
    if (!LW) {
      LW = parseInt(w.style.width, 10) || w.offsetWidth || 4200;
      LH = parseInt(w.style.height, 10) || w.offsetHeight || 2800;
      if (LW < 400) LW = 4200;
      if (LH < 400) LH = 2800;
    }
    if (!sizer) {
      sizer = U.$('psSizer') || U.$('workspaceSizer');
      if (!sizer) { sizer = document.createElement('div'); sizer.id = 'psSizer'; }
    }
    if (w.parentNode !== sizer) {
      if (!sizer.parentNode) wrap.insertBefore(sizer, w);
      sizer.appendChild(w);
    }
    if (sizer.parentNode !== wrap) wrap.appendChild(sizer);
    sizer.style.position = 'relative';
    return true;
  }

  ed.getScale = function () { return view.scale; };
  ed.getLogicalSize = function () { return { w: LW || 4200, h: LH || 2800 }; };
  ed.setDockTail = function (px) { tail = Math.max(0, px || 0); applyView(); };

  function applyView() {
    if (!ensureSizer()) return;
    var w = wsEl(), wrap = wrapEl(), s = view.scale;
    w.style.position = 'absolute';
    w.style.left = '0px';
    w.style.top = '0px';
    w.style.width = LW + 'px';
    w.style.height = LH + 'px';
    w.style.transformOrigin = '0 0';
    w.style.webkitTransform = 'scale(' + s + ')';
    w.style.transform = 'scale(' + s + ')';
    sizer.style.width = Math.round(LW * s) + 'px';
    sizer.style.height = Math.round(LH * s + tail) + 'px';
    if (wrap) wrap.style.scrollPaddingBottom = tail + 'px';

    if (view.grid) {
      var g = view.gridSize;
      w.style.backgroundImage =
        'linear-gradient(to right, rgba(122,162,247,0.10) 1px, transparent 1px),' +
        'linear-gradient(to bottom, rgba(122,162,247,0.10) 1px, transparent 1px)';
      w.style.backgroundSize = g + 'px ' + g + 'px,' + g + 'px ' + g + 'px';
      w.style.backgroundPosition = '0 0,0 0';
    } else {
      w.style.backgroundImage = 'none';
    }
    if (view.compact) U.addClass(w, 'ps-compact'); else U.removeClass(w, 'ps-compact');
    if (view.guides) U.removeClass(w, 'ps-no-guides'); else U.addClass(w, 'ps-no-guides');
  }

  function centerAnchor() {
    var wrap = wrapEl();
    if (!wrap) return null;
    var cx = wrap.clientWidth / 2, cy = wrap.clientHeight / 2;
    return {
      lx: (wrap.scrollLeft + cx) / view.scale,
      ly: (wrap.scrollTop + cy) / view.scale,
      cx: cx, cy: cy
    };
  }
  function restoreAnchor(a) {
    var wrap = wrapEl();
    if (!wrap) return;
    wrap.scrollLeft = Math.max(0, a.lx * view.scale - a.cx);
    wrap.scrollTop = Math.max(0, a.ly * view.scale - a.cy);
  }

  ed.zoomBy = function (mult, anchor) {
    ed.setView({ scale: view.scale * mult }, { anchor: anchor });
    ed.blip('tick');
  };

  function actorBounds(actorId) {
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, n = 0;
    for (var id in M.blocks) {
      if (!Object.prototype.hasOwnProperty.call(M.blocks, id)) continue;
      var b = M.blocks[id];
      if (!b || b.actorId != actorId) continue;
      var w = (b.el && b.el.offsetWidth) || 240;
      var h = ed.getBlockHeight(b);
      if (b.x < minX) minX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.x + w > maxX) maxX = b.x + w;
      if (b.y + h > maxY) maxY = b.y + h;
      n++;
    }
    if (!n) return null;
    return { minX: minX, minY: minY, w: maxX - minX, h: maxY - minY, count: n };
  }
  ed.actorBounds = actorBounds;

  function focusBlocks(actorId, instant) {
    var wrap = wrapEl();
    if (!wrap || !actorId) return;
    var b = actorBounds(actorId);
    var s = view.scale;
    var pad = mobile() ? 22 : 46;
    var vw = wrap.clientWidth, vh = wrap.clientHeight;
    var left = 0, top = 0;
    if (b) {
      var sw = b.w * s, sh = b.h * s;
      left = (sw + pad * 2 <= vw) ? b.minX * s - (vw - sw) / 2 : b.minX * s - pad;
      top = (sh + pad * 2 <= vh) ? b.minY * s - (vh - sh) / 2 : b.minY * s - pad;
    }
    left = clampN(left, 0, Math.max(0, wrap.scrollWidth - vw));
    top = clampN(top, 0, Math.max(0, wrap.scrollHeight - vh));
    if (instant) { wrap.scrollLeft = Math.round(left); wrap.scrollTop = Math.round(top); return; }
    var l0 = wrap.scrollLeft, t0 = wrap.scrollTop;
    var dl = Math.round(left) - l0, dt = Math.round(top) - t0;
    if (Math.abs(dl) < 2 && Math.abs(dt) < 2) return;
    var start = now(), dur = 260;
    function step() {
      var t = (now() - start) / dur; if (t > 1) t = 1;
      var e = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
      wrap.scrollLeft = Math.round(l0 + dl * e);
      wrap.scrollTop = Math.round(t0 + dt * e);
      if (t < 1) raf(step);
    }
    raf(step);
  }
  gc.focusBlocks = focusBlocks;

  ed.fitBlocks = function () {
    var wrap = wrapEl();
    var b = M.selectedActorId ? actorBounds(M.selectedActorId) : null;
    if (!wrap || !b) { ed.setView({ scale: mobile() ? 0.8 : 1 }); return; }
    var pad = 70;
    var s = Math.min(
      (wrap.clientWidth - pad) / Math.max(140, b.w),
      (wrap.clientHeight - pad) / Math.max(140, b.h)
    );
    ed.setView({ scale: clampN(s, 0.35, 2.5) });
    focusBlocks(M.selectedActorId, true);
    ed.blip('tick');
  };

  /* ============================================================
     Hints
     ============================================================ */

  function hintEl(id, text) {
    var el = U.$(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id; el.innerHTML = text;
      document.body.appendChild(el);
    }
    return el;
  }
  function showGrab(x, y) {
    var el = hintEl('psGrabHint', 'Стек взят — веди пальцем');
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
    U.addClass(el, 'open');
  }
  function hideGrab() { var el = U.$('psGrabHint'); if (el) U.removeClass(el, 'open'); }

  var scrollHintT = null;
  function showScroll(x, y) {
    var el = hintEl('psScrollHint', 'Прокрутка · удержи блок, чтобы взять');
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
    U.addClass(el, 'open');
    if (scrollHintT) clearTimeout(scrollHintT);
    scrollHintT = setTimeout(function () { U.removeClass(el, 'open'); scrollHintT = null; }, 900);
  }

  /* ============================================================
     DRAG CORE
     ============================================================ */

  var drag = null, loopId = null, hlEl = null;

  function stopLoop() { if (loopId != null) { caf(loopId); loopId = null; } }
  function clearHl() { if (hlEl) { U.removeClass(hlEl, 'ps-drop-target'); hlEl = null; } }
  function setHl(el) {
    if (hlEl === el) return;
    clearHl();
    if (el) { U.addClass(el, 'ps-drop-target'); hlEl = el; }
  }
  function snapTol() { return clampN(view.snapRadius / view.scale, 16, 120); }

  function stackIds(id) {
    var arr = [], b = M.blocks[id], g = 0;
    while (b && g < 5000) { arr.push(b.id); b = b.next ? M.blocks[b.next] : null; g++; }
    return arr;
  }
  function stackTail(id) {
    var b = M.blocks[id], g = 0;
    if (!b) return null;
    while (b.next && M.blocks[b.next] && g < 5000) { b = M.blocks[b.next]; g++; }
    return b.id;
  }

  function buildCands(d) {
    var out = [], top = M.blocks[d.id];
    if (!top) return out;
    var def = M.BLOCK_DEFS[top.defId];
    if (def && def.hat) return out;
    for (var cid in M.blocks) {
      var c = M.blocks[cid];
      if (!c || !c.el) continue;
      if (c.actorId != top.actorId) continue;
      if (hasId(d.ids, c.id)) continue;
      out.push({ id: c.id, el: c.el, x: c.x, y: c.y + ed.getBlockHeight(c) });
    }
    return out;
  }

  function pick(vx, vy) {
    if (!drag || !drag.cands || !view.snap) return null;
    var best = null, bd = 999999, tol = snapTol(), cs = drag.cands;
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      var dx = vx - c.x; if (dx < 0) dx = -dx;
      if (dx >= tol) continue;
      var dy = vy - c.y; if (dy < 0) dy = -dy;
      if (dy >= tol) continue;
      var d = dx + dy;
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  function applyFrame() {
    var d = drag;
    if (!d || !d.detached) return;
    d.dirty = false;
    var wrap = d.wrap;
    var sdx = wrap ? wrap.scrollLeft - d.sl0 : 0;
    var sdy = wrap ? wrap.scrollTop - d.st0 : 0;
    var s = d.scale || 1;
    var dx = ((d.px - d.startX) + sdx) / s;
    var dy = ((d.py - d.startY) + sdy) / s;
    d.dx = dx; d.dy = dy;
    var tx = Math.round(dx), ty = Math.round(dy);
    if (tx !== d.ltx || ty !== d.lty) {
      d.ltx = tx; d.lty = ty;
      var tr = 'translate3d(' + tx + 'px,' + ty + 'px,0)';
      for (var i = 0; i < d.els.length; i++) d.els[i].style.transform = tr;
    }
    var t = pick(d.origX + dx, d.origY + dy);
    d.target = t;
    setHl(t ? t.el : null);
  }

  function autoScroll() {
    var d = drag;
    if (!d || !d.detached || !d.wrap || !view.autoscroll || !d.rect) return;
    var wrap = d.wrap, r = d.rect, edge = 54, step = view.aspeed, ch = false;
    if (d.py < r.top + edge) {
      if (wrap.scrollTop > 0) { wrap.scrollTop = Math.max(0, wrap.scrollTop - step); ch = true; }
    } else if (d.py > r.bottom - edge) {
      var mt = wrap.scrollHeight - wrap.clientHeight;
      if (wrap.scrollTop < mt) { wrap.scrollTop = Math.min(mt, wrap.scrollTop + step); ch = true; }
    }
    if (d.px < r.left + edge) {
      if (wrap.scrollLeft > 0) { wrap.scrollLeft = Math.max(0, wrap.scrollLeft - step); ch = true; }
    } else if (d.px > r.right - edge) {
      var ml = wrap.scrollWidth - wrap.clientWidth;
      if (wrap.scrollLeft < ml) { wrap.scrollLeft = Math.min(ml, wrap.scrollLeft + step); ch = true; }
    }
    if (ch) d.dirty = true;
  }

  function loop() {
    loopId = null;
    if (!drag || !drag.detached) return;
    autoScroll();
    if (drag.dirty) applyFrame();
    loopId = raf(loop);
  }

  function detachStack(id) {
    var b = M.blocks[id];
    if (!b) return;
    var prev = b.prev ? M.blocks[b.prev] : null;
    if (prev && prev.next == b.id) prev.next = null;
    b.prev = null;
    if (prev) ed.layoutStack(prev.id);
    ed.layoutStack(b.id);
  }

  function beginDetach() {
    var d = drag;
    if (!d || d.detached) return;
    detachStack(d.id);
    d.ids = stackIds(d.id);
    d.els = [];
    var promote = d.ids.length <= 60;
    for (var i = 0; i < d.ids.length; i++) {
      var b = M.blocks[d.ids[i]];
      if (!b || !b.el) continue;
      d.els.push(b.el);
      U.addClass(b.el, 'ps-dragging');
      U.removeClass(b.el, 'ps-armed');
      if (promote) b.el.style.willChange = 'transform';
    }
    if (d.els.length) U.addClass(d.els[0], 'ps-drag-top');
    d.cands = buildCands(d);
    d.detached = true;
    d.dirty = true;
    d.ltx = 999999; d.lty = 999999;
    if (d.wrap) {
      d.rect = d.wrap.getBoundingClientRect();
      U.addClass(d.wrap, 'ps-drag-active');
    }
    U.addClass(wsEl(), 'ps-grabbing');
    U.addClass(document.body, 'ps-no-select');
    stopLoop();
    loopId = raf(loop);
  }

  function clearVisuals(d) {
    if (!d) return;
    for (var i = 0; i < d.els.length; i++) {
      var el = d.els[i];
      el.style.transform = '';
      el.style.willChange = '';
      U.removeClass(el, 'ps-dragging');
      U.removeClass(el, 'ps-drag-top');
      U.removeClass(el, 'ps-armed');
    }
    if (d.wrap) U.removeClass(d.wrap, 'ps-drag-active');
    var w = wsEl(); if (w) U.removeClass(w, 'ps-grabbing');
    U.removeClass(document.body, 'ps-no-select');
    clearHl();
    hideGrab();
  }

  function markArmed(id) {
    var ids = stackIds(id);
    for (var i = 0; i < ids.length; i++) {
      var b = M.blocks[ids[i]];
      if (b && b.el) U.addClass(b.el, 'ps-armed');
    }
  }
  function clearArmed(id) {
    var ids = stackIds(id);
    for (var i = 0; i < ids.length; i++) {
      var b = M.blocks[ids[i]];
      if (b && b.el) { U.removeClass(b.el, 'ps-armed'); U.removeClass(b.el, 'ps-hold-live'); }
    }
  }

  ed.beginDrag = function (id, cx, cy, threshold) {
    ed.cancelDrag();
    var b = M.blocks[id];
    if (!b) return;
    if (b.actorId != M.selectedActorId) return;
    var wrap = wrapEl();
    drag = {
      id: b.id, ids: stackIds(b.id), els: [], cands: null,
      wrap: wrap, rect: wrap ? wrap.getBoundingClientRect() : null,
      sl0: wrap ? wrap.scrollLeft : 0, st0: wrap ? wrap.scrollTop : 0,
      startX: cx, startY: cy, px: cx, py: cy,
      origX: b.x, origY: b.y, dx: 0, dy: 0,
      scale: view.scale, ltx: 999999, lty: 999999,
      threshold: threshold === undefined ? 3 : threshold,
      detached: false, moved: false, dirty: false, target: null
    };
    M.dragState = drag;
  };

  ed.updateDrag = function (cx, cy) {
    if (!drag) return;
    drag.px = cx; drag.py = cy;
    if (!drag.moved) {
      var dx = cx - drag.startX, dy = cy - drag.startY;
      if (dx < 0) dx = -dx;
      if (dy < 0) dy = -dy;
      if (dx <= drag.threshold && dy <= drag.threshold) return;
      drag.moved = true;
      beginDetach();
    }
    drag.dirty = true;
  };

  function connectStack(parentId, topId) {
    var p = M.blocks[parentId], c = M.blocks[topId];
    if (!p || !c || p.id === c.id) return false;
    if (p.actorId != c.actorId) return false;
    var g = 0, walk = c;
    while (walk && g < 5000) {
      if (walk.id === p.id) return false;
      walk = walk.next ? M.blocks[walk.next] : null; g++;
    }
    var oldNext = p.next;
    var tailB = M.blocks[stackTail(topId)];
    if (tailB) {
      tailB.next = oldNext || null;
      if (oldNext && M.blocks[oldNext]) M.blocks[oldNext].prev = tailB.id;
    }
    p.next = topId;
    c.prev = parentId;
    ed.layoutStack(parentId);
    return true;
  }

  ed.finishDrag = function () {
    if (!drag) return;
    var d = drag;
    drag = null; M.dragState = null;
    stopLoop();
    clearVisuals(d);
    clearArmed(d.id);
    if (!d.moved) return;
    var b = M.blocks[d.id];
    if (!b) return;
    b.x = d.origX + d.dx;
    b.y = d.origY + d.dy;
    var t = d.target;
    if (view.snap && t && M.blocks[t.id] && !hasId(d.ids, t.id) && connectStack(t.id, b.id)) {
      ed.updateStatus('стек присоединён');
      ed.blip('snap');
    } else {
      var g = view.grid ? view.gridSize : 10;
      b.x = Math.round(b.x / g) * g;
      b.y = Math.round(b.y / g) * g;
      ed.layoutStack(b.id);
      ed.blip('drop');
    }
    M.invalidateSnapshot();
  };

  ed.cancelDrag = function () {
    if (!drag) { M.dragState = null; hideGrab(); return; }
    var d = drag;
    drag = null; M.dragState = null;
    stopLoop();
    clearVisuals(d);
    clearArmed(d.id);
  };

  ed.isDragging = function () { return !!(drag && drag.moved); };
  ed.markArmed = markArmed;
  ed.detachStack = detachStack;
  ed.detachBlock = function (b) { detachStack(typeof b === 'string' ? b : (b && b.id)); };
  ed.getStackIds = stackIds;
  ed.getStackTail = stackTail;
  ed.connect = function (p, c) {
    return connectStack(typeof p === 'string' ? p : (p && p.id), typeof c === 'string' ? c : (c && c.id));
  };
  ed.startDrag = function (b, e) {
    e = e || window.event;
    ed.beginDrag(typeof b === 'string' ? b : (b && b.id), e.clientX, e.clientY, 3);
  };
  ed.onDragMove = function (e) { e = e || window.event; ed.updateDrag(e.clientX, e.clientY); };
  ed.onDragUp = function () { ed.finishDrag(); };
  ed.snapStack = function (id) {
    var b = M.blocks[id];
    if (!b) return;
    var def = M.BLOCK_DEFS[b.defId];
    if (def && def.hat) { ed.layoutStack(b.id); return; }
    var ids = stackIds(b.id), best = null, bd = 999999, tol = snapTol();
    for (var cid in M.blocks) {
      var c = M.blocks[cid];
      if (!c || c.actorId != b.actorId || hasId(ids, c.id)) continue;
      var dx = Math.abs(b.x - c.x); if (dx >= tol) continue;
      var dy = Math.abs(b.y - (c.y + ed.getBlockHeight(c))); if (dy >= tol) continue;
      var d = dx + dy;
      if (d < bd) { bd = d; best = c; }
    }
    if (best && view.snap && connectStack(best.id, b.id)) return;
    var g = view.grid ? view.gridSize : 10;
    b.x = Math.round(b.x / g) * g;
    b.y = Math.round(b.y / g) * g;
    ed.layoutStack(b.id);
  };

  /* ============================================================
     Menu / drawers
     ============================================================ */

  function openMenu(id, x, y) {
    if (M.running) return;
    ed.blip('menu');
    if (PS.qol && PS.qol.openMenu) PS.qol.openMenu(id, x, y);
  }
  ed.openBlockMenu = openMenu;
  function closeMenu() { if (PS.qol && PS.qol.closeMenu) PS.qol.closeMenu(); }

  function closeDrawers() {
    if (PS.mobileNav && PS.mobileNav.closeAll) { PS.mobileNav.closeAll(); return; }
    if (!mobile()) return;
    var p = U.$('palette'), i = U.$('inspector');
    if (p) U.removeClass(p, 'open');
    if (i) U.removeClass(i, 'open');
  }

  ed.markTouch = function () {
    var t = now();
    M.__psTouchAt = t;
    window.__psLastTouch = t;
  };
  ed.suppressMouse = function () {
    var t = M.__psTouchAt || window.__psLastTouch || 0;
    return t && (now() - t) < 900;
  };

  /* ============================================================
     DELEGATION на document capture
     ============================================================ */

  var touchG = null, mouseG = null, pinch = null;
  var SCROLL_SLOP = 9;

  function endTouch() {
    if (!touchG) return;
    var g = touchG;
    touchG = null;
    if (g.timer) { clearTimeout(g.timer); g.timer = null; }
    off(document, 'touchmove', g.move, true);
    off(document, 'touchend', g.end, true);
    off(document, 'touchcancel', g.cancel, true);
    if (g.el) U.removeClass(g.el, 'ps-hold-live');
    hideGrab();
  }

  function endMouse() {
    if (!mouseG) return;
    var g = mouseG;
    mouseG = null;
    off(document, 'mousemove', g.move, true);
    off(document, 'mouseup', g.end, true);
  }

  function arm(g) {
    if (touchG !== g || g.armed || g.scrolling) return;
    g.armed = true;
    if (g.timer) { clearTimeout(g.timer); g.timer = null; }
    if (g.el) U.addClass(g.el, 'ps-hold-live');
    ed.beginDrag(g.id, g.lx, g.ly, 0);
    markArmed(g.id);
    showGrab(g.lx, g.ly);
    ed.blip('grab');
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
  }

  function inWorkspace(el) { var w = wsEl(); return w ? inside(el, w) : false; }
  function inWrap(el) { var w = wrapEl(); return w ? inside(el, w) : false; }
  function inDock(el) { var d = U.$('psViewDock'); return d ? inside(el, d) : false; }

  function bindDelegates() {
    var w = wsEl(), wrap = wrapEl();
    if (!w || !wrap || document.psGcBoundV4) return;
    document.psGcBoundV4 = true;

    ed.bindBlockMouse = function () {};
    ed.bindBlockPointer = function () {};

    on(document, 'pointerdown', function (e) {
      var t = e.target;
      if (inDock(t)) return;
      if (!inWorkspace(t)) return;
      if (isField(t)) return;
      if (closestClass(t, 'block', w)) sp(e);
    }, true);

    /* МЫШЬ / ПЕРО */
    on(document, 'mousedown', function (e) {
      e = e || window.event;
      var t = e.target || e.srcElement;
      if (inDock(t)) return;
      if (!inWrap(t)) return;
      if (isField(t)) return;

      var bel = closestClass(t, 'block', w);
      if (!bel) { sp(e); closeDrawers(); closeMenu(); return; }

      sp(e);
      if (M.running) return;
      if (mouseG || touchG) return;
      if (ed.suppressMouse()) return;
      if (e.button !== undefined && e.button !== 0) return;

      var id = idFromEl(bel);
      if (!M.blocks[id]) return;

      pd(e);
      closeMenu();
      ed.selectBlock(id);
      ed.beginDrag(id, e.clientX, e.clientY, 3);

      var g = { id: id, x: e.clientX, y: e.clientY, moved: false, move: null, end: null };
      g.move = function (ev) {
        if (mouseG !== g) return;
        ev = ev || window.event;
        if (!g.moved && (Math.abs(ev.clientX - g.x) > 3 || Math.abs(ev.clientY - g.y) > 3)) g.moved = true;
        if (g.moved) { pd(ev); ed.updateDrag(ev.clientX, ev.clientY); }
      };
      g.end = function (ev) {
        if (mouseG !== g) return;
        ev = ev || window.event;
        var moved = g.moved, cx = ev.clientX, cy = ev.clientY;
        if (moved) ed.finishDrag(); else ed.cancelDrag();
        endMouse();
        if (!moved) openMenu(g.id, cx, cy);
      };
      mouseG = g;
      on(document, 'mousemove', g.move, true);
      on(document, 'mouseup', g.end, true);
    }, true);

    /* ПАЛЕЦ */
    on(document, 'touchstart', function (e) {
      e = e || window.event;
      var t = e.target || e.srcElement;
      if (inDock(t)) return;
      if (!inWrap(t)) return;
      if (isField(t)) return;
      ed.markTouch();

      if (view.pinch && e.touches && e.touches.length === 2) {
        pd(e); sp(e);
        ed.cancelDrag(); endTouch(); endMouse(); closeMenu();
        var a = e.touches[0], b = e.touches[1];
        var dx = a.clientX - b.clientX, dy = a.clientY - b.clientY;
        var r = wrap.getBoundingClientRect();
        var cx = (a.clientX + b.clientX) / 2 - r.left;
        var cy = (a.clientY + b.clientY) / 2 - r.top;
        pinch = {
          d0: Math.sqrt(dx * dx + dy * dy) || 1,
          s0: view.scale,
          lx: (wrap.scrollLeft + cx) / view.scale,
          ly: (wrap.scrollTop + cy) / view.scale,
          cx: cx, cy: cy
        };
        return;
      }

      var bel = closestClass(t, 'block', w);
      if (!bel) { sp(e); closeDrawers(); closeMenu(); return; }

      sp(e);
      if (M.running) return;
      if (touchG || mouseG || pinch) return;
      if (!e.touches || e.touches.length !== 1) return;

      var id = idFromEl(bel);
      if (!M.blocks[id]) return;

      var tt = e.touches[0];
      var instant = (view.grabMode === 'instant' || !view.panFinger);

      closeMenu();
      ed.selectBlock(id);
      if (instant) pd(e);

      var g = {
        id: id, el: bel,
        x: tt.clientX, y: tt.clientY, lx: tt.clientX, ly: tt.clientY,
        armed: false, moved: false, scrolling: false, instant: instant, hinted: false,
        timer: null, move: null, end: null, cancel: null
      };

      g.move = function (ev) {
        if (touchG !== g) return;
        ev = ev || window.event;
        if (ev.touches && ev.touches.length > 1) {
          g.scrolling = true;
          ed.cancelDrag(); clearArmed(g.id); endTouch();
          return;
        }
        var p = ev.touches && ev.touches[0];
        if (!p) return;
        g.lx = p.clientX; g.ly = p.clientY;
        var dx = p.clientX - g.x, dy = p.clientY - g.y;
        var adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;

        if (!g.armed) {
          if (g.instant) {
            if (adx > 5 || ady > 5) arm(g);
            else return;
          } else {
            if (adx > SCROLL_SLOP || ady > SCROLL_SLOP) {
              g.scrolling = true;
              if (!g.hinted) { g.hinted = true; showScroll(g.x, g.y); }
              clearArmed(g.id);
              endTouch();
            }
            return;
          }
        }
        if (g.armed) {
          pd(ev); sp(ev);
          g.moved = true;
          hideGrab();
          ed.updateDrag(p.clientX, p.clientY);
        }
      };

      g.end = function (ev) {
        if (touchG !== g) return;
        ev = ev || window.event;
        ed.markTouch();
        if (g.timer) { clearTimeout(g.timer); g.timer = null; }
        var moved = g.moved, armed = g.armed, scrolling = g.scrolling;
        var cx = g.lx, cy = g.ly;
        if (ev && ev.changedTouches && ev.changedTouches[0]) {
          cx = ev.changedTouches[0].clientX;
          cy = ev.changedTouches[0].clientY;
        }
        if (moved) ed.finishDrag();
        else { ed.cancelDrag(); clearArmed(g.id); }
        endTouch();
        if (!moved && !armed && !scrolling) openMenu(g.id, cx, cy);
      };

      g.cancel = function () {
        if (touchG !== g) return;
        ed.cancelDrag(); clearArmed(g.id); endTouch();
      };

      touchG = g;
      on(document, 'touchmove', g.move, true);
      on(document, 'touchend', g.end, true);
      on(document, 'touchcancel', g.cancel, true);

      if (instant) { if (bel) U.addClass(bel, 'ps-hold-live'); }
      else g.timer = setTimeout(function () { arm(g); }, Math.max(90, view.holdMs));
    }, true);

    on(document, 'touchmove', function (e) {
      if (!pinch) return;
      e = e || window.event;
      if (!e.touches || e.touches.length !== 2) return;
      pd(e); sp(e);
      var a = e.touches[0], b = e.touches[1];
      var dx = a.clientX - b.clientX, dy = a.clientY - b.clientY;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      var s = clampN(pinch.s0 * (d / pinch.d0), 0.35, 2.5);
      if (Math.abs(s - view.scale) < 0.004) return;
      ed.setView({ scale: s }, { silent: true });
      wrap.scrollLeft = Math.max(0, pinch.lx * view.scale - pinch.cx);
      wrap.scrollTop = Math.max(0, pinch.ly * view.scale - pinch.cy);
    }, true);

    function pinchEnd(e) {
      if (!pinch) return;
      e = e || window.event;
      if (e && e.touches && e.touches.length >= 2) return;
      pinch = null;
      save(); notify(); ed.blip('tick');
    }
    on(document, 'touchend', pinchEnd, true);
    on(document, 'touchcancel', pinchEnd, true);

    on(document, 'contextmenu', function (e) {
      e = e || window.event;
      var t = e.target || e.srcElement;
      if (inDock(t)) return;
      if (!inWorkspace(t)) return;
      if (isField(t)) return;
      var bel = closestClass(t, 'block', w);
      if (!bel) return;
      pd(e); sp(e);
      if (M.running) return;
      var id = idFromEl(bel);
      ed.selectBlock(id);
      openMenu(id, e.clientX, e.clientY);
    }, true);

    on(wrap, 'wheel', function (e) {
      if (!e.ctrlKey && !e.metaKey) return;
      pd(e);
      var r = wrap.getBoundingClientRect();
      var cx = e.clientX - r.left, cy = e.clientY - r.top;
      ed.zoomBy(e.deltaY < 0 ? 1.1 : 0.9, {
        lx: (wrap.scrollLeft + cx) / view.scale,
        ly: (wrap.scrollTop + cy) / view.scale,
        cx: cx, cy: cy
      });
    }, false);
  }

  on(window, 'blur', function () {
    ed.cancelDrag(); endTouch(); endMouse(); pinch = null;
  });

  /* ============================================================
     Tidy
     ============================================================ */

  var tidyUndo = null;
  ed.canUndoTidy = function () { return !!tidyUndo; };

  ed.tidyStacks = function (actorId) {
    actorId = actorId || M.selectedActorId;
    if (!actorId || M.running) return false;
    var roots = [], id;
    for (id in M.blocks) {
      var b = M.blocks[id];
      if (b && b.actorId == actorId && !b.prev) roots.push(b);
    }
    if (!roots.length) return false;

    tidyUndo = [];
    for (var i = 0; i < roots.length; i++) tidyUndo.push({ id: roots[i].id, x: roots[i].x, y: roots[i].y });
    roots.sort(function (a, b) { return (a.y - b.y) || (a.x - b.x); });

    var wrap = wrapEl();
    var viewW = wrap ? wrap.clientWidth / view.scale : 1200;
    var colW = 340;
    var cols = Math.max(1, Math.floor((viewW - 80) / colW));
    var colH = [];
    for (var c = 0; c < cols; c++) colH.push(60);

    for (var r = 0; r < roots.length; r++) {
      var target = 0;
      for (var k = 1; k < cols; k++) if (colH[k] < colH[target]) target = k;
      var node = roots[r];
      node.x = 60 + target * colW;
      node.y = colH[target];
      ed.layoutStack(node.id);
      var ids = stackIds(node.id), total = 0;
      for (var s = 0; s < ids.length; s++) total += ed.getBlockHeight(M.blocks[ids[s]]);
      colH[target] += total + 48;
    }
    M.invalidateSnapshot();
    ed.blip('tidy');
    ed.updateStatus('стеки выровнены · ' + roots.length);
    focusBlocks(actorId);
    notify();
    return true;
  };

  ed.undoTidy = function () {
    if (!tidyUndo || M.running) return false;
    for (var i = 0; i < tidyUndo.length; i++) {
      var u = tidyUndo[i], b = M.blocks[u.id];
      if (!b) continue;
      b.x = u.x; b.y = u.y;
      ed.layoutStack(b.id);
    }
    tidyUndo = null;
    M.invalidateSnapshot();
    ed.updateStatus('выравнивание отменено');
    notify();
    return true;
  };

  /* ============================================================
     Совместимость
     ============================================================ */

  function patchCompat() {
    if (typeof ed.addBlockFromPalette === 'function' && !ed.addBlockFromPalette.psGc) {
      ed.addBlockFromPalette = function (defId) {
        if (M.running || !M.selectedActorId) return;
        var wrap = wrapEl();
        if (!wrap) return;
        var def = M.BLOCK_DEFS[defId];
        if (!def) return;
        var s = view.scale;
        var x = wrap.scrollLeft / s + 60 + ((M.nextBlockId % 6) * 16);
        var y = wrap.scrollTop / s + 60 + ((M.nextBlockId % 5) * 14);
        var b = ed.createBlock(defId, x, y, M.selectedActorId);
        if (!b) return;
        ed.selectBlock(b.id);
        ed.layoutStack(b.id);
        M.invalidateSnapshot();
        ed.updateStatus('блок добавлен');
        ed.blip('drop');
      };
      ed.addBlockFromPalette.psGc = true;
    }

    if (PS.actorFocus && typeof PS.actorFocus.focusActorBlocks === 'function' && !PS.actorFocus.focusActorBlocks.psGc) {
      PS.actorFocus.focusActorBlocks = function (actorId, opts) {
        if (ed.isDragging()) return false;
        focusBlocks(actorId || M.selectedActorId, opts && opts.instant);
        return true;
      };
      PS.actorFocus.focusActorBlocks.psGc = true;
    }
  }

  /* ============================================================
     ЛЕНТА «ВИД» — своя прокрутка с инерцией
     ============================================================ */

  var dock = null, scroller = null, fadeL = null, fadeR = null;
  var navL = null, navR = null;
  var refs = {}, syncing = false, soundBtn = null, layoutStyle = null;
  var pan = null, inertiaId = null;

  function pct(v) { return Math.round(v * 100) + '%'; }
  function toast(m) {
    if (PS.qol && PS.qol.toast) PS.qol.toast(m);
    else ed.updateStatus(m);
  }

  function grp(label, valId, extraCls) {
    var box = document.createElement('div');
    box.className = 'ps-ctl' + (extraCls ? ' ' + extraCls : '');
    var l = document.createElement('span');
    l.className = 'ps-ctl-l';
    l.innerHTML = U.escapeHtml(label);
    box.appendChild(l);
    var r = document.createElement('div');
    r.className = 'ps-ctl-r';
    box.appendChild(r);
    if (valId) {
      var v = document.createElement('span');
      v.className = 'ps-ctl-v';
      v.id = valId;
      r.appendChild(v);
    }
    return { box: box, row: r };
  }
  function btn(row, text, cls, fn, title) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ps-dock-btn' + (cls ? ' ' + cls : '');
    b.innerHTML = U.escapeHtml(text);
    if (title) b.title = title;
    U.addEvent(b, 'click', function (e) { e = e || window.event; pd(e); sp(e); fn(); });
    row.appendChild(b);
    return b;
  }
  function rng(row, min, max, step, get, set) {
    var i = document.createElement('input');
    i.type = 'range'; i.className = 'ps-dock-range';
    i.min = min; i.max = max; i.step = step; i.value = get();
    function h() { set(Number(i.value)); }
    U.addEvent(i, 'input', h);
    U.addEvent(i, 'change', h);
    row.appendChild(i);
    return i;
  }
  function chk(row, label, get, set) {
    var l = document.createElement('label');
    l.className = 'ps-dock-chk';
    var i = document.createElement('input');
    i.type = 'checkbox'; i.checked = !!get();
    var s = document.createElement('span');
    s.innerHTML = U.escapeHtml(label);
    l.appendChild(i); l.appendChild(s);
    U.addEvent(i, 'change', function () { set(!!i.checked); });
    row.appendChild(l);
    return i;
  }
  function sel(row, opts, get, set) {
    var s = document.createElement('select');
    s.className = 'ps-dock-sel';
    for (var i = 0; i < opts.length; i++) {
      var o = document.createElement('option');
      o.value = opts[i][0];
      o.innerHTML = U.escapeHtml(opts[i][1]);
      s.appendChild(o);
    }
    s.value = get();
    U.addEvent(s, 'change', function () { set(s.value); });
    row.appendChild(s);
    return s;
  }
  function sep() { var d = document.createElement('div'); d.className = 'ps-dock-sep'; return d; }

  function killForeignDocks() {
    var all = document.getElementsByTagName('div');
    for (var i = all.length - 1; i >= 0; i--) {
      if (all[i].id === 'psViewDock' && all[i] !== dock && all[i].parentNode) {
        all[i].parentNode.removeChild(all[i]);
      }
    }
  }

  /* ---- прокрутка ленты ---- */

  function maxScroll() {
    if (!scroller) return 0;
    return Math.max(0, scroller.scrollWidth - scroller.clientWidth);
  }

  function syncScrollUI() {
    if (!scroller) return;
    var mx = maxScroll();
    var x = scroller.scrollLeft;
    if (fadeL) { if (x > 4) U.addClass(fadeL, 'on'); else U.removeClass(fadeL, 'on'); }
    if (fadeR) { if (x < mx - 4) U.addClass(fadeR, 'on'); else U.removeClass(fadeR, 'on'); }
    if (navL) navL.disabled = x <= 1;
    if (navR) navR.disabled = x >= mx - 1;
  }

  function stopInertia() {
    if (inertiaId != null) { caf(inertiaId); inertiaId = null; }
  }

  function glideTo(target) {
    stopInertia();
    var mx = maxScroll();
    var to = clampN(target, 0, mx);
    var from = scroller.scrollLeft;
    var d = to - from;
    if (Math.abs(d) < 2) { scroller.scrollLeft = to; syncScrollUI(); return; }
    var start = now(), dur = 220;
    function step() {
      inertiaId = null;
      var t = (now() - start) / dur; if (t > 1) t = 1;
      var e = 1 - Math.pow(1 - t, 3);
      scroller.scrollLeft = Math.round(from + d * e);
      syncScrollUI();
      if (t < 1) inertiaId = raf(step);
    }
    inertiaId = raf(step);
  }

  function startInertia(v) {
    stopInertia();
    if (Math.abs(v) < 0.15) { syncScrollUI(); return; }
    var vel = clampN(v, -4.5, 4.5);
    function step() {
      inertiaId = null;
      var mx = maxScroll();
      var next = scroller.scrollLeft - vel * 16;
      if (next <= 0 || next >= mx) {
        scroller.scrollLeft = clampN(next, 0, mx);
        syncScrollUI();
        return;
      }
      scroller.scrollLeft = next;
      syncScrollUI();
      vel *= 0.93;
      if (Math.abs(vel) < 0.06) return;
      inertiaId = raf(step);
    }
    inertiaId = raf(step);
  }

  function bindScroller() {
    if (!scroller || scroller.psPanBound) return;
    scroller.psPanBound = true;

    U.addEvent(scroller, 'scroll', syncScrollUI);

    /* мышь / перо */
    if (window.PointerEvent) {
      scroller.addEventListener('pointerdown', function (e) {
        if (isControl(e.target)) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        stopInertia();
        pan = {
          pid: e.pointerId, x: e.clientX, sl: scroller.scrollLeft,
          last: e.clientX, lastT: now(), v: 0, moved: false, touch: e.pointerType !== 'mouse'
        };
        try { scroller.setPointerCapture(e.pointerId); } catch (err) {}
      }, true);

      scroller.addEventListener('pointermove', function (e) {
        if (!pan || e.pointerId !== pan.pid) return;
        var dx = e.clientX - pan.x;
        if (!pan.moved && Math.abs(dx) > 3) {
          pan.moved = true;
          U.addClass(scroller, 'ps-panning');
        }
        if (!pan.moved) return;
        pd(e); sp(e);
        scroller.scrollLeft = clampN(pan.sl - dx, 0, maxScroll());
        var t = now();
        var dt = Math.max(1, t - pan.lastT);
        pan.v = (e.clientX - pan.last) / dt;
        pan.last = e.clientX; pan.lastT = t;
        syncScrollUI();
      }, true);

      function up(e) {
        if (!pan || (e && e.pointerId !== pan.pid)) return;
        var p = pan; pan = null;
        U.removeClass(scroller, 'ps-panning');
        try { scroller.releasePointerCapture(p.pid); } catch (err) {}
        if (p.moved) {
          if (e) { pd(e); sp(e); }
          startInertia(p.v);
        }
        syncScrollUI();
      }
      scroller.addEventListener('pointerup', up, true);
      scroller.addEventListener('pointercancel', up, true);
    }

    /* тач-фолбэк для браузеров без PointerEvent */
    on(scroller, 'touchstart', function (e) {
      if (window.PointerEvent) return;
      if (isControl(e.target)) return;
      if (!e.touches || e.touches.length !== 1) return;
      stopInertia();
      var t = e.touches[0];
      pan = { pid: 't', x: t.clientX, sl: scroller.scrollLeft, last: t.clientX, lastT: now(), v: 0, moved: false };
    }, true);

    on(scroller, 'touchmove', function (e) {
      if (window.PointerEvent) return;
      if (!pan) return;
      var t = e.touches && e.touches[0];
      if (!t) return;
      var dx = t.clientX - pan.x;
      if (!pan.moved && Math.abs(dx) > 3) { pan.moved = true; U.addClass(scroller, 'ps-panning'); }
      if (!pan.moved) return;
      pd(e); sp(e);
      scroller.scrollLeft = clampN(pan.sl - dx, 0, maxScroll());
      var tt = now();
      pan.v = (t.clientX - pan.last) / Math.max(1, tt - pan.lastT);
      pan.last = t.clientX; pan.lastT = tt;
      syncScrollUI();
    }, true);

    function touchUp(e) {
      if (window.PointerEvent) return;
      if (!pan) return;
      var p = pan; pan = null;
      U.removeClass(scroller, 'ps-panning');
      if (p.moved) { pd(e); sp(e); startInertia(p.v); }
      syncScrollUI();
    }
    on(scroller, 'touchend', touchUp, true);
    on(scroller, 'touchcancel', touchUp, true);

    /* колесо: вертикальное → горизонтальное */
    on(scroller, 'wheel', function (e) {
      var mx = maxScroll();
      if (mx <= 0) return;
      var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!d) return;
      pd(e); sp(e);
      stopInertia();
      scroller.scrollLeft = clampN(scroller.scrollLeft + d, 0, mx);
      syncScrollUI();
    }, false);
  }

  function buildDock() {
    killForeignDocks();

    dock = document.createElement('div');
    dock.id = 'psViewDock';
    dock.className = 'ps-dock';

    var tag = document.createElement('div');
    tag.className = 'ps-dock-tag';
    tag.innerHTML = '<b>ВИД</b>';
    navL = document.createElement('button');
    navL.type = 'button'; navL.className = 'ps-dock-nav'; navL.innerHTML = '‹';
    navL.title = 'Прокрутить настройки влево';
    U.addEvent(navL, 'click', function (e) { e = e || window.event; pd(e); sp(e); glideTo(scroller.scrollLeft - 190); ed.blip('tick'); });
    navR = document.createElement('button');
    navR.type = 'button'; navR.className = 'ps-dock-nav'; navR.innerHTML = '›';
    navR.title = 'Прокрутить настройки вправо';
    U.addEvent(navR, 'click', function (e) { e = e || window.event; pd(e); sp(e); glideTo(scroller.scrollLeft + 190); ed.blip('tick'); });
    tag.appendChild(navL);
    tag.appendChild(navR);
    dock.appendChild(tag);

    var viewBox = document.createElement('div');
    viewBox.className = 'ps-dock-view';
    dock.appendChild(viewBox);

    scroller = document.createElement('div');
    scroller.className = 'ps-dock-scroll';
    viewBox.appendChild(scroller);

    fadeL = document.createElement('div'); fadeL.className = 'ps-dock-fade l';
    fadeR = document.createElement('div'); fadeR.className = 'ps-dock-fade r';
    viewBox.appendChild(fadeL);
    viewBox.appendChild(fadeR);

    /* 1 — Масштаб */
    var g1 = grp('Масштаб', 'psGcZoomVal', 'ps-zoom');
    btn(g1.row, '−', '', function () { ed.zoomBy(0.9); }, 'Уменьшить');
    refs.zoom = rng(g1.row, 35, 250, 1,
      function () { return Math.round(view.scale * 100); },
      function (v) { ed.setView({ scale: v / 100 }); });
    btn(g1.row, '+', '', function () { ed.zoomBy(1.1); }, 'Увеличить');
    refs.preset = sel(g1.row, [
      ['50', '50%'], ['80', '80%'], ['100', '100%'], ['125', '125%'], ['160', '160%'], ['200', '200%']
    ], function () { return '100'; }, function (v) { ed.setView({ scale: Number(v) / 100 }); });
    btn(g1.row, '⤢', 'gold', function () { ed.fitBlocks(); }, 'Вписать блоки в экран');
    scroller.appendChild(g1.box);
    scroller.appendChild(sep());

    /* 2 — Захват */
    var g2 = grp('Захват', 'psGcHoldVal');
    refs.grab = sel(g2.row, [['hold', 'Удержание'], ['instant', 'Сразу']],
      function () { return view.grabMode; }, function (v) { ed.setView({ grabMode: v }); });
    refs.hold = rng(g2.row, 80, 800, 20,
      function () { return view.holdMs; }, function (v) { ed.setView({ holdMs: v }); });
    scroller.appendChild(g2.box);

    /* 3 — Палец */
    var g3 = grp('Палец');
    refs.pan = chk(g3.row, 'Свайп', function () { return view.panFinger; },
      function (v) { ed.setView({ panFinger: v }); });
    refs.pinch = chk(g3.row, 'Щипок', function () { return view.pinch; },
      function (v) { ed.setView({ pinch: v }); });
    scroller.appendChild(g3.box);

    /* 4 — Автопрокрутка */
    var g4 = grp('Край', 'psGcSpeedVal');
    refs.auto = chk(g4.row, 'Авто', function () { return view.autoscroll; },
      function (v) { ed.setView({ autoscroll: v }); });
    refs.speed = rng(g4.row, 4, 48, 2,
      function () { return view.aspeed; }, function (v) { ed.setView({ aspeed: v }); });
    scroller.appendChild(g4.box);
    scroller.appendChild(sep());

    /* 5 — Магнит */
    var g5 = grp('Магнит', 'psGcSnapVal');
    refs.snap = chk(g5.row, 'Вкл', function () { return view.snap; },
      function (v) { ed.setView({ snap: v }); });
    refs.snapR = rng(g5.row, 12, 90, 2,
      function () { return view.snapRadius; }, function (v) { ed.setView({ snapRadius: v }); });
    scroller.appendChild(g5.box);

    /* 6 — Сетка */
    var g6 = grp('Сетка', 'psGcGridVal');
    refs.grid = chk(g6.row, 'Вкл', function () { return view.grid; },
      function (v) { ed.setView({ grid: v }); });
    refs.gridSize = sel(g6.row, [['20', '20'], ['40', '40'], ['60', '60'], ['80', '80'], ['120', '120']],
      function () { return String(view.gridSize); }, function (v) { ed.setView({ gridSize: Number(v) }); });
    scroller.appendChild(g6.box);

    /* 7 — Оформление */
    var g7 = grp('Вид');
    refs.compact = chk(g7.row, 'Компакт', function () { return view.compact; },
      function (v) { ed.setView({ compact: v }); });
    refs.guides = chk(g7.row, 'Направл.', function () { return view.guides; },
      function (v) { ed.setView({ guides: v }); });
    scroller.appendChild(g7.box);

    /* 8 — Звук */
    var g8 = grp('Звук');
    refs.sound = chk(g8.row, 'Отклик', function () { return view.sound; },
      function (v) { ed.setView({ sound: v }); if (v) ed.blip('tick'); });
    scroller.appendChild(g8.box);
    scroller.appendChild(sep());

    /* 9 — Действия */
    var g9 = grp('Действия');
    btn(g9.row, 'Выровнять', 'gold', function () {
      if (!ed.tidyStacks()) toast('Нет стеков для выравнивания');
      syncDock();
    }, 'Разложить стеки по колонкам');
    refs.undo = btn(g9.row, 'Отменить', '', function () {
      if (!ed.undoTidy()) toast('Нечего отменять');
      syncDock();
    }, 'Вернуть прежние позиции');
    btn(g9.row, 'К блокам', '', function () { focusBlocks(M.selectedActorId); ed.blip('tick'); }, 'Прокрутить к блокам актёра');
    btn(g9.row, 'Случайно', '', randomizeView, 'Случайный вид');
    btn(g9.row, 'Сброс', 'danger', function () { ed.resetView(); toast('Вид сброшен'); }, 'Настройки по умолчанию');
    btn(g9.row, 'Экспорт', '', exportView, 'Скачать настройки вида');
    scroller.appendChild(g9.box);

    document.body.appendChild(dock);
    bindScroller();
    syncScrollUI();
  }

  function randomizeView() {
    var sizes = [20, 40, 60, 80, 120];
    ed.setView({
      scale: clampN(0.6 + Math.random() * 0.9, 0.35, 2.5),
      grid: Math.random() > 0.2,
      gridSize: sizes[Math.floor(Math.random() * sizes.length)],
      compact: Math.random() > 0.5,
      guides: Math.random() > 0.25,
      snapRadius: 20 + Math.floor(Math.random() * 50)
    });
    ed.blip('tidy');
    toast('Случайный вид применён');
  }

  function exportView() {
    var data = {
      format: 'pocket-slop-view', version: 4,
      exportedAt: (new Date()).toISOString(), view: ed.getView()
    };
    var text = JSON.stringify(data, null, 2);
    try {
      if (window.Blob && window.URL && URL.createObjectURL) {
        var url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
        var a = document.createElement('a');
        a.href = url; a.download = 'pocket-slop-view.json'; a.style.display = 'none';
        document.body.appendChild(a);
        if (a.click) a.click();
        setTimeout(function () {
          if (a.parentNode) a.parentNode.removeChild(a);
          URL.revokeObjectURL(url);
        }, 1200);
        toast('Настройки вида сохранены');
        return;
      }
    } catch (e) {}
    try { window.prompt('Настройки вида — скопируй:', text); } catch (e2) { toast('Экспорт недоступен'); }
  }

  function applyLayout() {
    if (!layoutStyle) {
      layoutStyle = document.createElement('style');
      layoutStyle.id = 'ps-gc-layout';
      layoutStyle.type = 'text/css';
      document.head.appendChild(layoutStyle);
    }
    var h = dock ? dock.offsetHeight : 44;
    var wrap = wrapEl();
    var css;

    if (mobile()) {
      css = '#psToast { bottom: calc(120px + ' + h + 'px) !important; }';
      if (wrap) {
        wrap.style.removeProperty('bottom');
        wrap.style.removeProperty('margin-bottom');
      }
      tail = 24;
    } else {
      css = [
        '.ps-block-menu { max-height: calc(100vh - ' + (h + 80) + 'px); overflow-y: auto; }',
        '#psToast { bottom: ' + (h + 18) + 'px !important; }'
      ].join('\n');
      if (wrap) {
        var pos = '';
        try { pos = (window.getComputedStyle(wrap).position || ''); } catch (e) {}
        if (pos === 'absolute' || pos === 'fixed') {
          wrap.style.setProperty('bottom', h + 'px', 'important');
          wrap.style.removeProperty('margin-bottom');
        } else {
          wrap.style.setProperty('margin-bottom', h + 'px', 'important');
          wrap.style.removeProperty('bottom');
        }
      }
      tail = 20;
    }

    if (layoutStyle.styleSheet) layoutStyle.styleSheet.cssText = css;
    else {
      U.clearChildren(layoutStyle);
      layoutStyle.appendChild(document.createTextNode(css));
    }
    applyView();
    syncScrollUI();
  }

  function syncSoundBtn() {
    if (!soundBtn) return;
    var onoff = !!view.sound;
    soundBtn.innerHTML = onoff ? '🔊 Звук' : '🔇 Тихо';
    soundBtn.title = onoff ? 'Выключить весь звук интерфейса' : 'Включить звук интерфейса';
    if (onoff) U.removeClass(soundBtn, 'off'); else U.addClass(soundBtn, 'off');
  }

  function ensureSoundBtn() {
    if (soundBtn && U.$('psSoundToggle')) return;
    var topbar = U.$('topbar');
    soundBtn = document.createElement('button');
    soundBtn.id = 'psSoundToggle';
    soundBtn.type = 'button';
    soundBtn.className = 'ps-sound-btn';
    var status = U.$('status');
    if (topbar && status && status.parentNode === topbar) topbar.insertBefore(soundBtn, status);
    else if (topbar) topbar.appendChild(soundBtn);
    else document.body.appendChild(soundBtn);

    U.addEvent(soundBtn, 'click', function (e) {
      e = e || window.event; pd(e);
      var next = !view.sound;
      ed.setView({ sound: next });
      if (next) ed.blip('tick');
      toast(next ? 'Звук включён' : 'Звук выключен');
    });
    syncSoundBtn();
  }

  function syncDock() {
    if (!dock) return;
    syncing = true;

    refs.zoom.value = Math.round(view.scale * 100);
    var z = U.$('psGcZoomVal'); if (z) z.innerHTML = pct(view.scale);

    var instant = (view.grabMode === 'instant' || !view.panFinger);
    refs.grab.value = view.grabMode;
    refs.hold.value = view.holdMs;
    refs.hold.disabled = instant;
    var hv = U.$('psGcHoldVal');
    if (hv) hv.innerHTML = instant ? 'сразу' : (view.holdMs + 'мс');

    refs.pan.checked = !!view.panFinger;
    refs.pinch.checked = !!view.pinch;

    refs.auto.checked = !!view.autoscroll;
    refs.speed.value = view.aspeed;
    refs.speed.disabled = !view.autoscroll;
    var sv = U.$('psGcSpeedVal'); if (sv) sv.innerHTML = view.autoscroll ? (view.aspeed + 'px') : 'выкл';

    refs.snap.checked = !!view.snap;
    refs.snapR.value = view.snapRadius;
    refs.snapR.disabled = !view.snap;
    var sn = U.$('psGcSnapVal'); if (sn) sn.innerHTML = view.snap ? (view.snapRadius + 'px') : 'выкл';

    refs.grid.checked = !!view.grid;
    refs.gridSize.value = String(view.gridSize);
    refs.gridSize.disabled = !view.grid;
    var gv = U.$('psGcGridVal'); if (gv) gv.innerHTML = view.grid ? (view.gridSize + 'px') : 'выкл';

    refs.compact.checked = !!view.compact;
    refs.guides.checked = !!view.guides;
    refs.sound.checked = !!view.sound;
    refs.undo.disabled = !ed.canUndoTidy();

    syncSoundBtn();
    syncing = false;
    applyLayout();
  }

  ed.onViewChange(function () { if (!syncing) syncDock(); });

  var resizeT = null;
  U.addEvent(window, 'resize', function () {
    if (resizeT) clearTimeout(resizeT);
    resizeT = setTimeout(function () {
      resizeT = null;
      ed.cancelDrag(); endTouch(); endMouse();
      if (ed.invalidateMetrics) ed.invalidateMetrics();
      applyLayout();
      if (M.selectedActorId) ed.layoutActorStacks(M.selectedActorId);
      syncScrollUI();
    }, 170);
  });

  /* ============================================================
     Boot
     ============================================================ */

  function boot() {
    killForeignDocks();
    bindDelegates();
    patchCompat();
    applyView();
    syncDock();
    syncScrollUI();
  }

  buildDock();
  ensureSoundBtn();
  boot();
  setTimeout(boot, 150);
  setTimeout(function () { boot(); applyLayout(); syncScrollUI(); }, 600);
  setTimeout(function () { boot(); applyLayout(); syncScrollUI(); }, 1500);

  gc.refresh = syncDock;
  gc.dockHeight = function () { return dock ? dock.offsetHeight : 0; };
  gc.scrollDock = function (dx) { glideTo((scroller ? scroller.scrollLeft : 0) + dx); };

})(window.PS = window.PS || {});