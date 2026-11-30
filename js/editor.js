(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var X = PS.expr;
  var ed = PS.editor = {};

  /* ============================================================
     Micro helpers
     ============================================================ */

  function now() { return Date.now ? Date.now() : +new Date(); }

  var raf = window.requestAnimationFrame || window.webkitRequestAnimationFrame ||
    function (fn) { return setTimeout(function () { fn(now()); }, 16); };
  var caf = window.cancelAnimationFrame || window.webkitCancelAnimationFrame || clearTimeout;

  var supportsPassive = false;
  try {
    var probe = Object.defineProperty({}, 'passive', { get: function () { supportsPassive = true; } });
    window.addEventListener('psPassiveProbe', null, probe);
    window.removeEventListener('psPassiveProbe', null, probe);
  } catch (e) {}

  function addTouch(el, type, fn) {
    if (!el || !el.addEventListener) return;
    if (supportsPassive && (type === 'touchstart' || type === 'touchmove')) {
      el.addEventListener(type, fn, { passive: false });
    } else {
      el.addEventListener(type, fn, false);
    }
  }

  function removeTouch(el, type, fn) {
    if (!el || !el.removeEventListener) return;
    el.removeEventListener(type, fn, false);
  }

  function isInteractive(target) {
    var el = target, guard = 0;
    while (el && el.nodeType == 1 && guard < 25) {
      var tag = String(el.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON') return true;
      if (U.hasClass(el, 'block-fx')) return true;
      if (U.hasClass(el, 'ps-block-menu')) return true;
      if (U.hasClass(el, 'ps-dock')) return true;
      el = el.parentNode; guard++;
    }
    return false;
  }

  function idOf(v) {
    if (typeof v === 'string') return v;
    if (v && typeof v === 'object' && v.id) return v.id;
    return '';
  }
  function blockOf(v) { var id = idOf(v); return id ? M.blocks[id] : null; }
  function hasId(arr, id) {
    for (var i = 0; i < arr.length; i++) if (arr[i] == id) return true;
    return false;
  }
  function setVal(el, v) { if (!el) return; v = String(v); if (el.value !== v) el.value = v; }
  function setStyle(el, prop, v) {
    if (!el) return;
    var c = el.__psStyle || (el.__psStyle = {});
    if (c[prop] === v) return;
    c[prop] = v; el.style[prop] = v;
  }
  function clampN(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function isMobileShell() { return document.body && U.hasClass(document.body, 'mobile'); }

  /* ============================================================
     VIEW STATE — масштаб, жесты, сетка, звук
     ============================================================ */

  var VIEW_KEY = 'pocket-slop:view:v1';

  var view = {
    scale: 1,
    grabMode: 'hold',
    holdMs: 260,
    panFinger: true,
    pinch: true,
    autoscroll: true,
    aspeed: 16,
    snap: true,
    snapRadius: 34,
    grid: true,
    gridSize: 40,
    compact: false,
    guides: true,
    sound: true
  };

  var viewListeners = [];
  var firstRun = true;

  function loadView() {
    try {
      var raw = window.localStorage.getItem(VIEW_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        for (var k in view) {
          if (Object.prototype.hasOwnProperty.call(view, k) && o[k] !== undefined) view[k] = o[k];
        }
        firstRun = false;
      }
    } catch (e) {}
    if (firstRun && isMobileShell()) view.scale = 0.75;
    view.scale = clampN(Number(view.scale) || 1, 0.4, 2);
    view.holdMs = clampN(parseInt(view.holdMs, 10) || 260, 0, 700);
    view.aspeed = clampN(parseInt(view.aspeed, 10) || 16, 4, 48);
    view.snapRadius = clampN(parseInt(view.snapRadius, 10) || 34, 14, 80);
    view.gridSize = clampN(parseInt(view.gridSize, 10) || 40, 16, 160);
  }

  function saveView() {
    try { window.localStorage.setItem(VIEW_KEY, JSON.stringify(view)); } catch (e) {}
  }

  loadView();
  M.ui = M.ui || {};
  M.ui.view = view;

  ed.getView = function () {
    var o = {};
    for (var k in view) if (Object.prototype.hasOwnProperty.call(view, k)) o[k] = view[k];
    return o;
  };

  ed.getViewDefaults = function () {
    return {
      scale: isMobileShell() ? 0.75 : 1,
      grabMode: 'hold', holdMs: 260, panFinger: true, pinch: true,
      autoscroll: true, aspeed: 16, snap: true, snapRadius: 34,
      grid: true, gridSize: 40, compact: false, guides: true, sound: true
    };
  };

  ed.onViewChange = function (fn) {
    if (typeof fn === 'function') viewListeners.push(fn);
  };

  function notifyView() {
    for (var i = 0; i < viewListeners.length; i++) {
      try { viewListeners[i](ed.getView()); } catch (e) {}
    }
  }

  ed.setView = function (patch, opts) {
    opts = opts || {};
    var oldScale = view.scale;
    var compactChanged = false;
    var k;

    for (k in patch) {
      if (!Object.prototype.hasOwnProperty.call(view, k)) continue;
      if (k === 'compact' && !!patch[k] !== !!view[k]) compactChanged = true;
      view[k] = patch[k];
    }

    view.scale = clampN(Number(view.scale) || 1, 0.4, 2);
    view.holdMs = clampN(parseInt(view.holdMs, 10) || 0, 0, 700);
    view.aspeed = clampN(parseInt(view.aspeed, 10) || 4, 4, 48);
    view.snapRadius = clampN(parseInt(view.snapRadius, 10) || 14, 14, 80);
    view.gridSize = clampN(parseInt(view.gridSize, 10) || 16, 16, 160);

    var anchor = null;
    if (view.scale !== oldScale) anchor = opts.anchor || viewportAnchor();

    applyView();

    if (anchor && view.scale !== oldScale) restoreAnchor(anchor, oldScale);

    if (compactChanged) {
      ed.invalidateMetrics();
      if (M.selectedActorId) ed.layoutActorStacks(M.selectedActorId);
    }

    if (!opts.silent) saveView();
    notifyView();
  };

  ed.resetView = function () {
    ed.setView(ed.getViewDefaults());
  };

  /* ============================================================
     Workspace sizer + масштаб
     ============================================================ */

  var LW = 0, LH = 0;
  var sizer = null;
  var dockTail = 0;

  function ws() { return U.$('workspace'); }
  function wrapEl() { return U.$('workspaceWrap'); }

  function ensureSizer() {
    var w = ws();
    var wrap = wrapEl();
    if (!w || !wrap) return false;

    if (!LW) {
      LW = w.offsetWidth || 4200;
      LH = w.offsetHeight || 2800;
      if (LW < 400) LW = 4200;
      if (LH < 400) LH = 2800;
    }

    if (!sizer) {
      sizer = U.$('workspaceSizer');
      if (!sizer) {
        sizer = document.createElement('div');
        sizer.id = 'workspaceSizer';
      }
    }

    if (w.parentNode !== sizer) {
      if (!sizer.parentNode) wrap.insertBefore(sizer, w);
      sizer.appendChild(w);
    }
    if (sizer.parentNode !== wrap) wrap.appendChild(sizer);

    sizer.style.position = 'relative';
    w.style.position = 'absolute';
    w.style.left = '0px';
    w.style.top = '0px';
    return true;
  }

  ed.getScale = function () { return view.scale; };
  ed.getLogicalSize = function () { return { w: LW || 4200, h: LH || 2800 }; };
  ed.setDockTail = function (px) {
    dockTail = Math.max(0, px || 0);
    applyView();
  };

  function applyView() {
    if (!ensureSizer()) return;
    var w = ws(), wrap = wrapEl();
    var s = view.scale;

    w.style.width = LW + 'px';
    w.style.height = LH + 'px';
    w.style.transformOrigin = '0 0';
    w.style.webkitTransform = 'scale(' + s + ')';
    w.style.transform = 'scale(' + s + ')';

    sizer.style.width = Math.round(LW * s) + 'px';
    sizer.style.height = Math.round(LH * s + dockTail) + 'px';

    if (wrap) wrap.style.scrollPaddingBottom = dockTail + 'px';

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

    var mode = (view.grabMode === 'instant' || !view.panFinger) ? 'none' : 'pan-x pan-y';
    var blocks = w.getElementsByClassName('block');
    for (var i = 0; i < blocks.length; i++) blocks[i].style.touchAction = mode;
  }

  function viewportAnchor() {
    var wrap = wrapEl();
    if (!wrap) return null;
    var r = wrap.getBoundingClientRect();
    var cx = r.width / 2, cy = r.height / 2;
    return {
      lx: (wrap.scrollLeft + cx) / view.scale,
      ly: (wrap.scrollTop + cy) / view.scale,
      cx: cx, cy: cy
    };
  }

  function restoreAnchor(a, oldScale) {
    var wrap = wrapEl();
    if (!wrap) return;
    wrap.scrollLeft = Math.max(0, a.lx * view.scale - a.cx);
    wrap.scrollTop = Math.max(0, a.ly * view.scale - a.cy);
  }

  ed.zoomBy = function (mult, anchor) {
    ed.setView({ scale: view.scale * mult }, { anchor: anchor });
    ed.blip('tick');
  };

  ed.fitBlocks = function () {
    var wrap = wrapEl();
    if (!wrap || !M.selectedActorId) { ed.setView({ scale: 1 }); return; }
    var b = actorBounds(M.selectedActorId);
    if (!b) { ed.setView({ scale: 1 }); return; }
    var pad = 60;
    var s = Math.min(
      (wrap.clientWidth - pad) / Math.max(120, b.w),
      (wrap.clientHeight - pad - dockTail) / Math.max(120, b.h)
    );
    ed.setView({ scale: clampN(s, 0.4, 2) });
    if (PS.actorFocus && PS.actorFocus.focusActorBlocks) {
      PS.actorFocus.focusActorBlocks(M.selectedActorId, { instant: true });
    }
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

  /* ============================================================
     Sound — тихая тактильная обратная связь
     ============================================================ */

  var actx = null, lastTick = 0;

  function audioCtx() {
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
    var c = audioCtx();
    if (!c) return;
    try {
      if (c.state === 'suspended' && c.resume) c.resume();
      var map = {
        grab: [520, 0.055, 'triangle', 0.05],
        snap: [780, 0.07, 'sine', 0.06],
        drop: [300, 0.05, 'sine', 0.04],
        tick: [980, 0.022, 'square', 0.022],
        tidy: [640, 0.09, 'triangle', 0.05]
      };
      var p = map[kind] || map.tick;
      var o = c.createOscillator(), g = c.createGain();
      o.type = p[2];
      o.frequency.value = p[0];
      g.gain.value = p[3];
      o.connect(g); g.connect(c.destination);
      var t0 = c.currentTime;
      g.gain.setValueAtTime(p[3], t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + p[1]);
      o.start(t0);
      o.stop(t0 + p[1] + 0.01);
    } catch (e) {}
  };

  /* ============================================================
     Styles
     ============================================================ */

  function injectStyles() {
    if (document.getElementById('ps-editor-style')) return;
    var css = [
      '#workspaceWrap { overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }',
      '#workspaceWrap::-webkit-scrollbar { width: 12px; height: 12px; }',
      '#workspaceWrap::-webkit-scrollbar-track { background: #0b0d12; }',
      '#workspaceWrap::-webkit-scrollbar-thumb {',
      '  background: linear-gradient(180deg,#31415c,#26314a); border-radius: 8px; border: 3px solid #0b0d12; }',
      '#workspaceWrap::-webkit-scrollbar-thumb:hover { background: linear-gradient(180deg,#4776b7,#315f9d); }',
      '#workspaceWrap::-webkit-scrollbar-corner { background: #0b0d12; }',
      '#workspaceWrap { scrollbar-width: thin; scrollbar-color: #31415c #0b0d12; }',
      '#workspaceSizer { position: relative; }',
      '#workspace { transform-origin: 0 0; }',
      '.block {',
      '  contain: layout style;',
      '  -webkit-tap-highlight-color: rgba(0,0,0,0);',
      '  -webkit-touch-callout: none;',
      '}',
      '.block.ps-dragging { z-index: 60 !important; }',
      '.block.ps-drag-top { outline: 2px solid rgba(122,162,247,0.95); outline-offset: 1px; }',
      '.block.ps-armed {',
      '  outline: 2px solid #b58b3d; outline-offset: 2px;',
      '  box-shadow: 0 0 0 4px rgba(181,139,61,0.18), 0 12px 28px rgba(0,0,0,0.5);',
      '}',
      '.block.ps-drop-target { outline: 2px dashed #7aa2f7; outline-offset: 2px; }',
      '.block.ps-drop-target::after {',
      '  content: ""; position: absolute; left: 10px; right: 10px; bottom: -5px;',
      '  height: 3px; border-radius: 3px; background: #7aa2f7;',
      '  box-shadow: 0 0 10px rgba(122,162,247,0.75);',
      '}',
      '#workspace.ps-no-guides .block.ps-drop-target { outline: 0; }',
      '#workspace.ps-no-guides .block.ps-drop-target::after { display: none; }',
      '#workspace.ps-no-guides .block.ps-armed { outline-color: rgba(181,139,61,0.5); box-shadow: none; }',
      '#workspaceWrap.ps-drag-active { cursor: grabbing; }',
      '#workspaceWrap.ps-drag-active .block-input { pointer-events: none; }',
      'body.ps-no-select { -webkit-user-select: none; user-select: none; }',
      '#workspace.ps-compact .block { padding: 6px 9px !important; font-size: 11px !important; }',
      '#workspace.ps-compact .block-content { line-height: 17px !important; }',
      '#workspace.ps-compact .block-input { min-height: 22px !important; font-size: 11px !important; padding: 2px 5px !important; }',
      '#workspace.ps-compact .block-fx { min-height: 22px !important; padding: 2px 5px !important; font-size: 10px !important; }',
      '#workspace.ps-compact select.block-input { min-width: 74px !important; }',
      '#psGrabHint {',
      '  position: fixed; z-index: 3200; display: none; pointer-events: none;',
      '  transform: translate(-50%,-140%);',
      '  padding: 7px 11px; border-radius: 999px;',
      '  background: rgba(181,139,61,0.94); color: #1a1408;',
      '  font: bold 11px Tahoma, Verdana, sans-serif; white-space: nowrap;',
      '  box-shadow: 0 10px 26px rgba(0,0,0,0.5);',
      '}',
      '#psGrabHint.open { display: block; }',
      '.ps-sound-btn {',
      '  min-height: 30px; padding: 6px 10px; margin-left: 8px; flex: 0 0 auto;',
      '  border-radius: 8px; cursor: pointer; white-space: nowrap;',
      '  border: 1px solid rgba(122,162,247,0.42); background: rgba(122,162,247,0.16);',
      '  color: #cfd8ff; font: 12px Tahoma, Verdana, sans-serif;',
      '}',
      '.ps-sound-btn:hover { background: rgba(122,162,247,0.3); color: #fff; }',
      '.ps-sound-btn.off { border-color: #4a5162; background: rgba(74,81,98,0.2); color: #8e96a5; }',
      'body.mobile .ps-sound-btn { min-width: 40px; font-size: 11px; padding: 6px 7px; margin-left: 4px; }'
    ].join('\n');

    var st = document.createElement('style');
    st.id = 'ps-editor-style';
    st.type = 'text/css';
    if (st.styleSheet) st.styleSheet.cssText = css;
    else st.appendChild(document.createTextNode(css));
    document.head.appendChild(st);
  }

  injectStyles();

  function grabHint() {
    var el = U.$('psGrabHint');
    if (!el) {
      el = document.createElement('div');
      el.id = 'psGrabHint';
      el.innerHTML = 'Стек взят — веди пальцем';
      document.body.appendChild(el);
    }
    return el;
  }
  function showHint(x, y) {
    var el = grabHint();
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
    U.addClass(el, 'open');
  }
  function hideHint() {
    var el = U.$('psGrabHint');
    if (el) U.removeClass(el, 'open');
  }

  /* ============================================================
     Metrics cache
     ============================================================ */

  var H = {};

  function readHeight(b) {
    var h = b && b.el ? b.el.offsetHeight : 0;
    if (!h) h = 32;
    h += 2;
    H[b.id] = h;
    return h;
  }

  ed.getBlockHeight = function (b) {
    var id = idOf(b);
    if (!id) return 34;
    if (H[id]) return H[id];
    var blk = M.blocks[id];
    if (!blk) return 34;
    return readHeight(blk);
  };

  ed.invalidateMetrics = function (id) {
    if (id) delete H[idOf(id)];
    else H = {};
  };

  var relayoutQueue = {}, relayoutRaf = null;

  function flushRelayout() {
    relayoutRaf = null;
    var ids = relayoutQueue;
    relayoutQueue = {};
    for (var id in ids) {
      if (!Object.prototype.hasOwnProperty.call(ids, id)) continue;
      var b = M.blocks[id];
      if (!b) continue;
      var root = b, guard = 0;
      while (root.prev && M.blocks[root.prev] && guard < 5000) { root = M.blocks[root.prev]; guard++; }
      ed.layoutStack(root.id);
    }
  }

  ed.scheduleRelayout = function (id) {
    id = idOf(id);
    if (!id) return;
    delete H[id];
    relayoutQueue[id] = true;
    if (relayoutRaf == null) relayoutRaf = raf(flushRelayout);
  };

  /* ============================================================
     Status / stage
     ============================================================ */

  ed.updateStatus = function (text) {
    var el = U.$('status');
    if (el) el.innerHTML = U.escapeHtml(text);
  };

  ed.setStageVisible = function (visible) {
    var sec = U.$('sectionStage');
    if (!sec) return;
    if (visible) U.removeClass(sec, 'hidden'); else U.addClass(sec, 'hidden');
  };

  /* ============================================================
     Actors
     ============================================================ */

  ed.createActorDom = function (a) {
    var stage = U.$('stage');
    var visual = document.createElement('div');
    visual.className = 'stage-actor';
    var img = document.createElement('img'); img.alt = '';
    var fallback = document.createElement('div'); fallback.className = 'fallback';
    visual.appendChild(img); visual.appendChild(fallback);
    var speech = document.createElement('div'); speech.className = 'stage-speech';
    if (stage) { stage.appendChild(visual); stage.appendChild(speech); }
    a.el = visual; a.imgEl = img; a.fallbackEl = fallback; a.speechEl = speech;
    a.__psStyle = null;

    U.addEvent(visual, 'mousedown', function (e) {
      if (!M.running) return;
      if (ed.suppressMouse()) return;
      U.preventDefault(e || window.event);
      a.pressed = true;
      if (PS.runtime && PS.runtime.triggerActorPress) PS.runtime.triggerActorPress(a.id);
    });

    addTouch(visual, 'touchstart', function (e) {
      ed.markTouch();
      if (!M.running) return;
      U.preventDefault(e || window.event);
      a.pressed = true;
      if (PS.runtime && PS.runtime.triggerActorPress) PS.runtime.triggerActorPress(a.id);
    });
  };

  ed.removeActorDom = function (a) {
    if (a.say !== undefined) a.say = '';
    if (a.el && a.el.parentNode) a.el.parentNode.removeChild(a.el);
    if (a.speechEl && a.speechEl.parentNode) a.speechEl.parentNode.removeChild(a.speechEl);
    a.el = null; a.imgEl = null; a.fallbackEl = null; a.speechEl = null;
  };

  ed.createActor = function (name, x, y, artOffset) {
    var a = {
      id: 'a' + (M.nextActorId++),
      name: name || ('Актёр ' + M.nextActorId),
      x: x || 0, y: y || 0, direction: 90, visible: true,
      image: '', say: '',
      artOffset: typeof artOffset == 'number' ? artOffset : 0,
      size: 100, layer: 0, pressed: false,
      el: null, imgEl: null, fallbackEl: null, speechEl: null
    };
    M.actors.push(a);
    ed.createActorDom(a);
    if (!M.selectedActorId) M.selectedActorId = a.id;
    return a;
  };

  ed.renderStage = function () {
    for (var i = 0; i < M.actors.length; i++) {
      var a = M.actors[i];
      if (!a.el) ed.createActorDom(a);
      if (!a.el || !a.speechEl) continue;
      var z = 10 + i * 2 + (a.layer || 0);
      if (a.id == M.selectedActorId) z += 100;
      setStyle(a.el, 'zIndex', String(z));
      setStyle(a.speechEl, 'zIndex', String(z + 1));
      if (a.visible) {
        setStyle(a.el, 'display', 'block');
        setStyle(a.el, 'left', Math.round(a.x) + 'px');
        setStyle(a.el, 'top', Math.round(a.y) + 'px');
        var rot = a.direction - 90 + (a.artOffset || 0);
        var scale = (a.size || 100) / 100;
        var tr = 'rotate(' + (Math.round(rot * 10) / 10) + 'deg) scale(' + (Math.round(scale * 100) / 100) + ')';
        if (a.el.__psTransform !== tr) {
          a.el.__psTransform = tr;
          a.el.style.webkitTransform = tr;
          a.el.style.MozTransform = tr;
          a.el.style.msTransform = tr;
          a.el.style.OTransform = tr;
          a.el.style.transform = tr;
        }
        if (a.image) {
          if (a.imgEl.getAttribute('src') !== a.image) a.imgEl.setAttribute('src', a.image);
          setStyle(a.imgEl, 'display', 'block');
          setStyle(a.fallbackEl, 'display', 'none');
        } else {
          setStyle(a.imgEl, 'display', 'none');
          setStyle(a.fallbackEl, 'display', 'block');
        }
        if (a.say) {
          if (a.speechEl.__psText !== a.say) {
            a.speechEl.__psText = a.say;
            a.speechEl.innerHTML = U.escapeHtml(a.say);
          }
          setStyle(a.speechEl, 'display', 'block');
          var sx = a.x + M.ACTOR_SIZE / 2 + 4;
          if (sx > M.STAGE_W - 154) sx = M.STAGE_W - 154;
          if (sx < 2) sx = 2;
          var sy = a.y - 28; if (sy < 2) sy = 2;
          setStyle(a.speechEl, 'left', Math.round(sx) + 'px');
          setStyle(a.speechEl, 'top', Math.round(sy) + 'px');
        } else setStyle(a.speechEl, 'display', 'none');
      } else {
        setStyle(a.el, 'display', 'none');
        setStyle(a.speechEl, 'display', 'none');
      }
    }
  };

  ed.isMonitorVar = function (v) {
    return v.visible && (v.owner == 'global' || v.owner == M.selectedActorId);
  };

  ed.renderMonitors = function () {
    var layer = U.$('monitorLayer');
    if (!layer) return;
    var html = '';
    for (var i = 0; i < M.vars.length; i++) {
      var v = M.vars[i];
      if (!ed.isMonitorVar(v)) continue;
      html += '<div class="monitor"><b>' + U.escapeHtml(v.name) + '</b>' +
        U.escapeHtml(U.displayValue(v.value)) + '</div>';
    }
    if (layer.__psHtml !== html) { layer.__psHtml = html; layer.innerHTML = html; }
  };

  ed.updateActorUI = function () {
    var a = M.getSelectedActor();
    if (!a) return;
    setVal(U.$('actorName'), a.name);
    setVal(U.$('actorX'), Math.round(a.x));
    setVal(U.$('actorY'), Math.round(a.y));
    setVal(U.$('actorDirection'), Math.round(a.direction));
    setVal(U.$('actorSize'), Math.round(a.size || 100));
    setVal(U.$('actorArtOffset'), Math.round(a.artOffset || 0));
    var vis = U.$('actorVisible');
    if (vis && vis.checked !== !!a.visible) vis.checked = !!a.visible;
    var pv = U.$('imagePreview');
    if (pv) {
      if (a.image) {
        if (pv.getAttribute('src') !== a.image) pv.setAttribute('src', a.image);
        setStyle(pv, 'display', 'block');
      } else setStyle(pv, 'display', 'none');
    }
  };

  ed.makeSelectHandler = function (id) { return function () { ed.selectActor(id); }; };

  ed.renderActorList = function () {
    var list = U.$('actorList');
    if (!list) return;
    U.clearChildren(list);
    for (var i = 0; i < M.actors.length; i++) {
      var a = M.actors[i];
      var row = document.createElement('div');
      row.className = 'actor-row' + (a.id == M.selectedActorId ? ' selected' : '');
      row.setAttribute('data-actor-id', a.id);
      row.innerHTML = '<span class="actor-name">' + U.escapeHtml(a.name) + '</span>' +
        '<span class="actor-state">' + (a.visible ? 'видим' : 'скрыт') + '</span>';
      U.addEvent(row, 'click', ed.makeSelectHandler(a.id));
      list.appendChild(row);
    }
  };

  ed.selectActor = function (id) {
    if (!id) return;
    ed.cancelDrag();
    M.selectedActorId = id;
    ed.clearBlockSelection();
    ed.renderActorList();
    ed.updateActorUI();
    ed.updateWorkspaceVisibility();
    ed.invalidateMetrics();
    ed.layoutActorStacks(M.selectedActorId);
    ed.renderStage();
    ed.renderVars();
    ed.renderLists();
  };

  ed.updateWorkspaceVisibility = function () {
    for (var id in M.blocks) {
      var b = M.blocks[id];
      if (b && b.el) setStyle(b.el, 'display', (b.actorId == M.selectedActorId) ? '' : 'none');
    }
  };

  /* ============================================================
     Variables / lists UI
     ============================================================ */

  ed.varScopeLabel = function (v) { return v.owner == 'global' ? 'глоб.' : 'локал.'; };
  ed.listScopeLabel = function (l) { return l.owner == 'global' ? 'глоб.' : 'локал.'; };

  ed.getSelectorNames = function (kind, actorId) {
    var arr = [], i;
    if (kind == 'var') {
      for (i = 0; i < M.vars.length; i++) {
        if (M.vars[i].owner == 'global' || M.vars[i].owner == actorId) arr.push(M.vars[i].name);
      }
    } else {
      for (i = 0; i < M.lists.length; i++) {
        if (M.lists[i].owner == 'global' || M.lists[i].owner == actorId) arr.push(M.lists[i].name);
      }
    }
    return arr;
  };

  ed.selectorOptionText = function (kind, name, actorId) {
    if (kind == 'var') {
      if (M.getVariableByNameScope(name, actorId)) return name + ' (локал.)';
      if (M.getVariableByNameGlobal(name)) return name + ' (глоб.)';
    } else {
      if (M.getListByNameScope(name, actorId)) return name + ' (локал.)';
      if (M.getListByNameGlobal(name)) return name + ' (глоб.)';
    }
    return name;
  };

  ed.selectOptionsHtml = function (kind, selected, actorId) {
    var names = ed.getSelectorNames(kind, actorId);
    if (selected && U.inArray(names, selected) < 0) names.push(selected);
    var html = '';
    for (var i = 0; i < names.length; i++) {
      html += '<option value="' + U.escapeHtml(names[i]) + '"' +
        (names[i] == selected ? ' selected' : '') + '>' +
        U.escapeHtml(ed.selectorOptionText(kind, names[i], actorId)) + '</option>';
    }
    return html;
  };

  ed.populateSelect = function (sel) {
    if (!sel) return;
    var kind = sel.getAttribute('data-kind');
    var actorId = sel.getAttribute('data-actor');
    var selected = sel.value;
    var names = ed.getSelectorNames(kind, actorId);
    if (selected && U.inArray(names, selected) < 0) names.push(selected);
    var sig = kind + '|' + actorId + '|' + names.join(',') + '|' + selected;
    if (sel.__psSig === sig) return;
    sel.__psSig = sig;
    U.clearChildren(sel);
    for (var i = 0; i < names.length; i++) {
      var opt = document.createElement('option');
      opt.value = names[i];
      opt.innerHTML = U.escapeHtml(ed.selectorOptionText(kind, names[i], actorId));
      if (names[i] == selected) opt.selected = true;
      sel.appendChild(opt);
    }
    sel.value = selected;
  };

  ed.refreshBlockSelectors = function () {
    for (var id in M.blocks) {
      var b = M.blocks[id];
      if (!b || !b.el) continue;
      if (b.actorId != M.selectedActorId) continue;
      var sels = b.el.getElementsByTagName('select');
      for (var i = 0; i < sels.length; i++) ed.populateSelect(sels[i]);
    }
  };

  ed.renderVars = function () {
    var host = U.$('varList');
    if (!host) return;
    U.clearChildren(host);
    for (var i = 0; i < M.vars.length; i++) {
      var v = M.vars[i];
      if (v.owner != 'global' && v.owner != M.selectedActorId) continue;
      var row = document.createElement('div'); row.className = 'kv-row';
      var name = document.createElement('span'); name.className = 'kv-name'; name.innerHTML = U.escapeHtml(v.name);
      var scope = document.createElement('span'); scope.className = 'kv-scope'; scope.innerHTML = ed.varScopeLabel(v);
      var inp = document.createElement('input'); inp.type = 'text'; inp.className = 'kv-value'; inp.value = U.displayValue(v.value);
      var chk = document.createElement('input'); chk.type = 'checkbox'; chk.className = 'kv-check'; chk.checked = !!v.visible;
      var del = document.createElement('button'); del.className = 'mini-btn'; del.innerHTML = '×';
      U.addEvent(inp, 'change', ed.makeVarChange(v.id));
      U.addEvent(chk, 'click', ed.makeVarVisible(v.id));
      U.addEvent(del, 'click', ed.makeVarDelete(v.id));
      row.appendChild(name); row.appendChild(scope); row.appendChild(inp); row.appendChild(chk); row.appendChild(del);
      host.appendChild(row);
    }
    ed.renderMonitors();
    ed.refreshBlockSelectors();
  };

  ed.makeVarChange = function (id) {
    return function (e) {
      if (M.running) return;
      var v = M.getVariableById(id); if (!v) return;
      var t = U.getTarget(e);
      v.value = X.evalExpr(t.value, v.owner == 'global' ? null : v.owner);
      M.invalidateSnapshot(); ed.renderMonitors();
    };
  };

  ed.makeVarVisible = function (id) {
    return function (e) {
      if (M.running) return;
      var v = M.getVariableById(id); if (!v) return;
      v.visible = !!U.getTarget(e).checked;
      M.invalidateSnapshot(); ed.renderMonitors();
    };
  };

  ed.makeVarDelete = function (id) {
    return function () {
      if (M.running) return;
      if (!confirm('Удалить переменную?')) return;
      for (var i = 0; i < M.vars.length; i++) {
        if (M.vars[i].id == id) { M.vars.splice(i, 1); break; }
      }
      M.invalidateSnapshot(); ed.renderVars();
    };
  };

  ed.createVariable = function (name, value, owner) {
    name = U.trim(name); owner = owner || 'global';
    if (!name) { alert('Введите имя переменной.'); return null; }
    if (owner != 'global' && !M.getActorById(owner)) { alert('Нет выбранного актёра для локальной переменной.'); return null; }
    if (M.getVariableByNameAny(name) || M.getListByNameAny(name)) { alert('Переменная или список с таким именем уже существует.'); return null; }
    var v = { id: 'v' + (M.nextVarId++), name: name, value: value === undefined ? 0 : value, visible: true, owner: owner };
    M.vars.push(v); M.invalidateSnapshot(); ed.renderVars();
    return v;
  };

  ed.renderLists = function () {
    var host = U.$('listList'), sel = U.$('listSelect');
    if (!host || !sel) return;
    var visible = [], i;
    for (i = 0; i < M.lists.length; i++) {
      var l = M.lists[i];
      if (l.owner == 'global' || l.owner == M.selectedActorId) visible.push(l);
    }
    var ok = false;
    for (i = 0; i < visible.length; i++) if (visible[i].id == M.selectedListId) { ok = true; break; }
    if (!ok) M.selectedListId = visible.length ? visible[0].id : null;
    U.clearChildren(host); U.clearChildren(sel);
    for (i = 0; i < visible.length; i++) {
      var ll = visible[i];
      var opt = document.createElement('option');
      opt.value = ll.id;
      opt.innerHTML = U.escapeHtml(ll.name + ' [' + ed.listScopeLabel(ll) + ']');
      sel.appendChild(opt);
      var row = document.createElement('div'); row.className = 'kv-row';
      var name = document.createElement('span'); name.className = 'kv-name'; name.innerHTML = U.escapeHtml(ll.name);
      var scope = document.createElement('span'); scope.className = 'kv-scope'; scope.innerHTML = ed.listScopeLabel(ll);
      var del = document.createElement('button'); del.className = 'mini-btn'; del.innerHTML = '×';
      U.addEvent(del, 'click', ed.makeListDelete(ll.id));
      var count = document.createElement('span'); count.className = 'kv-count'; count.innerHTML = ll.items.length + ' эл.';
      row.appendChild(name); row.appendChild(scope); row.appendChild(del); row.appendChild(count);
      host.appendChild(row);
    }
    sel.value = M.selectedListId || '';
    ed.loadListEditor();
    ed.refreshBlockSelectors();
  };

  ed.loadListEditor = function () {
    var ta = U.$('listItems'); if (!ta) return;
    var l = M.getListById(M.selectedListId);
    if (!l) { setVal(ta, ''); return; }
    var lines = [];
    for (var i = 0; i < l.items.length; i++) lines.push(U.displayValue(l.items[i]));
    setVal(ta, lines.join('\n'));
  };

  ed.makeListDelete = function (id) {
    return function () {
      if (M.running) return;
      if (!confirm('Удалить список?')) return;
      for (var i = 0; i < M.lists.length; i++) {
        if (M.lists[i].id == id) { M.lists.splice(i, 1); break; }
      }
      if (M.selectedListId == id) M.selectedListId = null;
      M.invalidateSnapshot(); ed.renderLists();
    };
  };

  ed.createList = function (name, owner) {
    name = U.trim(name); owner = owner || 'global';
    if (!name) { alert('Введите имя списка.'); return null; }
    if (owner != 'global' && !M.getActorById(owner)) { alert('Нет выбранного актёра для локального списка.'); return null; }
    if (M.getListByNameAny(name) || M.getVariableByNameAny(name)) { alert('Список или переменная с таким именем уже существует.'); return null; }
    var l = { id: 'l' + (M.nextListId++), name: name, items: [], owner: owner };
    M.lists.push(l); M.selectedListId = l.id;
    M.invalidateSnapshot(); ed.renderLists();
    return l;
  };

  /* ============================================================
     Palette
     ============================================================ */

  ed.makeTogglePaletteGroup = function (title, group) {
    return function () { U.toggleClass(title, 'collapsed'); U.toggleClass(group, 'collapsed'); };
  };

  ed.renderPalette = function () {
    var list = U.$('paletteList');
    if (!list) return;
    var frag = document.createDocumentFragment();
    for (var ci = 0; ci < M.CATEGORIES.length; ci++) {
      var cat = M.CATEGORIES[ci];
      var title = document.createElement('div');
      title.className = 'palette-cat pc-' + cat.id;
      title.innerHTML = U.escapeHtml(cat.title);
      var group = document.createElement('div');
      group.className = 'palette-group';
      for (var id in M.BLOCK_DEFS) {
        var def = M.BLOCK_DEFS[id];
        if (def.cat != cat.id) continue;
        var btn = document.createElement('div');
        btn.className = 'palette-block ' + def.cls;
        btn.innerHTML = U.escapeHtml(ed.plainLabel(def));
        btn.setAttribute('title', 'Кликните, чтобы добавить выбранному актёру');
        U.addEvent(btn, 'click', ed.makeAddHandler(id));
        group.appendChild(btn);
      }
      U.addEvent(title, 'click', ed.makeTogglePaletteGroup(title, group));
      frag.appendChild(title); frag.appendChild(group);
    }
    list.innerHTML = '';
    list.appendChild(frag);
    if (PS.qol && PS.qol.refilterPalette) PS.qol.refilterPalette();
  };

  ed.makeAddHandler = function (defId) { return function () { ed.addBlockFromPalette(defId); }; };

  ed.plainLabel = function (def) {
    var s = '';
    for (var i = 0; i < def.parts.length; i++) {
      var p = def.parts[i];
      if (typeof p === 'string') s += p;
      else if (p.type == 'varSelect') s += ' [переменная] ';
      else if (p.type == 'listSelect') s += ' [список] ';
      else s += ' [' + U.trim(String(p.value)) + '] ';
    }
    return s;
  };

  ed.addBlockFromPalette = function (defId) {
    if (M.running) return;
    if (!M.selectedActorId) return;
    var wrap = wrapEl(); if (!wrap) return;
    var s = view.scale;
    var x = (wrap.scrollLeft || 0) / s + 60 + ((M.nextBlockId % 6) * 16);
    var y = (wrap.scrollTop || 0) / s + 60 + ((M.nextBlockId % 5) * 14);
    var b = ed.createBlock(defId, x, y, M.selectedActorId);
    if (!b) return;
    ed.selectBlock(b.id);
    ed.layoutStack(b.id);
    M.invalidateSnapshot();
    ed.updateStatus('блок добавлен');
    ed.blip('drop');
  };

  /* ============================================================
     Block creation
     ============================================================ */

  ed.createBlock = function (defId, x, y, actorId) {
    var def = M.BLOCK_DEFS[defId];
    if (!def) return null;
    actorId = actorId || M.selectedActorId;
    if (!actorId) return null;

    var id = 'b' + (M.nextBlockId++);
    var b = { id: id, defId: defId, actorId: actorId, x: x, y: y, values: {}, next: null, prev: null, el: null };

    for (var i = 0; i < def.parts.length; i++) {
      var p = def.parts[i];
      if (typeof p != 'string') {
        var val = p.value;
        if (p.type == 'varSelect' && !val) {
          var vn = ed.getSelectorNames('var', actorId); if (vn.length) val = vn[0];
        }
        if (p.type == 'listSelect' && !val) {
          var ln = ed.getSelectorNames('list', actorId); if (ln.length) val = ln[0];
        }
        b.values[p.key] = val;
      }
    }

    M.blocks[id] = b;

    var el = document.createElement('div');
    el.id = id;
    el.setAttribute('data-block-id', id);
    el.className = 'block ' + def.cls + (def.hat ? ' hat' : '');
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
    el.style.touchAction = (view.grabMode === 'instant' || !view.panFinger) ? 'none' : 'pan-x pan-y';
    el.innerHTML = ed.buildBlockHtml(b);
    if (actorId != M.selectedActorId) el.style.display = 'none';

    b.el = el;
    var w = ws();
    if (w) w.appendChild(el);

    ed.bindBlockInputs(b);
    ed.bindBlockMouse(b);
    return b;
  };

  ed.buildBlockHtml = function (b) {
    var def = M.BLOCK_DEFS[b.defId];
    var html = '<div class="block-content">';
    for (var i = 0; i < def.parts.length; i++) {
      var p = def.parts[i];
      if (typeof p === 'string') html += U.escapeHtml(p);
      else if (p.type == 'varSelect' || p.type == 'listSelect') {
        var kind = p.type == 'varSelect' ? 'var' : 'list';
        html += '<select class="block-input" data-block="' + U.escapeHtml(b.id) +
          '" data-key="' + U.escapeHtml(p.key) + '" data-kind="' + kind +
          '" data-actor="' + U.escapeHtml(b.actorId) + '">' +
          ed.selectOptionsHtml(kind, b.values[p.key], b.actorId) + '</select>';
      } else {
        html += '<input class="block-input" type="text" data-key="' + U.escapeHtml(p.key) +
          '" value="' + U.escapeHtml(b.values[p.key] === undefined ? '' : b.values[p.key]) +
          '" style="width:' + (p.size || 70) + 'px">';
        html += '<button type="button" class="block-fx" data-key="' + U.escapeHtml(p.key) +
          '" title="Редактор выражения">fx</button>';
      }
    }
    html += '</div>';
    if (!def.hat) html += '<div class="block-notch"></div>';
    html += '<div class="block-tab"></div>';
    return html;
  };

  ed.setBlockValue = function (b, key, val) {
    if (!b) return;
    b.values[key] = val;
    if (!b.el) return;
    var inputs = b.el.getElementsByTagName('input');
    for (var i = 0; i < inputs.length; i++) {
      if (inputs[i].getAttribute('data-key') == key) setVal(inputs[i], val);
    }
    var sels = b.el.getElementsByTagName('select');
    for (var j = 0; j < sels.length; j++) {
      if (sels[j].getAttribute('data-key') == key) { sels[j].value = val; sels[j].__psSig = null; }
    }
    ed.scheduleRelayout(b.id);
  };

  ed.bindBlockInputs = function (b) {
    var inputs = b.el.getElementsByTagName('input'), i;
    for (i = 0; i < inputs.length; i++) {
      (function (inp) {
        var key = inp.getAttribute('data-key');
        function upd() {
          if (M.running) return;
          if (b.values[key] === inp.value) return;
          b.values[key] = inp.value;
          ed.scheduleRelayout(b.id);
        }
        U.addEvent(inp, 'change', upd);
        U.addEvent(inp, 'keyup', upd);
      })(inputs[i]);
    }
    var sels = b.el.getElementsByTagName('select');
    for (i = 0; i < sels.length; i++) {
      (function (sel) {
        var key = sel.getAttribute('data-key');
        U.addEvent(sel, 'change', function () {
          if (M.running) return;
          b.values[key] = sel.value;
          sel.__psSig = null;
          ed.scheduleRelayout(b.id);
        });
      })(sels[i]);
    }
    var btns = b.el.getElementsByTagName('button');
    for (i = 0; i < btns.length; i++) {
      (function (btn) {
        if (!U.hasClass(btn, 'block-fx')) return;
        var key = btn.getAttribute('data-key');
        U.addEvent(btn, 'click', function (e) {
          e = e || window.event;
          U.preventDefault(e);
          if (e.stopPropagation) e.stopPropagation();
          if (M.running) return;
          if (PS.exprEditor && PS.exprEditor.open) PS.exprEditor.open(b, key, b.values[key]);
          else ed.updateStatus('не загружен js/expression-editor.js');
        });
      })(btns[i]);
    }
  };

  /* ============================================================
     Selection
     ============================================================ */

  ed.clearBlockSelection = function () {
    if (M.selectedBlockId && M.blocks[M.selectedBlockId] && M.blocks[M.selectedBlockId].el) {
      U.removeClass(M.blocks[M.selectedBlockId].el, 'selected');
    }
    M.selectedBlockId = null;
  };

  ed.selectBlock = function (id) {
    if (M.selectedBlockId === id) return;
    if (M.selectedBlockId && M.blocks[M.selectedBlockId] && M.blocks[M.selectedBlockId].el) {
      U.removeClass(M.blocks[M.selectedBlockId].el, 'selected');
    }
    M.selectedBlockId = id;
    if (id && M.blocks[id] && M.blocks[id].el) U.addClass(M.blocks[id].el, 'selected');
  };

  /* ============================================================
     Stack geometry
     ============================================================ */

  ed.getStackIds = function (id) {
    var arr = [], b = M.blocks[idOf(id)], guard = 0;
    while (b && guard < 5000) { arr.push(b.id); b = b.next ? M.blocks[b.next] : null; guard++; }
    return arr;
  };

  ed.getStackTail = function (id) {
    var b = M.blocks[idOf(id)];
    if (!b) return null;
    var guard = 0;
    while (b.next && M.blocks[b.next] && guard < 5000) { b = M.blocks[b.next]; guard++; }
    return b.id;
  };

  ed.isInStack = function (candidate, rootId) {
    var b = blockOf(candidate), guard = 0;
    while (b && guard < 5000) {
      if (b.id == rootId) return true;
      b = b.prev ? M.blocks[b.prev] : null; guard++;
    }
    return false;
  };

  ed.layoutStack = function (id) {
    var b = M.blocks[idOf(id)];
    if (!b) return;
    var nodes = [], hs = [], cur = b, guard = 0;
    while (cur && guard < 5000) {
      nodes.push(cur); hs.push(ed.getBlockHeight(cur));
      cur = cur.next ? M.blocks[cur.next] : null; guard++;
    }
    var x = b.x, y = b.y;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      n.x = x; n.y = y;
      if (n.el) {
        setStyle(n.el, 'left', Math.round(x) + 'px');
        setStyle(n.el, 'top', Math.round(y) + 'px');
      }
      y += hs[i];
    }
  };

  ed.layoutActorStacks = function (actorId) {
    var id, b, roots = [];
    for (id in M.blocks) {
      b = M.blocks[id];
      if (!b || b.actorId != actorId) continue;
      if (b.el && !H[b.id]) readHeight(b);
      if (!b.prev) roots.push(id);
    }
    for (var i = 0; i < roots.length; i++) ed.layoutStack(roots[i]);
  };

  ed.detachStack = function (id) {
    var b = M.blocks[idOf(id)];
    if (!b) return;
    var prev = b.prev ? M.blocks[b.prev] : null;
    if (prev && prev.next == b.id) prev.next = null;
    b.prev = null;
    if (prev) ed.layoutStack(prev.id);
    ed.layoutStack(b.id);
  };

  ed.detachBlock = function (b) { ed.detachStack(idOf(b)); };

  ed.connect = function (parent, child) {
    var p = blockOf(parent), c = blockOf(child);
    if (!p || !c) return false;
    if (p.id == c.id) return false;
    if (p.actorId != c.actorId) return false;
    if (ed.isInStack(p, c.id)) return false;
    var oldNext = p.next;
    var tail = M.blocks[ed.getStackTail(c.id)];
    if (tail) {
      tail.next = oldNext || null;
      if (oldNext && M.blocks[oldNext]) M.blocks[oldNext].prev = tail.id;
    }
    p.next = c.id;
    c.prev = p.id;
    ed.layoutStack(p.id);
    return true;
  };

  /* ============================================================
     Tidy — выравнивание стеков с отменой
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
      var stack = ed.getStackIds(node.id), total = 0;
      for (var s = 0; s < stack.length; s++) total += ed.getBlockHeight(M.blocks[stack[s]]);
      colH[target] += total + 48;
    }

    M.invalidateSnapshot();
    ed.blip('tidy');
    ed.updateStatus('стеки выровнены · ' + roots.length);
    if (PS.actorFocus && PS.actorFocus.focusActorBlocks) PS.actorFocus.focusActorBlocks(actorId);
    notifyView();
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
    notifyView();
    return true;
  };

  /* ============================================================
     FAST DRAG
     ============================================================ */

  var drag = null, loopId = null, highlightEl = null;

  function stopLoop() { if (loopId != null) { caf(loopId); loopId = null; } }

  function clearHighlight() {
    if (highlightEl) { U.removeClass(highlightEl, 'ps-drop-target'); highlightEl = null; }
  }
  function setHighlight(el) {
    if (highlightEl === el) return;
    clearHighlight();
    if (el) { U.addClass(el, 'ps-drop-target'); highlightEl = el; }
  }

  function snapTol() {
    return clampN(view.snapRadius / view.scale, 18, 110);
  }

  function buildCandidates(d) {
    var cands = [], top = M.blocks[d.id];
    if (!top) return cands;
    var def = M.BLOCK_DEFS[top.defId];
    if (def && def.hat) return cands;
    for (var cid in M.blocks) {
      var c = M.blocks[cid];
      if (!c || !c.el) continue;
      if (c.actorId != top.actorId) continue;
      if (hasId(d.ids, c.id)) continue;
      cands.push({ id: c.id, el: c.el, x: c.x, y: c.y + ed.getBlockHeight(c) });
    }
    return cands;
  }

  function pickCandidate(vx, vy) {
    if (!drag || !drag.cands || !view.snap) return null;
    var best = null, bestDist = 999999, tol = snapTol(), cands = drag.cands;
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      var dx = vx - c.x; if (dx < 0) dx = -dx;
      if (dx >= tol) continue;
      var dy = vy - c.y; if (dy < 0) dy = -dy;
      if (dy >= tol) continue;
      var d = dx + dy;
      if (d < bestDist) { bestDist = d; best = c; }
    }
    return best;
  }

  function applyFrame() {
    var d = drag;
    if (!d || !d.detached) return;
    d.dirty = false;

    var wrap = d.wrap;
    var sdx = wrap ? (wrap.scrollLeft - d.sl0) : 0;
    var sdy = wrap ? (wrap.scrollTop - d.st0) : 0;
    var s = d.scale || 1;

    var dx = ((d.px - d.startX) + sdx) / s;
    var dy = ((d.py - d.startY) + sdy) / s;
    d.dx = dx; d.dy = dy;

    var tx = Math.round(dx), ty = Math.round(dy);
    if (tx !== d.lastTx || ty !== d.lastTy) {
      d.lastTx = tx; d.lastTy = ty;
      var tr = 'translate3d(' + tx + 'px,' + ty + 'px,0)';
      for (var i = 0; i < d.els.length; i++) d.els[i].style.transform = tr;
    }

    var target = pickCandidate(d.origX + dx, d.origY + dy);
    d.target = target;
    setHighlight(target ? target.el : null);
  }

  function autoScroll() {
    var d = drag;
    if (!d || !d.detached || !d.wrap || !view.autoscroll) return;
    var wrap = d.wrap, r = d.rect;
    if (!r) return;
    var edge = 52, step = view.aspeed, changed = false;

    if (d.py < r.top + edge) {
      if (wrap.scrollTop > 0) { wrap.scrollTop = Math.max(0, wrap.scrollTop - step); changed = true; }
    } else if (d.py > r.bottom - edge) {
      var mt = wrap.scrollHeight - wrap.clientHeight;
      if (wrap.scrollTop < mt) { wrap.scrollTop = Math.min(mt, wrap.scrollTop + step); changed = true; }
    }
    if (d.px < r.left + edge) {
      if (wrap.scrollLeft > 0) { wrap.scrollLeft = Math.max(0, wrap.scrollLeft - step); changed = true; }
    } else if (d.px > r.right - edge) {
      var ml = wrap.scrollWidth - wrap.clientWidth;
      if (wrap.scrollLeft < ml) { wrap.scrollLeft = Math.min(ml, wrap.scrollLeft + step); changed = true; }
    }
    if (changed) d.dirty = true;
  }

  function loop() {
    loopId = null;
    if (!drag || !drag.detached) return;
    autoScroll();
    if (drag.dirty) applyFrame();
    loopId = raf(loop);
  }

  function beginDetach() {
    var d = drag;
    if (!d || d.detached) return;
    ed.detachStack(d.id);
    d.ids = ed.getStackIds(d.id);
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
    d.cands = buildCandidates(d);
    d.detached = true;
    d.dirty = true;
    d.lastTx = 999999; d.lastTy = 999999;
    if (d.wrap) {
      d.rect = d.wrap.getBoundingClientRect();
      U.addClass(d.wrap, 'ps-drag-active');
    }
    U.addClass(document.body, 'ps-no-select');
    stopLoop();
    loopId = raf(loop);
  }

  function clearDragVisuals(d) {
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
    U.removeClass(document.body, 'ps-no-select');
    clearHighlight();
    hideHint();
  }

  ed.beginDrag = function (id, clientX, clientY, threshold) {
    ed.cancelDrag();
    var b = M.blocks[idOf(id)];
    if (!b) return;
    if (b.actorId != M.selectedActorId) return;
    var wrap = wrapEl();
    drag = {
      id: b.id, ids: ed.getStackIds(b.id), els: [], cands: null,
      wrap: wrap, rect: wrap ? wrap.getBoundingClientRect() : null,
      sl0: wrap ? wrap.scrollLeft : 0, st0: wrap ? wrap.scrollTop : 0,
      startX: clientX, startY: clientY, px: clientX, py: clientY,
      origX: b.x, origY: b.y, dx: 0, dy: 0,
      scale: view.scale,
      lastTx: 999999, lastTy: 999999,
      threshold: threshold === undefined ? 3 : threshold,
      detached: false, moved: false, dirty: false, target: null
    };
    M.dragState = drag;
  };

  ed.markArmed = function (id) {
    var ids = ed.getStackIds(id);
    for (var i = 0; i < ids.length; i++) {
      var b = M.blocks[ids[i]];
      if (b && b.el) U.addClass(b.el, 'ps-armed');
    }
  };

  ed.updateDrag = function (clientX, clientY) {
    if (!drag) return;
    drag.px = clientX; drag.py = clientY;
    if (!drag.moved) {
      var dx = clientX - drag.startX, dy = clientY - drag.startY;
      if (dx < 0) dx = -dx;
      if (dy < 0) dy = -dy;
      if (dx <= drag.threshold && dy <= drag.threshold) return;
      drag.moved = true;
      beginDetach();
    }
    drag.dirty = true;
  };

  ed.finishDrag = function () {
    if (!drag) return;
    var d = drag;
    drag = null; M.dragState = null;
    stopLoop();
    clearDragVisuals(d);
    if (!d.moved) return;

    var b = M.blocks[d.id];
    if (!b) return;
    b.x = d.origX + d.dx;
    b.y = d.origY + d.dy;

    var target = d.target;
    if (view.snap && target && M.blocks[target.id] && !hasId(d.ids, target.id)) {
      ed.connect(target.id, b.id);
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
    if (!drag) { M.dragState = null; hideHint(); return; }
    var d = drag;
    drag = null; M.dragState = null;
    stopLoop();
    clearDragVisuals(d);
    var ids = d.ids || [];
    for (var i = 0; i < ids.length; i++) {
      var b = M.blocks[ids[i]];
      if (b && b.el) U.removeClass(b.el, 'ps-armed');
    }
  };

  ed.isDragging = function () { return !!(drag && drag.moved); };

  ed.startDrag = function (b, e) {
    e = e || window.event;
    ed.beginDrag(idOf(b), e.clientX, e.clientY, 3);
  };
  ed.onDragMove = function (e) { e = e || window.event; ed.updateDrag(e.clientX, e.clientY); };
  ed.onDragUp = function () { ed.finishDrag(); };

  ed.snapStack = function (id) {
    var b = M.blocks[idOf(id)];
    if (!b) return;
    var def = M.BLOCK_DEFS[b.defId];
    if (def && def.hat) { ed.layoutStack(b.id); return; }
    var ids = ed.getStackIds(b.id), best = null, bestDist = 999999, tol = snapTol();
    for (var cid in M.blocks) {
      var c = M.blocks[cid];
      if (!c || c.actorId != b.actorId) continue;
      if (hasId(ids, c.id)) continue;
      var dx = Math.abs(b.x - c.x); if (dx >= tol) continue;
      var dy = Math.abs(b.y - (c.y + ed.getBlockHeight(c))); if (dy >= tol) continue;
      var d = dx + dy;
      if (d < bestDist) { bestDist = d; best = c; }
    }
    if (best && view.snap) ed.connect(best.id, b.id);
    else {
      var g = view.grid ? view.gridSize : 10;
      b.x = Math.round(b.x / g) * g;
      b.y = Math.round(b.y / g) * g;
      ed.layoutStack(b.id);
    }
  };

  /* ============================================================
     Touch / mouse guard
     ============================================================ */

  ed.markTouch = function () {
    var t = now();
    M.__psTouchAt = t;
    window.__psLastTouch = t;
  };

  ed.suppressMouse = function () {
    var t = M.__psTouchAt || window.__psLastTouch || 0;
    return t && (now() - t) < 900;
  };

  ed.openBlockMenu = function (id, x, y) {
    if (M.running) return;
    if (PS.qol && PS.qol.openMenu) { PS.qol.openMenu(id, x, y); return; }
    ed.updateStatus('меню блока недоступно');
  };

  /* ============================================================
     Pointer binding: мышь — сразу, палец — скролл или долгое нажатие
     ============================================================ */

  var usePointer = !!window.PointerEvent;
  var mouseG = null;
  var touchG = null;
  var SCROLL_SLOP = 10;

  function endMouse() {
    if (!mouseG) return;
    var g = mouseG; mouseG = null;
    U.removeEvent(document, 'mousemove', g.move);
    U.removeEvent(document, 'mouseup', g.end);
    if (g.mode === 'pointer') {
      try { if (g.el.releasePointerCapture && g.pid != null) g.el.releasePointerCapture(g.pid); } catch (e) {}
      g.el.removeEventListener('pointermove', g.move);
      g.el.removeEventListener('pointerup', g.end);
      g.el.removeEventListener('pointercancel', g.cancel);
    }
  }

  function endTouch() {
    if (!touchG) return;
    var g = touchG; touchG = null;
    if (g.timer) { clearTimeout(g.timer); g.timer = null; }
    removeTouch(document, 'touchmove', g.move);
    removeTouch(document, 'touchend', g.end);
    removeTouch(document, 'touchcancel', g.cancel);
    if (g.el) g.el.style.touchAction = (view.grabMode === 'instant' || !view.panFinger) ? 'none' : 'pan-x pan-y';
    hideHint();
  }

  function armTouch(g) {
    if (touchG !== g || g.armed || g.moved || g.scrolling) return;
    g.armed = true;
    if (g.timer) { clearTimeout(g.timer); g.timer = null; }
    if (g.el) g.el.style.touchAction = 'none';
    ed.beginDrag(g.id, g.lastX, g.lastY, 0);
    ed.markArmed(g.id);
    showHint(g.lastX, g.lastY);
    ed.blip('grab');
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
  }

  ed.bindBlockPointer = function (b) {
    var el = b.el;
    if (!el || el.psPointerBound) return;
    el.psPointerBound = true;
    el.setAttribute('data-block-id', b.id);

    /* ---------- POINTER: только мышь и перо ---------- */
    if (usePointer) {
      el.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'touch') return;
        if (M.running) return;
        if (mouseG || touchG) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (isInteractive(e.target)) return;

        e.preventDefault();
        ed.selectBlock(b.id);
        ed.beginDrag(b.id, e.clientX, e.clientY, 3);

        var g = {
          mode: 'pointer', el: el, pid: e.pointerId, id: b.id,
          x: e.clientX, y: e.clientY, moved: false,
          move: null, end: null, cancel: null
        };
        g.move = function (ev) {
          if (mouseG !== g || ev.pointerId !== g.pid) return;
          if (!g.moved && (Math.abs(ev.clientX - g.x) > 3 || Math.abs(ev.clientY - g.y) > 3)) g.moved = true;
          if (g.moved) { ev.preventDefault(); ed.updateDrag(ev.clientX, ev.clientY); }
        };
        g.end = function (ev) {
          if (mouseG !== g || ev.pointerId !== g.pid) return;
          var moved = g.moved, cx = ev.clientX, cy = ev.clientY;
          if (moved) ed.finishDrag(); else ed.cancelDrag();
          endMouse();
          if (!moved && !M.running) ed.openBlockMenu(g.id, cx, cy);
        };
        g.cancel = function (ev) {
          if (mouseG !== g) return;
          if (ev && ev.pointerId !== g.pid) return;
          ed.cancelDrag(); endMouse();
        };
        mouseG = g;
        try { el.setPointerCapture(e.pointerId); } catch (err) {}
        el.addEventListener('pointermove', g.move);
        el.addEventListener('pointerup', g.end);
        el.addEventListener('pointercancel', g.cancel);
      }, false);
    }

    /* ---------- MOUSE FALLBACK ---------- */
    U.addEvent(el, 'mousedown', function (e) {
      if (M.running) return;
      if (usePointer) return;
      if (mouseG || touchG) return;
      if (ed.suppressMouse()) return;
      e = e || window.event;
      if (e.button !== undefined && e.button !== 0) return;
      if (isInteractive(U.getTarget(e))) return;

      ed.selectBlock(b.id);
      ed.beginDrag(b.id, e.clientX, e.clientY, 3);

      var g = { mode: 'mouse', el: el, id: b.id, x: e.clientX, y: e.clientY, moved: false, move: null, end: null };
      g.move = function (ev) {
        if (mouseG !== g) return;
        ev = ev || window.event;
        if (!g.moved && (Math.abs(ev.clientX - g.x) > 3 || Math.abs(ev.clientY - g.y) > 3)) g.moved = true;
        if (g.moved) ed.updateDrag(ev.clientX, ev.clientY);
      };
      g.end = function (ev) {
        if (mouseG !== g) return;
        ev = ev || window.event;
        var moved = g.moved, cx = ev.clientX, cy = ev.clientY;
        if (moved) ed.finishDrag(); else ed.cancelDrag();
        endMouse();
        if (!moved && !M.running) ed.openBlockMenu(g.id, cx, cy);
      };
      mouseG = g;
      U.addEvent(document, 'mousemove', g.move);
      U.addEvent(document, 'mouseup', g.end);
      U.preventDefault(e);
    });

    /* ---------- TOUCH: скролл по умолчанию, захват по удержанию ---------- */
    addTouch(el, 'touchstart', function (e) {
      ed.markTouch();
      if (M.running) return;
      if (touchG || mouseG) return;
      e = e || window.event;
      if (isInteractive(e.target || e.srcElement)) return;
      if (!e.touches || e.touches.length !== 1) return;

      var t = e.touches[0];
      var instant = (view.grabMode === 'instant' || !view.panFinger);

      ed.selectBlock(b.id);
      if (instant) U.preventDefault(e);

      var g = {
        el: el, id: b.id,
        x: t.clientX, y: t.clientY, lastX: t.clientX, lastY: t.clientY,
        armed: false, moved: false, scrolling: false, instant: instant,
        timer: null, move: null, end: null, cancel: null
      };

      g.move = function (ev) {
        if (touchG !== g) return;
        ev = ev || window.event;
        if (ev.touches && ev.touches.length > 1) {
          g.scrolling = true;
          ed.cancelDrag();
          endTouch();
          return;
        }
        var tt = ev.touches && ev.touches[0];
        if (!tt) return;
        g.lastX = tt.clientX; g.lastY = tt.clientY;

        var dx = tt.clientX - g.x, dy = tt.clientY - g.y;
        var adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;

        if (!g.armed) {
          if (g.instant) {
            if (adx > 5 || ady > 5) armTouch(g);
            else return;
          } else {
            if (adx > SCROLL_SLOP || ady > SCROLL_SLOP) {
              g.scrolling = true;
              endTouch();
            }
            return;
          }
        }

        if (g.armed) {
          if (ev.preventDefault) ev.preventDefault();
          g.moved = true;
          hideHint();
          ed.updateDrag(tt.clientX, tt.clientY);
        }
      };

      g.end = function (ev) {
        if (touchG !== g) return;
        ev = ev || window.event;
        ed.markTouch();
        if (g.timer) { clearTimeout(g.timer); g.timer = null; }

        var moved = g.moved, armed = g.armed, scrolling = g.scrolling;
        var cx = g.lastX, cy = g.lastY;
        if (ev && ev.changedTouches && ev.changedTouches[0]) {
          cx = ev.changedTouches[0].clientX;
          cy = ev.changedTouches[0].clientY;
        }

        if (moved) ed.finishDrag(); else ed.cancelDrag();
        endTouch();

        if (!moved && !armed && !scrolling && !M.running) ed.openBlockMenu(g.id, cx, cy);
      };

      g.cancel = function () {
        if (touchG !== g) return;
        ed.cancelDrag();
        endTouch();
      };

      touchG = g;
      addTouch(document, 'touchmove', g.move);
      addTouch(document, 'touchend', g.end);
      addTouch(document, 'touchcancel', g.cancel);

      if (instant) {
        if (el) el.style.touchAction = 'none';
      } else {
        g.timer = setTimeout(function () { armTouch(g); }, Math.max(90, view.holdMs));
      }
    });

    /* ---------- CONTEXT MENU ---------- */
    U.addEvent(el, 'contextmenu', function (e) {
      e = e || window.event;
      if (isInteractive(U.getTarget(e))) return;
      U.preventDefault(e);
      if (e.stopPropagation) e.stopPropagation();
      if (M.running) return;
      ed.selectBlock(b.id);
      ed.openBlockMenu(b.id, e.clientX, e.clientY);
    });
  };

  ed.bindBlockMouse = function (b) { ed.bindBlockPointer(b); };

  /* ============================================================
     Pinch-to-zoom + Ctrl+колесо
     ============================================================ */

  function bindViewportGestures() {
    var wrap = wrapEl();
    if (!wrap || wrap.psViewportBound) return;
    wrap.psViewportBound = true;

    var pinch = null;

    addTouch(wrap, 'touchstart', function (e) {
      if (!view.pinch) return;
      e = e || window.event;
      if (!e.touches || e.touches.length !== 2) return;
      if (touchG) { ed.cancelDrag(); endTouch(); }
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
      U.preventDefault(e);
    });

    addTouch(wrap, 'touchmove', function (e) {
      if (!pinch) return;
      e = e || window.event;
      if (!e.touches || e.touches.length !== 2) return;
      U.preventDefault(e);
      var a = e.touches[0], b = e.touches[1];
      var dx = a.clientX - b.clientX, dy = a.clientY - b.clientY;
      var d = Math.sqrt(dx * dx + dy * dy) || 1;
      var s = clampN(pinch.s0 * (d / pinch.d0), 0.4, 2);
      if (Math.abs(s - view.scale) < 0.004) return;
      ed.setView({ scale: s }, { silent: true });
      wrap.scrollLeft = Math.max(0, pinch.lx * view.scale - pinch.cx);
      wrap.scrollTop = Math.max(0, pinch.ly * view.scale - pinch.cy);
    });

    function endPinch(e) {
      if (!pinch) return;
      e = e || window.event;
      if (e && e.touches && e.touches.length >= 2) return;
      pinch = null;
      saveView();
      notifyView();
      ed.blip('tick');
    }
    addTouch(wrap, 'touchend', endPinch);
    addTouch(wrap, 'touchcancel', endPinch);

    if (wrap.addEventListener) {
      wrap.addEventListener('wheel', function (e) {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        var r = wrap.getBoundingClientRect();
        var cx = e.clientX - r.left, cy = e.clientY - r.top;
        var anchor = {
          lx: (wrap.scrollLeft + cx) / view.scale,
          ly: (wrap.scrollTop + cy) / view.scale,
          cx: cx, cy: cy
        };
        ed.zoomBy(e.deltaY < 0 ? 1.1 : 0.9, anchor);
      }, supportsPassive ? { passive: false } : false);
    }
  }

  U.addEvent(window, 'blur', function () {
    ed.cancelDrag(); endMouse(); endTouch();
  });

  var resizeTimer = null;
  U.addEvent(window, 'resize', function () {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resizeTimer = null;
      ed.cancelDrag(); endTouch();
      ed.invalidateMetrics();
      applyView();
      if (M.selectedActorId) ed.layoutActorStacks(M.selectedActorId);
    }, 160);
  });

  /* ============================================================
     Delete / bulk
     ============================================================ */

  ed.deleteStack = function (id) {
    var b = M.blocks[idOf(id)];
    if (!b) return;
    ed.cancelDrag();
    ed.detachStack(b.id);
    var cur = b.id, guard = 0;
    while (cur && guard < 5000) {
      var node = M.blocks[cur];
      var nb = node ? node.next : null;
      if (node && node.el && node.el.parentNode) node.el.parentNode.removeChild(node.el);
      if (M.selectedBlockId == cur) M.selectedBlockId = null;
      delete H[cur];
      delete M.blocks[cur];
      cur = nb; guard++;
    }
    M.invalidateSnapshot();
    ed.updateStatus('удалено');
  };

  ed.clearSelectedActorBlocks = function () {
    if (M.running) return;
    if (!M.selectedActorId) return;
    if (!confirm('Удалить все блоки выбранного актёра?')) return;
    var ids = [];
    for (var id in M.blocks) {
      if (M.blocks[id] && M.blocks[id].actorId == M.selectedActorId && !M.blocks[id].prev) ids.push(id);
    }
    for (var i = 0; i < ids.length; i++) ed.deleteStack(ids[i]);
    M.selectedBlockId = null;
    ed.updateStatus('блоки актёра очищены');
  };

  ed.cleanupActorScope = function (actorId) {
    var i;
    for (i = M.vars.length - 1; i >= 0; i--) if (M.vars[i].owner == actorId) M.vars.splice(i, 1);
    for (i = M.lists.length - 1; i >= 0; i--) if (M.lists[i].owner == actorId) M.lists.splice(i, 1);
  };

  ed.addActor = function () {
    if (M.running) return;
    var n = M.actors.length + 1;
    var a = ed.createActor('Актёр ' + n, 40 + (n * 29) % 160, 30 + (n * 25) % 120, 0);
    M.invalidateSnapshot();
    ed.selectActor(a.id);
    ed.updateStatus('актёр добавлен');
  };

  ed.deleteActor = function () {
    if (M.running) return;
    var a = M.getSelectedActor();
    if (!a) return;
    if (M.actors.length <= 1) {
      if (confirm('Оставить одного актёра и очистить его блоки?')) ed.clearSelectedActorBlocks();
      return;
    }
    if (!confirm('Удалить выбранного актёра и все его блоки, локальные переменные и списки?')) return;
    var ids = [];
    for (var id in M.blocks) {
      if (M.blocks[id] && M.blocks[id].actorId == a.id && !M.blocks[id].prev) ids.push(id);
    }
    for (var i = 0; i < ids.length; i++) ed.deleteStack(ids[i]);
    ed.removeActorDom(a);
    ed.cleanupActorScope(a.id);
    var idx = M.getActorIndexById(a.id);
    if (idx >= 0) M.actors.splice(idx, 1);
    M.invalidateSnapshot();
    if (M.actors.length > 0) ed.selectActor(M.actors[0].id);
    ed.updateStatus('актёр удалён');
  };

  ed.onKeyDown = function (e) {
    if (M.running) return;
    e = e || window.event;
    var tag = U.getTagName(e);
    if (tag == 'INPUT' || tag == 'TEXTAREA' || tag == 'SELECT') return;
    if ((e.keyCode == 46 || e.keyCode == 8) && M.selectedBlockId) {
      U.preventDefault(e);
      ed.openBlockMenu(M.selectedBlockId);
    }
  };

  /* ============================================================
     Actor controls / resources
     ============================================================ */

  ed.bindActorControls = function () {
    ed.bindInputField('actorName', function (val) {
      var a = M.getSelectedActor(); if (!a) return;
      a.name = U.trim(val) || 'Актёр';
      ed.renderActorList();
    });
    ed.bindInputField('actorX', function (val) { var a = M.getSelectedActor(); if (a) a.x = U.num(val); });
    ed.bindInputField('actorY', function (val) { var a = M.getSelectedActor(); if (a) a.y = U.num(val); });
    ed.bindInputField('actorDirection', function (val) { var a = M.getSelectedActor(); if (a) a.direction = U.normDir(U.num(val)); });
    ed.bindInputField('actorSize', function (val) { var a = M.getSelectedActor(); if (a) a.size = U.clamp(U.num(val), 10, 500); });
    ed.bindInputField('actorArtOffset', function (val) { var a = M.getSelectedActor(); if (a) a.artOffset = U.num(val); });

    var vis = U.$('actorVisible');
    U.addEvent(vis, 'click', function (e) {
      if (M.running) return;
      var a = M.getSelectedActor(); if (!a) return;
      a.visible = U.getTarget(e).checked;
      M.invalidateSnapshot();
      ed.renderStage();
      ed.renderActorList();
    });
  };

  ed.bindInputField = function (id, setter) {
    var el = U.$(id);
    if (!el) return;
    function handler(e) {
      if (M.running) return;
      setter(U.getTarget(e).value);
      M.invalidateSnapshot();
      ed.renderStage();
    }
    U.addEvent(el, 'change', handler);
    U.addEvent(el, 'keyup', handler);
  };

  ed.setupResources = function () {
    if (!M.supportsFiles) {
      var note = U.$('compatNote');
      if (note) note.style.display = 'block';
    } else {
      ed.enableDrop(U.$('dropZone'));
      ed.enableDrop(U.$('stage'));
    }

    U.addEvent(U.$('fileInput'), 'change', function (e) {
      if (M.running) return;
      var el = U.getTarget(e);
      ed.handleFiles(el.files);
      el.value = '';
    });

    U.addEvent(U.$('loadUrlBtn'), 'click', function () {
      if (M.running) return;
      var urlInput = U.$('imageUrl'); if (!urlInput) return;
      var url = U.trim(urlInput.value); if (!url) return;
      ed.addResource('из URL', url);
    });

    U.addEvent(U.$('assignBtn'), 'click', function () {
      if (M.running) return;
      var idx = parseInt(U.$('resourceSelect').value, 10);
      if (isNaN(idx) || !M.resources[idx]) { alert('Сначала загрузите изображение.'); return; }
      var a = M.getSelectedActor(); if (!a) return;
      a.image = M.resources[idx].dataUrl;
      M.invalidateSnapshot();
      ed.renderStage();
      ed.updateActorUI();
      ed.updateStatus('изображение назначено');
    });

    U.addEvent(U.$('addActorBtn'), 'click', ed.addActor);
    U.addEvent(U.$('delActorBtn'), 'click', ed.deleteActor);

    U.addEvent(U.$('addVarBtn'), 'click', function () {
      if (M.running) return;
      var scopeEl = U.$('varScope'), nameEl = U.$('newVarName');
      if (!scopeEl || !nameEl) return;
      var scope = scopeEl.value == 'local' ? M.selectedActorId : 'global';
      if (scope != 'global' && !scope) { alert('Сначала выберите актёра.'); return; }
      ed.createVariable(nameEl.value, 0, scope);
      nameEl.value = '';
    });

    U.addEvent(U.$('addListBtn'), 'click', function () {
      if (M.running) return;
      var scopeEl = U.$('listScope'), nameEl = U.$('newListName');
      if (!scopeEl || !nameEl) return;
      var scope = scopeEl.value == 'local' ? M.selectedActorId : 'global';
      if (scope != 'global' && !scope) { alert('Сначала выберите актёра.'); return; }
      ed.createList(nameEl.value, scope);
      nameEl.value = '';
    });

    U.addEvent(U.$('listSelect'), 'change', function (e) {
      if (M.running) return;
      M.selectedListId = U.getTarget(e).value;
      ed.loadListEditor();
    });

    U.addEvent(U.$('applyListBtn'), 'click', function () {
      if (M.running) return;
      var l = M.getListById(M.selectedListId); if (!l) return;
      var ta = U.$('listItems'); if (!ta) return;
      var lines = ta.value.replace(/\r/g, '').split('\n');
      var items = [], ctx = l.owner == 'global' ? null : l.owner;
      if (!(lines.length == 1 && lines[0] === '')) {
        for (var i = 0; i < lines.length; i++) items.push(X.evalExpr(lines[i], ctx));
      }
      l.items = items;
      M.invalidateSnapshot();
      ed.renderLists();
    });
  };

  ed.enableDrop = function (el) {
    if (!el || !M.supportsFiles) return;
    U.addEvent(el, 'dragover', function (e) { U.preventDefault(e); U.addClass(el, 'dragover'); });
    U.addEvent(el, 'dragleave', function () { U.removeClass(el, 'dragover'); });
    U.addEvent(el, 'drop', function (e) {
      e = e || window.event;
      U.preventDefault(e);
      U.removeClass(el, 'dragover');
      if (M.running) return;
      var dt = e.dataTransfer || (window.event && window.event.dataTransfer);
      ed.handleFiles(dt ? dt.files : null);
    });
  };

  ed.handleFiles = function (files) {
    if (!M.supportsFiles || M.running || !files || typeof files.length === 'undefined') return;
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (!f) continue;
      var type = f.type || '';
      if (type.indexOf('image/') !== 0) continue;
      var reader = new FileReader();
      (function (file, rd) {
        rd.onload = function (ev) {
          if (M.running) return;
          var result = (ev && ev.target) ? ev.target.result : this.result;
          if (!result) return;
          ed.addResource(file.name || 'image', result);
        };
        rd.readAsDataURL(file);
      })(f, reader);
    }
  };

  ed.addResource = function (name, dataUrl) {
    if (M.running) return;
    var r = { id: 'r' + (M.nextResourceId++), name: name, dataUrl: dataUrl };
    M.resources.push(r);
    ed.renderResources();
    var a = M.getSelectedActor();
    if (a) { a.image = dataUrl; ed.renderStage(); ed.updateActorUI(); }
    M.invalidateSnapshot();
    ed.updateStatus('изображение загружено');
  };

  ed.renderResources = function () {
    var sel = U.$('resourceSelect');
    if (!sel) return;
    U.clearChildren(sel);
    for (var i = 0; i < M.resources.length; i++) {
      var opt = document.createElement('option');
      opt.value = String(i);
      opt.innerHTML = U.escapeHtml(M.resources[i].name);
      sel.appendChild(opt);
    }
    if (M.resources.length) sel.value = String(M.resources.length - 1);
  };

  ed.makeToggleSection = function (header) {
    return function () {
      var sec = header.parentNode;
      if (sec && U.hasClass(sec, 'section')) U.toggleClass(sec, 'collapsed');
    };
  };

  ed.initCollapsible = function () {
    var divs = document.getElementsByTagName('div');
    for (var i = 0; i < divs.length; i++) {
      if (U.hasClass(divs[i], 'collapsible')) U.addEvent(divs[i], 'click', ed.makeToggleSection(divs[i]));
    }
  };

  /* ============================================================
     Boot
     ============================================================ */

  function boot() {
    applyView();
    bindViewportGestures();
    notifyView();
  }

  boot();
  setTimeout(boot, 120);
  setTimeout(boot, 600);

})(window.PS = window.PS || {});