(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;
  var rt = PS.runtime;
  var io = PS.io;
  var X = PS.expr;
  var bp = PS.blockPack;

  if (!U || !M || !ed || !rt || !X) return;
  if (M.__psFunctionsPatched) return;

  M.__psFunctionsPatched = true;

  var fn = PS.functions = {};

  if (!M.envs) M.envs = {};
  if (!M.nextEnvId) M.nextEnvId = 1;
  if (!M.functionsCache) M.functionsCache = null;
  if (!M.http) M.http = { byActor: {}, active: [] };
  if (!M.http.active) M.http.active = [];
  if (!M.http.byActor) M.http.byActor = {};

  M.currentEnv = null;

  function injectFunctionsStyles() {
    if (document.getElementById('ps-functions-style')) return;

    var css = [
      '.block.cat-functions,',
      '.palette-block.cat-functions {',
      '  background: #6d5b8c !important;',
      '}',
      '',
      '.block.cat-functions .block-tab {',
      '  background: #6d5b8c !important;',
      '}',
      '',
      '.pc-functions {',
      '  border-left-color: #6d5b8c !important;',
      '}',
      '',
      '.block.cat-functions.marker-start {',
      '  border-left: 3px solid rgba(255,255,255,0.22) !important;',
      '}',
      '',
      '.block.cat-functions.marker-end {',
      '  border-left: 3px solid rgba(0,0,0,0.30) !important;',
      '}'
    ].join('\n');

    var style = document.createElement('style');
    style.id = 'ps-functions-style';
    style.type = 'text/css';

    if (style.styleSheet) {
      style.styleSheet.cssText = css;
    } else {
      style.appendChild(document.createTextNode(css));
    }

    document.head.appendChild(style);
  }

  injectFunctionsStyles();

  function hasCategory(id) {
    for (var i = 0; i < M.CATEGORIES.length; i++) {
      if (M.CATEGORIES[i].id == id) return true;
    }
    return false;
  }

  if (!hasCategory('functions')) {
    M.CATEGORIES.push({ id: 'functions', title: 'Функции' });
  }

  function def(id, obj) {
    if (!M.BLOCK_DEFS[id]) M.BLOCK_DEFS[id] = obj;
  }

  // -----------------------------
  // Function blocks
  // -----------------------------

  def('functionStart', {
    cat: 'functions',
    cls: 'cat-functions',
    hat: true,
    parts: [
      'функция ',
      { key: 'name', type: 'text', value: 'myFunction', size: 100 },
      ' параметры ',
      { key: 'params', type: 'text', value: '', size: 130 }
    ]
  });

  def('functionEnd', {
    cat: 'functions',
    cls: 'cat-functions marker-end',
    parts: ['конец функции']
  });

  def('functionReturn', {
    cat: 'functions',
    cls: 'cat-functions',
    parts: [
      'вернуть ',
      { key: 'value', type: 'text', value: '0', size: 110 }
    ]
  });

  def('functionCall', {
    cat: 'functions',
    cls: 'cat-functions',
    parts: [
      'вызвать функцию ',
      { key: 'func', type: 'functionSelect', value: '' },
      ' с аргументами ',
      { key: 'args', type: 'text', value: '', size: 130 },
      ' результат в ',
      { key: 'result', type: 'varSelectOptional', value: '' }
    ]
  });

  // -----------------------------
  // HTTP callback block
  // -----------------------------

  def('httpRequestCallback', {
    cat: 'internet',
    cls: 'cat-internet',
    parts: [
      'HTTP ',
      {
        key: 'method',
        type: 'select',
        value: 'GET',
        options: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS']
      },
      ' ',
      { key: 'url', type: 'text', value: 'api/ping.php', size: 160 },
      ' заголовки JSON ',
      { key: 'headers', type: 'text', value: '{}', size: 80 },
      ' тело ',
      { key: 'body', type: 'text', value: '""', size: 80 },
      ' таймаут ',
      { key: 'timeout', type: 'text', value: '10', size: 48 },
      ' сек по ответу вызвать функцию ',
      { key: 'func', type: 'functionSelect', value: '' }
    ]
  });

  // -----------------------------
  // Helpers
  // -----------------------------

  function hasOwn(obj, key) {
    return obj && Object.prototype.hasOwnProperty.call(obj, key);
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

  function parseParams(src) {
    src = U.trim(String(src == null ? '' : src));
    if (!src) return [];

    var parts = src.split(',');
    var out = [];

    for (var i = 0; i < parts.length; i++) {
      var name = U.trim(parts[i]);
      if (name) out.push(name);
    }

    return out;
  }

  function splitArgs(src) {
    src = String(src == null ? '' : src);

    if (!U.trim(src)) return [];

    var out = [];
    var cur = '';
    var depth = 0;
    var quote = '';
    var esc = false;

    for (var i = 0; i < src.length; i++) {
      var ch = src.charAt(i);

      if (quote) {
        cur += ch;

        if (esc) {
          esc = false;
          continue;
        }

        if (ch === '\\') {
          esc = true;
          continue;
        }

        if (ch === quote) {
          quote = '';
        }

        continue;
      }

      if (ch === '"' || ch === "'") {
        quote = ch;
        cur += ch;
        continue;
      }

      if (ch === '(' || ch === '[' || ch === '{') {
        depth++;
        cur += ch;
        continue;
      }

      if (ch === ')' || ch === ']' || ch === '}') {
        depth--;
        cur += ch;
        continue;
      }

      if (ch === ',' && depth === 0) {
        if (U.trim(cur) !== '') out.push(cur);
        cur = '';
        continue;
      }

      cur += ch;
    }

    if (U.trim(cur) !== '') out.push(cur);

    return out;
  }
  
  fn.parseParams = parseParams;
  fn.splitArgs = splitArgs;

  function tryParseJson(text) {
    text = U.trim(String(text == null ? '' : text));

    if (!text) return null;
    if (text.charAt(0) !== '{' && text.charAt(0) !== '[') return null;

    try {
      if (window.JSON && JSON.parse) return JSON.parse(text);
      return (new Function('return (' + text + ')'))();
    } catch (e) {
      return null;
    }
  }

  function parseHeaders(raw) {
    var out = {};

    if (!raw) return out;

    var lines = String(raw).split(/\r?\n/);

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var idx = line.indexOf(':');

      if (idx > 0) {
        var key = U.trim(line.substring(0, idx));
        var val = U.trim(line.substring(idx + 1));
        if (key) out[key] = val;
      }
    }

    return out;
  }

  function evalJsonObject(src, actorId) {
    var v = X && X.evalExpr ? X.evalExpr(src, actorId) : src;

    if (v && typeof v === 'object' && !U.isArray(v)) {
      return v;
    }

    if (typeof v === 'string') {
      var parsed = tryParseJson(v);
      if (parsed && typeof parsed === 'object' && !U.isArray(parsed)) {
        return parsed;
      }
    }

    return {};
  }

  function removeHttpActive(rec) {
    if (!M.http || !M.http.active) return;

    for (var i = 0; i < M.http.active.length; i++) {
      if (M.http.active[i] === rec) {
        M.http.active.splice(i, 1);
        return;
      }
    }
  }

  // -----------------------------
  // Variable/env patches
  // -----------------------------

  var origFindVarForActor = M.findVarForActor;

  function makeEnvVarWrapper(env, bag, name) {
    var w = {
      id: 'env:' + env.id + ':' + name,
      name: name,
      visible: false,
      owner: 'env'
    };

    if (Object.defineProperty) {
      try {
        Object.defineProperty(w, 'value', {
          get: function () {
            return env[bag][name];
          },
          set: function (v) {
            env[bag][name] = v;
          },
          enumerable: true,
          configurable: true
        });

        return w;
      } catch (e) {}
    }

    w.value = env[bag][name];
    return w;
  }

  M.findVarForActor = function (name, actorId) {
    var env = M.currentEnv;

    if (env) {
      if (hasOwn(env.params, name)) return makeEnvVarWrapper(env, 'params', name);
      if (hasOwn(env.locals, name)) return makeEnvVarWrapper(env, 'locals', name);
    }

    return origFindVarForActor(name, actorId);
  };

  var origLookupVarOrList = M.lookupVarOrList;

  M.lookupVarOrList = function (name, actorId, envId) {
    var eid = envId || (M.currentEnv && M.currentEnv.id);

    if (eid && M.envs && M.envs[eid]) {
      var env = M.envs[eid];

      if (hasOwn(env.params, name)) return env.params[name];
      if (hasOwn(env.locals, name)) return env.locals[name];
    }

    return origLookupVarOrList(name, actorId);
  };

  fn.setVarValueRaw = function (name, actorId, value) {
    if (!name) return;

    var v = origFindVarForActor(name, actorId);
    if (!v) return;

    v.value = value;

    if (ed.renderMonitors) ed.renderMonitors();
  };

  // -----------------------------
  // Function cache
  // -----------------------------

  fn.findFunctionEnd = function (startId) {
    var b = M.blocks[startId];
    if (!b) return null;

    var depth = 1;
    var cur = b.next ? M.blocks[b.next] : null;

    while (cur) {
      if (cur.defId == 'functionStart') depth++;
      else if (cur.defId == 'functionEnd') {
        depth--;
        if (depth == 0) return cur.id;
      }

      cur = cur.next ? M.blocks[cur.next] : null;
    }

    return null;
  };

  fn.buildCache = function () {
    var cache = {};

    for (var id in M.blocks) {
      var b = M.blocks[id];

      if (!b || b.defId != 'functionStart' || b.prev) continue;

      var name = U.trim(String(b.values.name || ''));
      if (!name) continue;

      var key = name.toLowerCase();

      if (!cache[key]) {
        cache[key] = {
          name: name,
          startId: b.id,
          endId: fn.findFunctionEnd(b.id),
          params: parseParams(b.values.params),
          defActorId: b.actorId
        };
      }
    }

    M.functionsCache = cache;
  };

  fn.getFunctionNames = function () {
    fn.buildCache();

    var arr = [];

    for (var k in M.functionsCache) {
      if (hasOwn(M.functionsCache, k)) {
        arr.push(M.functionsCache[k].name);
      }
    }

    return arr;
  };

  fn.findFunctionDef = function (name) {
    if (!M.functionsCache) fn.buildCache();

    var key = U.trim(String(name == null ? '' : name)).toLowerCase();
    return M.functionsCache[key] || null;
  };

  fn.refreshFunctionSelects = function () {
    if (ed.refreshBlockSelectors) ed.refreshBlockSelectors();
  };

  // -----------------------------
  // Environments
  // -----------------------------

  fn.createEnv = function (funcDef, actorId, token, argValues) {
    var env = {
      id: 'e' + (M.nextEnvId++),
      actorId: actorId,
      token: token,
      params: {},
      locals: {},
      returnValue: undefined,
      returned: false,
      funcStartId: funcDef.startId
    };

    for (var i = 0; i < funcDef.params.length; i++) {
      env.params[funcDef.params[i]] =
        argValues && i < argValues.length ? argValues[i] : '';
    }

    M.envs[env.id] = env;
    return env;
  };

  fn.disposeEnv = function (env) {
    if (!env) return;

    delete M.envs[env.id];

    if (M.currentEnv && M.currentEnv.id == env.id) {
      M.currentEnv = null;
    }
  };

  fn.clearEnvs = function () {
    M.envs = {};
    M.currentEnv = null;
  };

  fn.callFunction = function (funcName, actorId, argValues, token, done) {
    if (!M.running || token !== M.runToken) {
      done('');
      return;
    }

    if (!M.functionsCache) fn.buildCache();

    var def = fn.findFunctionDef(funcName);

    if (!def || !def.endId) {
      done('');
      return;
    }

    var startBlock = M.blocks[def.startId];
    if (!startBlock) {
      done('');
      return;
    }

    var env = fn.createEnv(def, actorId, token, argValues);

    rt.runScript(startBlock.next, def.endId, token, function () {
      var rv = env.returnValue;
      fn.disposeEnv(env);
      done(rv === undefined ? '' : rv);
    }, env);
  };

  // -----------------------------
  // Runtime expression patch
  // -----------------------------

  rt.evalBlockValue = function (b, key) {
    var actorId = (M.currentEnv && M.currentEnv.actorId) || b.actorId;
    return X.evalExpr(b.values[key], actorId);
  };

  rt.evalBlockNumber = function (b, key) {
    return U.num(rt.evalBlockValue(b, key));
  };

  rt.evalBlockText = function (b, key) {
    return U.displayValue(rt.evalBlockValue(b, key));
  };

  rt.evalBlockBool = function (b, key) {
    return toBool(rt.evalBlockValue(b, key));
  };

  // -----------------------------
  // Runtime execution patch
  // -----------------------------

  var origRunRange = rt.runRange;
  var origRunScript = rt.runScript;
  var origExecuteSimple = rt.executeSimple;
  var origStopExecutionOnly = rt.stopExecutionOnly;
  var origRestoreBaseline = rt.restoreBaseline;
  var origStartRun = rt.startRun;

  rt.runRange = function (fromId, toId, times, token, done, env) {
    env = env || null;

    if (!M.running || token !== M.runToken || (env && env.returned)) {
      done();
      return;
    }

    var rem = times;

    function loop() {
      if (!M.running || token !== M.runToken || rem <= 0 || (env && env.returned)) {
        done();
        return;
      }

      rem--;

      rt.runScript(fromId, toId, token, function () {
        if (env && env.returned) {
          done();
          return;
        }

        setTimeout(loop, 0);
      }, env);
    }

    loop();
  };

  rt.runScript = function (startId, stopId, token, done, env) {
    env = env || null;

    function stopped() {
      return !M.running || token !== M.runToken || (env && env.returned);
    }

    function finish() {
      done();
    }

    function step(id) {
      if (stopped() || !id || id === stopId) {
        finish();
        return;
      }

      var b = M.blocks[id];

      if (!b) {
        finish();
        return;
      }

      M.currentEnv = env;

      if (b.defId == 'functionStart') {
        var nestedEnd = fn.findFunctionEnd(b.id);

        if (nestedEnd && M.blocks[nestedEnd]) {
          step(M.blocks[nestedEnd].next);
        } else {
          step(b.next);
        }

        return;
      }

      if (b.defId == 'repeatStart' || b.defId == 'whileStart') {
        var match = rt.findLoopEnd(b.id);

        if (!match) {
          step(b.next);
          return;
        }

        var endBlock = M.blocks[match];

        if (b.defId == 'repeatStart') {
          var times = Math.floor(rt.evalBlockNumber(b, 'times'));
          if (times < 0) times = 0;

          rt.runRange(b.next, match, times, token, function () {
            if (env && env.returned) {
              finish();
              return;
            }

            step(endBlock.next);
          }, env);
        } else {
          function check() {
            if (stopped()) {
              finish();
              return;
            }

            M.currentEnv = env;

            if (rt.evalBlockBool(b, 'cond')) {
              rt.runRange(b.next, match, 1, token, function () {
                if (env && env.returned) {
                  finish();
                  return;
                }

                setTimeout(check, 0);
              }, env);
            } else {
              step(endBlock.next);
            }
          }

          check();
        }

        return;
      }

      if (b.defId == 'ifStart') {
        var info = rt.findIfEnd(b.id);

        if (!info) {
          step(b.next);
          return;
        }

        var endB = M.blocks[info.end];
        var cond = rt.evalBlockBool(b, 'cond');

        if (cond) {
          var to = info.elseId || info.end;

          rt.runRange(b.next, to, 1, token, function () {
            if (env && env.returned) {
              finish();
              return;
            }

            step(endB.next);
          }, env);
        } else if (info.elseId) {
          rt.runRange(M.blocks[info.elseId].next, info.end, 1, token, function () {
            if (env && env.returned) {
              finish();
              return;
            }

            step(endB.next);
          }, env);
        } else {
          step(endB.next);
        }

        return;
      }

      if (b.defId == 'stopAll') {
        rt.stopRun(true);
        finish();
        return;
      }

      if (
        b.defId == 'repeatEnd' ||
        b.defId == 'whileEnd' ||
        b.defId == 'ifEnd' ||
        b.defId == 'else' ||
        b.defId == 'functionEnd'
      ) {
        step(b.next);
        return;
      }

      var actId = (env && env.actorId) || b.actorId;
      var act = M.getActorById(actId) || M.getActorById(b.actorId);

      if (!act) {
        step(b.next);
        return;
      }

      rt.executeSimple(b, act, token, function () {
        if (env && env.returned) {
          finish();
          return;
        }

        step(b.next);
      });
    }

    step(startId);
  };

  fn.handlers = {};

  fn.handlers.functionStart = function (b, act, token, done) {
    done();
  };

  fn.handlers.functionEnd = function (b, act, token, done) {
    done();
  };

  fn.handlers.functionReturn = function (b, act, token, done) {
    var env = M.currentEnv;

    if (env) {
      env.returnValue = rt.evalBlockValue(b, 'value');
      env.returned = true;
    }

    done();
  };

  fn.handlers.functionCall = function (b, act, token, done) {
    var callerEnv = M.currentEnv;
    var actorId = (callerEnv && callerEnv.actorId) || act.id;
    var argsRaw = splitArgs(b.values.args);
    var argValues = [];

    for (var i = 0; i < argsRaw.length; i++) {
      argValues.push(X.evalExpr(argsRaw[i], actorId));
    }

    fn.callFunction(b.values.func, actorId, argValues, token, function (result) {
      if (b.values.result) {
        fn.setVarValueRaw(b.values.result, actorId, result);
      }

      done();
    });
  };

  fn.handlers.httpRequestCallback = function (b, act, token, done) {
    var env = M.currentEnv;
    var actorId = (env && env.actorId) || act.id;

    var method = U.trim(String(b.values.method || 'GET')).toUpperCase();
    var url = U.trim(rt.evalBlockText(b, 'url'));
    var funcName = U.trim(String(b.values.func || ''));

    if (!url || !funcName) {
      done();
      return;
    }

    var headers = evalJsonObject(b.values.headers, actorId);
    var bodyVal = X.evalExpr(b.values.body, actorId);
    var body = bodyVal === undefined || bodyVal === null ? '' : U.displayValue(bodyVal);
    var timeout = Math.max(0, rt.evalBlockNumber(b, 'timeout')) * 1000;

    var xhr = null;

    try {
      if (window.XMLHttpRequest) {
        xhr = new XMLHttpRequest();
      } else if (window.ActiveXObject) {
        xhr = new ActiveXObject('Microsoft.XMLHTTP');
      }
    } catch (e) {
      done();
      return;
    }

    if (!xhr) {
      done();
      return;
    }

    var record = { xhr: xhr, actorId: actorId, token: token };
    M.http.active.push(record);

    var finished = false;

    function finishWithoutCall() {
      if (finished) return;
      finished = true;
      removeHttpActive(record);
      done();
    }

    function handleResponse(status, text, statusText) {
      if (finished) return;
      finished = true;
      removeHttpActive(record);

      M.http.byActor[actorId] = {
        status: status,
        statusText: statusText || '',
        headers: {},
        text: text || '',
        json: tryParseJson(text || '')
      };

      if (!M.running || token !== M.runToken) {
        done();
        return;
      }

      fn.callFunction(funcName, actorId, [status, text || ''], token, function () {
        done();
      });
    }

    try {
      xhr.open(method, url, true);

      if (xhr.overrideMimeType) {
        xhr.overrideMimeType('text/plain; charset=utf-8');
      }

      for (var k in headers) {
        if (hasOwn(headers, k)) {
          xhr.setRequestHeader(k, U.displayValue(headers[k]));
        }
      }

      if (timeout) xhr.timeout = timeout;

      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;

        var respHeaders = {};

        try {
          respHeaders = parseHeaders(xhr.getAllResponseHeaders());
        } catch (e) {}

        var status = xhr.status || 0;
        var text = xhr.responseText || '';

        M.http.byActor[actorId] = {
          status: status,
          statusText: xhr.statusText || '',
          headers: respHeaders,
          text: text,
          json: tryParseJson(text)
        };

        if (!M.running || token !== M.runToken) {
          finishWithoutCall();
          return;
        }

        fn.callFunction(funcName, actorId, [status, text], token, function () {
          if (!finished) {
            finished = true;
            removeHttpActive(record);
          }

          done();
        });
      };

      xhr.onerror = function () {
        handleResponse(0, '', 'error');
      };

      xhr.ontimeout = function () {
        handleResponse(0, '', 'timeout');
      };

      if (method === 'GET' || method === 'HEAD') {
        xhr.send(null);
      } else {
        xhr.send(body);
      }
    } catch (e) {
      finishWithoutCall();
    }
  };

  rt.executeSimple = function (b, act, token, done) {
    var h = fn.handlers[b.defId];

    if (h) {
      h(b, act, token, done);
      return;
    }

    if (b.defId == 'waitUntil') {
      var env = M.currentEnv;

      (function () {
        function poll() {
          if (!M.running || token !== M.runToken || (env && env.returned)) {
            done();
            return;
          }

          M.currentEnv = env;

          if (rt.evalBlockBool(b, 'cond')) {
            done();
          } else {
            var pt = setTimeout(poll, 50);
            M.timers.push(pt);
          }
        }

        poll();
      })();

      return;
    }

    origExecuteSimple(b, act, token, done);
  };

  rt.stopExecutionOnly = function () {
    origStopExecutionOnly();
    fn.clearEnvs();
  };

  rt.restoreBaseline = function () {
    origRestoreBaseline();
    fn.clearEnvs();
  };

  rt.startRun = function () {
    fn.clearEnvs();
    fn.buildCache();
    origStartRun();
  };

  // -----------------------------
  // Editor UI patch
  // -----------------------------

  var origBuildBlockHtml = ed.buildBlockHtml;

  function hasSpecialParts(def) {
    for (var i = 0; i < def.parts.length; i++) {
      var p = def.parts[i];

      if (typeof p !== 'string' && (p.type == 'functionSelect' || p.type == 'varSelectOptional')) {
        return true;
      }
    }

    return false;
  }

  fn.functionSelectOptionsHtml = function (selected) {
    var names = fn.getFunctionNames();

    if (selected && U.inArray(names, selected) < 0) {
      names.push(selected);
    }

    var html = '<option value="">—</option>';

    for (var i = 0; i < names.length; i++) {
      html += '<option value="' + U.escapeHtml(names[i]) + '"' +
        (names[i] == selected ? ' selected' : '') + '>' +
        U.escapeHtml(names[i]) +
        '</option>';
    }

    return html;
  };

  fn.varOptionalOptionsHtml = function (selected, actorId) {
    var names = ed.getSelectorNames('var', actorId);

    if (selected && U.inArray(names, selected) < 0) {
      names.push(selected);
    }

    var html = '<option value="">—</option>';

    for (var i = 0; i < names.length; i++) {
      html += '<option value="' + U.escapeHtml(names[i]) + '"' +
        (names[i] == selected ? ' selected' : '') + '>' +
        U.escapeHtml(ed.selectorOptionText ? ed.selectorOptionText('var', names[i], actorId) : names[i]) +
        '</option>';
    }

    return html;
  };

  ed.buildBlockHtml = function (b) {
    var blockDef = M.BLOCK_DEFS[b.defId];

    if (!blockDef) return '';

    if (!hasSpecialParts(blockDef)) {
      return origBuildBlockHtml(b);
    }

    var html = '<div class="block-content">';

    for (var i = 0; i < blockDef.parts.length; i++) {
      var p = blockDef.parts[i];

      if (typeof p === 'string') {
        html += U.escapeHtml(p);
      } else if (p.type == 'varSelect' || p.type == 'listSelect') {
        var kind = p.type == 'varSelect' ? 'var' : 'list';

        html += '<select class="block-input" data-block="' + U.escapeHtml(b.id) +
          '" data-key="' + U.escapeHtml(p.key) +
          '" data-kind="' + kind +
          '" data-actor="' + U.escapeHtml(b.actorId) + '">' +
          ed.selectOptionsHtml(kind, b.values[p.key], b.actorId) +
          '</select>';
      } else if (p.type == 'textSelect') {
        html += '<select class="block-input" data-key="' + U.escapeHtml(p.key) + '" data-kind="text">';

        if (bp && bp.textSelectOptionsHtml) {
          html += bp.textSelectOptionsHtml(b.values[p.key]);
        }

        html += '</select>';
      } else if (p.type == 'functionSelect') {
        html += '<select class="block-input" data-key="' + U.escapeHtml(p.key) +
          '" data-kind="function">' +
          fn.functionSelectOptionsHtml(b.values[p.key]) +
          '</select>';
      } else if (p.type == 'varSelectOptional') {
        html += '<select class="block-input" data-key="' + U.escapeHtml(p.key) +
          '" data-kind="varOptional" data-actor="' + U.escapeHtml(b.actorId) + '">' +
          fn.varOptionalOptionsHtml(b.values[p.key], b.actorId) +
          '</select>';
      } else if (p.type == 'select') {
        var opts = p.options || [];
        var selected = b.values[p.key] === undefined ? p.value : b.values[p.key];

        html += '<select class="block-input" data-key="' + U.escapeHtml(p.key) + '" data-kind="static">';

        for (var j = 0; j < opts.length; j++) {
          html += '<option value="' + U.escapeHtml(opts[j]) + '"' +
            (opts[j] == selected ? ' selected' : '') + '>' +
            U.escapeHtml(opts[j]) +
            '</option>';
        }

        html += '</select>';
      } else if (p.type == 'color') {
        var colorVal = b.values[p.key] === undefined ? p.value : b.values[p.key];

        if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(colorVal || ''))) {
          colorVal = '#ffffff';
        }

        html += '<input class="block-input block-color" type="color" data-key="' +
          U.escapeHtml(p.key) +
          '" value="' +
          U.escapeHtml(colorVal) +
          '">';
      } else {
        html += '<input class="block-input" type="text" data-key="' +
          U.escapeHtml(p.key) +
          '" value="' +
          U.escapeHtml(b.values[p.key] === undefined ? '' : b.values[p.key]) +
          '" style="width:' +
          (p.size || 70) +
          'px">';

        html += '<button type="button" class="block-fx" data-key="' +
          U.escapeHtml(p.key) +
          '" title="Редактор выражения">fx</button>';
      }
    }

    html += '</div>';

    if (!blockDef.hat) {
      html += '<div class="block-notch"></div>';
    }

    html += '<div class="block-tab"></div>';

    return html;
  };

  var origPopulateSelect = ed.populateSelect;

  ed.populateSelect = function (sel) {
    if (!sel) return;

    var kind = sel.getAttribute('data-kind');

    if (kind == 'function') {
      var selectedFunc = sel.value;
      var funcNames = fn.getFunctionNames();

      if (selectedFunc && U.inArray(funcNames, selectedFunc) < 0) {
        funcNames.push(selectedFunc);
      }

      U.clearChildren(sel);

      var emptyFunc = document.createElement('option');
      emptyFunc.value = '';
      emptyFunc.innerHTML = '—';
      sel.appendChild(emptyFunc);

      for (var i = 0; i < funcNames.length; i++) {
        var optFunc = document.createElement('option');
        optFunc.value = funcNames[i];
        optFunc.innerHTML = U.escapeHtml(funcNames[i]);
        if (funcNames[i] == selectedFunc) optFunc.selected = true;
        sel.appendChild(optFunc);
      }

      sel.value = selectedFunc;
      return;
    }

    if (kind == 'varOptional') {
      var actorId = sel.getAttribute('data-actor') || M.selectedActorId;
      var selectedVar = sel.value;
      var varNames = ed.getSelectorNames('var', actorId);

      if (selectedVar && U.inArray(varNames, selectedVar) < 0) {
        varNames.push(selectedVar);
      }

      U.clearChildren(sel);

      var emptyVar = document.createElement('option');
      emptyVar.value = '';
      emptyVar.innerHTML = '—';
      sel.appendChild(emptyVar);

      for (var j = 0; j < varNames.length; j++) {
        var optVar = document.createElement('option');
        optVar.value = varNames[j];
        optVar.innerHTML = U.escapeHtml(
          ed.selectorOptionText ? ed.selectorOptionText('var', varNames[j], actorId) : varNames[j]
        );
        if (varNames[j] == selectedVar) optVar.selected = true;
        sel.appendChild(optVar);
      }

      sel.value = selectedVar;
      return;
    }

    origPopulateSelect(sel);
  };

  var origCreateBlock = ed.createBlock;

  ed.createBlock = function (defId, x, y, actorId) {
    var b = origCreateBlock(defId, x, y, actorId);

    fn.buildCache();
    fn.refreshFunctionSelects();

    return b;
  };

  var origDeleteStack = ed.deleteStack;

  ed.deleteStack = function (id) {
    origDeleteStack(id);

    fn.buildCache();
    fn.refreshFunctionSelects();
  };

  var origClearSelectedActorBlocks = ed.clearSelectedActorBlocks;

  ed.clearSelectedActorBlocks = function () {
    origClearSelectedActorBlocks();

    fn.buildCache();
    fn.refreshFunctionSelects();
  };

  // -----------------------------
  // IO patch
  // -----------------------------

  if (io) {
    var origImportProjectData = io.importProjectData;

    io.importProjectData = function (obj, silent) {
      var ok = origImportProjectData(obj, silent);

      if (ok) {
        fn.clearEnvs();
        fn.buildCache();
        fn.refreshFunctionSelects();
      }

      return ok;
    };
  }

  // -----------------------------
  // Init
  // -----------------------------

  fn.buildCache();

})(window.PS = window.PS || {});