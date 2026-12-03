/* ============================================================
   Pocket Slop — expression-editor.js  (compact rewrite)
   Модалка редактора выражений: вкладки, кнопки, предпросмотр.
   ES5, без модулей. Windows 7. API PS.exprEditor сохранён.
   ============================================================ */
(function (PS) {
  var U = PS.util, M = PS.model, ed = PS.editor, X = PS.expr;
  var ex = PS.exprEditor = {};
  var st = { block: null, key: null, tab: 'base', created: false };
  var els = {}, extraGroups = [];

  function ensureState() {
    if (!M.input) M.input = { keys: {} };
    if (!M.mouse) M.mouse = { x: 0, y: 0, pressed: false };
  }
  ensureState();

  function quoteLiteral(s) {
    return '"' + String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  }
  function makeButton(container, label, snippet, caret, className) {
    if (!container) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'expr-btn' + (className ? ' ' + className : '');
    b.innerHTML = U.escapeHtml(label);
    U.addEvent(b, 'click', function () { ex.insert(snippet, caret); });
    container.appendChild(b);
  }
  function addButtons(host, items) {
    for (var i = 0; i < items.length; i++) makeButton(host, items[i][0], items[i][1], items[i][2], items[i][3]);
  }
  function subtitle(host, text) {
    if (!host) return;
    var d = document.createElement('div');
    d.className = 'expr-subtitle'; d.innerHTML = U.escapeHtml(text);
    host.appendChild(d);
  }
  function clearContainer(id) { var el = U.$(id); if (el) U.clearChildren(el); return el; }

  ex.registerGroup = function (title, items) { extraGroups.push({ title: title, items: items || [] }); };
  ex.renderExtraGroups = function (host) {
    if (!host || !extraGroups.length) return;
    for (var i = 0; i < extraGroups.length; i++) {
      var g = extraGroups[i];
      subtitle(host, g.title);
      for (var j = 0; j < g.items.length; j++) {
        var it = g.items[j];
        makeButton(host, it.label, it.snippet, it.caret, it.className || 'func-btn');
      }
    }
  };

  /* ---------- button tables ---------- */
  var KEYS = ['space', 'up', 'down', 'left', 'right', 'enter', 'shift', 'ctrl', 'alt', 'esc', 'w', 'a', 's', 'd'];
  var ACTOR_ITEMS = [
    ['x актёра', 'actorX()', null, 'func-btn'],
    ['y актёра', 'actorY()', null, 'func-btn'],
    ['направление актёра', 'actorDirection()', null, 'func-btn'],
    ['размер актёра', 'actorSize()', null, 'func-btn'],
    ['актёр видим?', 'actorVisible()', null, 'logic-btn'],
    ['актёр нажат?', 'actorPressed()', null, 'logic-btn'],
    ['имя актёра', 'actorName()', null, 'func-btn']
  ];
  var INPUT_ITEMS = (function () {
    var arr = [];
    for (var i = 0; i < KEYS.length; i++) arr.push(['клавиша ' + KEYS[i], 'key("' + KEYS[i] + '")', null, 'logic-btn']);
    arr.push(['мышь нажата?', 'mousePressed()', null, 'logic-btn']);
    arr.push(['x мыши', 'mouseX()', null, 'func-btn']);
    arr.push(['y мыши', 'mouseY()', null, 'func-btn']);
    return arr;
  })();
  var MATH_ITEMS = [
    ['+', '+', null, 'op-btn'], ['-', '-', null, 'op-btn'], ['*', '*', null, 'op-btn'],
    ['/', '/', null, 'op-btn'], ['%', '%', null, 'op-btn'], ['(', '(', null, 'op-btn'], [')', ')', null, 'op-btn']
  ];
  var LOGIC_ITEMS = [
    ['true', 'true', null, 'logic-btn'], ['false', 'false', null, 'logic-btn'],
    ['and', ' and ', null, 'logic-btn'], ['or', ' or ', null, 'logic-btn'], ['not', 'not ', null, 'logic-btn'],
    ['=', '=', null, 'logic-btn'], ['!=', '!=', null, 'logic-btn'], ['<', '<', null, 'logic-btn'],
    ['>', '>', null, 'logic-btn'], ['<=', '<=', null, 'logic-btn'], ['>=', '>=', null, 'logic-btn']
  ];
  var G_BASE = [
    ['random(1, 10)', 'random(1, 10)', null, 'func-btn'], ['random(,)', 'random(,)', 7, 'func-btn'],
    ['min(,)', 'min(,)', 4, 'func-btn'], ['max(,)', 'max(,)', 4, 'func-btn'],
    ['abs()', 'abs()', 4, 'func-btn'], ['round()', 'round()', 6, 'func-btn'],
    ['floor()', 'floor()', 6, 'func-btn'], ['ceil()', 'ceil()', 5, 'func-btn'],
    ['join(,)', 'join(,)', 5, 'func-btn'], ['str()', 'str()', 4, 'func-btn'],
    ['num()', 'num()', 4, 'func-btn'], ['bool()', 'bool()', 5, 'func-btn']
  ];
  var G_LISTS = [
    ['length()', 'length()', 7, 'func-btn'], ['item(,)', 'item(,)', 5, 'func-btn'],
    ['contains(,)', 'contains(,)', 9, 'func-btn'], ['listLength("")', 'listLength("")', 12, 'func-btn'],
    ['listItem("", 1)', 'listItem("", 1)', 11, 'func-btn'], ['listContains("", "")', 'listContains("", "")', 14, 'func-btn'],
    ['randomItem("")', 'randomItem("")', 12, 'func-btn']
  ];
  var G_NET = [
    ['httpStatus()', 'httpStatus()', null, 'func-btn'], ['httpText()', 'httpText()', null, 'func-btn'],
    ['httpOk()', 'httpOk()', null, 'logic-btn'], ['httpHeader("Content-Type")', 'httpHeader("Content-Type")', null, 'func-btn'],
    ['httpJson("")', 'httpJson("")', 10, 'func-btn']
  ];
  var G_PHYS = [
    ['velocityX()', 'velocityX()', null, 'func-btn'], ['velocityY()', 'velocityY()', null, 'func-btn'],
    ['speed()', 'speed()', null, 'func-btn'], ['mass()', 'mass()', null, 'func-btn'],
    ['friction()', 'friction()', null, 'func-btn'], ['bounce()', 'bounce()', null, 'func-btn'],
    ['gravityScale()', 'gravityScale()', null, 'func-btn'], ['isPhysicsEnabled()', 'isPhysicsEnabled()', null, 'logic-btn'],
    ['collidesWith("")', 'collidesWith("")', 14, 'logic-btn'], ['distanceTo("")', 'distanceTo("")', 12, 'func-btn'],
    ['angleTo("")', 'angleTo("")', 9, 'func-btn']
  ];
  var G_TEXT = [
    ['textContent("")', 'textContent("")', 13, 'func-btn'], ['textX("")', 'textX("")', 7, 'func-btn'],
    ['textY("")', 'textY("")', 7, 'func-btn'], ['textVisible("")', 'textVisible("")', 13, 'logic-btn'],
    ['textCount()', 'textCount()', null, 'func-btn']
  ];
  var G_RAND = [
    ['randomDirection()', 'randomDirection()', null, 'func-btn'],
    ['randomX()', 'randomX()', null, 'func-btn'], ['randomY()', 'randomY()', null, 'func-btn']
  ];

  function buildStaticButtons() {
    var nums = U.$('exprNums');
    var math = U.$('exprMathGrid') || U.$('exprMath');
    var logic = U.$('exprLogicGrid') || U.$('exprLogic');
    var actor = U.$('exprActorGrid');
    var input = U.$('exprInputGrid');
    var funcs = U.$('exprFuncGrid') || U.$('exprFuncs');
    var i;
    if (nums) {
      U.clearChildren(nums);
      for (i = 0; i <= 9; i++) makeButton(nums, String(i), String(i), null, 'num-btn');
      addButtons(nums, [['.', '.', null, 'num-btn'], ['-', '-', null, 'num-btn'], ['(', '(', null, 'op-btn'], [')', ')', null, 'op-btn']]);
    }
    if (math) { U.clearChildren(math); addButtons(math, MATH_ITEMS); }
    if (logic) { U.clearChildren(logic); addButtons(logic, LOGIC_ITEMS); }
    if (actor) { U.clearChildren(actor); addButtons(actor, ACTOR_ITEMS); }
    if (input) { U.clearChildren(input); addButtons(input, INPUT_ITEMS); }
    if (funcs) {
      U.clearChildren(funcs);
      var groups = [{ title: 'Базовые функции', items: G_BASE }, { title: 'Списки', items: G_LISTS }];
      if (!actor) groups.push({ title: 'Актёр', items: ACTOR_ITEMS });
      if (!input) groups.push({ title: 'Ввод', items: INPUT_ITEMS });
      groups.push({ title: 'Интернет', items: G_NET }, { title: 'Физика', items: G_PHYS }, { title: 'Текст', items: G_TEXT }, { title: 'Случайное', items: G_RAND });
      for (i = 0; i < groups.length; i++) { subtitle(funcs, groups[i].title); addButtons(funcs, groups[i].items); }
      ex.renderExtraGroups(funcs);
    }
  }

  /* ---------- dynamic vars / lists ---------- */
  function updateDynamic(actorId) {
    ensureState();
    var varsEl = clearContainer('exprVarsGrid'), listsEl = clearContainer('exprListsGrid');
    if (!ed || !ed.getSelectorNames) return;
    actorId = actorId || M.selectedActorId;
    var i, name, label;
    var varNames = ed.getSelectorNames('var', actorId);
    if (varsEl) {
      if (!varNames.length) {
        var empty = document.createElement('span'); empty.className = 'hint-inline'; empty.innerHTML = 'Нет доступных переменных.'; varsEl.appendChild(empty);
      } else for (i = 0; i < varNames.length; i++) {
        name = varNames[i];
        label = ed.selectorOptionText ? ed.selectorOptionText('var', name, actorId) : name;
        makeButton(varsEl, label, '$' + name, null, 'var-btn');
      }
    }
    var listNames = ed.getSelectorNames('list', actorId);
    if (listsEl) {
      if (!listNames.length) {
        var empty2 = document.createElement('span'); empty2.className = 'hint-inline'; empty2.innerHTML = 'Нет доступных списков. Создай список в правой панели.'; listsEl.appendChild(empty2);
      } else for (i = 0; i < listNames.length; i++) {
        var lname = listNames[i];
        var llabel = ed.selectorOptionText ? ed.selectorOptionText('list', lname, actorId) : lname;
        var q = quoteLiteral(lname);
        makeButton(listsEl, llabel, '$' + lname, null, 'list-btn');
        makeButton(listsEl, lname + '.length', '$' + lname + '.length', null, 'list-btn');
        makeButton(listsEl, lname + '[1]', '$' + lname + '[1]', null, 'list-btn');
        makeButton(listsEl, 'listLength(' + lname + ')', 'listLength(' + q + ')', null, 'list-btn');
        makeButton(listsEl, 'listItem(' + lname + ', 1)', 'listItem(' + q + ', 1)', null, 'list-btn');
        makeButton(listsEl, 'listContains(' + lname + ', "")', 'listContains(' + q + ', "")', null, 'list-btn');
        makeButton(listsEl, 'randomItem(' + lname + ')', 'randomItem(' + q + ')', null, 'list-btn');
      }
    }
  }

  function showPanel(tab) {
    st.tab = tab || 'base';
    var tabs = U.$('exprTabs');
    var panels = els.modal ? els.modal.getElementsByTagName('div') : [];
    var i;
    if (tabs) {
      var tabBtns = tabs.getElementsByTagName('button');
      for (i = 0; i < tabBtns.length; i++) {
        var tb = tabBtns[i];
        if (!U.hasClass(tb, 'expr-tab')) continue;
        if (tb.getAttribute('data-tab') == st.tab) U.addClass(tb, 'active'); else U.removeClass(tb, 'active');
      }
    }
    for (i = 0; i < panels.length; i++) {
      var p = panels[i];
      if (!U.hasClass(p, 'expr-panel')) continue;
      if (p.getAttribute('data-panel') == st.tab) U.addClass(p, 'active'); else U.removeClass(p, 'active');
    }
  }

  function updatePreview() {
    var preview = U.$('exprPreview');
    if (!preview || !els.input) return;
    var val = els.input.value || '';
    if (!U.trim(val)) { preview.innerHTML = ''; return; }
    try {
      var actorId = st.block && st.block.actorId ? st.block.actorId : M.selectedActorId;
      var res = X && X.evalExpr ? X.evalExpr(val, actorId) : val;
      preview.innerHTML = U.escapeHtml(U.displayValue(res));
    } catch (e) { preview.innerHTML = '<span style="color:#cf6a5e;">не удалось предпросмотреть</span>'; }
  }

  function insert(text, caret) {
    if (!els.input) return;
    ensureState();
    text = String(text == null ? '' : text);
    var val = els.input.value || '';
    var start = typeof els.input.selectionStart == 'number' ? els.input.selectionStart : val.length;
    var end = typeof els.input.selectionEnd == 'number' ? els.input.selectionEnd : start;
    var next = val.substring(0, start) + text + val.substring(end);
    els.input.value = next;
    var pos = start + (typeof caret == 'number' ? caret : text.length);
    if (pos > next.length) pos = next.length;
    if (pos < 0) pos = 0;
    try { els.input.setSelectionRange(pos, pos); } catch (e) {}
    try { els.input.focus(); } catch (e2) {}
    updatePreview();
  }
  function backspace() {
    if (!els.input) return;
    var val = els.input.value || '';
    var start = typeof els.input.selectionStart == 'number' ? els.input.selectionStart : val.length;
    var end = typeof els.input.selectionEnd == 'number' ? els.input.selectionEnd : start;
    var next, pos;
    if (start == end) {
      if (start <= 0) return;
      next = val.substring(0, start - 1) + val.substring(end); pos = start - 1;
    } else { next = val.substring(0, start) + val.substring(end); pos = start; }
    els.input.value = next;
    try { els.input.setSelectionRange(pos, pos); } catch (e) {}
    try { els.input.focus(); } catch (e2) {}
    updatePreview();
  }

  /* ---------- mouse tracking ---------- */
  function getStagePoint(e) {
    if (U.stagePointFromEvent) return U.stagePointFromEvent(e);
    var stage = U.$('stage'); if (!stage) return { x: 0, y: 0 };
    var rect = stage.getBoundingClientRect();
    var src = e;
    if (e && e.touches && e.touches.length) src = e.touches[0];
    if (!src) return { x: 0, y: 0 };
    return { x: Math.round(src.clientX - rect.left), y: Math.round(src.clientY - rect.top) };
  }
  function setMouse(e, pressed) {
    ensureState();
    var p = getStagePoint(e);
    M.mouse.x = p.x; M.mouse.y = p.y;
    if (pressed !== null) M.mouse.pressed = pressed;
  }
  function installPointerListeners() {
    ensureState();
    var stage = U.$('stage');
    if (!stage || stage.psPointerInstalled) return;
    stage.psPointerInstalled = true;
    U.addEvent(stage, 'mousemove', function (e) { setMouse(e || window.event, null); });
    U.addEvent(stage, 'mousedown', function (e) { setMouse(e || window.event, true); });
    U.addEvent(document, 'mouseup', function () { ensureState(); M.mouse.pressed = false; });
    U.addEvent(stage, 'touchstart', function (e) { setMouse(e || window.event, true); });
    U.addEvent(stage, 'touchmove', function (e) { setMouse(e || window.event, null); });
    U.addEvent(stage, 'touchend', function () { ensureState(); M.mouse.pressed = false; });
    U.addEvent(window, 'blur', function () { ensureState(); M.mouse.pressed = false; });
  }

  /* ---------- modal ---------- */
  function createModal() {
    if (st.created) return;
    ensureState();
    var modal = document.createElement('div');
    modal.id = 'exprModal'; modal.className = 'modal hidden';
    modal.innerHTML =
      '<div class="modal-box">' +
        '<div class="modal-head"><span>Редактор выражения</span><button type="button" class="modal-close" id="exprClose">×</button></div>' +
        '<div class="expr-tabs" id="exprTabs">' +
          '<button type="button" class="expr-tab active" data-tab="base">База</button>' +
          '<button type="button" class="expr-tab" data-tab="vars">Переменные</button>' +
          '<button type="button" class="expr-tab" data-tab="lists">Списки</button>' +
          '<button type="button" class="expr-tab" data-tab="actor">Актёр</button>' +
          '<button type="button" class="expr-tab" data-tab="input">Ввод</button>' +
          '<button type="button" class="expr-tab" data-tab="ops">Операторы</button>' +
          '<button type="button" class="expr-tab" data-tab="funcs">Функции</button>' +
        '</div>' +
        '<div class="expr-body">' +
          '<div class="expr-panel active" data-panel="base">' +
            '<div class="expr-subtitle">Числа и скобки</div><div class="expr-grid" id="exprNums"></div>' +
            '<div class="expr-subtitle">Текст</div>' +
            '<div class="expr-text-entry"><input id="exprLiteralInput" type="text" placeholder="Введите текст для вставки"><button type="button" id="exprInsertLiteral">Вставить текст</button></div>' +
          '</div>' +
          '<div class="expr-panel" data-panel="vars"><div class="expr-subtitle">Доступные переменные</div><div class="expr-grid" id="exprVarsGrid"></div></div>' +
          '<div class="expr-panel" data-panel="lists"><div class="expr-subtitle">Доступные списки</div><div class="expr-grid" id="exprListsGrid"></div></div>' +
          '<div class="expr-panel" data-panel="actor"><div class="expr-subtitle">Данные актёра</div><div class="expr-grid" id="exprActorGrid"></div></div>' +
          '<div class="expr-panel" data-panel="input"><div class="expr-subtitle">Клавиши и мышь</div><div class="expr-grid" id="exprInputGrid"></div></div>' +
          '<div class="expr-panel" data-panel="ops"><div class="expr-subtitle">Математика</div><div class="expr-grid" id="exprMathGrid"></div><div class="expr-subtitle">Логика</div><div class="expr-grid" id="exprLogicGrid"></div></div>' +
          '<div class="expr-panel" data-panel="funcs"><div class="expr-subtitle">Функции</div><div class="expr-grid" id="exprFuncGrid"></div></div>' +
        '</div>' +
        '<div class="expr-current"><label for="exprInput">Текущее выражение</label><input id="exprInput" type="text" class="expr-input">' +
          '<div class="expr-preview-row"><span>Предпросмотр:</span> <span id="exprPreview"></span></div></div>' +
        '<div class="expr-actions">' +
          '<button type="button" id="exprClear">Очистить</button><button type="button" id="exprBack">Стереть</button>' +
          '<button type="button" id="exprCancel">Отмена</button><button type="button" id="exprApply" class="primary">Применить</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(modal);
    els.modal = modal; els.input = U.$('exprInput');
    U.addEvent(U.$('exprClose'), 'click', ex.close);
    U.addEvent(U.$('exprCancel'), 'click', ex.close);
    U.addEvent(U.$('exprApply'), 'click', ex.apply);
    U.addEvent(U.$('exprClear'), 'click', function () { if (els.input) { els.input.value = ''; updatePreview(); try { els.input.focus(); } catch (e) {} } });
    U.addEvent(U.$('exprBack'), 'click', backspace);
    U.addEvent(U.$('exprInsertLiteral'), 'click', function () {
      var lit = U.$('exprLiteralInput'); if (!lit) return;
      var s = lit.value; if (!s) return;
      insert(quoteLiteral(s)); lit.value = '';
    });
    U.addEvent(els.input, 'keyup', updatePreview);
    U.addEvent(els.input, 'change', updatePreview);
    U.addEvent(U.$('exprTabs'), 'click', function (e) {
      var t = U.getTarget(e);
      while (t && t !== els.modal && !U.hasClass(t, 'expr-tab')) t = t.parentNode;
      if (t && U.hasClass(t, 'expr-tab')) showPanel(t.getAttribute('data-tab'));
    });
    U.addEvent(modal, 'click', function (e) { if (U.getTarget(e) == modal) ex.close(); });
    U.addEvent(document, 'keydown', function (e) {
      if (!els.modal || U.hasClass(els.modal, 'hidden')) return;
      e = e || window.event;
      if (e.keyCode == 27) ex.close();
    });
    buildStaticButtons();
    st.created = true;
  }

  ex.open = function (block, key, current) {
    createModal(); ensureState(); installPointerListeners();
    st.block = block; st.key = key;
    if (els.input) els.input.value = current == null ? '' : String(current);
    updateDynamic(block && block.actorId ? block.actorId : M.selectedActorId);
    showPanel(st.tab);
    U.removeClass(els.modal, 'hidden');
    updatePreview();
    try { els.input.focus(); } catch (e) {}
  };
  ex.close = function () { if (els.modal) U.addClass(els.modal, 'hidden'); st.block = null; st.key = null; };
  ex.apply = function () {
    if (!st.block || !st.key || !els.input) { ex.close(); return; }
    var val = els.input.value || '';
    if (ed && ed.setBlockValue) ed.setBlockValue(st.block, st.key, val);
    if (M && M.invalidateSnapshot) M.invalidateSnapshot();
    ex.close();
    if (ed && ed.updateStatus) ed.updateStatus('выражение применено');
  };
  ex.insert = insert;
  ex.init = function () { ensureState(); installPointerListeners(); };
  ex.init();
})(window.PS = window.PS || {});