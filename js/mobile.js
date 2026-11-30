(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;

  if (!U || !M || !ed) return;

  var supportsPassive = false;
  try {
    var opts = Object.defineProperty({}, 'passive', { get: function () { supportsPassive = true; } });
    window.addEventListener('psPassiveTest', null, opts);
    window.removeEventListener('psPassiveTest', null, opts);
  } catch (e) {}

  function addTouch(el, type, fn) {
    if (!el || !el.addEventListener) return;
    if (supportsPassive && (type === 'touchstart' || type === 'touchmove')) {
      el.addEventListener(type, fn, { passive: false });
    } else {
      el.addEventListener(type, fn, false);
    }
  }

  function status(t) { if (ed.updateStatus) ed.updateStatus(t); }
  function markTouch() { if (ed.markTouch) ed.markTouch(); }

  /* ---------- актёры на сцене ---------- */

  function pressActor(a) {
    if (!M.running || !a || a.pressed) return;
    a.pressed = true;
    if (PS.runtime && PS.runtime.triggerActorPress) PS.runtime.triggerActorPress(a.id);
  }

  function releaseActor(a) {
    if (!a || !a.pressed) return;
    a.pressed = false;
    if (PS.runtime && PS.runtime.triggerActorRelease) PS.runtime.triggerActorRelease(a.id);
  }

  function releaseAll() {
    for (var i = 0; i < M.actors.length; i++) releaseActor(M.actors[i]);
    if (M.mouse) M.mouse.pressed = false;
  }

  ed.createActorDom = function (a) {
    var stage = U.$('stage');
    var visual = document.createElement('div');
    visual.className = 'stage-actor';
    visual.style.touchAction = 'none';

    var img = document.createElement('img'); img.alt = '';
    var fallback = document.createElement('div'); fallback.className = 'fallback';
    visual.appendChild(img); visual.appendChild(fallback);
    var speech = document.createElement('div'); speech.className = 'stage-speech';

    if (stage) { stage.appendChild(visual); stage.appendChild(speech); }

    a.el = visual; a.imgEl = img; a.fallbackEl = fallback; a.speechEl = speech;
    a.__psStyle = null;

    U.addEvent(visual, 'mousedown', function (e) {
      if (!M.running) return;
      if (ed.suppressMouse && ed.suppressMouse()) return;
      U.preventDefault(e || window.event);
      pressActor(a);
    });

    addTouch(visual, 'touchstart', function (e) {
      markTouch();
      if (!M.running) return;
      U.preventDefault(e || window.event);
      pressActor(a);
    });
  };

  /* блоки целиком обслуживает ядро editor.js */
  ed.bindBlockMouse = function (b) { ed.bindBlockPointer(b); };

  /* ---------- панели и нижняя навигация ---------- */

  function setActiveNav(name) {
    var nav = U.$('bottomNav');
    if (!nav) return;
    var bs = nav.getElementsByTagName('button');
    for (var i = 0; i < bs.length; i++) {
      var t = bs[i].getAttribute('data-target');
      if (!t) continue;
      if (name && t == name) U.addClass(bs[i], 'active');
      else U.removeClass(bs[i], 'active');
    }
  }

  function closeDrawers() {
    var p = U.$('palette'), i = U.$('inspector');
    if (p) U.removeClass(p, 'open');
    if (i) U.removeClass(i, 'open');
    setActiveNav(null);
  }

  function toggleDrawer(name) {
    var el = U.$(name);
    if (!el) return;
    if (U.hasClass(el, 'open')) closeDrawers();
    else { closeDrawers(); U.addClass(el, 'open'); setActiveNav(name); }
  }

  function focusStage() {
    var sec = U.$('sectionStage');
    if (!sec) return;
    closeDrawers();
    if (U.hasClass(sec, 'hidden')) { status('сцена появится после запуска'); return; }
    U.addClass(sec, 'flash');
    setTimeout(function () { U.removeClass(sec, 'flash'); }, 700);
  }

  function initNav() {
    var nav = U.$('bottomNav');
    if (!nav || nav.psMobileNav) return;
    nav.psMobileNav = true;
    var bs = nav.getElementsByTagName('button');
    for (var i = 0; i < bs.length; i++) {
      (function (btn) {
        var t = btn.getAttribute('data-target');
        if (!t) return;
        U.addEvent(btn, 'click', function () {
          if (t == 'close') closeDrawers();
          else if (t == 'stage') focusStage();
          else toggleDrawer(t);
        });
      })(bs[i]);
    }
  }

  function bindPaletteAutoClose() {
    var list = U.$('paletteList');
    if (!list || list.psAutoClose) return;
    list.psAutoClose = true;
    U.addEvent(list, 'click', function (e) {
      var t = U.getTarget(e), guard = 0;
      while (t && t != list && guard < 20) {
        if (U.hasClass(t, 'palette-block')) { setTimeout(closeDrawers, 80); return; }
        t = t.parentNode; guard++;
      }
    });
  }

  function bindWorkspaceTapClose() {
    var wrap = U.$('workspaceWrap');
    if (!wrap || wrap.psTapClose) return;
    wrap.psTapClose = true;

    function maybe(e) {
      if (ed.isDragging && ed.isDragging()) return;
      var t = U.getTarget(e);
      if (!t) return;
      if (t.id === 'workspaceWrap' || t.id === 'workspace' || t.id === 'workspaceSizer') closeDrawers();
    }
    U.addEvent(wrap, 'mousedown', maybe);
    addTouch(wrap, 'touchstart', maybe);
  }

  function bindRelease() {
    if (document.psMobileRelease) return;
    document.psMobileRelease = true;
    U.addEvent(document, 'touchend', function () { markTouch(); releaseAll(); });
    U.addEvent(document, 'touchcancel', function () { markTouch(); releaseAll(); });
    U.addEvent(window, 'blur', releaseAll);
  }

  function init() {
    initNav();
    bindPaletteAutoClose();
    bindWorkspaceTapClose();
    bindRelease();
  }

  init();
  setTimeout(init, 200);
  setTimeout(init, 800);

})(window.PS = window.PS || {});