(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;
  var X = PS.expr;

  var ex = PS.exprEditor = {};

  var st = {
    block: null,
    key: null,
    tab: 'base',
    created: false
  };

  var els = {};
  
    var extraGroups = [];

  ex.registerGroup = function (title, items) {
    extraGroups.push({
      title: title,
      items: items || []
    });
  };

  ex.renderExtraGroups = function (host) {
    if (!host || !extraGroups.length) return;

    var i;
    var j;
    var group;
    var sub;
    var item;

    for (i = 0; i < extraGroups.length; i++) {
      group = extraGroups[i];

      sub = document.createElement('div');
      sub.className = 'expr-subtitle';
      sub.innerHTML = U.escapeHtml(group.title);
      host.appendChild(sub);

      for (j = 0; j < group.items.length; j++) {
        item = group.items[j];

        makeButton(
          host,
          item.label,
          item.snippet,
          item.caret,
          item.className || 'func-btn'
        );
      }
    }
  };

  function ensureState() {
    if (!M.input) M.input = { keys: {} };
    if (!M.mouse) M.mouse = { x: 0, y: 0, pressed: false };
  }

  ensureState();

  function quoteLiteral(s) {
    return '"' + String(s == null ? '' : s)
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n') + '"';
  }

  function makeButton(container, label, snippet, caret, className) {
    if (!container) return;

    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'expr-btn' + (className ? ' ' + className : '');
    b.innerHTML = U.escapeHtml(label);

    U.addEvent(b, 'click', function () {
      ex.insert(snippet, caret);
    });

    container.appendChild(b);
  }

  function clearContainer(id) {
    var el = U.$(id);
    if (el) U.clearChildren(el);
    return el;
  }

    function buildStaticButtons() {
    var nums = U.$('exprNums');
    var math = U.$('exprMathGrid') || U.$('exprMath');
    var logic = U.$('exprLogicGrid') || U.$('exprLogic');
    var actor = U.$('exprActorGrid');
    var input = U.$('exprInputGrid');
    var funcs = U.$('exprFuncGrid') || U.$('exprFuncs');

    function addSubtitle(host, text) {
      if (!host) return;

      var div = document.createElement('div');
      div.className = 'expr-subtitle';
      div.innerHTML = U.escapeHtml(text);
      host.appendChild(div);
    }

    if (nums) {
      U.clearChildren(nums);

      var i;
      for (i = 0; i <= 9; i++) {
        makeButton(nums, String(i), String(i), null, 'num-btn');
      }

      makeButton(nums, '.', '.', null, 'num-btn');
      makeButton(nums, '-', '-', null, 'num-btn');
      makeButton(nums, '(', '(', null, 'op-btn');
      makeButton(nums, ')', ')', null, 'op-btn');
    }

    if (math) {
      U.clearChildren(math);

      makeButton(math, '+', '+', null, 'op-btn');
      makeButton(math, '-', '-', null, 'op-btn');
      makeButton(math, '*', '*', null, 'op-btn');
      makeButton(math, '/', '/', null, 'op-btn');
      makeButton(math, '%', '%', null, 'op-btn');
      makeButton(math, '(', '(', null, 'op-btn');
      makeButton(math, ')', ')', null, 'op-btn');
    }

    if (logic) {
      U.clearChildren(logic);

      makeButton(logic, 'true', 'true', null, 'logic-btn');
      makeButton(logic, 'false', 'false', null, 'logic-btn');
      makeButton(logic, 'and', ' and ', null, 'logic-btn');
      makeButton(logic, 'or', ' or ', null, 'logic-btn');
      makeButton(logic, 'not', 'not ', null, 'logic-btn');
      makeButton(logic, '=', '=', null, 'logic-btn');
      makeButton(logic, '!=', '!=', null, 'logic-btn');
      makeButton(logic, '<', '<', null, 'logic-btn');
      makeButton(logic, '>', '>', null, 'logic-btn');
      makeButton(logic, '<=', '<=', null, 'logic-btn');
      makeButton(logic, '>=', '>=', null, 'logic-btn');
    }

    if (actor) {
      U.clearChildren(actor);

      makeButton(actor, 'x актёра', 'actorX()', null, 'func-btn');
      makeButton(actor, 'y актёра', 'actorY()', null, 'func-btn');
      makeButton(actor, 'направление актёра', 'actorDirection()', null, 'func-btn');
      makeButton(actor, 'размер актёра', 'actorSize()', null, 'func-btn');
      makeButton(actor, 'актёр видим?', 'actorVisible()', null, 'logic-btn');
      makeButton(actor, 'актёр нажат?', 'actorPressed()', null, 'logic-btn');
      makeButton(actor, 'имя актёра', 'actorName()', null, 'func-btn');
    }

    if (input) {
      U.clearChildren(input);

      var keys = [
        'space', 'up', 'down', 'left', 'right',
        'enter', 'shift', 'ctrl', 'alt', 'esc',
        'w', 'a', 's', 'd'
      ];

      var ki;
      for (ki = 0; ki < keys.length; ki++) {
        makeButton(
          input,
          'клавиша ' + keys[ki],
          'key("' + keys[ki] + '")',
          null,
          'logic-btn'
        );
      }

      makeButton(input, 'мышь нажата?', 'mousePressed()', null, 'logic-btn');
      makeButton(input, 'x мыши', 'mouseX()', null, 'func-btn');
      makeButton(input, 'y мыши', 'mouseY()', null, 'func-btn');
    }

    if (funcs) {
      U.clearChildren(funcs);

      addSubtitle(funcs, 'Базовые функции');

      makeButton(funcs, 'random(1, 10)', 'random(1, 10)', null, 'func-btn');
      makeButton(funcs, 'random(,)', 'random(,)', 7, 'func-btn');
      makeButton(funcs, 'min(,)', 'min(,)', 4, 'func-btn');
      makeButton(funcs, 'max(,)', 'max(,)', 4, 'func-btn');
      makeButton(funcs, 'abs()', 'abs()', 4, 'func-btn');
      makeButton(funcs, 'round()', 'round()', 6, 'func-btn');
      makeButton(funcs, 'floor()', 'floor()', 6, 'func-btn');
      makeButton(funcs, 'ceil()', 'ceil()', 5, 'func-btn');
      makeButton(funcs, 'join(,)', 'join(,)', 5, 'func-btn');
      makeButton(funcs, 'str()', 'str()', 4, 'func-btn');
      makeButton(funcs, 'num()', 'num()', 4, 'func-btn');
      makeButton(funcs, 'bool()', 'bool()', 5, 'func-btn');

      addSubtitle(funcs, 'Списки');

      makeButton(funcs, 'length()', 'length()', 7, 'func-btn');
      makeButton(funcs, 'item(,)', 'item(,)', 5, 'func-btn');
      makeButton(funcs, 'contains(,)', 'contains(,)', 9, 'func-btn');

      makeButton(funcs, 'listLength("")', 'listLength("")', 12, 'func-btn');
      makeButton(funcs, 'listItem("", 1)', 'listItem("", 1)', 11, 'func-btn');
      makeButton(funcs, 'listContains("", "")', 'listContains("", "")', 14, 'func-btn');
      makeButton(funcs, 'randomItem("")', 'randomItem("")', 12, 'func-btn');

      if (!actor) {
        addSubtitle(funcs, 'Актёр');

        makeButton(funcs, 'actorX()', 'actorX()', null, 'func-btn');
        makeButton(funcs, 'actorY()', 'actorY()', null, 'func-btn');
        makeButton(funcs, 'actorDirection()', 'actorDirection()', null, 'func-btn');
        makeButton(funcs, 'actorSize()', 'actorSize()', null, 'func-btn');
        makeButton(funcs, 'actorVisible()', 'actorVisible()', null, 'logic-btn');
        makeButton(funcs, 'actorPressed()', 'actorPressed()', null, 'logic-btn');
        makeButton(funcs, 'actorName()', 'actorName()', null, 'func-btn');
      }

      if (!input) {
        addSubtitle(funcs, 'Ввод');

        var fallbackKeys = [
          'space', 'up', 'down', 'left', 'right',
          'enter', 'shift', 'ctrl', 'alt', 'esc',
          'w', 'a', 's', 'd'
        ];

        var fi;
        for (fi = 0; fi < fallbackKeys.length; fi++) {
          makeButton(
            funcs,
            'key("' + fallbackKeys[fi] + '")',
            'key("' + fallbackKeys[fi] + '")',
            null,
            'logic-btn'
          );
        }

        makeButton(funcs, 'mousePressed()', 'mousePressed()', null, 'logic-btn');
        makeButton(funcs, 'mouseX()', 'mouseX()', null, 'func-btn');
        makeButton(funcs, 'mouseY()', 'mouseY()', null, 'func-btn');
      }

      addSubtitle(funcs, 'Интернет');

      makeButton(funcs, 'httpStatus()', 'httpStatus()', null, 'func-btn');
      makeButton(funcs, 'httpText()', 'httpText()', null, 'func-btn');
      makeButton(funcs, 'httpOk()', 'httpOk()', null, 'logic-btn');
      makeButton(funcs, 'httpHeader("Content-Type")', 'httpHeader("Content-Type")', null, 'func-btn');
      makeButton(funcs, 'httpJson("")', 'httpJson("")', 10, 'func-btn');

      addSubtitle(funcs, 'Физика');

      makeButton(funcs, 'velocityX()', 'velocityX()', null, 'func-btn');
      makeButton(funcs, 'velocityY()', 'velocityY()', null, 'func-btn');
      makeButton(funcs, 'speed()', 'speed()', null, 'func-btn');
      makeButton(funcs, 'mass()', 'mass()', null, 'func-btn');
      makeButton(funcs, 'friction()', 'friction()', null, 'func-btn');
      makeButton(funcs, 'bounce()', 'bounce()', null, 'func-btn');
      makeButton(funcs, 'gravityScale()', 'gravityScale()', null, 'func-btn');
      makeButton(funcs, 'isPhysicsEnabled()', 'isPhysicsEnabled()', null, 'logic-btn');

      makeButton(funcs, 'collidesWith("")', 'collidesWith("")', 14, 'logic-btn');
      makeButton(funcs, 'distanceTo("")', 'distanceTo("")', 12, 'func-btn');
      makeButton(funcs, 'angleTo("")', 'angleTo("")', 9, 'func-btn');

      addSubtitle(funcs, 'Текст');

      makeButton(funcs, 'textContent("")', 'textContent("")', 13, 'func-btn');
      makeButton(funcs, 'textX("")', 'textX("")', 7, 'func-btn');
      makeButton(funcs, 'textY("")', 'textY("")', 7, 'func-btn');
      makeButton(funcs, 'textVisible("")', 'textVisible("")', 13, 'logic-btn');
      makeButton(funcs, 'textCount()', 'textCount()', null, 'func-btn');

      addSubtitle(funcs, 'Случайное');

      makeButton(funcs, 'randomDirection()', 'randomDirection()', null, 'func-btn');
      makeButton(funcs, 'randomX()', 'randomX()', null, 'func-btn');
      makeButton(funcs, 'randomY()', 'randomY()', null, 'func-btn');
      
      ex.renderExtraGroups(funcs);
    }
  }

  function updateDynamic(actorId) {
    ensureState();

    var varsEl = clearContainer('exprVarsGrid');
    var listsEl = clearContainer('exprListsGrid');

    if (!ed || !ed.getSelectorNames) return;

    actorId = actorId || M.selectedActorId;

    var varNames = ed.getSelectorNames('var', actorId);
    var i;

    if (varsEl) {
      if (!varNames.length) {
        var empty = document.createElement('span');
        empty.className = 'hint-inline';
        empty.innerHTML = 'Нет доступных переменных.';
        varsEl.appendChild(empty);
      } else {
        for (i = 0; i < varNames.length; i++) {
          var name = varNames[i];
          var label = ed.selectorOptionText ? ed.selectorOptionText('var', name, actorId) : name;
          makeButton(varsEl, label, '$' + name, null, 'var-btn');
        }
      }
    }

    var listNames = ed.getSelectorNames('list', actorId);

    if (listsEl) {
      if (!listNames.length) {
        var empty2 = document.createElement('span');
        empty2.className = 'hint-inline';
        empty2.innerHTML = 'Нет доступных списков. Создай список в правой панели.';
        listsEl.appendChild(empty2);
      } else {
        for (i = 0; i < listNames.length; i++) {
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

        if (tb.getAttribute('data-tab') == st.tab) {
          U.addClass(tb, 'active');
        } else {
          U.removeClass(tb, 'active');
        }
      }
    }

    for (i = 0; i < panels.length; i++) {
      var p = panels[i];
      if (!U.hasClass(p, 'expr-panel')) continue;

      if (p.getAttribute('data-panel') == st.tab) {
        U.addClass(p, 'active');
      } else {
        U.removeClass(p, 'active');
      }
    }
  }

  function updatePreview() {
    var preview = U.$('exprPreview');
    if (!preview || !els.input) return;

    var val = els.input.value || '';

    if (!U.trim(val)) {
      preview.innerHTML = '';
      return;
    }

    try {
      var actorId = st.block && st.block.actorId ? st.block.actorId : M.selectedActorId;
      var res = X && X.evalExpr ? X.evalExpr(val, actorId) : val;
      preview.innerHTML = U.escapeHtml(U.displayValue(res));
    } catch (e) {
      preview.innerHTML = '<span style="color:#cf6a5e;">не удалось предпросмотреть</span>';
    }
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

    try {
      els.input.setSelectionRange(pos, pos);
    } catch (e) {}

    try {
      els.input.focus();
    } catch (e2) {}

    updatePreview();
  }

  function backspace() {
    if (!els.input) return;

    var val = els.input.value || '';
    var start = typeof els.input.selectionStart == 'number' ? els.input.selectionStart : val.length;
    var end = typeof els.input.selectionEnd == 'number' ? els.input.selectionEnd : start;

    var next;
    var pos;

    if (start == end) {
      if (start <= 0) return;
      next = val.substring(0, start - 1) + val.substring(end);
      pos = start - 1;
    } else {
      next = val.substring(0, start) + val.substring(end);
      pos = start;
    }

    els.input.value = next;

    try {
      els.input.setSelectionRange(pos, pos);
    } catch (e) {}

    try {
      els.input.focus();
    } catch (e2) {}

    updatePreview();
  }

    function getStagePoint(e) {
    if (U.stagePointFromEvent) {
      return U.stagePointFromEvent(e);
    }

    var stage = U.$('stage');

    if (!stage) {
      return { x: 0, y: 0 };
    }

    var rect = stage.getBoundingClientRect();
    var src = e;

    if (e && e.touches && e.touches.length) {
      src = e.touches[0];
    }

    if (!src) {
      return { x: 0, y: 0 };
    }

    return {
      x: Math.round(src.clientX - rect.left),
      y: Math.round(src.clientY - rect.top)
    };
  }

  function setMouse(e, pressed) {
    ensureState();

    var p = getStagePoint(e);
    M.mouse.x = p.x;
    M.mouse.y = p.y;

    if (pressed !== null) {
      M.mouse.pressed = pressed;
    }
  }

  function installPointerListeners() {
    ensureState();

    var stage = U.$('stage');
    if (!stage) return;

    if (stage.psPointerInstalled) return;
    stage.psPointerInstalled = true;

    U.addEvent(stage, 'mousemove', function (e) {
      setMouse(e || window.event, null);
    });

    U.addEvent(stage, 'mousedown', function (e) {
      setMouse(e || window.event, true);
    });

    U.addEvent(document, 'mouseup', function () {
      ensureState();
      M.mouse.pressed = false;
    });

    U.addEvent(stage, 'touchstart', function (e) {
      setMouse(e || window.event, true);
    });

    U.addEvent(stage, 'touchmove', function (e) {
      setMouse(e || window.event, null);
    });

    U.addEvent(stage, 'touchend', function () {
      ensureState();
      M.mouse.pressed = false;
    });

    U.addEvent(window, 'blur', function () {
      ensureState();
      M.mouse.pressed = false;
    });
  }

  function createModal() {
    if (st.created) return;

    ensureState();

    var modal = document.createElement('div');
    modal.id = 'exprModal';
    modal.className = 'modal hidden';

    modal.innerHTML =
      '<div class="modal-box">' +
        '<div class="modal-head">' +
          '<span>Редактор выражения</span>' +
          '<button type="button" class="modal-close" id="exprClose">×</button>' +
        '</div>' +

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
            '<div class="expr-subtitle">Числа и скобки</div>' +
            '<div class="expr-grid" id="exprNums"></div>' +

            '<div class="expr-subtitle">Текст</div>' +
            '<div class="expr-text-entry">' +
              '<input id="exprLiteralInput" type="text" placeholder="Введите текст для вставки">' +
              '<button type="button" id="exprInsertLiteral">Вставить текст</button>' +
            '</div>' +
          '</div>' +

          '<div class="expr-panel" data-panel="vars">' +
            '<div class="expr-subtitle">Доступные переменные</div>' +
            '<div class="expr-grid" id="exprVarsGrid"></div>' +
          '</div>' +

          '<div class="expr-panel" data-panel="lists">' +
            '<div class="expr-subtitle">Доступные списки</div>' +
            '<div class="expr-grid" id="exprListsGrid"></div>' +
          '</div>' +

          '<div class="expr-panel" data-panel="actor">' +
            '<div class="expr-subtitle">Данные актёра</div>' +
            '<div class="expr-grid" id="exprActorGrid"></div>' +
          '</div>' +

          '<div class="expr-panel" data-panel="input">' +
            '<div class="expr-subtitle">Клавиши и мышь</div>' +
            '<div class="expr-grid" id="exprInputGrid"></div>' +
          '</div>' +

          '<div class="expr-panel" data-panel="ops">' +
            '<div class="expr-subtitle">Математика</div>' +
            '<div class="expr-grid" id="exprMathGrid"></div>' +

            '<div class="expr-subtitle">Логика</div>' +
            '<div class="expr-grid" id="exprLogicGrid"></div>' +
          '</div>' +

          '<div class="expr-panel" data-panel="funcs">' +
            '<div class="expr-subtitle">Функции</div>' +
            '<div class="expr-grid" id="exprFuncGrid"></div>' +
          '</div>' +
        '</div>' +

        '<div class="expr-current">' +
          '<label for="exprInput">Текущее выражение</label>' +
          '<input id="exprInput" type="text" class="expr-input">' +
          '<div class="expr-preview-row">' +
            '<span>Предпросмотр:</span> ' +
            '<span id="exprPreview"></span>' +
          '</div>' +
        '</div>' +

        '<div class="expr-actions">' +
          '<button type="button" id="exprClear">Очистить</button>' +
          '<button type="button" id="exprBack">Стереть</button>' +
          '<button type="button" id="exprCancel">Отмена</button>' +
          '<button type="button" id="exprApply" class="primary">Применить</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(modal);

    els.modal = modal;
    els.input = U.$('exprInput');

    U.addEvent(U.$('exprClose'), 'click', ex.close);
    U.addEvent(U.$('exprCancel'), 'click', ex.close);
    U.addEvent(U.$('exprApply'), 'click', ex.apply);

    U.addEvent(U.$('exprClear'), 'click', function () {
      if (els.input) {
        els.input.value = '';
        updatePreview();
        try { els.input.focus(); } catch (e) {}
      }
    });

    U.addEvent(U.$('exprBack'), 'click', backspace);

    U.addEvent(U.$('exprInsertLiteral'), 'click', function () {
      var lit = U.$('exprLiteralInput');
      if (!lit) return;

      var s = lit.value;
      if (!s) return;

      insert(quoteLiteral(s));
      lit.value = '';
    });

    U.addEvent(els.input, 'keyup', updatePreview);
    U.addEvent(els.input, 'change', updatePreview);

    U.addEvent(U.$('exprTabs'), 'click', function (e) {
      var t = U.getTarget(e);

      while (t && t !== els.modal && !U.hasClass(t, 'expr-tab')) {
        t = t.parentNode;
      }

      if (t && U.hasClass(t, 'expr-tab')) {
        showPanel(t.getAttribute('data-tab'));
      }
    });

    U.addEvent(modal, 'click', function (e) {
      if (U.getTarget(e) == modal) {
        ex.close();
      }
    });

    U.addEvent(document, 'keydown', function (e) {
      if (!els.modal || U.hasClass(els.modal, 'hidden')) return;

      e = e || window.event;

      if (e.keyCode == 27) {
        ex.close();
      }
    });

    buildStaticButtons();

    st.created = true;
  }

  ex.open = function (block, key, current) {
    createModal();
    ensureState();
    installPointerListeners();

    st.block = block;
    st.key = key;

    if (els.input) {
      els.input.value = current == null ? '' : String(current);
    }

    updateDynamic(block && block.actorId ? block.actorId : M.selectedActorId);
    showPanel(st.tab);

    U.removeClass(els.modal, 'hidden');
    updatePreview();

    try {
      els.input.focus();
    } catch (e) {}
  };

  ex.close = function () {
    if (els.modal) {
      U.addClass(els.modal, 'hidden');
    }

    st.block = null;
    st.key = null;
  };

  ex.apply = function () {
    if (!st.block || !st.key || !els.input) {
      ex.close();
      return;
    }

    var val = els.input.value || '';

    if (ed && ed.setBlockValue) {
      ed.setBlockValue(st.block, st.key, val);
    }

    if (M && M.invalidateSnapshot) {
      M.invalidateSnapshot();
    }

    ex.close();

    if (ed && ed.updateStatus) {
      ed.updateStatus('выражение применено');
    }
  };

  ex.insert = insert;

  ex.init = function () {
    ensureState();
    installPointerListeners();
  };

  ex.init();

})(window.PS = window.PS || {});