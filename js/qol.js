(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;

  if (!U || !M || !ed) return;
  if (M.__psQolV3) return;
  M.__psQolV3 = true;

  var qol = PS.qol = {};

  var menu = null, menuBlockId = null, lastOpen = 0, armUntil = 0;
  var clipboard = null;
  var toastEl = null, toastTimer = null;
  var searchInput = null, searchTimer = null;

  function now() { return Date.now ? Date.now() : +new Date(); }

  function injectStyles() {
    if (document.getElementById('ps-qol-style')) return;
    var css = [
      '.ps-block-menu {',
      '  position: absolute; display: none; z-index: 1250; min-width: 190px;',
      '  padding: 6px; background: #1b1f29; border: 1px solid #394050;',
      '  border-radius: 10px; box-shadow: 0 14px 40px rgba(0,0,0,0.5);',
      '}',
      '.ps-block-menu .ps-menu-title {',
      '  padding: 4px 8px 7px; color: #8e96a5; font: 11px Tahoma, Verdana, sans-serif;',
      '  border-bottom: 1px solid #262b36; margin-bottom: 4px;',
      '  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;',
      '}',
      '.ps-block-menu button {',
      '  display: block; width: 100%; margin: 3px 0; padding: 8px 10px; text-align: left;',
      '  background: #252a35; border: 1px solid #394050; color: #e8ecf5;',
      '  border-radius: 6px; cursor: pointer; font: 12px Tahoma, Verdana, sans-serif;',
      '}',
      '.ps-block-menu button:hover { background: #303747; }',
      '.ps-block-menu button[data-ps-action="delete"] { background: #5d2f35; border-color: #7a3f48; }',
      '.ps-block-menu button[data-ps-action="delete"]:hover { background: #6b363e; }',
      '.ps-block-menu button[data-ps-action="close"] { background: #20242d; border-color: #303644; color: #aab3c5; }',
      '.ps-block-menu::-webkit-scrollbar { width: 9px; }',
      '.ps-block-menu::-webkit-scrollbar-track { background: #12151d; }',
      '.ps-block-menu::-webkit-scrollbar-thumb { background: #3f5473; border-radius: 6px; border: 2px solid #12151d; }',
      '@media (max-width: 700px) {',
      '  .ps-block-menu { position: fixed; left: 8px; right: 8px; top: auto;',
      '    bottom: calc(56px + env(safe-area-inset-bottom)); min-width: auto; border-radius: 12px; }',
      '  .ps-block-menu button { min-height: 44px; font-size: 13px; padding: 11px 12px; }',
      '}',
      '.ps-palette-search {',
      '  display: block; width: calc(100% - 20px); margin: 8px 10px; box-sizing: border-box;',
      '  min-height: 34px; background: #10131a; border: 1px solid #343b4a; color: #d5d8df;',
      '  border-radius: 6px; padding: 7px 9px; font: 12px Tahoma, Verdana, sans-serif;',
      '}',
      '#psToast {',
      '  position: fixed; left: 50%; bottom: 96px; transform: translateX(-50%);',
      '  z-index: 1300; display: none; max-width: 90%; padding: 9px 13px;',
      '  background: rgba(37,42,53,0.97); border: 1px solid #4776b7; color: #e8ecf5;',
      '  border-radius: 9px; font: 12px Tahoma, Verdana, sans-serif;',
      '  box-shadow: 0 12px 32px rgba(0,0,0,0.45); text-align: center; pointer-events: none;',
      '}',
      '.expr-subtitle { flex: 0 0 100%; width: 100%; box-sizing: border-box; margin: 14px 0 7px; clear: both; }',
      '.expr-subtitle:first-child { margin-top: 0; }',
      '.expr-grid .expr-btn { margin: 4px; }'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'ps-qol-style';
    st.type = 'text/css';
    if (st.styleSheet) st.styleSheet.cssText = css;
    else st.appendChild(document.createTextNode(css));
    document.head.appendChild(st);
  }

  injectStyles();

  function contains(parent, node) {
    while (node) { if (node == parent) return true; node = node.parentNode; }
    return false;
  }

  qol.isInteractive = function (target) {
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
  };

  qol.getBlockEl = function (target) {
    var el = target, guard = 0;
    while (el && el.nodeType == 1 && guard < 25) {
      if (U.hasClass(el, 'block')) return el;
      el = el.parentNode; guard++;
    }
    return null;
  };

  qol.toast = function (msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.id = 'psToast';
      document.body.appendChild(toastEl);
    }
    toastEl.innerHTML = U.escapeHtml(msg);
    toastEl.style.display = 'block';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (toastEl) toastEl.style.display = 'none';
      toastTimer = null;
    }, 1700);
  };

  /* ---------- меню ---------- */

  function ensureMenu() {
    if (menu) return;
    menu = document.createElement('div');
    menu.id = 'psBlockMenu';
    menu.className = 'ps-block-menu';

    var title = document.createElement('div');
    title.className = 'ps-menu-title';
    title.id = 'psBlockMenuTitle';
    menu.appendChild(title);

    var actions = [
      ['duplicate', 'Дублировать'],
      ['copy', 'Копировать'],
      ['paste', 'Вставить'],
      ['help', 'Справка'],
      ['delete', 'Удалить'],
      ['close', 'Закрыть']
    ];

    for (var i = 0; i < actions.length; i++) {
      (function (action, label) {
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('data-ps-action', action);
        b.innerHTML = U.escapeHtml(label);
        U.addEvent(b, 'click', function (e) {
          e = e || window.event;
          if (e.stopPropagation) e.stopPropagation();
          if (e.preventDefault) e.preventDefault();
          if (now() < armUntil) return;
          act(action);
        });
        menu.appendChild(b);
      })(actions[i][0], actions[i][1]);
    }
    document.body.appendChild(menu);
  }

  function place(x, y) {
    if (!menu) return;
    if (window.innerWidth <= 700) {
      menu.style.left = ''; menu.style.top = ''; menu.style.right = ''; menu.style.bottom = '';
      return;
    }
    var mw = menu.offsetWidth || 190, mh = menu.offsetHeight || 220;
    var px = x + 8, py = y + 8;
    if (px + mw > window.innerWidth - 8) px = window.innerWidth - mw - 8;
    if (py + mh > window.innerHeight - 8) py = window.innerHeight - mh - 8;
    if (px < 8) px = 8;
    if (py < 52) py = 52;
    menu.style.left = px + 'px';
    menu.style.top = py + 'px';
  }

  qol.closeMenu = function () {
    if (menu && menu.style.display !== 'none') menu.style.display = 'none';
    menuBlockId = null;
  };

  qol.openMenu = function (id, x, y) {
    if (M.running) return;
    if (!id || !M.blocks[id]) return;
    ensureMenu();
    var t = now();
    if (menuBlockId == id && t - lastOpen < 260) return;
    menuBlockId = id;
    lastOpen = t;
    armUntil = (ed.suppressMouse && ed.suppressMouse()) ? (t + 420) : 0;

    var b = M.blocks[id], def = M.BLOCK_DEFS[b.defId];
    var label = def ? ed.plainLabel(def) : b.defId;
    if (label.length > 34) label = label.substring(0, 34) + '…';
    var te = U.$('psBlockMenuTitle');
    if (te) te.innerHTML = U.escapeHtml(label);

    menu.style.display = 'block';
    place(x, y);
  };

  function act(action) {
    var id = menuBlockId;
    qol.closeMenu();
    if (!id || M.running) return;
    if (action == 'duplicate') qol.duplicateStack(id);
    else if (action == 'copy') qol.copyStack(id);
    else if (action == 'paste') {
      if (!clipboard) { qol.toast('Буфер пуст'); return; }
      var b = M.blocks[id];
      qol.pasteStack(clipboard, b ? b.x + 30 : 100, b ? b.y + 30 : 100);
    } else if (action == 'help') {
      if (PS.help && PS.help.openBlock) PS.help.openBlock(id);
      else qol.toast('Справка не загружена');
    } else if (action == 'delete') qol.deleteStack(id);
  }

  /* ---------- буфер ---------- */

  function cloneValues(v) {
    var o = {};
    if (!v) return o;
    for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) o[k] = v[k];
    return o;
  }

  function stackToArray(id) {
    var arr = [], b = M.blocks[id], guard = 0;
    while (b && guard < 5000) {
      arr.push({ defId: b.defId, actorId: b.actorId, values: cloneValues(b.values) });
      b = b.next ? M.blocks[b.next] : null; guard++;
    }
    return arr;
  }

  qol.copyStack = function (id) {
    if (M.running) return;
    clipboard = stackToArray(id);
    qol.toast('Стек скопирован: ' + clipboard.length + ' бл.');
  };

  qol.pasteStack = function (data, x, y) {
    if (M.running) return null;
    if (!data || !data.length) return null;
    var top = null, prev = null, created = [];
    var step = ed.getBlockHeight ? 40 : 36;

    for (var i = 0; i < data.length; i++) {
      var item = data[i];
      var actorId = item.actorId;
      if (!M.getActorById(actorId)) actorId = M.selectedActorId;
      if (!actorId) continue;
      var nb = ed.createBlock(item.defId, x, y + i * step, actorId);
      if (!nb) continue;
      for (var k in item.values) {
        if (!Object.prototype.hasOwnProperty.call(item.values, k)) continue;
        nb.values[k] = item.values[k];
        var ins = nb.el.getElementsByTagName('input');
        for (var a = 0; a < ins.length; a++) {
          if (ins[a].getAttribute('data-key') == k) ins[a].value = item.values[k];
        }
        var ss = nb.el.getElementsByTagName('select');
        for (var s = 0; s < ss.length; s++) {
          if (ss[s].getAttribute('data-key') == k) { ss[s].value = item.values[k]; ss[s].__psSig = null; }
        }
      }
      created.push(nb);
      if (prev) ed.connect(prev, nb); else top = nb.id;
      prev = nb;
    }

    for (var c = 0; c < created.length; c++) ed.invalidateMetrics(created[c].id);
    if (top) {
      ed.layoutStack(top);
      if (M.selectedActorId && M.blocks[top] && M.blocks[top].actorId == M.selectedActorId) ed.selectBlock(top);
    }
    M.invalidateSnapshot();
    qol.toast('Стек вставлен');
    if (ed.blip) ed.blip('drop');
    return top;
  };

  qol.duplicateStack = function (id) {
    if (M.running) return;
    var b = M.blocks[id];
    if (!b) return;
    qol.pasteStack(stackToArray(id), b.x + 30, b.y + 30);
  };

  qol.deleteStack = function (id) {
    if (M.running) return;
    var ids = ed.getStackIds(id);
    var msg = ids.length > 1 ? ('Удалить стек из ' + ids.length + ' блоков?') : 'Удалить этот блок?';
    if (!confirm(msg)) return;
    ed.deleteStack(id);
    qol.toast('Удалено');
  };

  qol.clearClipboard = function () { clipboard = null; };
  qol.bindDesktopBlock = function () {};

  /* ---------- закрытие меню ---------- */

  function initClose() {
    function maybe(e) {
      if (!menu || menu.style.display == 'none') return;
      var t = U.getTarget(e);
      if (t == menu || contains(menu, t)) return;
      qol.closeMenu();
    }
    U.addEvent(document, 'mousedown', maybe);
    U.addEvent(document, 'touchstart', maybe);
    U.addEvent(window, 'resize', function () { qol.closeMenu(); });
  }

  /* ---------- клавиши ---------- */

  function initKeys() {
    ed.onKeyDown = function (e) {
      if (M.running) return;
      e = e || window.event;
      var tag = U.getTagName(e);
      if (tag == 'INPUT' || tag == 'TEXTAREA' || tag == 'SELECT') return;
      var ctrl = e.ctrlKey || e.metaKey;

      if (ctrl && (e.keyCode == 187 || e.keyCode == 107 || e.keyCode == 61)) {
        U.preventDefault(e); ed.zoomBy(1.1); return;
      }
      if (ctrl && (e.keyCode == 189 || e.keyCode == 109)) {
        U.preventDefault(e); ed.zoomBy(0.9); return;
      }
      if (ctrl && (e.keyCode == 48 || e.keyCode == 96)) {
        U.preventDefault(e); ed.setView({ scale: 1 }); return;
      }
      if (ctrl && e.keyCode == 67) {
        if (M.selectedBlockId) { U.preventDefault(e); qol.copyStack(M.selectedBlockId); }
        return;
      }
      if (ctrl && e.keyCode == 86) {
        if (clipboard) {
          U.preventDefault(e);
          var b = M.selectedBlockId ? M.blocks[M.selectedBlockId] : null;
          qol.pasteStack(clipboard, b ? b.x + 30 : 100, b ? b.y + 30 : 100);
        }
        return;
      }
      if (ctrl && e.keyCode == 68) {
        if (M.selectedBlockId) { U.preventDefault(e); qol.duplicateStack(M.selectedBlockId); }
        return;
      }
      if (e.keyCode == 27) { ed.cancelDrag(); qol.closeMenu(); return; }
      if (e.keyCode == 46 || e.keyCode == 8) {
        if (M.selectedBlockId) { U.preventDefault(e); ed.openBlockMenu(M.selectedBlockId); }
        return;
      }
    };
  }

  /* ---------- поиск по палитре ---------- */

  function filter() {
    var list = U.$('paletteList');
    if (!list || !searchInput) return;
    var q = U.trim(searchInput.value || '').toLowerCase();
    if (list.__psQuery === q) return;
    list.__psQuery = q;

    var kids = list.children, cat = null;
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i];
      if (U.hasClass(el, 'palette-cat')) {
        cat = el;
        if (!q) el.style.display = '';
        continue;
      }
      if (!U.hasClass(el, 'palette-group')) continue;
      var bs = el.children, visible = 0;
      for (var j = 0; j < bs.length; j++) {
        var b = bs[j];
        if (!U.hasClass(b, 'palette-block')) continue;
        var txt = b.__psText;
        if (txt === undefined) { txt = (b.textContent || b.innerText || '').toLowerCase(); b.__psText = txt; }
        var show = !q || txt.indexOf(q) >= 0;
        b.style.display = show ? '' : 'none';
        if (show) visible++;
      }
      el.style.display = (!q || visible) ? '' : 'none';
      if (cat) cat.style.display = (!q || visible) ? '' : 'none';
    }
  }

  function schedule() {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { searchTimer = null; filter(); }, 110);
  }

  function initSearch() {
    var palette = U.$('palette'), list = U.$('paletteList');
    if (!palette || !list) return;
    if (U.$('psPaletteSearch')) return;
    searchInput = document.createElement('input');
    searchInput.id = 'psPaletteSearch';
    searchInput.type = 'text';
    searchInput.className = 'ps-palette-search';
    searchInput.placeholder = 'Поиск блоков...';
    palette.insertBefore(searchInput, list);
    U.addEvent(searchInput, 'keyup', schedule);
    U.addEvent(searchInput, 'input', schedule);
    U.addEvent(searchInput, 'change', schedule);
    U.addEvent(searchInput, 'keydown', function (e) {
      e = e || window.event;
      if (e.keyCode == 27) { searchInput.value = ''; filter(); U.preventDefault(e); }
    });
  }

  qol.refilterPalette = function () {
    var list = U.$('paletteList');
    if (list) list.__psQuery = undefined;
    filter();
  };

  qol.init = function () {
    ensureMenu();
    initClose();
    initKeys();
    initSearch();
  };

  qol.init();

})(window.PS = window.PS || {});