(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;
  var rt = PS.runtime;
  var X = PS.expr;

  if (!U || !M || !ed || !rt) return;
  if (M.__psCustomBlocksPatched) return;

  M.__psCustomBlocksPatched = true;

  var cb = PS.customBlocks = {
    defs: {},
    handlers: {},
    expressions: {},
    categories: {}
  };

  var catColors = {
    custom: '#7a5ea8',
    mobile: '#4d7c5f',
    developer: '#b58b3d'
  };

  function slug(id) {
    return String(id || 'custom').replace(/[^a-z0-9_-]/gi, '').toLowerCase();
  }

  function ensureCategoryStyle(cat) {
    cat = slug(cat || 'custom');

    if (document.getElementById('ps-cat-style-' + cat)) return;

    var color = catColors[cat] || '#7a5ea8';

    var css = [
      '.block.cat-' + cat + ',',
      '.palette-block.cat-' + cat + ' {',
      '  background: ' + color + ' !important;',
      '}',
      '',
      '.block.cat-' + cat + ' .block-tab {',
      '  background: ' + color + ' !important;',
      '}',
      '',
      '.pc-' + cat + ' {',
      '  border-left-color: ' + color + ' !important;',
      '}'
    ].join('\n');

    var style = document.createElement('style');
    style.id = 'ps-cat-style-' + cat;
    style.type = 'text/css';

    if (style.styleSheet) {
      style.styleSheet.cssText = css;
    } else {
      style.appendChild(document.createTextNode(css));
    }

    document.head.appendChild(style);
  }

  function hasCategory(id) {
    for (var i = 0; i < M.CATEGORIES.length; i++) {
      if (M.CATEGORIES[i].id == id) return true;
    }
    return false;
  }

  function addCategory(id, title) {
    id = slug(id || 'custom');

    if (!hasCategory(id)) {
      M.CATEGORIES.push({
        id: id,
        title: title || id
      });
    }

    ensureCategoryStyle(id);
  }

  addCategory('custom', 'Свои блоки');

  function actorIdOf(b) {
    return (M.currentEnv && M.currentEnv.actorId) || b.actorId;
  }

  function evalValue(b, key) {
    if (rt && rt.evalBlockValue) {
      return rt.evalBlockValue(b, key);
    }

    var actorId = actorIdOf(b);
    return X && X.evalExpr ? X.evalExpr(b.values[key], actorId) : b.values[key];
  }

  function evalNumber(b, key) {
    return U.num(evalValue(b, key));
  }

  function evalText(b, key) {
    return U.displayValue(evalValue(b, key));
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

  function evalBool(b, key) {
    return toBool(evalValue(b, key));
  }

  function setVarValue(name, actorId, value) {
    if (!name) return;

    var v = M.findVarForActor(name, actorId);
    if (!v) return;

    v.value = value;

    if (ed.renderMonitors) {
      ed.renderMonitors();
    }
  }

  function getVarValue(name, actorId) {
    var v = M.findVarForActor(name, actorId);
    return v ? v.value : undefined;
  }

  function makeContext(b, act, token, done) {
    var ctx = {
      block: b,
      actor: act,
      token: token,
      done: done,

      util: U,
      model: M,
      editor: ed,
      runtime: rt,
      expr: X,

      value: function (key) {
        return evalValue(b, key);
      },

      number: function (key) {
        return evalNumber(b, key);
      },

      text: function (key) {
        return evalText(b, key);
      },

      bool: function (key) {
        return evalBool(b, key);
      },

      raw: function (key) {
        return b.values[key];
      },

      setVar: function (name, value) {
        setVarValue(name, actorIdOf(b), value);
      },

      getVar: function (name) {
        return getVarValue(name, actorIdOf(b));
      },

      status: function (text) {
        if (ed && ed.updateStatus) {
          ed.updateStatus(text);
        }
      },

      toast: function (text) {
        if (PS.qol && PS.qol.toast) {
          PS.qol.toast(text);
        } else {
          ctx.status(text);
        }
      },

      renderStage: function () {
        if (ed && ed.renderStage) {
          ed.renderStage();
        }
      },

      isRunning: function () {
        return !!M.running && token === M.runToken;
      }
    };

    return ctx;
  }

  cb.define = function (def) {
    if (!def || !def.id) return null;

    var id = String(def.id);
    var cat = slug(def.category || def.cat || 'custom');
    var title = def.categoryTitle || def.title || cat;

    addCategory(cat, title);

    var blockDef = {
      cat: cat,
      cls: 'cat-' + cat,
      hat: def.shape === 'hat' || def.hat === true,
      parts: def.parts || [def.title || id]
    };

    if (M.BLOCK_DEFS[id] && !def.overwrite) {
      cb.defs[id] = def;

      if (typeof def.onRun === 'function') {
        cb.handlers[id] = def.onRun;
      }
    } else {
      M.BLOCK_DEFS[id] = blockDef;
      cb.defs[id] = def;

      if (typeof def.onRun === 'function') {
        cb.handlers[id] = def.onRun;
      }
    }

    if (def.expressions) {
      for (var name in def.expressions) {
        if (Object.prototype.hasOwnProperty.call(def.expressions, name)) {
          cb.defineExpression(name, def.expressions[name]);
        }
      }
    }

    if (def.exprGroup) {
      cb.addExprButtons(def.exprGroup.title || 'Свои функции', def.exprGroup.items || []);
    }

    if (ed.renderPalette) {
      ed.renderPalette();
    } else if (ed.refreshPalette) {
      ed.refreshPalette();
    }

    return id;
  };

  cb.defineExpression = function (name, fn) {
    if (!name || typeof fn !== 'function') return;

    var key = String(name).toLowerCase();

    M.exprFunctions = M.exprFunctions || {};
    M.exprFunctions[key] = fn;
    cb.expressions[key] = fn;
  };

  cb.addExprButtons = function (title, items) {
    if (PS.exprEditor && PS.exprEditor.registerGroup) {
      PS.exprEditor.registerGroup(title, items || []);
    }
  };

  var origExecuteSimple = rt.executeSimple;

  rt.executeSimple = function (b, act, token, done) {
    var handler = cb.handlers[b.defId];

    if (handler) {
      var ctx = makeContext(b, act, token, done);

      try {
        handler(ctx);
      } catch (e) {
        if (window.console && console.error) {
          console.error('[Pocket Slop] custom block error:', b.defId, e);
        }

        done();
      }

      return;
    }

    origExecuteSimple(b, act, token, done);
  };

})(window.PS = window.PS || {});