(function (PS) {
  var U = PS.util;

  var M = PS.model = {
    STAGE_W: 288,
    STAGE_H: 216,
    ACTOR_SIZE: 80,

    actors: [],
    selectedActorId: null,
    nextActorId: 1,

    blocks: {},
    selectedBlockId: null,
    nextBlockId: 1,
    dragState: null,

    vars: [],
    nextVarId: 1,

    lists: [],
    nextListId: 1,
    selectedListId: null,

    resources: [],
    nextResourceId: 1,
    supportsFiles: !!(window.FileReader && window.File),

    running: false,
    runToken: 0,
    activeRuns: 0,
    timers: [],
    snapshot: null,
    suppressBaselineUpdate: false,
    exprFunctions: {},

    input: {
      keys: {}
    },

    mouse: {
      x: 0,
      y: 0,
      pressed: false
    },

    runningScripts: {},
    frameTimer: null,
    initialRemaining: 0,
    eventMode: false,
    whileMode: false,
    hatCache: null,
    inputListenersInstalled: false,

    CATEGORIES: [
      { id: 'events', title: 'События' },
      { id: 'motion', title: 'Движение' },
      { id: 'looks', title: 'Внешность' },
      { id: 'control', title: 'Управление' },
      { id: 'variables', title: 'Переменные' },
      { id: 'lists', title: 'Списки' }
    ],

    BLOCK_DEFS: {
      whenRun: {
        cat: 'events',
        cls: 'cat-events',
        hat: true,
        parts: ['когда запущено']
      },

      whenActorPressed: {
        cat: 'events',
        cls: 'cat-events',
        hat: true,
        parts: ['когда актёр нажат']
      },

      afterActorPressed: {
        cat: 'events',
        cls: 'cat-events',
        hat: true,
        parts: ['после нажатия актёра']
      },

      whileActorPressed: {
        cat: 'events',
        cls: 'cat-events',
        hat: true,
        parts: ['пока актёр нажат']
      },

      whenKeyPressed: {
        cat: 'events',
        cls: 'cat-events',
        hat: true,
        parts: [
          'когда клавиша ',
          { key: 'key', type: 'text', value: 'space', size: 70 },
          ' нажата'
        ]
      },

      afterKeyPressed: {
        cat: 'events',
        cls: 'cat-events',
        hat: true,
        parts: [
          'после нажатия клавиши ',
          { key: 'key', type: 'text', value: 'space', size: 70 }
        ]
      },

      whileKeyPressed: {
        cat: 'events',
        cls: 'cat-events',
        hat: true,
        parts: [
          'пока клавиша ',
          { key: 'key', type: 'text', value: 'space', size: 70 },
          ' нажата'
        ]
      },

      move: {
        cat: 'motion',
        cls: 'cat-motion',
        parts: ['идти ', { key: 'steps', type: 'text', value: '10', size: 54 }, ' шагов']
      },

      turnRight: {
        cat: 'motion',
        cls: 'cat-motion',
        parts: ['повернуть направо на ', { key: 'deg', type: 'text', value: '15', size: 54 }, '°']
      },

      turnLeft: {
        cat: 'motion',
        cls: 'cat-motion',
        parts: ['повернуть налево на ', { key: 'deg', type: 'text', value: '15', size: 54 }, '°']
      },

      setDirection: {
        cat: 'motion',
        cls: 'cat-motion',
        parts: ['направление ', { key: 'dir', type: 'text', value: '90', size: 54 }]
      },

      pointTowards: {
        cat: 'motion',
        cls: 'cat-motion',
        parts: [
          'повернуть к x ',
          { key: 'x', type: 'text', value: '100', size: 48 },
          ' y ',
          { key: 'y', type: 'text', value: '60', size: 48 }
        ]
      },

      goTo: {
        cat: 'motion',
        cls: 'cat-motion',
        parts: [
          'в x ',
          { key: 'x', type: 'text', value: '100', size: 48 },
          ' y ',
          { key: 'y', type: 'text', value: '60', size: 48 }
        ]
      },

      changeX: {
        cat: 'motion',
        cls: 'cat-motion',
        parts: ['изменить x на ', { key: 'dx', type: 'text', value: '10', size: 54 }]
      },

      changeY: {
        cat: 'motion',
        cls: 'cat-motion',
        parts: ['изменить y на ', { key: 'dy', type: 'text', value: '10', size: 54 }]
      },

      setX: {
        cat: 'motion',
        cls: 'cat-motion',
        parts: ['x = ', { key: 'x', type: 'text', value: '100', size: 54 }]
      },

      setY: {
        cat: 'motion',
        cls: 'cat-motion',
        parts: ['y = ', { key: 'y', type: 'text', value: '60', size: 54 }]
      },

      bounceAtEdge: {
        cat: 'motion',
        cls: 'cat-motion',
        parts: ['отскочить от края']
      },

      say: {
        cat: 'looks',
        cls: 'cat-looks',
        parts: ['говорить ', { key: 'text', type: 'text', value: '"Привет!"', size: 120 }]
      },

      think: {
        cat: 'looks',
        cls: 'cat-looks',
        parts: ['думать ', { key: 'text', type: 'text', value: '"Хм..."', size: 120 }]
      },

      show: {
        cat: 'looks',
        cls: 'cat-looks',
        parts: ['показать актёра']
      },

      hide: {
        cat: 'looks',
        cls: 'cat-looks',
        parts: ['спрятать актёра']
      },

      setSize: {
        cat: 'looks',
        cls: 'cat-looks',
        parts: ['размер ', { key: 'size', type: 'text', value: '100', size: 54 }, ' %']
      },

      changeSize: {
        cat: 'looks',
        cls: 'cat-looks',
        parts: ['изменить размер на ', { key: 'delta', type: 'text', value: '10', size: 54 }, ' %']
      },

      goFront: {
        cat: 'looks',
        cls: 'cat-looks',
        parts: ['на передний план']
      },

      goBack: {
        cat: 'looks',
        cls: 'cat-looks',
        parts: ['на задний план']
      },

      wait: {
        cat: 'control',
        cls: 'cat-control',
        parts: ['ждать ', { key: 'sec', type: 'text', value: '1', size: 54 }, ' сек']
      },

      waitUntil: {
        cat: 'control',
        cls: 'cat-control',
        parts: ['ждать, пока ', { key: 'cond', type: 'text', value: 'true', size: 120 }]
      },

      repeatStart: {
        cat: 'control',
        cls: 'cat-control marker-start',
        parts: ['повторять ', { key: 'times', type: 'text', value: '10', size: 54 }, ' раз']
      },

      repeatEnd: {
        cat: 'control',
        cls: 'cat-control marker-end',
        parts: ['конец повторения']
      },

      ifStart: {
        cat: 'control',
        cls: 'cat-control marker-start',
        parts: ['если ', { key: 'cond', type: 'text', value: '$health > 50', size: 130 }]
      },

      else: {
        cat: 'control',
        cls: 'cat-control marker-mid',
        parts: ['иначе']
      },

      ifEnd: {
        cat: 'control',
        cls: 'cat-control marker-end',
        parts: ['конец если']
      },

      whileStart: {
        cat: 'control',
        cls: 'cat-control marker-start',
        parts: ['повторять, пока ', { key: 'cond', type: 'text', value: '$health > 0', size: 130 }]
      },

      whileEnd: {
        cat: 'control',
        cls: 'cat-control marker-end',
        parts: ['конец повт. пока']
      },

      stopAll: {
        cat: 'control',
        cls: 'cat-control',
        parts: ['остановить всё']
      },

      setVar: {
        cat: 'variables',
        cls: 'cat-variables',
        parts: [
          'установить ',
          { key: 'var', type: 'varSelect', value: '' },
          ' в ',
          { key: 'value', type: 'text', value: '0', size: 90 }
        ]
      },

      changeVar: {
        cat: 'variables',
        cls: 'cat-variables',
        parts: [
          'изменить ',
          { key: 'var', type: 'varSelect', value: '' },
          ' на ',
          { key: 'delta', type: 'text', value: '1', size: 70 }
        ]
      },

      showVar: {
        cat: 'variables',
        cls: 'cat-variables',
        parts: ['показать переменную ', { key: 'var', type: 'varSelect', value: '' }]
      },

      hideVar: {
        cat: 'variables',
        cls: 'cat-variables',
        parts: ['спрятать переменную ', { key: 'var', type: 'varSelect', value: '' }]
      },

      addToList: {
        cat: 'lists',
        cls: 'cat-lists',
        parts: [
          'добавить в ',
          { key: 'list', type: 'listSelect', value: '' },
          ' ',
          { key: 'item', type: 'text', value: '"новый"', size: 90 }
        ]
      },

      deleteListItem: {
        cat: 'lists',
        cls: 'cat-lists',
        parts: [
          'удалить из ',
          { key: 'list', type: 'listSelect', value: '' },
          ' элемент ',
          { key: 'index', type: 'text', value: '1', size: 54 }
        ]
      },

      insertListItem: {
        cat: 'lists',
        cls: 'cat-lists',
        parts: [
          'вставить в ',
          { key: 'list', type: 'listSelect', value: '' },
          ' позицию ',
          { key: 'pos', type: 'text', value: '1', size: 48 },
          ' предмет ',
          { key: 'item', type: 'text', value: '"текст"', size: 80 }
        ]
      },

      replaceListItem: {
        cat: 'lists',
        cls: 'cat-lists',
        parts: [
          'заменить в ',
          { key: 'list', type: 'listSelect', value: '' },
          ' элемент ',
          { key: 'index', type: 'text', value: '1', size: 48 },
          ' на ',
          { key: 'value', type: 'text', value: '"новый"', size: 80 }
        ]
      },

      clearList: {
        cat: 'lists',
        cls: 'cat-lists',
        parts: ['очистить список ', { key: 'list', type: 'listSelect', value: '' }]
      }
    }
  };

  M.captureBaseline = function () {
    if (PS.runtime && PS.runtime.clearSpeech) {
      PS.runtime.clearSpeech();
    } else {
      for (var i = 0; i < M.actors.length; i++) {
        var a = M.actors[i];
        a.say = '';

        if (a.speechEl) {
          a.speechEl.innerHTML = '';
          a.speechEl.style.display = 'none';
        }
      }
    }

    M.snapshot = M.cloneState();
  };

  M.invalidateSnapshot = function () {
    if (!M.running && !M.suppressBaselineUpdate) {
      M.captureBaseline();
    }
  };

  M.getActorById = function (id) {
    for (var i = 0; i < M.actors.length; i++) {
      if (M.actors[i].id == id) return M.actors[i];
    }
    return null;
  };

  M.getActorIndexById = function (id) {
    for (var i = 0; i < M.actors.length; i++) {
      if (M.actors[i].id == id) return i;
    }
    return -1;
  };

  M.getSelectedActor = function () {
    return M.getActorById(M.selectedActorId);
  };

  M.getVariableById = function (id) {
    for (var i = 0; i < M.vars.length; i++) {
      if (M.vars[i].id == id) return M.vars[i];
    }
    return null;
  };

  M.findVariable = function (name, owner) {
    for (var i = 0; i < M.vars.length; i++) {
      if (M.vars[i].name == name && M.vars[i].owner == owner) return M.vars[i];
    }
    return null;
  };

  M.getVariableByNameGlobal = function (name) {
    return M.findVariable(name, 'global');
  };

  M.getVariableByNameScope = function (name, actorId) {
    if (!actorId) return null;
    return M.findVariable(name, actorId);
  };

  M.getVariableByNameAny = function (name) {
    for (var i = 0; i < M.vars.length; i++) {
      if (M.vars[i].name == name) return M.vars[i];
    }
    return null;
  };

  M.getListById = function (id) {
    for (var i = 0; i < M.lists.length; i++) {
      if (M.lists[i].id == id) return M.lists[i];
    }
    return null;
  };

  M.findList = function (name, owner) {
    for (var i = 0; i < M.lists.length; i++) {
      if (M.lists[i].name == name && M.lists[i].owner == owner) return M.lists[i];
    }
    return null;
  };

  M.getListByNameGlobal = function (name) {
    return M.findList(name, 'global');
  };

  M.getListByNameScope = function (name, actorId) {
    if (!actorId) return null;
    return M.findList(name, actorId);
  };

  M.getListByNameAny = function (name) {
    for (var i = 0; i < M.lists.length; i++) {
      if (M.lists[i].name == name) return M.lists[i];
    }
    return null;
  };

  M.lookupVarOrList = function (name, actorId) {
    var v = M.getVariableByNameScope(name, actorId) || M.getVariableByNameGlobal(name);
    if (v) return v.value;

    var l = M.getListByNameScope(name, actorId) || M.getListByNameGlobal(name);
    if (l) return l.items;

    return undefined;
  };

  M.findVarForActor = function (name, actorId) {
    return M.getVariableByNameScope(name, actorId) || M.getVariableByNameGlobal(name);
  };

  M.findListForActor = function (name, actorId) {
    return M.getListByNameScope(name, actorId) || M.getListByNameGlobal(name);
  };

  M.cloneActors = function () {
    var arr = [];

    for (var i = 0; i < M.actors.length; i++) {
      var a = M.actors[i];

      arr.push({
        id: a.id,
        name: a.name,
        x: a.x,
        y: a.y,
        direction: a.direction,
        visible: a.visible,
        image: a.image,
        say: a.say,
        artOffset: a.artOffset,
        size: a.size,
        layer: a.layer
      });
    }

    return arr;
  };

  M.restoreActors = function (arr) {
    if (!arr) return;

    for (var i = 0; i < arr.length; i++) {
      var saved = arr[i];
      var a = M.getActorById(saved.id);
      if (!a) continue;

      a.name = saved.name;
      a.x = saved.x;
      a.y = saved.y;
      a.direction = saved.direction;
      a.visible = saved.visible;
      a.image = saved.image;
      a.say = saved.say;
      a.artOffset = saved.artOffset;
      a.size = saved.size;
      a.layer = saved.layer;
    }
  };

  M.cloneVars = function () {
    var arr = [];

    for (var i = 0; i < M.vars.length; i++) {
      arr.push({
        id: M.vars[i].id,
        name: M.vars[i].name,
        value: U.cloneValue(M.vars[i].value),
        visible: M.vars[i].visible,
        owner: M.vars[i].owner
      });
    }

    return arr;
  };

  M.restoreVars = function (arr) {
    if (!arr) return;

    for (var i = 0; i < arr.length; i++) {
      var v = M.getVariableById(arr[i].id);
      if (!v) continue;

      v.name = arr[i].name;
      v.value = U.cloneValue(arr[i].value);
      v.visible = arr[i].visible;
      v.owner = arr[i].owner || 'global';
    }
  };

  M.cloneLists = function () {
    var arr = [];

    for (var i = 0; i < M.lists.length; i++) {
      var items = [];

      for (var j = 0; j < M.lists[i].items.length; j++) {
        items.push(U.cloneValue(M.lists[i].items[j]));
      }

      arr.push({
        id: M.lists[i].id,
        name: M.lists[i].name,
        items: items,
        owner: M.lists[i].owner
      });
    }

    return arr;
  };

  M.restoreLists = function (arr) {
    if (!arr) return;

    for (var i = 0; i < arr.length; i++) {
      var l = M.getListById(arr[i].id);
      if (!l) continue;

      l.name = arr[i].name;
      l.owner = arr[i].owner || 'global';
      l.items = [];

      for (var j = 0; j < arr[i].items.length; j++) {
        l.items.push(U.cloneValue(arr[i].items[j]));
      }
    }
  };

  M.cloneState = function () {
    return {
      actors: M.cloneActors(),
      vars: M.cloneVars(),
      lists: M.cloneLists()
    };
  };

  M.restoreState = function (st) {
    if (!st) return;

    M.restoreActors(st.actors);
    M.restoreVars(st.vars);
    M.restoreLists(st.lists);
  };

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

  function toBool(v) {
    if (v === true || v === false) return v;
    if (typeof v === 'number') return v !== 0;

    if (typeof v === 'string') {
      var s = v.toLowerCase();
      return s !== '' && s !== 'false' && s !== '0';
    }

    if (U.isArray(v)) return v.length > 0;

    return !!v;
  }

  function lengthOf(v, actorId) {
    if (U.isArray(v)) return v.length;

    if (typeof v === 'string') {
      var l = M.getListByNameScope(v, actorId) || M.getListByNameGlobal(v);
      if (l) return l.items.length;
      return v.length;
    }

    return 0;
  }

  function resolveList(v, actorId) {
    if (U.isArray(v)) return v;

    if (typeof v === 'string') {
      var l = M.getListByNameScope(v, actorId) || M.getListByNameGlobal(v);
      if (l) return l.items;
    }

    return [];
  }

  function getItem(v, idx, actorId) {
    var n = U.num(idx);

    if (U.isArray(v)) {
      if (n < 1 || n > v.length) return '';
      return v[n - 1];
    }

    if (typeof v === 'string') {
      var l = M.getListByNameScope(v, actorId) || M.getListByNameGlobal(v);

      if (l) {
        if (n < 1 || n > l.items.length) return '';
        return l.items[n - 1];
      }

      if (n < 1 || n > v.length) return '';
      return v.charAt(n - 1);
    }

    return '';
  }
  
  function callFunction(name, args, actorId) {
    var i;

    name = String(name || '').toLowerCase();

    if (name === 'random') {
      var mn, mx;

      if (args.length === 1) {
        mn = 1;
        mx = U.num(args[0]);
      } else {
        mn = U.num(args[0]);
        mx = U.num(args[1]);
      }

      if (mn > mx) {
        var tmp = mn;
        mn = mx;
        mx = tmp;
      }

      mn = Math.ceil(mn);
      mx = Math.floor(mx);

      if (mx < mn) return mn;

      return Math.floor(Math.random() * (mx - mn + 1)) + mn;
    }

    if (name === 'min') {
      var res = Infinity;

      for (i = 0; i < args.length; i++) {
        res = Math.min(res, U.num(args[i]));
      }

      return res === Infinity ? 0 : res;
    }

    if (name === 'max') {
      var res2 = -Infinity;

      for (i = 0; i < args.length; i++) {
        res2 = Math.max(res2, U.num(args[i]));
      }

      return res2 === -Infinity ? 0 : res2;
    }

    if (name === 'abs') return Math.abs(U.num(args[0]));
    if (name === 'round') return Math.round(U.num(args[0]));
    if (name === 'floor') return Math.floor(U.num(args[0]));
    if (name === 'ceil') return Math.ceil(U.num(args[0]));

    if (name === 'length' || name === 'listlength') {
      return lengthOf(args[0], actorId);
    }

    if (name === 'item' || name === 'listitem') {
      return getItem(resolveList(args[0], actorId), args[1], actorId);
    }

    if (name === 'contains' || name === 'listcontains') {
      var arr = resolveList(args[0], actorId);
      var val = args[1];

      for (i = 0; i < arr.length; i++) {
        if (arr[i] == val) return true;
      }

      return false;
    }

    if (name === 'randomitem') {
      var rarr = resolveList(args[0], actorId);

      if (!rarr.length) return '';

      return rarr[Math.floor(Math.random() * rarr.length)];
    }

    if (name === 'key' || name === 'keypressed') {
      var k = normalizeKeyName(args[0]);
      return !!(M.input && M.input.keys[k]);
    }

    if (name === 'mousepressed') {
      return !!(M.mouse && M.mouse.pressed);
    }

    if (name === 'mousex') {
      return M.mouse ? M.mouse.x : 0;
    }

    if (name === 'mousey') {
      return M.mouse ? M.mouse.y : 0;
    }

    var act = M.getActorById(actorId);

    if (name === 'actorx') {
      return act ? act.x : 0;
    }

    if (name === 'actory') {
      return act ? act.y : 0;
    }

    if (name === 'actordirection') {
      return act ? act.direction : 90;
    }

    if (name === 'actorsize') {
      return act ? (act.size || 100) : 100;
    }

    if (name === 'actorvisible') {
      return !!(act && act.visible);
    }

    if (name === 'actorname') {
      return act ? act.name : '';
    }

    if (name === 'actorpressed') {
      return !!(act && act.pressed);
    }

    if (name === 'randomdirection') {
      return Math.floor(Math.random() * 360);
    }

    if (name === 'randomx') {
      var rw = Math.max(1, M.STAGE_W - M.ACTOR_SIZE);
      return Math.floor(Math.random() * rw);
    }

    if (name === 'randomy') {
      var rh = Math.max(1, M.STAGE_H - M.ACTOR_SIZE);
      return Math.floor(Math.random() * rh);
    }
    
        if (name === 'httpstatus') {
      var hs = psHttp(actorId);
      return hs ? U.num(hs.status) : 0;
    }

    if (name === 'httptext') {
      var ht = psHttp(actorId);
      return ht ? String(ht.text || '') : '';
    }

    if (name === 'httpheader') {
      var hh = psHttp(actorId);
      return hh ? psHeaderLower(hh.headers, args[0]) : '';
    }

    if (name === 'httpjson') {
      var hj = psHttp(actorId);
      if (!hj || !hj.json) return '';
      var hv = psPath(hj.json, U.displayValue(args[0]));
      return hv === undefined ? '' : hv;
    }

    if (name === 'httpok') {
      var ho = psHttp(actorId);
      return !!(ho && ho.status >= 200 && ho.status < 300);
    }

    if (name === 'velocityx') {
      return act ? U.num(act.vx) : 0;
    }

    if (name === 'velocityy') {
      return act ? U.num(act.vy) : 0;
    }

    if (name === 'speed') {
      if (!act) return 0;
      var svx = U.num(act.vx);
      var svy = U.num(act.vy);
      return Math.sqrt(svx * svx + svy * svy);
    }

    if (name === 'mass') {
      return act && U.num(act.mass) > 0 ? U.num(act.mass) : 1;
    }

    if (name === 'friction') {
      return act ? U.num(act.friction) : 0;
    }

    if (name === 'bounce') {
      return act ? U.num(act.bounce) : 0;
    }

    if (name === 'gravityscale') {
      return act && act.gravityScale !== undefined ? U.num(act.gravityScale) : 1;
    }

    if (name === 'isphysicsenabled') {
      return !!(act && act.physicsEnabled);
    }

    if (name === 'collideswith') {
      var other = psFindActorByName(args[0]);
      return psOverlapActors(act, other);
    }

    if (name === 'distanceto') {
      var od = psFindActorByName(args[0]);
      if (!act || !od) return 0;

      var ar = psActorRect(act);
      var br = psActorRect(od);
      var dx = ar.cx - br.cx;
      var dy = ar.cy - br.cy;

      return Math.sqrt(dx * dx + dy * dy);
    }

    if (name === 'angleto') {
      var oa = psFindActorByName(args[0]);
      if (!act || !oa) return 0;

      var acr = psActorRect(act);
      var ocr = psActorRect(oa);

      return U.normDir(Math.atan2(ocr.cy - acr.cy, ocr.cx - acr.cx) * 180 / Math.PI + 90);
    }

    if (name === 'textcontent') {
      var tc = psTextByName(args[0]);
      return tc ? tc.content : '';
    }

    if (name === 'textx') {
      var tx = psTextByName(args[0]);
      return tx ? tx.x : 0;
    }

    if (name === 'texty') {
      var ty = psTextByName(args[0]);
      return ty ? ty.y : 0;
    }

    if (name === 'textvisible') {
      var tv = psTextByName(args[0]);
      return !!(tv && tv.visible);
    }

    if (name === 'textcount') {
      return M.texts ? M.texts.length : 0;
    }
    
        if (name === 'httpstatus') {
      var hs = psHttp(actorId);
      return hs ? U.num(hs.status) : 0;
    }

    if (name === 'httptext') {
      var ht = psHttp(actorId);
      return ht ? String(ht.text || '') : '';
    }

    if (name === 'httpheader') {
      var hh = psHttp(actorId);
      return hh ? psHeaderLower(hh.headers, args[0]) : '';
    }

    if (name === 'httpjson') {
      var hj = psHttp(actorId);
      if (!hj || !hj.json) return '';
      var hv = psPath(hj.json, U.displayValue(args[0]));
      return hv === undefined ? '' : hv;
    }

    if (name === 'httpok') {
      var ho = psHttp(actorId);
      return !!(ho && ho.status >= 200 && ho.status < 300);
    }

    if (name === 'velocityx') {
      return act ? U.num(act.vx) : 0;
    }

    if (name === 'velocityy') {
      return act ? U.num(act.vy) : 0;
    }

    if (name === 'speed') {
      if (!act) return 0;
      var svx = U.num(act.vx);
      var svy = U.num(act.vy);
      return Math.sqrt(svx * svx + svy * svy);
    }

    if (name === 'mass') {
      return act && U.num(act.mass) > 0 ? U.num(act.mass) : 1;
    }

    if (name === 'friction') {
      return act ? U.num(act.friction) : 0;
    }

    if (name === 'bounce') {
      return act ? U.num(act.bounce) : 0;
    }

    if (name === 'gravityscale') {
      return act && act.gravityScale !== undefined ? U.num(act.gravityScale) : 1;
    }

    if (name === 'isphysicsenabled') {
      return !!(act && act.physicsEnabled);
    }

    if (name === 'collideswith') {
      var other = psFindActorByName(args[0]);
      return psOverlapActors(act, other);
    }

    if (name === 'distanceto') {
      var od = psFindActorByName(args[0]);
      if (!act || !od) return 0;

      var ar = psActorRect(act);
      var br = psActorRect(od);
      var dx = ar.cx - br.cx;
      var dy = ar.cy - br.cy;

      return Math.sqrt(dx * dx + dy * dy);
    }

    if (name === 'angleto') {
      var oa = psFindActorByName(args[0]);
      if (!act || !oa) return 0;

      var acr = psActorRect(act);
      var ocr = psActorRect(oa);

      return U.normDir(Math.atan2(ocr.cy - acr.cy, ocr.cx - acr.cx) * 180 / Math.PI + 90);
    }

    if (name === 'textcontent') {
      var tc = psTextByName(args[0]);
      return tc ? tc.content : '';
    }

    if (name === 'textx') {
      var tx = psTextByName(args[0]);
      return tx ? tx.x : 0;
    }

    if (name === 'texty') {
      var ty = psTextByName(args[0]);
      return ty ? ty.y : 0;
    }

    if (name === 'textvisible') {
      var tv = psTextByName(args[0]);
      return !!(tv && tv.visible);
    }

    if (name === 'textcount') {
      return M.texts ? M.texts.length : 0;
    }

    if (name === 'join') {
      var s = '';

      for (i = 0; i < args.length; i++) {
        s += U.displayValue(args[i]);
      }

      return s;
    }

    if (name === 'str') return U.displayValue(args[0]);
    if (name === 'num') return U.num(args[0]);
    if (name === 'bool') return toBool(args[0]);

    if (M.exprFunctions && M.exprFunctions[name]) {
      return M.exprFunctions[name](args, actorId);
    }

    return undefined;
}
  
    function psFindActorByName(name) {
    name = U.trim(String(name == null ? '' : name)).toLowerCase();

    for (var i = 0; i < M.actors.length; i++) {
      if (String(M.actors[i].name || '').toLowerCase() == name) {
        return M.actors[i];
      }
    }

    return null;
  }

  function psActorRect(a) {
    var size = M.ACTOR_SIZE * ((a && a.size) || 100) / 100;
    return {
      x: a.x,
      y: a.y,
      w: size,
      h: size,
      cx: a.x + size / 2,
      cy: a.y + size / 2
    };
  }

  function psOverlapActors(a, b) {
    if (!a || !b || a == b) return false;

    var r1 = psActorRect(a);
    var r2 = psActorRect(b);

    return r1.x < r2.x + r2.w &&
           r1.x + r1.w > r2.x &&
           r1.y < r2.y + r2.h &&
           r1.y + r1.h > r2.y;
  }

  function psHttp(actorId) {
    if (!M.http || !M.http.byActor) return null;
    return M.http.byActor[actorId] || null;
  }

  function psHeaderLower(headers, name) {
    if (!headers) return '';

    name = String(name == null ? '' : name).toLowerCase();

    for (var k in headers) {
      if (Object.prototype.hasOwnProperty.call(headers, k)) {
        if (String(k).toLowerCase() == name) {
          return headers[k];
        }
      }
    }

    return '';
  }

  function psPath(obj, path) {
    path = U.trim(String(path == null ? '' : path));

    if (!path || obj == null) return undefined;

    var normalized = path
      .replace(/\[(\w+)\]/g, '.$1')
      .replace(/^\./, '');

    var parts = normalized.split('.');
    var cur = obj;

    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return undefined;
      cur = cur[parts[i]];
    }

    return cur;
  }

  function psTextByName(name) {
    name = U.trim(String(name == null ? '' : name));

    if (!M.texts) return null;

    for (var i = 0; i < M.texts.length; i++) {
      if (M.texts[i].name == name) return M.texts[i];
    }

    var lower = name.toLowerCase();

    for (i = 0; i < M.texts.length; i++) {
      if (String(M.texts[i].name || '').toLowerCase() == lower) {
        return M.texts[i];
      }
    }

    return null;
  }

  function isIdentStart(ch) {
    var c = ch.charCodeAt(0);
    return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || ch === '_';
  }

  function isIdentChar(ch) {
    var c = ch.charCodeAt(0);
    return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || ch === '_';
  }

  function isNameChar(ch) {
    var c = ch.charCodeAt(0);
    return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || ch === '_' || c > 127;
  }

  function tokenize(src) {
    var tokens = [];
    var i = 0;
    var len = src.length;

    while (i < len) {
      var ch = src.charAt(i);

      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
        i++;
        continue;
      }

      if ((ch >= '0' && ch <= '9') || (ch === '.' && i + 1 < len && src.charAt(i + 1) >= '0' && src.charAt(i + 1) <= '9')) {
        var start = i;
        var dot = false;

        while (i < len) {
          var c = src.charAt(i);

          if (c >= '0' && c <= '9') {
            i++;
          } else if (c === '.' && !dot) {
            dot = true;
            i++;
          } else {
            break;
          }
        }

        tokens.push({ type: 'number', value: parseFloat(src.substring(start, i)) });
        continue;
      }

      if (ch === '"' || ch === "'") {
        var quote = ch;
        i++;

        var val = '';

        while (i < len && src.charAt(i) !== quote) {
          var sc = src.charAt(i);

          if (sc === '\\' && i + 1 < len) {
            var nx = src.charAt(i + 1);

            if (nx === quote || nx === '\\') {
              val += nx;
              i += 2;
              continue;
            }
          }

          val += sc;
          i++;
        }

        if (i >= len) throw new Error('bad string');

        i++;
        tokens.push({ type: 'string', value: val });
        continue;
      }

      if (ch === '$') {
        i++;

        var vs = i;

        while (i < len && isNameChar(src.charAt(i))) {
          i++;
        }

        if (vs === i) throw new Error('bad var');

        tokens.push({ type: 'var', value: src.substring(vs, i) });
        continue;
      }

      if (isIdentStart(ch)) {
        var is = i;

        while (i < len && isIdentChar(src.charAt(i))) {
          i++;
        }

        tokens.push({ type: 'ident', value: src.substring(is, i) });
        continue;
      }

      var two = src.substring(i, i + 2);

      if (two === '&&' || two === '||' || two === '>=' || two === '<=' || two === '<>' || two === '!=' || two === '==') {
        tokens.push({ type: 'op', value: two });
        i += 2;
        continue;
      }

      if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%' || ch === '<' || ch === '>' || ch === '=' || ch === '!' || ch === '&') {
        tokens.push({ type: 'op', value: ch });
        i++;
        continue;
      }

      if (ch === '(' || ch === ')' || ch === ',' || ch === '.' || ch === '[' || ch === ']') {
        tokens.push({ type: 'punct', value: ch });
        i++;
        continue;
      }

      throw new Error('bad char');
    }

    return tokens;
  }

  function ExprParser(tokens, actorId) {
    this.tokens = tokens;
    this.pos = 0;
    this.actorId = actorId || null;
  }

  ExprParser.prototype.peek = function () {
    return this.tokens[this.pos];
  };

  ExprParser.prototype.next = function () {
    return this.tokens[this.pos++];
  };

  ExprParser.prototype.isOp = function (vals) {
    var t = this.peek();
    return t && t.type === 'op' && U.inArray(vals, t.value) >= 0;
  };

  ExprParser.prototype.isPunct = function (v) {
    var t = this.peek();
    return t && t.type === 'punct' && t.value === v;
  };

  ExprParser.prototype.expectPunct = function (v) {
    var t = this.peek();

    if (!t || t.type !== 'punct' || t.value !== v) {
      throw new Error('expected ' + v);
    }

    this.pos++;
  };

  ExprParser.prototype.parseExpression = function () {
    return this.parseOr();
  };

  ExprParser.prototype.parseOr = function () {
    var left = this.parseAnd();

    while (this.isOp(['or', '||'])) {
      this.next();

      var right = this.parseAnd();
      left = toBool(left) || toBool(right);
    }

    return left;
  };

  ExprParser.prototype.parseAnd = function () {
    var left = this.parseEquality();

    while (this.isOp(['and', '&&'])) {
      this.next();

      var right = this.parseEquality();
      left = toBool(left) && toBool(right);
    }

    return left;
  };

  ExprParser.prototype.parseEquality = function () {
    var left = this.parseComparison();

    while (this.isOp(['=', '==', '<>', '!='])) {
      var op = this.next().value;
      var right = this.parseComparison();

      if (op === '<>' || op === '!=') {
        left = left != right;
      } else {
        left = left == right;
      }
    }

    return left;
  };

  ExprParser.prototype.parseComparison = function () {
    var left = this.parseAdditive();

    while (this.isOp(['<', '>', '<=', '>='])) {
      var op = this.next().value;
      var right = this.parseAdditive();

      if (op === '<') left = left < right;
      else if (op === '>') left = left > right;
      else if (op === '<=') left = left <= right;
      else left = left >= right;
    }

    return left;
  };

  ExprParser.prototype.parseAdditive = function () {
    var left = this.parseMultiplicative();

    while (this.isOp(['+', '-', '&'])) {
      var op = this.next().value;
      var right = this.parseMultiplicative();

      if (op === '&') {
        left = U.displayValue(left) + U.displayValue(right);
      } else if (op === '+') {
        if (typeof left === 'number' && typeof right === 'number') {
          left = left + right;
        } else if (typeof left === 'string' || typeof right === 'string') {
          left = U.displayValue(left) + U.displayValue(right);
        } else {
          left = U.num(left) + U.num(right);
        }
      } else {
        left = U.num(left) - U.num(right);
      }
    }

    return left;
  };

  ExprParser.prototype.parseMultiplicative = function () {
    var left = this.parseUnary();

    while (this.isOp(['*', '/', '%'])) {
      var op = this.next().value;
      var right = this.parseUnary();

      if (op === '*') {
        left = U.num(left) * U.num(right);
      } else if (op === '/') {
        left = U.num(right) === 0 ? 0 : U.num(left) / U.num(right);
      } else {
        left = U.num(right) === 0 ? 0 : U.num(left) % U.num(right);
      }
    }

    return left;
  };

  ExprParser.prototype.parseUnary = function () {
    if (this.isOp(['-'])) {
      this.next();
      return -U.num(this.parseUnary());
    }

    if (this.isOp(['+'])) {
      this.next();
      return U.num(this.parseUnary());
    }

    var t = this.peek();

    if (this.isOp(['!']) || (t && t.type === 'ident' && String(t.value).toLowerCase() === 'not')) {
      this.next();
      return !toBool(this.parseUnary());
    }

    return this.parsePostfix();
  };

  ExprParser.prototype.parsePostfix = function () {
    var value = this.parsePrimary();

    while (true) {
      var t = this.peek();

      if (!t) break;

      if (t.type === 'punct' && t.value === '.') {
        this.next();

        var id = this.next();

        if (!id || id.type !== 'ident') {
          throw new Error('bad postfix');
        }

        if (String(id.value).toLowerCase() === 'length') {
          value = lengthOf(value, this.actorId);
        } else {
          throw new Error('unknown postfix');
        }
      } else if (t.type === 'punct' && t.value === '[') {
        this.next();

        var idx = this.parseExpression();
        this.expectPunct(']');

        value = getItem(value, idx, this.actorId);
      } else {
        break;
      }
    }

    return value;
  };

  ExprParser.prototype.parsePrimary = function () {
    var t = this.peek();

    if (!t) throw new Error('eof');

    if (t.type === 'number') {
      this.next();
      return t.value;
    }

    if (t.type === 'string') {
      this.next();
      return t.value;
    }

    if (t.type === 'var') {
      this.next();
      return M.lookupVarOrList(t.value, this.actorId);
    }

    if (t.type === 'ident') {
      var name = String(t.value);
      this.next();

      var lower = name.toLowerCase();

      if (lower === 'true') return true;
      if (lower === 'false') return false;

      if (this.isPunct('(')) {
        this.next();

        var args = [];

        if (!this.isPunct(')')) {
          args.push(this.parseExpression());

          while (this.isPunct(',')) {
            this.next();
            args.push(this.parseExpression());
          }
        }

        this.expectPunct(')');
        return callFunction(lower, args, this.actorId);
      }

      return M.lookupVarOrList(name, this.actorId);
    }

    if (t.type === 'punct' && t.value === '(') {
      this.next();

      var v = this.parseExpression();
      this.expectPunct(')');

      return v;
    }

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

        if (p.pos < tokens.length) {
          throw new Error('trailing');
        }

        return v;
      } catch (e) {
        return src;
      }
    }
  };

})(window.PS = window.PS || {});