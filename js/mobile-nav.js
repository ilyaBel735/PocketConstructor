/* ============================================================
   Pocket Slop — mobile-nav.js
   Компактная нижняя навигация мобильной версии.
   Владеет геометрией: nav → dock → drawers → workspace.
   Загружать ПОСЛЕДНИМ, после gesture-core.js.
   ============================================================ */

(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;

  if (!U || !M || !ed) return;
  if (M.__psMobileNavV2) return;

  var root = U.$('bottomNav');
  if (!root) return;

  M.__psMobileNavV2 = true;

  var nav = PS.mobileNav = {};

  var NAV_H = 44;
  var styleEl = null;
  var layoutEl = null;
  var buttons = {};
  var activeId = null;
  var lastTouchAct = 0;
  var touchMark = null;
  var layoutTimer = null;
  var observers = [];

  var ITEMS = [
    {
      id: 'blocks', label: 'Блоки', hue: '#7aa2f7',
      icon: '<path d="M2.5 4h11M2.5 8h11M2.5 12h7"/>'
    },
    {
      id: 'project', label: 'Проект', hue: '#b58b3d',
      icon: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M8 2.5v11"/>'
    },
    {
      id: 'stage', label: 'Сцена', hue: '#4d7c5f',
      icon: '<rect x="2" y="3" width="12" height="8.5" rx="1.5"/><path d="M6 13.5h4"/>'
    },
    {
      id: 'custom', label: 'Блок', hue: '#7a5ea8', domId: 'createCustomBlockBtn',
      icon: '<path d="M3 5.5h3.2l1-2h3.6l1 2H13v7H3z"/>'
    },
    {
      id: 'close', label: 'Область', hue: '#8e96a5',
      icon: '<path d="M2.5 8h9M8.5 4.5 12 8l-3.5 3.5"/>'
    }
  ];

  function now() { return Date.now ? Date.now() : +new Date(); }

  function toast(msg) {
    if (PS.qol && PS.qol.toast) PS.qol.toast(msg);
    else if (ed.updateStatus) ed.updateStatus(msg);
  }

  function blip() {
    if (ed.blip) ed.blip('tick');
    if (navigator.vibrate) { try { navigator.vibrate(8); } catch (e) {} }
  }

  /* ============================================================
     Стили панели
     ============================================================ */

  function injectStyles() {
    if (document.getElementById('ps-nav-style')) return;

    var css = [
      'html body.mobile #bottomNav {',
      '  position: fixed; left: 0; right: 0; bottom: 0;',
      '  display: flex; align-items: stretch; gap: 0;',
      '  width: 100%; max-width: 100%; overflow: hidden;',
      '  box-sizing: border-box;',
      '  background: linear-gradient(180deg, rgba(21,25,34,0.99), rgba(9,11,16,0.99));',
      '  border-top: 1px solid #2b3346;',
      '  box-shadow: 0 -6px 20px rgba(0,0,0,0.45);',
      '  z-index: 1190;',
      '  -webkit-tap-highlight-color: rgba(0,0,0,0);',
      '}',

      'html body.mobile #bottomNav .ps-nav-btn {',
      '  position: relative;',
      '  flex: 1 1 0; min-width: 0;',
      '  display: flex; align-items: center; justify-content: center; gap: 4px;',
      '  height: 100%; margin: 0; padding: 0 3px;',
      '  border: 0; border-right: 1px solid rgba(38,46,62,0.9);',
      '  border-radius: 0; background: transparent;',
      '  color: #8e96a5; cursor: pointer;',
      '  font: 10px Tahoma, Verdana, sans-serif;',
      '  font-size: clamp(9px, 2.55vw, 11px);',
      '  line-height: 1; white-space: nowrap;',
      '  touch-action: manipulation;',
      '  transition: background 0.14s ease, color 0.14s ease;',
      '}',
      'html body.mobile #bottomNav .ps-nav-btn:last-child { border-right: 0; }',

      'html body.mobile #bottomNav .ps-nav-btn::before {',
      '  content: ""; position: absolute; left: 6px; right: 6px; top: 0;',
      '  height: 2px; border-radius: 0 0 3px 3px;',
      '  background: transparent; transition: background 0.16s ease;',
      '}',

      'html body.mobile #bottomNav .ps-nav-ico {',
      '  flex: 0 0 auto; width: 13px; height: 13px;',
      '  display: block; color: currentColor;',
      '}',
      'html body.mobile #bottomNav .ps-nav-ico svg { display: block; width: 13px; height: 13px; }',

      'html body.mobile #bottomNav .ps-nav-lbl {',
      '  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;',
      '  letter-spacing: 0.2px;',
      '}',

      'html body.mobile #bottomNav .ps-nav-btn:hover { color: #c7cedd; background: rgba(122,162,247,0.06); }',
      'html body.mobile #bottomNav .ps-nav-btn:active { transform: translateY(1px); }',
      'html body.mobile #bottomNav .ps-nav-btn.ps-hit { background: rgba(122,162,247,0.14); }',

      'html body.mobile #bottomNav .ps-nav-btn.ps-on { color: #ffffff; }',
      'html body.mobile #bottomNav .ps-nav-btn.ps-on::before { background: var(--ps-nav-hue); }',
      'html body.mobile #bottomNav .ps-nav-btn.ps-on .ps-nav-ico { color: var(--ps-nav-hue); }',

      'html body.mobile #bottomNav .ps-nav-btn[data-nav="blocks"].ps-on { background: rgba(122,162,247,0.13); }',
      'html body.mobile #bottomNav .ps-nav-btn[data-nav="project"].ps-on { background: rgba(181,139,61,0.13); }',
      'html body.mobile #bottomNav .ps-nav-btn[data-nav="stage"].ps-on { background: rgba(77,124,95,0.14); }',
      'html body.mobile #bottomNav .ps-nav-btn[data-nav="custom"].ps-on { background: rgba(122,94,168,0.15); }',
      'html body.mobile #bottomNav .ps-nav-btn[data-nav="close"].ps-on { background: rgba(142,150,165,0.10); }',

      'html body.mobile #bottomNav .ps-nav-btn:focus-visible {',
      '  outline: 2px solid #7aa2f7; outline-offset: -2px;',
      '}',

      '@media (max-width: 320px) {',
      '  html body.mobile #bottomNav .ps-nav-ico { display: none; }',
      '  html body.mobile #bottomNav .ps-nav-btn { padding: 0 2px; }',
      '}'
    ].join('\n');

    styleEl = document.createElement('style');
    styleEl.id = 'ps-nav-style';
    styleEl.type = 'text/css';
    if (styleEl.styleSheet) styleEl.styleSheet.cssText = css;
    else styleEl.appendChild(document.createTextNode(css));
    document.head.appendChild(styleEl);
  }

  /* ============================================================
     Геометрия: nav → dock → drawers → workspace
    Specificity выше, чем у gesture-core, поэтому побеждает всегда.
     ============================================================ */

  function dockHeight() {
    var d = U.$('psViewDock');
    if (!d) return 0;
    var h = d.offsetHeight || 0;
    return h > 0 && h < 200 ? h : 0;
  }

  function applyLayout() {
    if (!layoutEl) {
      layoutEl = document.createElement('style');
      layoutEl.id = 'ps-nav-layout';
      layoutEl.type = 'text/css';
      document.head.appendChild(layoutEl);
    }

    var dh = dockHeight();
    var safe = 'env(safe-area-inset-bottom, 0px)';
    var navBase = 'calc(' + NAV_H + 'px + ' + safe + ')';
    var stack = 'calc(' + NAV_H + 'px + ' + dh + 'px + ' + safe + ')';

    var css = [
      'html body.mobile #bottomNav {',
      '  height: ' + navBase + ' !important;',
      '  min-height: ' + navBase + ' !important;',
      '  padding-bottom: ' + safe + ' !important;',
      '  box-sizing: border-box !important;',
      '}',
      'html body.mobile #psViewDock { bottom: ' + navBase + ' !important; }',
      'html body.mobile #workspaceWrap { bottom: ' + stack + ' !important; }',
      'html body.mobile #palette { bottom: ' + stack + ' !important; }',
      'html body.mobile #inspector { bottom: ' + stack + ' !important; }',
      'html body.mobile #sectionStage:not(.hidden) { bottom: ' + stack + ' !important; }',
      'html body.mobile .ps-block-menu { bottom: ' + stack + ' !important; }',
      'html body.mobile #psMobileControls { bottom: ' + stack + ' !important; }',
      'html body.mobile #psToast { bottom: calc(' + NAV_H + 'px + ' + dh + 'px + 14px + ' + safe + ') !important; }',
      'html body.mobile #psGrabHint, html body.mobile #psScrollHint { z-index: 3200; }'
    ].join('\n');

    if (layoutEl.styleSheet) layoutEl.styleSheet.cssText = css;
    else {
      U.clearChildren(layoutEl);
      layoutEl.appendChild(document.createTextNode(css));
    }

    if (ed.setDockTail) ed.setDockTail(24);
  }

  function scheduleLayout() {
    if (layoutTimer) clearTimeout(layoutTimer);
    layoutTimer = setTimeout(function () {
      layoutTimer = null;
      applyLayout();
    }, 60);
  }

  /* ============================================================
     Построение панели
     ============================================================ */

  function svg(path) {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" ' +
      'stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      path + '</svg>';
  }

  function build() {
    if (!U.hasClass(document.body, 'mobile')) U.addClass(document.body, 'mobile');

    injectStyles();

    var html = '';
    for (var i = 0; i < ITEMS.length; i++) {
      var it = ITEMS[i];
      html +=
        '<button type="button" class="ps-nav-btn" data-nav="' + it.id + '"' +
        (it.domId ? ' id="' + it.domId + '"' : '') +
        ' style="--ps-nav-hue:' + it.hue + '"' +
        ' title="' + U.escapeHtml(it.label) + '" aria-label="' + U.escapeHtml(it.label) + '">' +
          '<span class="ps-nav-ico">' + svg(it.icon) + '</span>' +
          '<span class="ps-nav-lbl">' + U.escapeHtml(it.label) + '</span>' +
        '</button>';
    }

    root.innerHTML = html;

    buttons = {};
    var kids = root.children;
    for (var k = 0; k < kids.length; k++) {
      var id = kids[k].getAttribute('data-nav');
      if (id) buttons[id] = kids[k];
    }

    applyLayout();
    syncActive();
  }

  function prune() {
    var kids = root.children;
    for (var i = kids.length - 1; i >= 0; i--) {
      if (!kids[i].getAttribute || !kids[i].getAttribute('data-nav')) {
        root.removeChild(kids[i]);
      }
    }
  }

  /* ============================================================
     Состояние панелей
     ============================================================ */

  function isOpen(id) {
    var el = U.$(id);
    return !!(el && U.hasClass(el, 'open'));
  }

  function setActive(id) {
    activeId = id;
    for (var key in buttons) {
      if (!Object.prototype.hasOwnProperty.call(buttons, key)) continue;
      if (key === id) U.addClass(buttons[key], 'ps-on');
      else U.removeClass(buttons[key], 'ps-on');
    }
  }

  function syncActive() {
    if (isOpen('palette')) setActive('blocks');
    else if (isOpen('inspector')) setActive('project');
    else setActive(null);
  }

  function closeAll() {
    var p = U.$('palette'), i = U.$('inspector');
    if (p) U.removeClass(p, 'open');
    if (i) U.removeClass(i, 'open');
    setActive(null);
  }

  function toggleDrawer(elId, navId) {
    var el = U.$(elId);
    if (!el) { toast('Панель недоступна'); return; }

    var was = U.hasClass(el, 'open');
    var p = U.$('palette'), i = U.$('inspector');
    if (p) U.removeClass(p, 'open');
    if (i) U.removeClass(i, 'open');

    if (was) {
      setActive(null);
    } else {
      U.addClass(el, 'open');
      setActive(navId);
      if (elId === 'inspector' && ed.updateActorUI) ed.updateActorUI();
    }
  }

  function showStage() {
    var sec = U.$('sectionStage');
    closeAll();
    if (!sec) { toast('Сцена недоступна'); return; }
    if (U.hasClass(sec, 'hidden')) {
      toast('Сцена появится после запуска');
      return;
    }
    setActive('stage');
    U.addClass(sec, 'flash');
    setTimeout(function () {
      U.removeClass(sec, 'flash');
      syncActive();
    }, 700);
  }

  function openCustom() {
    closeAll();
    if (PS.customBlockUI && PS.customBlockUI.open) {
      PS.customBlockUI.open(null);
      return;
    }
    toast('Свои блоки не загружены');
  }

  function act(id) {
    if (id === 'blocks') toggleDrawer('palette', 'blocks');
    else if (id === 'project') toggleDrawer('inspector', 'project');
    else if (id === 'stage') showStage();
    else if (id === 'custom') openCustom();
    else closeAll();
    blip();
  }

  /* ============================================================
     Обработчики — панель владеет ими сама
     ============================================================ */

  function btnFrom(target) {
    var el = target, g = 0;
    while (el && el.nodeType === 1 && g < 6) {
      if (el === root) return null;
      var id = el.getAttribute && el.getAttribute('data-nav');
      if (id) return el;
      el = el.parentNode; g++;
    }
    return null;
  }

  function hit(btn) {
    U.addClass(btn, 'ps-hit');
    setTimeout(function () { U.removeClass(btn, 'ps-hit'); }, 200);
  }

  function bind() {
    if (root.psNavBoundV2) return;
    root.psNavBoundV2 = true;

    root.addEventListener('touchstart', function (e) {
      var t = e.touches && e.touches[0];
      touchMark = t ? { x: t.clientX, y: t.clientY } : null;
    }, true);

    root.addEventListener('touchend', function (e) {
      var btn = btnFrom(e.target);
      if (!btn) return;
      var t = e.changedTouches && e.changedTouches[0];
      if (touchMark && t) {
        var dx = Math.abs(t.clientX - touchMark.x);
        var dy = Math.abs(t.clientY - touchMark.y);
        if (dx > 12 || dy > 12) { touchMark = null; return; }
      }
      touchMark = null;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      lastTouchAct = now();
      hit(btn);
      act(btn.getAttribute('data-nav'));
    }, true);

    root.addEventListener('touchcancel', function () { touchMark = null; }, true);

    root.addEventListener('click', function (e) {
      var btn = btnFrom(e.target);
      if (!btn) return;
      e.stopPropagation();
      if (e.preventDefault) e.preventDefault();
      if (now() - lastTouchAct < 600) return;
      hit(btn);
      act(btn.getAttribute('data-nav'));
    }, true);

    root.addEventListener('contextmenu', function (e) {
      if (e.preventDefault) e.preventDefault();
    }, true);
  }

  function watchDrawers() {
    if (!window.MutationObserver) return;
    var ids = ['palette', 'inspector'];
    for (var i = 0; i < ids.length; i++) {
      var el = U.$(ids[i]);
      if (!el || el.psNavWatched) continue;
      el.psNavWatched = true;
      var mo = new MutationObserver(function () { syncActive(); });
      mo.observe(el, { attributes: true, attributeFilter: ['class'] });
      observers.push(mo);
    }
  }

  function watchDock() {
    var d = U.$('psViewDock');
    if (!d || d.psNavWatched) return;
    d.psNavWatched = true;
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function () { scheduleLayout(); });
      ro.observe(d);
      observers.push(ro);
    }
  }

  /* ============================================================
     Boot
     ============================================================ */

  function boot() {
    prune();
    if (!buttons.blocks || !buttons.close) build();
    bind();
    watchDrawers();
    watchDock();
    applyLayout();
    syncActive();
  }

  build();
  boot();

  if (ed.onViewChange) ed.onViewChange(function () { applyLayout(); });

  var rz = null;
  U.addEvent(window, 'resize', function () {
    if (rz) clearTimeout(rz);
    rz = setTimeout(function () { rz = null; boot(); }, 140);
  });
  U.addEvent(window, 'orientationchange', function () {
    setTimeout(boot, 220);
  });

  setTimeout(boot, 120);
  setTimeout(boot, 450);
  setTimeout(function () { boot(); applyLayout(); }, 1000);
  setTimeout(function () { prune(); applyLayout(); }, 2200);

  nav.refresh = function () { boot(); };
  nav.closeAll = closeAll;
  nav.height = function () { return NAV_H; };

})(window.PS = window.PS || {});