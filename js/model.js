/* ============================================================
   Pocket Slop — model.js  (compact rewrite)
   Данные проекта + парсер выражений PS.expr.
   ES5, без модулей. Windows 7 (IE9-11, старый Chrome/Firefox).
   Публичный API PS.model и PS.expr сохранён полностью.
   ============================================================ */
(function (PS) {
  var U = PS.util;

  var M = PS.model = {
    STAGE_W: 288, STAGE_H: 216, ACTOR_SIZE: 80,

    actors: [], selectedActorId: null, nextActorId: 1,
    blocks: {}, selectedBlockId: null, nextBlockId: 1, dragState: null,
    vars: [], nextVarId: 1,
    lists: [], nextListId: 1, selectedListId: null,
    resources: [], nextResourceId: 1,
    supportsFiles: !!(window.FileReader && window.File),

    running: false, runToken: 0, activeRuns: 0, timers: [],
    snapshot: null, suppressBaselineUpdate: false, exprFunctions: {},
    input: { keys: {} },
    mouse: { x: 0, y: 0, pressed: false },
    runningScripts: {}, frameTimer: null, initialRemaining: 0,
    eventMode: false, whileMode: false, hatCache: null, inputListenersInstalled: false,

    CATEGORIES: [
      { id: 'events', title: 'События' },
      { id: 'motion', title: 'Движение' },
      { id: 'looks', title: 'Внешность' },
      { id: 'control', title: 'Управление' },
      { id: 'variables', title: 'Переменные' },
      { id: 'lists', title: 'Списки' }
    ],
    BLOCK_DEFS: {}
  };

  /* ---------- block definitions (data-driven) ---------- */
  function def(id, cat, hat, marker, parts) {
    M.BLOCK_DEFS[id] = {
      cat: cat, cls: 'cat-' + cat + (marker ? ' marker-' + marker : ''),
      hat: !!hat, parts: parts
    };
  }
  function txt(key, value, size) { return { key: key, type: 'text', value: value, size: size }; }
  function vSel(key) { return { key: key, type: 'varSelect', value: '' }; }
  function lSel(key) { return { key: key, type: 'listSelect', value: '' }; }

  def('whenRun', 'events', true, '', ['когда запущено']);
  def('whenActorPressed', 'events', true, '', ['когда актёр нажат']);
  def('afterActorPressed', 'events', true, '', ['после нажатия актёра']);
  def('whileActorPressed', 'events', true, '', ['пока актёр нажат']);
  def('whenKeyPressed', 'events', true, '', ['когда клавиша ', txt('key', 'space', 70), ' нажата']);
  def('afterKeyPressed', 'events', true, '', ['после нажатия клавиши ', txt('key', 'space', 70)]);
  def('whileKeyPressed', 'events', true, '', ['пока клавиша ', txt('key', 'space', 70), ' нажата']);

  def('move', 'motion', false, '', ['идти ', txt('steps', '10', 54), ' шагов']);
  def('turnRight', 'motion', false, '', ['повернуть направо на ', txt('deg', '15', 54), '°']);
  def('turnLeft', 'motion', false, '', ['повернуть налево на ', txt('deg', '15', 54), '°']);
  def('setDirection', 'motion', false, '', ['направление ', txt('dir', '90', 54)]);
  def('pointTowards', 'motion', false, '', ['повернуть к x ', txt('x', '100', 48), ' y ', txt('y', '60', 48)]);
  def('goTo', 'motion', false, '', ['в x ', txt('x', '100', 48), ' y ', txt('y', '60', 48)]);
  def('changeX', 'motion', false, '', ['изменить x на ', txt('dx', '10', 54)]);
  def('changeY', 'motion', false, '', ['изменить y на ', txt('dy', '10', 54)]);
  def('setX', 'motion', false, '', ['x = ', txt('x', '100', 54)]);
  def('setY', 'motion', false, '', ['y = ', txt('y', '60', 54)]);
  def('bounceAtEdge', 'motion', false, '', ['отскочить от края']);

  def('say', 'looks', false, '', ['говорить ', txt('text', '"Привет!"', 120)]);
  def('think', 'looks', false, '', ['думать ', txt('text', '"Хм..."', 120)]);
  def('show', 'looks', false, '', ['показать актёра']);
  def('hide', 'looks', false, '', ['спрятать актёра']);
  def('setSize', 'looks', false, '', ['размер ', txt('size', '100', 54), ' %']);
  def('changeSize', 'looks', false, '', ['изменить размер на ', txt('delta', '10', 54), ' %']);
  def('goFront', 'looks', false, '', ['на передний план']);
  def('goBack', 'looks', false, '', ['на задний план']);

  def('wait', 'control', false, '', ['ждать ', txt('sec', '1', 54), ' сек']);
  def('waitUntil', 'control', false, '', ['ждать, пока ', txt('cond', 'true', 120)]);
  def('repeatStart', 'control', false, 'start', ['повторять ', txt('times', '10', 54), ' раз']);
  def('repeatEnd', 'control', false, 'end', ['конец повторения']);
  def('ifStart', 'control', false, 'start', ['если ', txt('cond', '$health > 50', 130)]);
  def('else', 'control', false, 'mid', ['иначе']);
  def('ifEnd', 'control', false, 'end', ['конец если']);
  def('whileStart', 'control', false, 'start', ['повторять, пока ', txt('cond', '$health > 0', 130)]);
  def('whileEnd', 'control', false, 'end', ['конец повт. пока']);
  def('stopAll', 'control', false, '', ['остановить всё']);

  def('setVar', 'variables', false, '', ['установить ', vSel('var'), ' в ', txt('value', '0', 90)]);
  def('changeVar', 'variables', false, '', ['изменить ', vSel('var'), ' на ', txt('delta', '1', 70)]);
  def('showVar', 'variables', false, '', ['показать переменную ', vSel('var')]);
  def('hideVar', 'variables', false, '', ['спрятать переменную ', vSel('var')]);

  def('addToList', 'lists', false, '', ['добавить в ', lSel('list'), ' ', txt('item', '"новый"', 90)]);
  def('deleteListItem', 'lists', false, '', ['удалить из ', lSel('list'), ' элемент ', txt('index', '1', 54)]);
  def('insertListItem', 'lists', false, '', ['вставить в ', lSel('list'), ' позицию ', txt('pos', '1', 48), ' предмет ', txt('item', '"текст"', 80)]);
  def('replaceListItem', 'lists', false, '', ['заменить в ', lSel('list'), ' элемент ', txt('index', '1', 48), ' на ', txt('value', '"новый"', 80)]);
  def('clearList', 'lists', false, '', ['очистить список ', lSel('list')]);

  /* ---------- generic lookups ---------- */
  function findById(arr, id) { for (var i = 0; i < arr.length; i++) if (arr[i].id == id) return arr[i]; return null; }
  function findByNameOwner(arr, name, owner) { for (var i = 0; i < arr.length; i++) if (arr[i].name == name && arr[i].owner == owner) return arr[i]; return null; }
  function findByName(arr, name) { for (var i = 0; i < arr.length; i++) if (arr[i].name == name) return arr[i]; return null; }

  M.getActorById = function (id) { return findById(M.actors, id); };
  M.getActorIndexById = function (id) { for (var i = 0; i < M.actors.length; i++) if (M.actors[i].id == id) return i; return -1; };
  M.getSelectedActor = function () { return M.getActorById(M.selectedActorId); };

  M.getVariableById = function (id) { return findById(M.vars, id); };
  M.findVariable = function (name, owner) { return findByNameOwner(M.vars, name, owner); };
  M.getVariableByNameGlobal = function (name) { return M.findVariable(name, 'global'); };
  M.getVariableByNameScope = function (name, actorId) { return actorId ? M.findVariable(name, actorId) : null; };
  M.getVariableByNameAny = function (name) { return findByName(M.vars, name); };

  M.getListById = function (id) { return findById(M.lists, id); };
  M.findList = function (name, owner) { return findByNameOwner(M.lists, name, owner); };
  M.getListByNameGlobal = function (name) { return M.findList(name, 'global'); };
  M.getListByNameScope = function (name, actorId) { return actorId ? M.findList(name, actorId) : null; };
  M.getListByNameAny = function (name) { return findByName(M.lists, name); };

  M.findVarForActor = function (name, actorId) { return M.getVariableByNameScope(name, actorId) || M.getVariableByNameGlobal(name); };
  M.findListForActor = function (name, actorId) { return M.getListByNameScope(name, actorId) || M.getListByNameGlobal(name); };
  M.lookupVarOrList = function (name, actorId) {
    var v = M.findVarForActor(name, actorId); if (v) return v.value;
    var l = M.findListForActor(name, actorId); if (l) return l.items;
    return undefined;
  };

  /* ---------- snapshots ---------- */
  var ACTOR_FIELDS = ['id', 'name', 'x', 'y', 'direction', 'visible', 'image', 'say', 'artOffset', 'size', 'layer'];
  var VAR_FIELDS = ['id', 'name', 'value', 'visible', 'owner'];
  var LIST_FIELDS = ['id', 'name', 'items', 'owner'];

  function pick(src, fields) {
    var o = {};
    for (var i = 0; i < fields.length; i++) o[fields[i]] = src[fields[i]];
    return o;
  }
  function cloneItems(items) {
    var arr = [];
    for (var i = 0; i < items.length; i++) arr.push(U.cloneValue(items[i]));
    return arr;
  }
  M.cloneActors = function () {
    var arr = [];
    for (var i = 0; i < M.actors.length; i++) arr.push(pick(M.actors[i], ACTOR_FIELDS));
    return arr;
  };
  M.restoreActors = function (arr) {
    if (!arr) return;
    for (var i = 0; i < arr.length; i++) {
      var a = M.getActorById(arr[i].id); if (!a) continue;
      for (var k = 1; k < ACTOR_FIELDS.length; k++) a[ACTOR_FIELDS[k]] = arr[i][ACTOR_FIELDS[k]];
    }
  };
  M.cloneVars = function () {
    var arr = [];
    for (var i = 0; i < M.vars.length; i++) { var o = pick(M.vars[i], VAR_FIELDS); o.value = U.cloneValue(M.vars[i].value); arr.push(o); }
    return arr;
  };
  M.restoreVars = function (arr) {
    if (!arr) return;
    for (var i = 0; i < arr.length; i++) {
      var v = M.getVariableById(arr[i].id); if (!v) continue;
      v.name = arr[i].name; v.value = U.cloneValue(arr[i].value);
      v.visible = arr[i].visible; v.owner = arr[i].owner || 'global';
    }
  };
  M.cloneLists = function () {
    var arr = [];
    for (var i = 0; i < M.lists.length; i++) { var o = pick(M.lists[i], LIST_FIELDS); o.items = cloneItems(M.lists[i].items); arr.push(o); }
    return arr;
  };
  M.restoreLists = function (arr) {
    if (!arr) return;
    for (var i = 0; i < arr.length; i++) {
      var l = M.getListById(arr[i].id); if (!l) continue;
      l.name = arr[i].name; l.owner = arr[i].owner || 'global'; l.items = cloneItems(arr[i].items);
    }
  };
  M.cloneState = function () { return { actors: M.cloneActors(), vars: M.cloneVars(), lists: M.cloneLists() }; };
  M.restoreState = function (st) { if (!st) return; M.restoreActors(st.actors); M.restoreVars(st.vars); M.restoreLists(st.lists); };

  M.captureBaseline = function () {
    if (PS.runtime && PS.runtime.clearSpeech) PS.runtime.clearSpeech();
    else {
      for (var i = 0; i < M.actors.length; i++) {
        var a = M.actors[i]; a.say = '';
        if (a.speechEl) { a.speechEl.innerHTML = ''; a.speechEl.style.display = 'none'; }
      }
    }
    M.snapshot = M.cloneState();
  };
  M.invalidateSnapshot = function () { if (!M.running && !M.suppressBaselineUpdate) M.captureBaseline(); };

  /* ---------- value helpers (shared with runtime) ---------- */
  M.toBool = function (v) {
    if (v === true || v === false) return v;
    if (typeof v === 'number') return v !== 0;
    if (typeof v === 'string') { var s = v.toLowerCase(); return s !== '' && s !== 'false' && s !== '0'; }
    if (U.isArray(v)) return v.length > 0;
    return !!v;
  };

  var KEY_ALIASES = {
    ' ': 'space', 'space': 'space', 'spacebar': 'space', 'пробел': 'space',
    'up': 'up', 'arrowup': 'up', 'вверх': 'up',
    'down': 'down', 'arrowdown': 'down', 'вниз': 'down',
    'left': 'left', 'arrowleft': 'left', 'влево': 'left',
    'right': 'right', 'arrowright': 'right', 'вправо': 'right',
    'enter': 'enter', 'return': 'enter', 'ввод': 'enter', 'возврат': 'enter',
    'shift': 'shift', 'сдвиг': 'shift',
    'ctrl': 'ctrl', 'control': 'ctrl', 'ctl': 'ctrl', 'контрол': 'ctrl',
    'alt': 'alt', 'альт': 'alt',
    'esc': 'esc', 'escape': 'esc', 'выход': 'esc'
  };
  M.normalizeKeyName = function (raw) {
    var s = U.trim(String(raw == null ? '' : raw)).toLowerCase();
    if (!s) return '';
    if (KEY_ALIASES[s]) return KEY_ALIASES[s];
    if (s.indexOf('key') === 0 && s.length === 4) return s.charAt(3);
    if (s.indexOf('digit') === 0 && s.length > 5) return s.substring(5);
    return s;
  };

  /* ---------- list / item helpers ---------- */
  function lengthOf(v, actorId) {
    if (U.isArray(v)) return v.length;
    if (typeof v === 'string') { var l = M.findListForActor(v, actorId); return l ? l.items.length : v.length; }
    return 0;
  }
  function resolveList(v, actorId) {
    if (U.isArray(v)) return v;
    if (typeof v === 'string') { var l = M.findListForActor(v, actorId); if (l) return l.items; }
    return [];
  }
  function getItem(v, idx, actorId) {
    var n = U.num(idx);
    if (U.isArray(v)) return (n < 1 || n > v.length) ? '' : v[n - 1];
    if (typeof v === 'string') {
      var l = M.findListForActor(v, actorId);
      if (l) return (n < 1 || n > l.items.length) ? '' : l.items[n - 1];
      return (n < 1 || n > v.length) ? '' : v.charAt(n - 1);
    }
    return '';
  }

  /* ---------- pack helpers (physics / http / text) ---------- */
  function findActorByName(name) {
    name = U.trim(String(name == null ? '' : name)).toLowerCase();
    for (var i = 0; i < M.actors.length; i++) if (String(M.actors[i].name || '').toLowerCase() == name) return M.actors[i];
    return null;
  }
  function actorRect(a) {
    var size = M.ACTOR_SIZE * ((a && a.size) || 100) / 100;
    return { x: a.x, y: a.y, w: size, h: size, cx: a.x + size / 2, cy: a.y + size / 2 };
  }
  function overlapActors(a, b) {
    if (!a || !b || a == b) return false;
    var r1 = actorRect(a), r2 = actorRect(b);
    return r1.x < r2.x + r2.w && r1.x + r1.w > r2.x && r1.y < r2.y + r2.h && r1.y + r1.h > r2.y;
  }
  function http(actorId) { return (M.http && M.http.byActor) ? (M.http.byActor[actorId] || null) : null; }
  function headerLower(headers, name) {
    if (!headers) return '';
    name = String(name == null ? '' : name).toLowerCase();
    for (var k in headers) if (Object.prototype.hasOwnProperty.call(headers, k) && String(k).toLowerCase() == name) return headers[k];
    return '';
  }
  function jsonPath(obj, path) {
    path = U.trim(String(path == null ? '' : path));
    if (!path || obj == null) return undefined;
    var parts = path.replace(/\[(\w+)\]/g, '.$1').replace(/^\./, '').split('.');
    var cur = obj;
    for (var i = 0; i < parts.length; i++) { if (cur == null) return undefined; cur = cur[parts[i]]; }
    return cur;
  }
  function textByName(name) {
    name = U.trim(String(name == null ? '' : name));
    if (!M.texts) return null;
    for (var i = 0; i < M.texts.length; i++) if (M.texts[i].name == name) return M.texts[i];
    var lower = name.toLowerCase();
    for (i = 0; i < M.texts.length; i++) if (String(M.texts[i].name || '').toLowerCase() == lower) return M.texts[i];
    return null;
  }
  function act(id) { return M.getActorById(id); }
  function num(v) { return U.num(v); }

  /* ---------- built-in expression functions (dispatch table) ---------- */
  var BUILTIN = {
    'random': function (a) {
      var mn = a.length === 1 ? 1 : num(a[0]), mx = a.length === 1 ? num(a[0]) : num(a[1]);
      if (mn > mx) { var t = mn; mn = mx; mx = t; }
      mn = Math.ceil(mn); mx = Math.floor(mx);
      return mx < mn ? mn : Math.floor(Math.random() * (mx - mn + 1)) + mn;
    },
    'min': function (a) { var r = Infinity; for (var i = 0; i < a.length; i++) r = Math.min(r, num(a[i])); return r === Infinity ? 0 : r; },
    'max': function (a) { var r = -Infinity; for (var i = 0; i < a.length; i++) r = Math.max(r, num(a[i])); return r === -Infinity ? 0 : r; },
    'abs': function (a) { return Math.abs(num(a[0])); },
    'round': function (a) { return Math.round(num(a[0])); },
    'floor': function (a) { return Math.floor(num(a[0])); },
    'ceil': function (a) { return Math.ceil(num(a[0])); },
    'length': function (a, id) { return lengthOf(a[0], id); },
    'listlength': function (a, id) { return lengthOf(a[0], id); },
    'item': function (a, id) { return getItem(resolveList(a[0], id), a[1], id); },
    'listitem': function (a, id) { return getItem(resolveList(a[0], id), a[1], id); },
    'contains': function (a, id) { var arr = resolveList(a[0], id); for (var i = 0; i < arr.length; i++) if (arr[i] == a[1]) return true; return false; },
    'listcontains': function (a, id) { var arr = resolveList(a[0], id); for (var i = 0; i < arr.length; i++) if (arr[i] == a[1]) return true; return false; },
    'randomitem': function (a, id) { var arr = resolveList(a[0], id); return arr.length ? arr[Math.floor(Math.random() * arr.length)] : ''; },
    'key': function (a) { return !!(M.input && M.input.keys[M.normalizeKeyName(a[0])]); },
    'keypressed': function (a) { return !!(M.input && M.input.keys[M.normalizeKeyName(a[0])]); },
    'mousepressed': function () { return !!(M.mouse && M.mouse.pressed); },
    'mousex': function () { return M.mouse ? M.mouse.x : 0; },
    'mousey': function () { return M.mouse ? M.mouse.y : 0; },
    'actorx': function (a, id) { var x = act(id); return x ? x.x : 0; },
    'actory': function (a, id) { var x = act(id); return x ? x.y : 0; },
    'actordirection': function (a, id) { var x = act(id); return x ? x.direction : 90; },
    'actorsize': function (a, id) { var x = act(id); return x ? (x.size || 100) : 100; },
    'actorvisible': function (a, id) { var x = act(id); return !!(x && x.visible); },
    'actorname': function (a, id) { var x = act(id); return x ? x.name : ''; },
    'actorpressed': function (a, id) { var x = act(id); return !!(x && x.pressed); },
    'randomdirection': function () { return Math.floor(Math.random() * 360); },
    'randomx': function () { return Math.floor(Math.random() * Math.max(1, M.STAGE_W - M.ACTOR_SIZE)); },
    'randomy': function () { return Math.floor(Math.random() * Math.max(1, M.STAGE_H - M.ACTOR_SIZE)); },
    'httpstatus': function (a, id) { var h = http(id); return h ? num(h.status) : 0; },
    'httptext': function (a, id) { var h = http(id); return h ? String(h.text || '') : ''; },
    'httpheader': function (a, id) { var h = http(id); return h ? headerLower(h.headers, a[0]) : ''; },
    'httpjson': function (a, id) { var h = http(id); if (!h || !h.json) return ''; var v = jsonPath(h.json, U.displayValue(a[0])); return v === undefined ? '' : v; },
    'httpok': function (a, id) { var h = http(id); return !!(h && h.status >= 200 && h.status < 300); },
    'velocityx': function (a, id) { var x = act(id); return x ? num(x.vx) : 0; },
    'velocityy': function (a, id) { var x = act(id); return x ? num(x.vy) : 0; },
    'speed': function (a, id) { var x = act(id); if (!x) return 0; var vx = num(x.vx), vy = num(x.vy); return Math.sqrt(vx * vx + vy * vy); },
    'mass': function (a, id) { var x = act(id); return x && num(x.mass) > 0 ? num(x.mass) : 1; },
    'friction': function (a, id) { var x = act(id); return x ? num(x.friction) : 0; },
    'bounce': function (a, id) { var x = act(id); return x ? num(x.bounce) : 0; },
    'gravityscale': function (a, id) { var x = act(id); return x && x.gravityScale !== undefined ? num(x.gravityScale) : 1; },
    'isphysicsenabled': function (a, id) { var x = act(id); return !!(x && x.physicsEnabled); },
    'collideswith': function (a, id) { return overlapActors(act(id), findActorByName(a[0])); },
    'distanceto': function (a, id) {
      var me = act(id), o = findActorByName(a[0]); if (!me || !o) return 0;
      var r1 = actorRect(me), r2 = actorRect(o), dx = r1.cx - r2.cx, dy = r1.cy - r2.cy;
      return Math.sqrt(dx * dx + dy * dy);
    },
    'angleto': function (a, id) {
      var me = act(id), o = findActorByName(a[0]); if (!me || !o) return 0;
      var r1 = actorRect(me), r2 = actorRect(o);
      return U.normDir(Math.atan2(r2.cy - r1.cy, r2.cx - r1.cx) * 180 / Math.PI + 90);
    },
    'textcontent': function (a) { var t = textByName(a[0]); return t ? t.content : ''; },
    'textx': function (a) { var t = textByName(a[0]); return t ? t.x : 0; },
    'texty': function (a) { var t = textByName(a[0]); return t ? t.y : 0; },
    'textvisible': function (a) { var t = textByName(a[0]); return !!(t && t.visible); },
    'textcount': function () { return M.texts ? M.texts.length : 0; },
    'join': function (a) { var s = ''; for (var i = 0; i < a.length; i++) s += U.displayValue(a[i]); return s; },
    'str': function (a) { return U.displayValue(a[0]); },
    'num': function (a) { return num(a[0]); },
    'bool': function (a) { return M.toBool(a[0]); }
  };
  function callFunction(name, args, actorId) {
    name = String(name || '').toLowerCase();
    if (Object.prototype.hasOwnProperty.call(BUILTIN, name)) return BUILTIN[name](args, actorId);
    if (M.exprFunctions && M.exprFunctions[name]) return M.exprFunctions[name](args, actorId);
    return undefined;
  }

  /* ---------- expression tokenizer ---------- */
  function isIdentStart(ch) { var c = ch.charCodeAt(0); return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || ch === '_'; }
  function isIdentChar(ch) { var c = ch.charCodeAt(0); return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || ch === '_'; }
  function isNameChar(ch) { var c = ch.charCodeAt(0); return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || ch === '_' || c > 127; }

  function tokenize(src) {
    var tokens = [], i = 0, len = src.length;
    while (i < len) {
      var ch = src.charAt(i);
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') { i++; continue; }
      if ((ch >= '0' && ch <= '9') || (ch === '.' && i + 1 < len && src.charAt(i + 1) >= '0' && src.charAt(i + 1) <= '9')) {
        var start = i, dot = false;
        while (i < len) { var c = src.charAt(i); if (c >= '0' && c <= '9') i++; else if (c === '.' && !dot) { dot = true; i++; } else break; }
        tokens.push({ type: 'number', value: parseFloat(src.substring(start, i)) }); continue;
      }
      if (ch === '"' || ch === "'") {
        var quote = ch; i++; var val = '';
        while (i < len && src.charAt(i) !== quote) {
          var sc = src.charAt(i);
          if (sc === '\\' && i + 1 < len) { var nx = src.charAt(i + 1); if (nx === quote || nx === '\\') { val += nx; i += 2; continue; } }
          val += sc; i++;
        }
        if (i >= len) throw new Error('bad string');
        i++; tokens.push({ type: 'string', value: val }); continue;
      }
      if (ch === '$') {
        i++; var vs = i;
        while (i < len && isNameChar(src.charAt(i))) i++;
        if (vs === i) throw new Error('bad var');
        tokens.push({ type: 'var', value: src.substring(vs, i) }); continue;
      }
      if (isIdentStart(ch)) {
        var is = i;
        while (i < len && isIdentChar(src.charAt(i))) i++;
        tokens.push({ type: 'ident', value: src.substring(is, i) }); continue;
      }
      var two = src.substring(i, i + 2);
      if (two === '&&' || two === '||' || two === '>=' || two === '<=' || two === '<>' || two === '!=' || two === '==') { tokens.push({ type: 'op', value: two }); i += 2; continue; }
      if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%' || ch === '<' || ch === '>' || ch === '=' || ch === '!' || ch === '&') { tokens.push({ type: 'op', value: ch }); i++; continue; }
      if (ch === '(' || ch === ')' || ch === ',' || ch === '.' || ch === '[' || ch === ']') { tokens.push({ type: 'punct', value: ch }); i++; continue; }
      throw new Error('bad char');
    }
    return tokens;
  }

  /* ---------- expression parser (recursive descent) ---------- */
  function ExprParser(tokens, actorId) { this.tokens = tokens; this.pos = 0; this.actorId = actorId || null; }
  ExprParser.prototype.peek = function () { return this.tokens[this.pos]; };
  ExprParser.prototype.next = function () { return this.tokens[this.pos++]; };
  ExprParser.prototype.isOp = function (vals) { var t = this.peek(); return t && t.type === 'op' && U.inArray(vals, t.value) >= 0; };
  ExprParser.prototype.isPunct = function (v) { var t = this.peek(); return t && t.type === 'punct' && t.value === v; };
  ExprParser.prototype.expectPunct = function (v) { var t = this.peek(); if (!t || t.type !== 'punct' || t.value !== v) throw new Error('expected ' + v); this.pos++; };
  ExprParser.prototype.parseExpression = function () { return this.parseOr(); };
  ExprParser.prototype.parseOr = function () {
    var left = this.parseAnd();
    while (this.isOp(['or', '||'])) { this.next(); left = M.toBool(left) || M.toBool(this.parseAnd()); }
    return left;
  };
  ExprParser.prototype.parseAnd = function () {
    var left = this.parseEquality();
    while (this.isOp(['and', '&&'])) { this.next(); left = M.toBool(left) && M.toBool(this.parseEquality()); }
    return left;
  };
  ExprParser.prototype.parseEquality = function () {
    var left = this.parseComparison();
    while (this.isOp(['=', '==', '<>', '!='])) {
      var op = this.next().value, right = this.parseComparison();
      left = (op === '<>' || op === '!=') ? left != right : left == right;
    }
    return left;
  };
  ExprParser.prototype.parseComparison = function () {
    var left = this.parseAdditive();
    while (this.isOp(['<', '>', '<=', '>='])) {
      var op = this.next().value, right = this.parseAdditive();
      if (op === '<') left = left < right; else if (op === '>') left = left > right;
      else if (op === '<=') left = left <= right; else left = left >= right;
    }
    return left;
  };
  ExprParser.prototype.parseAdditive = function () {
    var left = this.parseMultiplicative();
    while (this.isOp(['+', '-', '&'])) {
      var op = this.next().value, right = this.parseMultiplicative();
      if (op === '&') left = U.displayValue(left) + U.displayValue(right);
      else if (op === '+') {
        if (typeof left === 'number' && typeof right === 'number') left = left + right;
        else if (typeof left === 'string' || typeof right === 'string') left = U.displayValue(left) + U.displayValue(right);
        else left = U.num(left) - U.num(right);
      } else left = U.num(left) - U.num(right);
    }
    return left;
  };
  ExprParser.prototype.parseMultiplicative = function () {
    var left = this.parseUnary();
    while (this.isOp(['*', '/', '%'])) {
      var op = this.next().value, right = this.parseUnary();
      if (op === '*') left = U.num(left) * U.num(right);
      else if (op === '/') left = U.num(right) === 0 ? 0 : U.num(left) / U.num(right);
      else left = U.num(right) === 0 ? 0 : U.num(left) % U.num(right);
    }
    return left;
  };
  ExprParser.prototype.parseUnary = function () {
    if (this.isOp(['-'])) { this.next(); return -U.num(this.parseUnary()); }
    if (this.isOp(['+'])) { this.next(); return U.num(this.parseUnary()); }
    var t = this.peek();
    if (this.isOp(['!']) || (t && t.type === 'ident' && String(t.value).toLowerCase() === 'not')) { this.next(); return !M.toBool(this.parseUnary()); }
    return this.parsePostfix();
  };
  ExprParser.prototype.parsePostfix = function () {
    var value = this.parsePrimary();
    while (true) {
      var t = this.peek(); if (!t) break;
      if (t.type === 'punct' && t.value === '.') {
        this.next(); var id = this.next();
        if (!id || id.type !== 'ident') throw new Error('bad postfix');
        if (String(id.value).toLowerCase() === 'length') value = lengthOf(value, this.actorId);
        else throw new Error('unknown postfix');
      } else if (t.type === 'punct' && t.value === '[') {
        this.next(); var idx = this.parseExpression(); this.expectPunct(']');
        value = getItem(value, idx, this.actorId);
      } else break;
    }
    return value;
  };
  ExprParser.prototype.parsePrimary = function () {
    var t = this.peek(); if (!t) throw new Error('eof');
    if (t.type === 'number') { this.next(); return t.value; }
    if (t.type === 'string') { this.next(); return t.value; }
    if (t.type === 'var') { this.next(); return M.lookupVarOrList(t.value, this.actorId); }
    if (t.type === 'ident') {
      var name = String(t.value); this.next(); var lower = name.toLowerCase();
      if (lower === 'true') return true;
      if (lower === 'false') return false;
      if (this.isPunct('(')) {
        this.next(); var args = [];
        if (!this.isPunct(')')) { args.push(this.parseExpression()); while (this.isPunct(',')) { this.next(); args.push(this.parseExpression()); } }
        this.expectPunct(')');
        return callFunction(lower, args, this.actorId);
      }
      return M.lookupVarOrList(name, this.actorId);
    }
    if (t.type === 'punct' && t.value === '(') { this.next(); var v = this.parseExpression(); this.expectPunct(')'); return v; }
    throw new Error('bad primary');
  };

  PS.expr = {
    evalExpr: function (src, actorId) {
      src = String(src == null ? '' : src);
      if (U.trim(src) === '') return '';
      try {
        var tokens = tokenize(src);
        if (!tokens.length) return '';
        var p = new ExprParser(tokens, actorId);
        var v = p.parseExpression();
        if (p.pos < tokens.length) throw new Error('trailing');
        return v;
      } catch (e) { return src; }
    }
  };
})(window.PS = window.PS || {});