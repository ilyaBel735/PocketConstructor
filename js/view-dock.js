/* ============================================================
   Pocket Slop — view-dock.js
   Постоянная панель вида: масштаб, жесты, стыковка, сетка,
   плотность, направляющие, звук, выравнивание, экспорт.
   ============================================================ */

(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;

  if (!U || !M || !ed || !ed.getView) return;
  if (M.__psViewDock) return;
  M.__psViewDock = true;

  var dock = PS.viewDock = {};
  var root = null, scroller = null;
  var refs = {};
  var styleEl = null;
  var syncing = false;

  function mobile() { return document.body && U.hasClass(document.body, 'mobile'); }
  function pct(v) { return Math.round(v * 100) + '%'; }

  /* ---------- styles ---------- */

  function injectStyles() {
    if (document.getElementById('ps-dock-style')) return;
    var css = [
      '#psViewDock {',
      '  position: fixed; left: 0; right: 0; bottom: 0; z-index: 1180;',
      '  display: flex; align-items: stretch; gap: 0;',
      '  background: linear-gradient(180deg, rgba(20,24,33,0.97), rgba(10,12,17,0.99));',
      '  border-top: 1px solid #2b3346;',
      '  box-shadow: 0 -14px 40px rgba(0,0,0,0.5);',
      '  font: 12px Tahoma, Verdana, sans-serif; color: #d5d8df;',
      '}',
      'body.mobile #psViewDock { bottom: calc(56px + env(safe-area-inset-bottom)); }',
      '#psViewDock .ps-dock-tag {',
      '  flex: 0 0 auto; display: flex; flex-direction: column; justify-content: center;',
      '  gap: 3px; padding: 8px 12px;',
      '  background: linear-gradient(160deg, rgba(122,162,247,0.18), rgba(181,139,61,0.14));',
      '  border-right: 1px solid #2b3346;',
      '}',
      '#psViewDock .ps-dock-tag b { color: #ffe7b8; font-size: 11px; letter-spacing: 1.2px; }',
      '#psViewDock .ps-dock-tag i { color: #8e96a5; font-size: 10px; font-style: normal; }',
      '#psViewDock .ps-dock-scroll {',
      '  flex: 1 1 auto; display: flex; align-items: center; gap: 10px;',
      '  padding: 8px 12px; overflow-x: auto; overflow-y: hidden;',
      '  -webkit-overflow-scrolling: touch;',
      '}',
      '#psViewDock .ps-dock-scroll::-webkit-scrollbar { height: 9px; }',
      '#psViewDock .ps-dock-scroll::-webkit-scrollbar-track { background: #0a0c11; }',
      '#psViewDock .ps-dock-scroll::-webkit-scrollbar-thumb {',
      '  background: linear-gradient(90deg,#31415c,#3f5473); border-radius: 6px; border: 2px solid #0a0c11; }',
      '#psViewDock .ps-dock-scroll::-webkit-scrollbar-thumb:hover { background: linear-gradient(90deg,#4776b7,#7aa2f7); }',
      '#psViewDock .ps-dock-scroll { scrollbar-width: thin; scrollbar-color: #3f5473 #0a0c11; }',
      '.ps-ctl {',
      '  flex: 0 0 auto; display: flex; flex-direction: column; gap: 4px;',
      '  padding: 6px 10px; border: 1px solid #262e3e; border-radius: 10px;',
      '  background: rgba(14,17,24,0.72);',
      '}',
      '.ps-ctl.ps-zoom { position: sticky; left: 0; z-index: 3; background: #131722; border-color: #3a4763; }',
      '.ps-ctl-l { display: flex; align-items: center; gap: 6px; color: #8e96a5; font-size: 10px;',
      '  text-transform: uppercase; letter-spacing: 0.5px; white-space: nowrap; }',
      '.ps-ctl-l b { color: #cfd8ff; font-size: 11px; letter-spacing: 0; text-transform: none; }',
      '.ps-ctl-r { display: flex; align-items: center; gap: 6px; }',
      '.ps-dock-btn {',
      '  min-width: 28px; min-height: 28px; padding: 4px 8px; border-radius: 7px;',
      '  border: 1px solid #34405d; background: rgba(29,36,51,0.9); color: #dce5ff;',
      '  cursor: pointer; font: bold 12px Tahoma, Verdana, sans-serif; white-space: nowrap;',
      '}',
      '.ps-dock-btn:hover { background: rgba(45,56,80,0.98); color: #fff; border-color: #4776b7; }',
      '.ps-dock-btn:active { transform: translateY(1px); }',
      '.ps-dock-btn.gold { border-color: rgba(181,139,61,0.6); background: rgba(181,139,61,0.18); color: #ffe7b8; }',
      '.ps-dock-btn.gold:hover { background: rgba(181,139,61,0.34); }',
      '.ps-dock-btn.danger { border-color: #7a3f48; background: rgba(93,47,53,0.7); color: #ffb3aa; }',
      '.ps-dock-btn.danger:hover { background: rgba(107,54,62,0.92); }',
      '.ps-dock-btn[disabled] { opacity: 0.4; cursor: default; }',
      '.ps-dock-range {',
      '  -webkit-appearance: none; appearance: none; width: 108px; height: 20px;',
      '  background: transparent; cursor: pointer; margin: 0;',
      '}',
      '.ps-dock-range::-webkit-slider-runnable-track {',
      '  height: 5px; border-radius: 4px;',
      '  background: linear-gradient(90deg,#315f9d,#7aa2f7,#b58b3d);',
      '}',
      '.ps-dock-range::-webkit-slider-thumb {',
      '  -webkit-appearance: none; width: 16px; height: 16px; margin-top: -6px;',
      '  border-radius: 50%; background: #e6ebf7; border: 2px solid #4776b7;',
      '  box-shadow: 0 2px 8px rgba(0,0,0,0.5);',
      '}',
      '.ps-dock-range::-moz-range-track { height: 5px; border-radius: 4px;',
      '  background: linear-gradient(90deg,#315f9d,#7aa2f7,#b58b3d); }',
      '.ps-dock-range::-moz-range-thumb { width: 14px; height: 14px; border-radius: 50%;',
      '  background: #e6ebf7; border: 2px solid #4776b7; }',
      '.ps-dock-sel {',
      '  min-height: 28px; padding: 4px 6px; border-radius: 7px;',
      '  border: 1px solid #34405d; background: #10131a; color: #dce5ff;',
      '  font: 11px Tahoma, Verdana, sans-serif; cursor: pointer;',
      '}',
      '.ps-dock-chk { display: flex; align-items: center; gap: 5px; cursor: pointer;',
      '  color: #c7cedd; font-size: 11px; white-space: nowrap; }',
      '.ps-dock-chk input { margin: 0; width: 15px; height: 15px; cursor: pointer; }',
      '.ps-dock-val { min-width: 40px; text-align: right; color: #ffe7b8; font-size: 11px;',
      '  font-family: Consolas, "Courier New", monospace; }',
      '.ps-dock-sep { flex: 0 0 auto; width: 1px; align-self: stretch; background: #262e3e; margin: 2px 2px; }',
      '@media (max-width: 700px) {',
      '  #psViewDock .ps-dock-tag { padding: 6px 9px; }',
      '  #psViewDock .ps-dock-tag i { display: none; }',
      '  #psViewDock .ps-dock-scroll { padding: 6px 8px; gap: 8px; }',
      '  .ps-ctl { padding: 5px 8px; }',
      '  .ps-dock-range { width: 92px; }',
      '  .ps-dock-btn { min-height: 32px; min-width: 32px; }',
      '}'
    ].join('\n');

    var st = document.createElement('style');
    st.id = 'ps-dock-style';
    st.type = 'text/css';
    if (st.styleSheet) st.styleSheet.cssText = css;
    else st.appendChild(document.createTextNode(css));
    document.head.appendChild(st);
  }

  function ensureLayoutStyle() {
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'ps-dock-layout';
      styleEl.type = 'text/css';
      document.head.appendChild(styleEl);
    }
    var h = root ? root.offsetHeight : 72;
    var css;
    if (mobile()) {
      css = [
        'body.mobile #workspaceWrap { bottom: calc(56px + ' + h + 'px + env(safe-area-inset-bottom)) !important; }',
        'body.mobile #palette, body.mobile #inspector { bottom: calc(56px + ' + h + 'px + env(safe-area-inset-bottom)) !important; }',
        'body.mobile #sectionStage:not(.hidden) { bottom: calc(56px + ' + h + 'px + env(safe-area-inset-bottom)) !important; }',
        '.ps-block-menu { bottom: calc(56px + ' + h + 'px + env(safe-area-inset-bottom)) !important; }',
        '#psToast { bottom: calc(72px + ' + h + 'px) !important; }',
        '#psMobileControls { bottom: calc(56px + ' + h + 'px + env(safe-area-inset-bottom)) !important; }'
      ].join('\n');
      if (ed.setDockTail) ed.setDockTail(24);
    } else {
      css = [
        '#workspaceWrap { scroll-padding-bottom: ' + h + 'px; }',
        '.ps-block-menu { max-height: calc(100vh - ' + (h + 70) + 'px); overflow-y: auto; }',
        '#psToast { bottom: ' + (h + 18) + 'px !important; }'
      ].join('\n');
      if (ed.setDockTail) ed.setDockTail(h + 24);
    }
    if (styleEl.styleSheet) styleEl.styleSheet.cssText = css;
    else {
      U.clearChildren(styleEl);
      styleEl.appendChild(document.createTextNode(css));
    }
  }

  /* ---------- control builders ---------- */

  function group(label, valueId) {
    var g = document.createElement('div');
    g.className = 'ps-ctl';
    var l = document.createElement('div');
    l.className = 'ps-ctl-l';
    l.innerHTML = '<span>' + U.escapeHtml(label) + '</span>' +
      (valueId ? '<b id="' + valueId + '"></b>' : '');
    var r = document.createElement('div');
    r.className = 'ps-ctl-r';
    g.appendChild(l); g.appendChild(r);
    return { box: g, row: r, label: l };
  }

  function btn(row, text, cls, fn, title) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ps-dock-btn' + (cls ? ' ' + cls : '');
    b.innerHTML = U.escapeHtml(text);
    if (title) b.title = title;
    U.addEvent(b, 'click', function (e) {
      e = e || window.event;
      U.preventDefault(e);
      fn();
    });
    row.appendChild(b);
    return b;
  }

  function range(row, min, max, step, get, set) {
    var i = document.createElement('input');
    i.type = 'range';
    i.className = 'ps-dock-range';
    i.min = min; i.max = max; i.step = step;
    i.value = get();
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
    i.type = 'checkbox';
    i.checked = !!get();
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

  function sep() {
    var d = document.createElement('div');
    d.className = 'ps-dock-sep';
    return d;
  }

  /* ---------- build ---------- */

  function build() {
    if (root) return;
    injectStyles();

    root = document.createElement('div');
    root.id = 'psViewDock';
    root.className = 'ps-dock';

    var tag = document.createElement('div');
    tag.className = 'ps-dock-tag';
    tag.innerHTML = '<b>ВИД</b><i>масштаб · жесты</i>';
    root.appendChild(tag);

    scroller = document.createElement('div');
    scroller.className = 'ps-dock-scroll';
    root.appendChild(scroller);

    /* 1 — масштаб */
    var g1 = group('Масштаб', 'psDockZoomVal');
    g1.box.className += ' ps-zoom';
    btn(g1.row, '−', '', function () { ed.zoomBy(0.9); }, 'Уменьшить');
    refs.zoom = range(g1.row, 40, 200, 1,
      function () { return Math.round(ed.getView().scale * 100); },
      function (v) { ed.setView({ scale: v / 100 }); });
    btn(g1.row, '+', '', function () { ed.zoomBy(1.1); }, 'Увеличить');
    refs.zoomPreset = sel(g1.row, [
      ['fit', 'Вписать'], ['50', '50%'], ['75', '75%'], ['100', '100%'], ['125', '125%'], ['150', '150%'], ['200', '200%']
    ], function () { return '100'; }, function (v) {
      if (v === 'fit') ed.fitBlocks();
      else ed.setView({ scale: Number(v) / 100 });
    });
    scroller.appendChild(g1.box);
    scroller.appendChild(sep());

    /* 2 — захват */
    var g2 = group('Захват стека', 'psDockHoldVal');
    refs.grab = sel(g2.row, [['hold', 'Долгое нажатие'], ['instant', 'Сразу']],
      function () { return ed.getView().grabMode; },
      function (v) { ed.setView({ grabMode: v }); });
    refs.hold = range(g2.row, 100, 700, 20,
      function () { return ed.getView().holdMs; },
      function (v) { ed.setView({ holdMs: v }); });
    scroller.appendChild(g2.box);

    /* 3 — палец */
    var g3 = group('Палец');
    refs.pan = chk(g3.row, 'Панорама', function () { return ed.getView().panFinger; },
      function (v) { ed.setView({ panFinger: v }); });
    refs.pinch = chk(g3.row, 'Щипок', function () { return ed.getView().pinch; },
      function (v) { ed.setView({ pinch: v }); });
    scroller.appendChild(g3.box);

    /* 4 — автопрокрутка */
    var g4 = group('Автопрокрутка', 'psDockSpeedVal');
    refs.auto = chk(g4.row, 'У края', function () { return ed.getView().autoscroll; },
      function (v) { ed.setView({ autoscroll: v }); });
    refs.speed = range(g4.row, 4, 48, 2,
      function () { return ed.getView().aspeed; },
      function (v) { ed.setView({ aspeed: v }); });
    scroller.appendChild(g4.box);
    scroller.appendChild(sep());

    /* 5 — стыковка */
    var g5 = group('Стыковка', 'psDockSnapVal');
    refs.snap = chk(g5.row, 'Магнит', function () { return ed.getView().snap; },
      function (v) { ed.setView({ snap: v }); });
    refs.snapR = range(g5.row, 14, 80, 2,
      function () { return ed.getView().snapRadius; },
      function (v) { ed.setView({ snapRadius: v }); });
    scroller.appendChild(g5.box);

    /* 6 — сетка */
    var g6 = group('Сетка', 'psDockGridVal');
    refs.grid = chk(g6.row, 'Показать', function () { return ed.getView().grid; },
      function (v) { ed.setView({ grid: v }); });
    refs.gridSize = sel(g6.row, [['20', '20'], ['40', '40'], ['60', '60'], ['80', '80'], ['120', '120']],
      function () { return String(ed.getView().gridSize); },
      function (v) { ed.setView({ gridSize: Number(v) }); });
    scroller.appendChild(g6.box);

    /* 7 — плотность и направляющие */
    var g7 = group('Оформление');
    refs.compact = chk(g7.row, 'Компактные', function () { return ed.getView().compact; },
      function (v) { ed.setView({ compact: v }); });
    refs.guides = chk(g7.row, 'Направляющие', function () { return ed.getView().guides; },
      function (v) { ed.setView({ guides: v }); });
    scroller.appendChild(g7.box);

    /* 8 — звук */
    var g8 = group('Звук');
    refs.sound = chk(g8.row, 'Отклик', function () { return ed.getView().sound; },
      function (v) { ed.setView({ sound: v }); if (v) ed.blip('tick'); });
    scroller.appendChild(g8.box);
    scroller.appendChild(sep());

    /* 9 — действия */
    var g9 = group('Действия');
    btn(g9.row, 'Выровнять', 'gold', function () {
      if (!ed.tidyStacks()) toast('Нет стеков для выравнивания');
      sync();
    }, 'Разложить стеки актёра по колонкам');
    refs.undo = btn(g9.row, 'Отменить', '', function () {
      if (!ed.undoTidy()) toast('Нечего отменять');
      sync();
    }, 'Вернуть прежние позиции');
    btn(g9.row, 'К блокам', '', function () {
      if (PS.actorFocus && PS.actorFocus.focusActorBlocks) {
        PS.actorFocus.focusActorBlocks(M.selectedActorId);
        ed.blip('tick');
      }
    }, 'Прокрутить к блокам актёра');
    btn(g9.row, 'Сброс', 'danger', function () {
      ed.resetView();
      toast('Вид сброшен');
    }, 'Вернуть настройки вида по умолчанию');
    btn(g9.row, 'Экспорт', '', exportView, 'Скачать настройки вида JSON');
    scroller.appendChild(g9.box);

    document.body.appendChild(root);
  }

  function toast(msg) {
    if (PS.qol && PS.qol.toast) PS.qol.toast(msg);
    else ed.updateStatus(msg);
  }

  function exportView() {
    var data = {
      format: 'pocket-slop-view',
      version: 1,
      exportedAt: (new Date()).toISOString(),
      view: ed.getView()
    };
    var text = JSON.stringify(data, null, 2);
    try {
      if (window.Blob && window.URL && URL.createObjectURL) {
        var url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
        var a = document.createElement('a');
        a.href = url;
        a.download = 'pocket-slop-view.json';
        a.style.display = 'none';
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
    try {
      window.prompt('Настройки вида — скопируй:', text);
    } catch (e2) {
      toast('Экспорт недоступен');
    }
  }

  /* ---------- sync ---------- */

  function sync() {
    if (!root) return;
    syncing = true;
    var v = ed.getView();

    refs.zoom.value = Math.round(v.scale * 100);
    var zv = U.$('psDockZoomVal'); if (zv) zv.innerHTML = pct(v.scale);

    refs.grab.value = v.grabMode;
    refs.hold.value = v.holdMs;
    refs.hold.disabled = v.grabMode === 'instant' || !v.panFinger;
    var hv = U.$('psDockHoldVal');
    if (hv) hv.innerHTML = (v.grabMode === 'instant' || !v.panFinger) ? 'сразу' : (v.holdMs + ' мс');

    refs.pan.checked = !!v.panFinger;
    refs.pinch.checked = !!v.pinch;

    refs.auto.checked = !!v.autoscroll;
    refs.speed.value = v.aspeed;
    refs.speed.disabled = !v.autoscroll;
    var sv = U.$('psDockSpeedVal'); if (sv) sv.innerHTML = v.autoscroll ? (v.aspeed + ' px') : 'выкл';

    refs.snap.checked = !!v.snap;
    refs.snapR.value = v.snapRadius;
    refs.snapR.disabled = !v.snap;
    var snv = U.$('psDockSnapVal'); if (snv) snv.innerHTML = v.snap ? (v.snapRadius + ' px') : 'выкл';

    refs.grid.checked = !!v.grid;
    refs.gridSize.value = String(v.gridSize);
    refs.gridSize.disabled = !v.grid;
    var gv = U.$('psDockGridVal'); if (gv) gv.innerHTML = v.grid ? (v.gridSize + ' px') : 'выкл';

    refs.compact.checked = !!v.compact;
    refs.guides.checked = !!v.guides;
    refs.sound.checked = !!v.sound;

    refs.undo.disabled = !ed.canUndoTidy || !ed.canUndoTidy();

    syncSoundBtn();
    syncing = false;
    ensureLayoutStyle();
  }

  /* ---------- global sound button (top) ---------- */

  var soundBtn = null;

  function syncSoundBtn() {
    if (!soundBtn) return;
    var on = !!ed.getView().sound;
    soundBtn.innerHTML = on ? '🔊 Звук' : '🔇 Тихо';
    soundBtn.title = on ? 'Выключить весь звук интерфейса' : 'Включить звук интерфейса';
    if (on) U.removeClass(soundBtn, 'off'); else U.addClass(soundBtn, 'off');
  }

  function ensureSoundBtn() {
    if (soundBtn && U.$('psSoundToggle')) return;
    var topbar = U.$('topbar');
    var host = topbar || document.body;
    soundBtn = document.createElement('button');
    soundBtn.id = 'psSoundToggle';
    soundBtn.type = 'button';
    soundBtn.className = 'ps-sound-btn';
    var status = U.$('status');
    if (topbar && status && status.parentNode === topbar) topbar.insertBefore(soundBtn, status);
    else host.appendChild(soundBtn);
    U.addEvent(soundBtn, 'click', function (e) {
      e = e || window.event;
      U.preventDefault(e);
      var next = !ed.getView().sound;
      ed.setView({ sound: next });
      if (next) ed.blip('tick');
      toast(next ? 'Звук включён' : 'Звук выключен');
    });
    syncSoundBtn();
  }

  /* ---------- init ---------- */

  function init() {
    build();
    ensureSoundBtn();
    sync();
  }

  ed.onViewChange(function () { if (!syncing) sync(); });

  U.addEvent(window, 'resize', function () {
    setTimeout(function () { ensureLayoutStyle(); }, 60);
  });

  init();
  setTimeout(init, 150);
  setTimeout(function () { init(); ensureLayoutStyle(); }, 700);

  dock.refresh = sync;
  dock.height = function () { return root ? root.offsetHeight : 0; };

})(window.PS = window.PS || {});