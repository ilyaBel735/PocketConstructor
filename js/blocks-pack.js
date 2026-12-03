/* ============================================================
   Pocket Slop — blocks-pack.js  (compact rewrite)
   Пак: Интернет (HTTP), Физика, Текст.
   Дефы блоков + handlers + патчи editor/runtime/model/io.
   ES5, без модулей. Windows 7 (IE9-11, старый Chrome/Firefox).
   Публичный API PS.blockPack сохранён полностью.
   ============================================================ */
(function (PS) {
  var U = PS.util, M = PS.model, ed = PS.editor, rt = PS.runtime, io = PS.io, X = PS.expr;
  if (!U || !M || !ed || !rt) return;
  if (M.__psBlockPackPatched) return;
  M.__psBlockPackPatched = true;

  var pack = PS.blockPack = {};

  /* ---------- styles ---------- */
  var CAT_COLORS = { internet: '#2f5d63', physics: '#5b4b8a', text: '#4d7c5f' };
  function injectPackStyles() {
    if (document.getElementById('ps-block-pack-style')) return;
    var css = [];
    for (var cat in CAT_COLORS) {
      if (!Object.prototype.hasOwnProperty.call(CAT_COLORS, cat)) continue;
      var c = CAT_COLORS[cat];
      css.push('.block.cat-' + cat + ', .palette-block.cat-' + cat + ' { background: ' + c + ' !important; }');
      css.push('.block.cat-' + cat + ' .block-tab { background: ' + c + ' !important; }');
      css.push('.pc-' + cat + ' { border-left-color: ' + c + ' !important; }');
    }
    css = css.concat([
      '.sec-texts .panel-title.collapsible { border-left-color: #4d7c5f !important; background: #18201b !important; }',
      '.stage-text { position: absolute; max-width: 260px; word-wrap: break-word; white-space: pre-wrap; pointer-events: none; z-index: 400; color: #ffffff; font-family: Tahoma, Verdana, sans-serif; font-size: 16px; line-height: 1.2; }',
      '.block-color { width: 42px; height: 26px; padding: 0; margin: 0 3px; vertical-align: middle; background: #10131a; border: 1px solid rgba(255,255,255,0.18); border-radius: 3px; cursor: pointer; }',
      '.block-color::-webkit-color-swatch-wrapper { padding: 0; }',
      '.block-color::-webkit-color-swatch { border: none; border-radius: 3px; }',
      '.block-color::-moz-color-swatch { border: none; border-radius: 3px; }',
      '.text-row { padding: 6px 10px; border-bottom: 1px solid #20242d; overflow: hidden; }',
      '.text-row-name { float: left; width: 88px; color: #c7ccd8; overflow: hidden; white-space: nowrap; }',
      '.text-row-preview { float: left; width: 130px; color: #697184; font-size: 11px; overflow: hidden; white-space: nowrap; }',
      '.text-row .mini-btn { float: right; }'
    ]);
    var style = document.createElement('style');
    style.id = 'ps-block-pack-style'; style.type = 'text/css';
    if (style.styleSheet) style.styleSheet.cssText = css.join('\n');
    else style.appendChild(document.createTextNode(css.join('\n')));
    document.head.appendChild(style);
  }
  injectPackStyles();

  /* ---------- state ---------- */
  if (!M.texts) M.texts = [];
  if (!M.nextTextId) M.nextTextId = 1;
  if (!M.http) M.http = { byActor: {}, active: [] };
  if (!M.physics) M.physics = { gravityX: 0, gravityY: 0.35 };

  function idNumber(prefix, id) {
    var s = String(id || '');
    if (s.indexOf(prefix) === 0) { var n = parseInt(s.substring(prefix.length), 10); if (!isNaN(n)) return n; }
    return 0;
  }
  function bump(current, prefix, id) { var n = idNumber(prefix, id); return n >= current ? n + 1 : current; }
  function addCat(id, title) {
    for (var i = 0; i < M.CATEGORIES.length; i++) if (M.CATEGORIES[i].id == id) return;
    M.CATEGORIES.push({ id: id, title: title });
  }
  addCat('internet', 'Интернет'); addCat('physics', 'Физика'); addCat('text', 'Текст');

  /* ---------- block definitions ---------- */
  function def(id, cat, parts) {
    if (!M.BLOCK_DEFS[id]) M.BLOCK_DEFS[id] = { cat: cat, cls: 'cat-' + cat, parts: parts };
  }
  function txt(key, value, size) { return { key: key, type: 'text', value: value, size: size }; }
  function sel(key, value, options) { return { key: key, type: 'select', value: value, options: options }; }
  function tSel() { return { key: 'text', type: 'textSelect', value: '' }; }
  function col(key, value) { return { key: key, type: 'color', value: value }; }
  function vSel(key) { return { key: key, type: 'varSelect', value: '' }; }

  def('httpRequest', 'internet', [
    'HTTP ', sel('method', 'GET', ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS']), ' ',
    txt('url', 'https://example.com', 170), ' заголовки JSON ', txt('headers', '{}', 90),
    ' тело ', txt('body', '""', 90), ' таймаут ', txt('timeout', '10', 50),
    ' сек -> ответ ', vSel('response'), ' статус ', vSel('status')
  ]);
  def('httpAbortAll', 'internet', ['отменить все HTTP запросы']);

  def('physicsEnable', 'physics', ['включить физику актёра']);
  def('physicsDisable', 'physics', ['выключить физику актёра']);
  def('physicsSetVelocity', 'physics', ['скорость x ', txt('vx', '0', 54), ' y ', txt('vy', '0', 54)]);
  def('physicsAddVelocity', 'physics', ['добавить скорость x ', txt('dx', '1', 54), ' y ', txt('dy', '0', 54)]);
  def('physicsAddForce', 'physics', ['добавить силу x ', txt('fx', '1', 54), ' y ', txt('fy', '0', 54)]);
  def('physicsSetMass', 'physics', ['масса ', txt('mass', '1', 54)]);
  def('physicsSetFriction', 'physics', ['трение ', txt('friction', '0.02', 54)]);
  def('physicsSetBounce', 'physics', ['упругость ', txt('bounce', '0.2', 54)]);
  def('physicsSetGravityScale', 'physics', ['множитель гравитации ', txt('scale', '1', 54)]);
  def('physicsSetWorldGravity', 'physics', ['гравитация мира x ', txt('gx', '0', 54), ' y ', txt('gy', '0.35', 54)]);
  def('physicsStop', 'physics', ['остановить движение']);
  def('physicsJump', 'physics', ['прыжок ', txt('power', '5', 54)]);
  def('physicsMoveTowards', 'physics', ['тянуться к x ', txt('x', '100', 48), ' y ', txt('y', '60', 48), ' сила ', txt('force', '0.5', 54)]);
  def('physicsRepel', 'physics', ['отталкиваться от x ', txt('x', '100', 48), ' y ', txt('y', '60', 48), ' сила ', txt('force', '1', 54)]);
  def('physicsDamp', 'physics', ['гасить скорость ', txt('factor', '90', 54), ' %']);
  def('physicsSetCollider', 'physics', ['коллизии актёра ', sel('value', 'on', ['on', 'off'])]);
  def('physicsSetEdgeCollide', 'physics', ['столкновения с краями ', sel('value', 'on', ['on', 'off'])]);

  def('textCreate', 'text', ['создать текст ', txt('name', 'label1', 80), ' контент ', txt('content', '"Pocket Slop"', 120), ' x ', txt('x', '20', 48), ' y ', txt('y', '20', 48)]);
  def('textSetContent', 'text', ['текст ', tSel(), ' контент ', txt('content', '"Новый текст"', 120)]);
  def('textAppend', 'text', ['текст ', tSel(), ' дописать ', txt('content', '"..."', 100)]);
  def('textSetPosition', 'text', ['текст ', tSel(), ' x ', txt('x', '20', 48), ' y ', txt('y', '20', 48)]);
  def('textSetColor', 'text', ['текст ', tSel(), ' цвет ', col('color', '#ffffff')]);
  def('textSetSize', 'text', ['текст ', tSel(), ' размер ', txt('size', '18', 54), ' px']);
  def('textSetFont', 'text', ['текст ', tSel(), ' шрифт ', txt('font', 'Tahoma, Verdana, sans-serif', 130)]);
  def('textSetAlign', 'text', ['текст ', tSel(), ' выравнивание ', sel('align', 'left', ['left', 'center', 'right'])]);
  def('textSetRotation', 'text', ['текст ', tSel(), ' поворот ', txt('rotation', '0', 54), '°']);
  def('textSetOpacity', 'text', ['текст ', tSel(), ' прозрачность ', txt('opacity', '100', 54), ' %']);
  def('textShow', 'text', ['текст ', tSel(), ' показать']);
  def('textHide', 'text', ['текст ', tSel(), ' спрятать']);
  def('textSetShadow', 'text', ['текст ', tSel(), ' тень ', sel('value', 'on', ['on', 'off'])]);
  def('textSetStroke', 'text', ['текст ', tSel(), ' обводка ', sel('value', 'on', ['on', 'off']), ' цвет ', col('color', '#000000')]);
  def('textSetBackground', 'text', ['текст ', tSel(), ' фон ', col('color', '#222732'), ' отступ ', txt('padding', '4', 48)]);
  def('textDelete', 'text', ['удалить текст ', tSel()]);
  def('textClearAll', 'text', ['удалить все тексты']);

  /* ---------- texts: data ---------- */
  function normalizeColor(c) {
    c = U.trim(String(c == null ? '' : c));
    return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c) ? c : '#ffffff';
  }
  pack.getTextNames = function () {
    var arr = [];
    for (var i = 0; i < M.texts.length; i++) arr.push(M.texts[i].name);
    return arr;
  };
  pack.findText = function (name) {
    name = U.trim(String(name == null ? '' : name));
    for (var i = 0; i < M.texts.length; i++) if (M.texts[i].name == name) return M.texts[i];
    var lower = name.toLowerCase();
    for (i = 0; i < M.texts.length; i++) if (String(M.texts[i].name || '').toLowerCase() == lower) return M.texts[i];
    return null;
  };
  pack.removeTextDom = function (t) {
    if (t && t.el && t.el.parentNode) t.el.parentNode.removeChild(t.el);
    if (t) t.el = null;
  };
  pack.loadText = function (data) {
    data = data || {};
    var t = {
      id: String(data.id || ('t' + M.nextTextId)),
      name: U.trim(String(data.name || ('text' + M.nextTextId))),
      content: data.content == null ? '' : String(data.content),
      x: U.num(data.x), y: U.num(data.y),
      color: normalizeColor(data.color || '#ffffff'),
      size: U.clamp(U.num(data.size || 16), 6, 96),
      font: data.font || 'Tahoma, Verdana, sans-serif',
      align: data.align || 'left',
      rotation: U.num(data.rotation),
      opacity: U.clamp(U.num(data.opacity === undefined ? 100 : data.opacity), 0, 100),
      visible: data.visible !== false,
      shadow: data.shadow === true,
      stroke: data.stroke === true,
      strokeColor: normalizeColor(data.strokeColor || '#000000'),
      bg: data.bg || '',
      padding: U.clamp(U.num(data.padding || 0), 0, 40),
      z: U.num(data.z || 0),
      el: null
    };
    M.texts.push(t);
    M.nextTextId = bump(M.nextTextId, 't', t.id);
    return t;
  };
  var TEXT_FIELDS = ['id', 'name', 'content', 'x', 'y', 'color', 'size', 'font', 'align', 'rotation', 'opacity', 'visible', 'shadow', 'stroke', 'strokeColor', 'bg', 'padding', 'z'];
  pack.cloneText = function (t) {
    var o = {};
    for (var i = 0; i < TEXT_FIELDS.length; i++) o[TEXT_FIELDS[i]] = t[TEXT_FIELDS[i]];
    return o;
  };
  pack.cloneTexts = function () {
    var arr = [];
    for (var i = 0; i < M.texts.length; i++) arr.push(pack.cloneText(M.texts[i]));
    return arr;
  };
  function refreshTextUI() { pack.renderTexts(); pack.renderTextList(); pack.refreshTextSelects(); }
  function removeText(t) {
    pack.removeTextDom(t);
    for (var j = 0; j < M.texts.length; j++) if (M.texts[j].id == t.id) { M.texts.splice(j, 1); break; }
  }
  pack.clearTexts = function (render) {
    for (var i = 0; i < M.texts.length; i++) pack.removeTextDom(M.texts[i]);
    M.texts = [];
    if (render !== false) refreshTextUI();
  };
  pack.restoreTexts = function (arr) {
    pack.clearTexts(false);
    if (arr) for (var i = 0; i < arr.length; i++) pack.loadText(arr[i]);
    refreshTextUI();
  };

  /* ---------- texts: render ---------- */
  pack.renderTexts = function () {
    var stage = U.$('stage');
    if (!stage) return;
    for (var i = 0; i < M.texts.length; i++) {
      var t = M.texts[i];
      if (!t.el) {
        t.el = document.createElement('div');
        t.el.className = 'stage-text';
        stage.appendChild(t.el);
      }
      var s = t.el.style;
      if (!t.visible) { s.display = 'none'; continue; }
      s.display = 'block';
      s.left = Math.round(t.x) + 'px'; s.top = Math.round(t.y) + 'px';
      s.color = t.color; s.fontSize = Math.round(t.size) + 'px';
      s.fontFamily = t.font; s.textAlign = t.align;
      s.opacity = t.opacity / 100;
      s.zIndex = 400 + Math.round(t.z);
      var tr = 'rotate(' + (Math.round(t.rotation * 10) / 10) + 'deg)';
      s.webkitTransform = s.MozTransform = s.msTransform = s.OTransform = s.transform = tr;
      s.textShadow = t.shadow ? '0 2px 8px rgba(0,0,0,0.55)' : '';
      s.webkitTextStroke = t.stroke ? '1px ' + t.strokeColor : '';
      s.background = t.bg || '';
      s.padding = t.bg ? Math.round(t.padding) + 'px' : '0';
      s.borderRadius = t.bg ? '4px' : '';
      t.el.innerHTML = U.escapeHtml(t.content);
    }
  };
  function optionsHtml(values, selected) {
    var html = '';
    for (var i = 0; i < values.length; i++)
      html += '<option value="' + U.escapeHtml(values[i]) + '"' + (values[i] == selected ? ' selected' : '') + '>' + U.escapeHtml(values[i]) + '</option>';
    return html;
  }
  pack.textSelectOptionsHtml = function (selected) {
    var names = pack.getTextNames();
    if (selected && U.inArray(names, selected) < 0) names.push(selected);
    return optionsHtml(names, selected);
  };
  pack.renderTextList = function () {
    var host = U.$('textList');
    if (!host) return;
    U.clearChildren(host);
    for (var i = 0; i < M.texts.length; i++) {
      var t = M.texts[i];
      var row = document.createElement('div'); row.className = 'text-row';
      var name = document.createElement('span'); name.className = 'text-row-name'; name.innerHTML = U.escapeHtml(t.name);
      var preview = document.createElement('span'); preview.className = 'text-row-preview'; preview.innerHTML = U.escapeHtml(String(t.content || '').substring(0, 28));
      var del = document.createElement('button'); del.type = 'button'; del.className = 'mini-btn'; del.innerHTML = '×';
      (function (textName) {
        U.addEvent(del, 'click', function () {
          if (M.running) return;
          var tt = pack.findText(textName);
          if (!tt) return;
          removeText(tt);
          M.invalidateSnapshot();
          refreshTextUI();
        });
      })(t.name);
      row.appendChild(name); row.appendChild(preview); row.appendChild(del);
      host.appendChild(row);
    }
  };
  pack.refreshTextSelects = function () {
    if (ed.refreshBlockSelectors) ed.refreshBlockSelectors();
    pack.renderTextList();
  };
  pack.injectTextSection = function () {
    if (U.$('secTexts')) return;
    var inspector = U.$('inspector');
    if (!inspector) return;
    var sec = document.createElement('div');
    sec.id = 'secTexts'; sec.className = 'section sec-texts';
    sec.innerHTML =
      '<div class="panel-title collapsible">Тексты</div>' +
      '<div class="section-body"><div class="form">' +
      '<button id="addSampleTextBtn" type="button">Создать демо-текст</button> ' +
      '<button id="clearTextsBtn" type="button">Удалить все тексты</button>' +
      '<div id="textList"></div></div>' +
      '<div class="hint">Тексты создаются блоками или кнопкой. Имя текста используется в блоках и выражениях.</div></div>';
    inspector.appendChild(sec);
    U.addEvent(U.$('addSampleTextBtn'), 'click', function () {
      if (M.running) return;
      pack.loadText({
        name: 'demo' + M.nextTextId, content: 'Pocket Slop',
        x: 20 + (M.texts.length * 10) % 120, y: 20 + (M.texts.length * 14) % 100,
        color: '#ffffff', size: 18, shadow: true
      });
      M.invalidateSnapshot();
      refreshTextUI();
      ed.updateStatus('демо-текст создан');
    });
    U.addEvent(U.$('clearTextsBtn'), 'click', function () {
      if (M.running || !confirm('Удалить все тексты?')) return;
      pack.clearTexts(true);
      M.invalidateSnapshot();
      ed.updateStatus('тексты удалены');
    });
  };

  /* ---------- editor patches ---------- */
  ed.buildBlockHtml = function (b) {
    var blockDef = M.BLOCK_DEFS[b.defId];
    var html = '<div class="block-content">';
    for (var i = 0; i < blockDef.parts.length; i++) {
      var p = blockDef.parts[i];
      if (typeof p === 'string') { html += U.escapeHtml(p); continue; }
      var val = b.values[p.key] === undefined ? p.value : b.values[p.key];
      if (p.type == 'varSelect' || p.type == 'listSelect') {
        var kind = p.type == 'varSelect' ? 'var' : 'list';
        html += '<select class="block-input" data-block="' + U.escapeHtml(b.id) + '" data-key="' + U.escapeHtml(p.key) + '" data-kind="' + kind + '" data-actor="' + U.escapeHtml(b.actorId) + '">' +
          ed.selectOptionsHtml(kind, b.values[p.key], b.actorId) + '</select>';
      } else if (p.type == 'textSelect') {
        html += '<select class="block-input" data-key="' + U.escapeHtml(p.key) + '" data-kind="text">' + pack.textSelectOptionsHtml(b.values[p.key]) + '</select>';
      } else if (p.type == 'select') {
        html += '<select class="block-input" data-key="' + U.escapeHtml(p.key) + '" data-kind="static">' + optionsHtml(p.options || [], val) + '</select>';
      } else if (p.type == 'color') {
        html += '<input class="block-input block-color" type="color" data-key="' + U.escapeHtml(p.key) + '" value="' + U.escapeHtml(normalizeColor(val)) + '">';
      } else {
        html += '<input class="block-input" type="text" data-key="' + U.escapeHtml(p.key) + '" value="' +
          U.escapeHtml(b.values[p.key] === undefined ? '' : b.values[p.key]) + '" style="width:' + (p.size || 70) + 'px">';
        html += '<button type="button" class="block-fx" data-key="' + U.escapeHtml(p.key) + '" title="Редактор выражения">fx</button>';
      }
    }
    html += '</div>';
    if (!blockDef.hat) html += '<div class="block-notch"></div>';
    html += '<div class="block-tab"></div>';
    return html;
  };
  var origPopulateSelect = ed.populateSelect;
  ed.populateSelect = function (selEl) {
    if (!selEl) return;
    var kind = selEl.getAttribute('data-kind');
    if (kind == 'text') {
      var selected = selEl.value;
      var names = pack.getTextNames();
      if (selected && U.inArray(names, selected) < 0) names.push(selected);
      U.clearChildren(selEl);
      for (var i = 0; i < names.length; i++) {
        var opt = document.createElement('option');
        opt.value = names[i]; opt.innerHTML = U.escapeHtml(names[i]);
        if (names[i] == selected) opt.selected = true;
        selEl.appendChild(opt);
      }
      selEl.value = selected;
      return;
    }
    if (kind == 'static') return;
    origPopulateSelect(selEl);
  };
  var origRenderStage = ed.renderStage;
  ed.renderStage = function () { origRenderStage(); pack.renderTexts(); };
  var origCreateActor = ed.createActor;
  ed.createActor = function (name, x, y, artOffset) {
    var a = origCreateActor(name, x, y, artOffset);
    pack.initActorPhysics(a);
    return a;
  };

  /* ---------- physics: helpers ---------- */
  pack.initActorPhysics = function (a) {
    if (!a) return;
    if (typeof a.vx === 'undefined') a.vx = 0;
    if (typeof a.vy === 'undefined') a.vy = 0;
    if (typeof a.mass === 'undefined' || U.num(a.mass) <= 0) a.mass = 1;
    if (typeof a.friction === 'undefined') a.friction = 0.02;
    if (typeof a.bounce === 'undefined') a.bounce = 0.2;
    if (typeof a.gravityScale === 'undefined') a.gravityScale = 1;
    if (typeof a.physicsEnabled === 'undefined') a.physicsEnabled = false;
    if (typeof a.collidable === 'undefined') a.collidable = true;
    if (typeof a.edgeCollide === 'undefined') a.edgeCollide = true;
  };
  pack.phys = function (a) {
    pack.initActorPhysics(a);
    a.vx = U.num(a.vx); a.vy = U.num(a.vy);
    a.mass = U.num(a.mass) > 0 ? U.num(a.mass) : 1;
    a.friction = U.clamp(U.num(a.friction), 0, 0.99);
    a.bounce = U.clamp(U.num(a.bounce), 0, 1);
    a.gravityScale = U.num(a.gravityScale);
    a.physicsEnabled = !!a.physicsEnabled;
    a.collidable = a.collidable !== false;
    a.edgeCollide = a.edgeCollide !== false;
    return a;
  };
  pack.anyPhysics = function () {
    for (var i = 0; i < M.actors.length; i++) if (pack.phys(M.actors[i]).physicsEnabled) return true;
    return false;
  };
  pack.actorRect = function (a) {
    var size = M.ACTOR_SIZE * ((a && a.size) || 100) / 100;
    return { x: a.x, y: a.y, w: size, h: size, cx: a.x + size / 2, cy: a.y + size / 2 };
  };
  pack.resetActorPhysics = function () {
    for (var i = 0; i < M.actors.length; i++) {
      var a = M.actors[i];
      a.vx = 0; a.vy = 0; a.mass = 1; a.friction = 0.02; a.bounce = 0.2;
      a.gravityScale = 1; a.physicsEnabled = false; a.collidable = true; a.edgeCollide = true;
    }
  };
  pack.physicsStep = function () {
    if (!M.running || !pack.anyPhysics()) return;
    var i, j;
    var gx = U.num(M.physics.gravityX), gy = U.num(M.physics.gravityY);
    for (i = 0; i < M.actors.length; i++) {
      var a = pack.phys(M.actors[i]);
      if (!a.physicsEnabled) continue;
      a.vx += gx * a.gravityScale; a.vy += gy * a.gravityScale;
      a.vx *= (1 - a.friction); a.vy *= (1 - a.friction);
      if (Math.abs(a.vx) < 0.02) a.vx = 0;
      if (Math.abs(a.vy) < 0.02) a.vy = 0;
      a.x += a.vx; a.y += a.vy;
      if (a.edgeCollide) {
        var size = M.ACTOR_SIZE * ((a.size || 100) / 100);
        if (a.x < 0) { a.x = 0; a.vx = -a.vx * a.bounce; }
        if (a.x + size > M.STAGE_W) { a.x = M.STAGE_W - size; a.vx = -a.vx * a.bounce; }
        if (a.y < 0) { a.y = 0; a.vy = -a.vy * a.bounce; }
        if (a.y + size > M.STAGE_H) { a.y = M.STAGE_H - size; a.vy = -a.vy * a.bounce; }
      }
    }
    for (i = 0; i < M.actors.length; i++) {
      for (j = i + 1; j < M.actors.length; j++) {
        var aa = pack.phys(M.actors[i]), bb = pack.phys(M.actors[j]);
        if (!aa.collidable || !bb.collidable) continue;
        var ra = pack.actorRect(aa), rb = pack.actorRect(bb);
        if (!(ra.x < rb.x + rb.w && ra.x + ra.w > rb.x && ra.y < rb.y + rb.h && ra.y + ra.h > rb.y)) continue;
        var ox = Math.min(ra.x + ra.w, rb.x + rb.w) - Math.max(ra.x, rb.x);
        var oy = Math.min(ra.y + ra.h, rb.y + rb.h) - Math.max(ra.y, rb.y);
        var bounce = (aa.bounce + bb.bounce) / 2, tmp;
        if (ox < oy) {
          if (ra.cx < rb.cx) { aa.x -= ox / 2; bb.x += ox / 2; } else { aa.x += ox / 2; bb.x -= ox / 2; }
          tmp = aa.vx; aa.vx = bb.vx * bounce; bb.vx = tmp * bounce;
        } else {
          if (ra.cy < rb.cy) { aa.y -= oy / 2; bb.y += oy / 2; } else { aa.y += oy / 2; bb.y -= oy / 2; }
          tmp = aa.vy; aa.vy = bb.vy * bounce; bb.vy = tmp * bounce;
        }
      }
    }
    ed.renderStage();
    ed.updateActorUI();
  };

  /* ---------- http: helpers ---------- */
  pack.abortHttp = function () {
    if (!M.http || !M.http.active) return;
    for (var i = 0; i < M.http.active.length; i++) {
      var rec = M.http.active[i];
      try { if (rec && rec.xhr) rec.xhr.abort(); } catch (e) {}
    }
    M.http.active = [];
  };
  function removeHttpActive(rec) {
    if (!M.http || !M.http.active) return;
    for (var i = 0; i < M.http.active.length; i++) if (M.http.active[i] === rec) { M.http.active.splice(i, 1); return; }
  }
  function tryParseJson(text) {
    text = U.trim(String(text == null ? '' : text));
    if (!text) return null;
    if (text.charAt(0) !== '{' && text.charAt(0) !== '[') return null;
    try {
      if (window.JSON && JSON.parse) return JSON.parse(text);
      return (new Function('return (' + text + ')'))();
    } catch (e) { return null; }
  }
  function parseHeaders(raw) {
    var out = {};
    if (!raw) return out;
    var lines = String(raw).split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var idx = lines[i].indexOf(':');
      if (idx > 0) {
        var key = U.trim(lines[i].substring(0, idx));
        if (key) out[key] = U.trim(lines[i].substring(idx + 1));
      }
    }
    return out;
  }
  function evalJsonObject(src, actorId) {
    var v = X && X.evalExpr ? X.evalExpr(src, actorId) : src;
    if (v && typeof v === 'object' && !U.isArray(v)) return v;
    if (typeof v === 'string') {
      var parsed = tryParseJson(v);
      if (parsed && typeof parsed === 'object' && !U.isArray(parsed)) return parsed;
    }
    return {};
  }
  function setVarValue(varName, actorId, value) {
    if (!varName) return;
    var v = M.findVarForActor(varName, actorId);
    if (!v) return;
    v.value = value;
    ed.renderMonitors();
  }

  /* ---------- handlers ---------- */
  pack.handlers = {};

  pack.handlers.httpAbortAll = function (b, act, token, done) { pack.abortHttp(); done(); };
  pack.handlers.httpRequest = function (b, act, token, done) {
    var method = U.trim(String(b.values.method || 'GET')).toUpperCase();
    var url = U.trim(rt.evalBlockText(b, 'url'));
    function store(status, statusText, headers, text) {
      M.http.byActor[act.id] = { status: status, statusText: statusText, headers: headers || {}, text: text || '', json: tryParseJson(text) };
      setVarValue(b.values.response, act.id, text || '');
      setVarValue(b.values.status, act.id, status);
    }
    if (!url) { store(0, '', {}, ''); done(); return; }
    var headers = evalJsonObject(b.values.headers, act.id);
    var bodyVal = X && X.evalExpr ? X.evalExpr(b.values.body, act.id) : b.values.body;
    var body = bodyVal === undefined || bodyVal === null ? '' : U.displayValue(bodyVal);
    var timeout = Math.max(0, rt.evalBlockNumber(b, 'timeout')) * 1000;
    var xhr = null;
    try {
      if (window.XMLHttpRequest) xhr = new XMLHttpRequest();
      else if (window.ActiveXObject) xhr = new ActiveXObject('Microsoft.XMLHTTP');
    } catch (e) { done(); return; }
    if (!xhr) { done(); return; }
    var record = { xhr: xhr, actorId: act.id, token: token };
    M.http.active.push(record);
    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      removeHttpActive(record);
      done();
    }
    try {
      xhr.open(method, url, true);
      if (xhr.overrideMimeType) xhr.overrideMimeType('text/plain; charset=utf-8');
      for (var k in headers) if (Object.prototype.hasOwnProperty.call(headers, k)) xhr.setRequestHeader(k, U.displayValue(headers[k]));
      if (timeout) xhr.timeout = timeout;
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        var text = xhr.responseText || '';
        var respHeaders = {};
        try { respHeaders = parseHeaders(xhr.getAllResponseHeaders()); } catch (e) {}
        store(xhr.status || 0, xhr.statusText || '', respHeaders, text);
        finish();
      };
      xhr.onerror = function () { store(0, 'error', {}, ''); finish(); };
      xhr.ontimeout = function () { store(0, 'timeout', {}, ''); finish(); };
      xhr.send(method === 'GET' || method === 'HEAD' ? null : body);
    } catch (e) { finish(); }
  };

  // физика: physSet — настройка без рендера; physAct — мутация + рендер (+включение)
  function physSet(fn) {
    return function (b, act, token, done) { fn(pack.phys(act), b); done(); };
  }
  function physAct(fn, enable) {
    return function (b, act, token, done) {
      var p = pack.phys(act);
      fn(p, b);
      if (enable) p.physicsEnabled = true;
      ed.renderStage();
      done();
    };
  }
  function physVector(sign) {
    return physAct(function (p, b) {
      var size = M.ACTOR_SIZE * ((p.size || 100) / 100);
      var dx = sign * (rt.evalBlockNumber(b, 'x') - (p.x + size / 2));
      var dy = sign * (rt.evalBlockNumber(b, 'y') - (p.y + size / 2));
      var force = rt.evalBlockNumber(b, 'force');
      var len = Math.sqrt(dx * dx + dy * dy);
      if (len > 0) {
        p.vx += (dx / len) * force / p.mass;
        p.vy += (dy / len) * force / p.mass;
        p.physicsEnabled = true;
      }
    });
  }
  pack.handlers.physicsEnable = physAct(function (p) { p.physicsEnabled = true; });
  pack.handlers.physicsDisable = physAct(function (p) { p.physicsEnabled = false; p.vx = 0; p.vy = 0; });
  pack.handlers.physicsSetVelocity = physAct(function (p, b) { p.vx = rt.evalBlockNumber(b, 'vx'); p.vy = rt.evalBlockNumber(b, 'vy'); }, true);
  pack.handlers.physicsAddVelocity = physAct(function (p, b) { p.vx += rt.evalBlockNumber(b, 'dx'); p.vy += rt.evalBlockNumber(b, 'dy'); }, true);
  pack.handlers.physicsAddForce = physAct(function (p, b) { p.vx += rt.evalBlockNumber(b, 'fx') / p.mass; p.vy += rt.evalBlockNumber(b, 'fy') / p.mass; }, true);
  pack.handlers.physicsSetMass = physSet(function (p, b) { p.mass = Math.max(0.01, rt.evalBlockNumber(b, 'mass')); });
  pack.handlers.physicsSetFriction = physSet(function (p, b) { p.friction = U.clamp(rt.evalBlockNumber(b, 'friction'), 0, 0.99); });
  pack.handlers.physicsSetBounce = physSet(function (p, b) { p.bounce = U.clamp(rt.evalBlockNumber(b, 'bounce'), 0, 1); });
  pack.handlers.physicsSetGravityScale = physSet(function (p, b) { p.gravityScale = rt.evalBlockNumber(b, 'scale'); });
  pack.handlers.physicsSetWorldGravity = function (b, act, token, done) {
    M.physics.gravityX = rt.evalBlockNumber(b, 'gx');
    M.physics.gravityY = rt.evalBlockNumber(b, 'gy');
    done();
  };
  pack.handlers.physicsStop = physAct(function (p) { p.vx = 0; p.vy = 0; });
  pack.handlers.physicsJump = physAct(function (p, b) { p.vy -= rt.evalBlockNumber(b, 'power'); }, true);
  pack.handlers.physicsMoveTowards = physVector(1);
  pack.handlers.physicsRepel = physVector(-1);
  pack.handlers.physicsDamp = physAct(function (p, b) {
    var f = U.clamp(rt.evalBlockNumber(b, 'factor'), 0, 100) / 100;
    p.vx *= f; p.vy *= f;
  });
  pack.handlers.physicsSetCollider = physSet(function (p, b) { p.collidable = String(b.values.value || 'on') == 'on'; });
  pack.handlers.physicsSetEdgeCollide = physSet(function (p, b) { p.edgeCollide = String(b.values.value || 'on') == 'on'; });

  function withText(b, done, fn) {
    var t = pack.findText(b.values.text);
    if (!t) { done(); return; }
    fn(t);
    M.invalidateSnapshot();
    refreshTextUI();
    done();
  }
  pack.handlers.textCreate = function (b, act, token, done) {
    var name = U.trim(String(b.values.name || ''));
    if (!name) { done(); return; }
    var t = pack.findText(name) || pack.loadText({ name: name });
    t.content = rt.evalBlockText(b, 'content');
    t.x = rt.evalBlockNumber(b, 'x');
    t.y = rt.evalBlockNumber(b, 'y');
    M.invalidateSnapshot();
    refreshTextUI();
    done();
  };
  pack.handlers.textSetContent = function (b, act, token, done) { withText(b, done, function (t) { t.content = rt.evalBlockText(b, 'content'); }); };
  pack.handlers.textAppend = function (b, act, token, done) { withText(b, done, function (t) { t.content = String(t.content || '') + rt.evalBlockText(b, 'content'); }); };
  pack.handlers.textSetPosition = function (b, act, token, done) { withText(b, done, function (t) { t.x = rt.evalBlockNumber(b, 'x'); t.y = rt.evalBlockNumber(b, 'y'); }); };
  pack.handlers.textSetColor = function (b, act, token, done) { withText(b, done, function (t) { t.color = normalizeColor(b.values.color); }); };
  pack.handlers.textSetSize = function (b, act, token, done) { withText(b, done, function (t) { t.size = U.clamp(rt.evalBlockNumber(b, 'size'), 6, 96); }); };
  pack.handlers.textSetFont = function (b, act, token, done) { withText(b, done, function (t) { t.font = rt.evalBlockText(b, 'font') || 'Tahoma, Verdana, sans-serif'; }); };
  pack.handlers.textSetAlign = function (b, act, token, done) { withText(b, done, function (t) { t.align = String(b.values.align || 'left'); }); };
  pack.handlers.textSetRotation = function (b, act, token, done) { withText(b, done, function (t) { t.rotation = rt.evalBlockNumber(b, 'rotation'); }); };
  pack.handlers.textSetOpacity = function (b, act, token, done) { withText(b, done, function (t) { t.opacity = U.clamp(rt.evalBlockNumber(b, 'opacity'), 0, 100); }); };
  pack.handlers.textShow = function (b, act, token, done) { withText(b, done, function (t) { t.visible = true; }); };
  pack.handlers.textHide = function (b, act, token, done) { withText(b, done, function (t) { t.visible = false; }); };
  pack.handlers.textSetShadow = function (b, act, token, done) { withText(b, done, function (t) { t.shadow = String(b.values.value || 'off') == 'on'; }); };
  pack.handlers.textSetStroke = function (b, act, token, done) { withText(b, done, function (t) { t.stroke = String(b.values.value || 'off') == 'on'; t.strokeColor = normalizeColor(b.values.color); }); };
  pack.handlers.textSetBackground = function (b, act, token, done) { withText(b, done, function (t) { t.bg = normalizeColor(b.values.color); t.padding = U.clamp(rt.evalBlockNumber(b, 'padding'), 0, 40); }); };
  pack.handlers.textDelete = function (b, act, token, done) {
    var t = pack.findText(b.values.text);
    if (!t) { done(); return; }
    removeText(t);
    M.invalidateSnapshot();
    refreshTextUI();
    done();
  };
  pack.handlers.textClearAll = function (b, act, token, done) {
    pack.clearTexts(true);
    M.invalidateSnapshot();
    done();
  };

  /* ---------- runtime patches ---------- */
  var origExecuteSimple = rt.executeSimple;
  rt.executeSimple = function (b, act, token, done) {
    var h = pack.handlers[b.defId];
    if (h) { h(b, act, token, done); return; }
    origExecuteSimple(b, act, token, done);
  };
  var origStopExecutionOnly = rt.stopExecutionOnly;
  rt.stopExecutionOnly = function () { pack.abortHttp(); origStopExecutionOnly(); };
  var origRestoreBaseline = rt.restoreBaseline;
  rt.restoreBaseline = function () {
    origRestoreBaseline();
    pack.resetActorPhysics();
    pack.abortHttp();
    M.http.byActor = {};
  };
  rt.startFrameLoop = function () {
    rt.stopFrameLoop();
    if (!M.running) return;
    if (!M.whileMode && !pack.anyPhysics()) return;
    function tick() {
      if (!M.running) { M.frameTimer = null; return; }
      if (rt.processWhileHats) rt.processWhileHats();
      pack.physicsStep();
      M.frameTimer = setTimeout(tick, 33);
    }
    tick();
  };
  var origStartRun = rt.startRun;
  rt.startRun = function () { origStartRun(); rt.startFrameLoop(); };

  /* ---------- state / io patches ---------- */
  var origCloneState = M.cloneState;
  M.cloneState = function () { var st = origCloneState(); st.texts = pack.cloneTexts(); return st; };
  var origRestoreState = M.restoreState;
  M.restoreState = function (st) {
    origRestoreState(st);
    if (st && st.texts) pack.restoreTexts(st.texts); else pack.clearTexts(false);
  };
  if (io) {
    var origSerializeProject = io.serializeProject;
    io.serializeProject = function () {
      var proj = origSerializeProject();
      if (proj && proj.state) proj.state.texts = pack.cloneTexts();
      return proj;
    };
    var origImportProjectData = io.importProjectData;
    io.importProjectData = function (obj, silent) {
      pack.clearTexts(false);
      pack.abortHttp();
      M.http.byActor = {};
      var ok = origImportProjectData(obj, silent);
      if (ok) {
        if (obj && obj.state && obj.state.texts) pack.restoreTexts(obj.state.texts);
        refreshTextUI();
        M.captureBaseline();
      }
      return ok;
    };
  }

  /* ---------- init ---------- */
  pack.init = function () {
    pack.injectTextSection();
    pack.resetActorPhysics();
    refreshTextUI();
  };
  pack.init();
})(window.PS = window.PS || {});