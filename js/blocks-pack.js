(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;
  var rt = PS.runtime;
  var io = PS.io;
  var X = PS.expr;

  if (!U || !M || !ed || !rt) return;
  if (M.__psBlockPackPatched) return;

  M.__psBlockPackPatched = true;

  var pack = PS.blockPack = {};
  
    function injectPackStyles() {
    if (document.getElementById('ps-block-pack-style')) {
      return;
    }

    var css = [
      '.block.cat-internet,',
      '.palette-block.cat-internet {',
      '  background: #2f5d63 !important;',
      '}',
      '',
      '.block.cat-physics,',
      '.palette-block.cat-physics {',
      '  background: #5b4b8a !important;',
      '}',
      '',
      '.block.cat-text,',
      '.palette-block.cat-text {',
      '  background: #4d7c5f !important;',
      '}',
      '',
      '.block.cat-internet .block-tab {',
      '  background: #2f5d63 !important;',
      '}',
      '',
      '.block.cat-physics .block-tab {',
      '  background: #5b4b8a !important;',
      '}',
      '',
      '.block.cat-text .block-tab {',
      '  background: #4d7c5f !important;',
      '}',
      '',
      '.pc-internet {',
      '  border-left-color: #2f5d63 !important;',
      '}',
      '',
      '.pc-physics {',
      '  border-left-color: #5b4b8a !important;',
      '}',
      '',
      '.pc-text {',
      '  border-left-color: #4d7c5f !important;',
      '}',
      '',
      '.sec-texts .panel-title.collapsible {',
      '  border-left-color: #4d7c5f !important;',
      '  background: #18201b !important;',
      '}',
      '',
      '.stage-text {',
      '  position: absolute;',
      '  max-width: 260px;',
      '  word-wrap: break-word;',
      '  white-space: pre-wrap;',
      '  pointer-events: none;',
      '  z-index: 400;',
      '  color: #ffffff;',
      '  font-family: Tahoma, Verdana, sans-serif;',
      '  font-size: 16px;',
      '  line-height: 1.2;',
      '}',
      '',
      '.block-color {',
      '  width: 42px;',
      '  height: 26px;',
      '  padding: 0;',
      '  margin: 0 3px;',
      '  vertical-align: middle;',
      '  background: #10131a;',
      '  border: 1px solid rgba(255, 255, 255, 0.18);',
      '  border-radius: 3px;',
      '  cursor: pointer;',
      '}',
      '',
      '.block-color::-webkit-color-swatch-wrapper {',
      '  padding: 0;',
      '}',
      '',
      '.block-color::-webkit-color-swatch {',
      '  border: none;',
      '  border-radius: 3px;',
      '}',
      '',
      '.block-color::-moz-color-swatch {',
      '  border: none;',
      '  border-radius: 3px;',
      '}',
      '',
      '.text-row {',
      '  padding: 6px 10px;',
      '  border-bottom: 1px solid #20242d;',
      '  overflow: hidden;',
      '}',
      '',
      '.text-row-name {',
      '  float: left;',
      '  width: 88px;',
      '  color: #c7ccd8;',
      '  overflow: hidden;',
      '  white-space: nowrap;',
      '}',
      '',
      '.text-row-preview {',
      '  float: left;',
      '  width: 130px;',
      '  color: #697184;',
      '  font-size: 11px;',
      '  overflow: hidden;',
      '  white-space: nowrap;',
      '}',
      '',
      '.text-row .mini-btn {',
      '  float: right;',
      '}'
    ].join('\n');

    var style = document.createElement('style');
    style.id = 'ps-block-pack-style';
    style.type = 'text/css';

    if (style.styleSheet) {
      style.styleSheet.cssText = css;
    } else {
      style.appendChild(document.createTextNode(css));
    }

    document.head.appendChild(style);
  }

  injectPackStyles();

  if (!M.texts) M.texts = [];
  if (!M.nextTextId) M.nextTextId = 1;
  if (!M.http) M.http = { byActor: {}, active: [] };
  if (!M.physics) M.physics = { gravityX: 0, gravityY: 0.35 };

  function idNumber(prefix, id) {
    var s = String(id || '');
    if (s.indexOf(prefix) === 0) {
      var n = parseInt(s.substring(prefix.length), 10);
      if (!isNaN(n)) return n;
    }
    return 0;
  }

  function bump(current, prefix, id) {
    var n = idNumber(prefix, id);
    return n >= current ? n + 1 : current;
  }

  function hasCategory(id) {
    for (var i = 0; i < M.CATEGORIES.length; i++) {
      if (M.CATEGORIES[i].id == id) return true;
    }
    return false;
  }

  if (!hasCategory('internet')) {
    M.CATEGORIES.push({ id: 'internet', title: 'Интернет' });
  }

  if (!hasCategory('physics')) {
    M.CATEGORIES.push({ id: 'physics', title: 'Физика' });
  }

  if (!hasCategory('text')) {
    M.CATEGORIES.push({ id: 'text', title: 'Текст' });
  }

  function def(id, obj) {
    if (!M.BLOCK_DEFS[id]) M.BLOCK_DEFS[id] = obj;
  }

  // -----------------------------
  // Internet blocks
  // -----------------------------

  def('httpRequest', {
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
      { key: 'url', type: 'text', value: 'https://example.com', size: 170 },
      ' заголовки JSON ',
      { key: 'headers', type: 'text', value: '{}', size: 90 },
      ' тело ',
      { key: 'body', type: 'text', value: '""', size: 90 },
      ' таймаут ',
      { key: 'timeout', type: 'text', value: '10', size: 50 },
      ' сек -> ответ ',
      { key: 'response', type: 'varSelect', value: '' },
      ' статус ',
      { key: 'status', type: 'varSelect', value: '' }
    ]
  });

  def('httpAbortAll', {
    cat: 'internet',
    cls: 'cat-internet',
    parts: ['отменить все HTTP запросы']
  });

  // -----------------------------
  // Physics blocks
  // -----------------------------

  def('physicsEnable', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: ['включить физику актёра']
  });

  def('physicsDisable', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: ['выключить физику актёра']
  });

  def('physicsSetVelocity', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: [
      'скорость x ',
      { key: 'vx', type: 'text', value: '0', size: 54 },
      ' y ',
      { key: 'vy', type: 'text', value: '0', size: 54 }
    ]
  });

  def('physicsAddVelocity', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: [
      'добавить скорость x ',
      { key: 'dx', type: 'text', value: '1', size: 54 },
      ' y ',
      { key: 'dy', type: 'text', value: '0', size: 54 }
    ]
  });

  def('physicsAddForce', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: [
      'добавить силу x ',
      { key: 'fx', type: 'text', value: '1', size: 54 },
      ' y ',
      { key: 'fy', type: 'text', value: '0', size: 54 }
    ]
  });

  def('physicsSetMass', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: ['масса ', { key: 'mass', type: 'text', value: '1', size: 54 }]
  });

  def('physicsSetFriction', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: ['трение ', { key: 'friction', type: 'text', value: '0.02', size: 54 }]
  });

  def('physicsSetBounce', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: ['упругость ', { key: 'bounce', type: 'text', value: '0.2', size: 54 }]
  });

  def('physicsSetGravityScale', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: ['множитель гравитации ', { key: 'scale', type: 'text', value: '1', size: 54 }]
  });

  def('physicsSetWorldGravity', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: [
      'гравитация мира x ',
      { key: 'gx', type: 'text', value: '0', size: 54 },
      ' y ',
      { key: 'gy', type: 'text', value: '0.35', size: 54 }
    ]
  });

  def('physicsStop', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: ['остановить движение']
  });

  def('physicsJump', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: ['прыжок ', { key: 'power', type: 'text', value: '5', size: 54 }]
  });

  def('physicsMoveTowards', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: [
      'тянуться к x ',
      { key: 'x', type: 'text', value: '100', size: 48 },
      ' y ',
      { key: 'y', type: 'text', value: '60', size: 48 },
      ' сила ',
      { key: 'force', type: 'text', value: '0.5', size: 54 }
    ]
  });

  def('physicsRepel', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: [
      'отталкиваться от x ',
      { key: 'x', type: 'text', value: '100', size: 48 },
      ' y ',
      { key: 'y', type: 'text', value: '60', size: 48 },
      ' сила ',
      { key: 'force', type: 'text', value: '1', size: 54 }
    ]
  });

  def('physicsDamp', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: ['гасить скорость ', { key: 'factor', type: 'text', value: '90', size: 54 }, ' %']
  });

  def('physicsSetCollider', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: [
      'коллизии актёра ',
      { key: 'value', type: 'select', value: 'on', options: ['on', 'off'] }
    ]
  });

  def('physicsSetEdgeCollide', {
    cat: 'physics',
    cls: 'cat-physics',
    parts: [
      'столкновения с краями ',
      { key: 'value', type: 'select', value: 'on', options: ['on', 'off'] }
    ]
  });

  // -----------------------------
  // Text blocks
  // -----------------------------

  def('textCreate', {
    cat: 'text',
    cls: 'cat-text',
    parts: [
      'создать текст ',
      { key: 'name', type: 'text', value: 'label1', size: 80 },
      ' контент ',
      { key: 'content', type: 'text', value: '"Pocket Slop"', size: 120 },
      ' x ',
      { key: 'x', type: 'text', value: '20', size: 48 },
      ' y ',
      { key: 'y', type: 'text', value: '20', size: 48 }
    ]
  });

  def('textSetContent', {
    cat: 'text',
    cls: 'cat-text',
    parts: [
      'текст ',
      { key: 'text', type: 'textSelect', value: '' },
      ' контент ',
      { key: 'content', type: 'text', value: '"Новый текст"', size: 120 }
    ]
  });

  def('textAppend', {
    cat: 'text',
    cls: 'cat-text',
    parts: [
      'текст ',
      { key: 'text', type: 'textSelect', value: '' },
      ' дописать ',
      { key: 'content', type: 'text', value: '"..."', size: 100 }
    ]
  });

  def('textSetPosition', {
    cat: 'text',
    cls: 'cat-text',
    parts: [
      'текст ',
      { key: 'text', type: 'textSelect', value: '' },
      ' x ',
      { key: 'x', type: 'text', value: '20', size: 48 },
      ' y ',
      { key: 'y', type: 'text', value: '20', size: 48 }
    ]
  });

  def('textSetColor', {
    cat: 'text',
    cls: 'cat-text',
    parts: [
      'текст ',
      { key: 'text', type: 'textSelect', value: '' },
      ' цвет ',
      { key: 'color', type: 'color', value: '#ffffff' }
    ]
  });

  def('textSetSize', {
    cat: 'text',
    cls: 'cat-text',
    parts: [
      'текст ',
      { key: 'text', type: 'textSelect', value: '' },
      ' размер ',
      { key: 'size', type: 'text', value: '18', size: 54 },
      ' px'
    ]
  });

  def('textSetFont', {
    cat: 'text',
    cls: 'cat-text',
    parts: [
      'текст ',
      { key: 'text', type: 'textSelect', value: '' },
      ' шрифт ',
      { key: 'font', type: 'text', value: 'Tahoma, Verdana, sans-serif', size: 130 }
    ]
  });

  def('textSetAlign', {
    cat: 'text',
    cls: 'cat-text',
    parts: [
      'текст ',
      { key: 'text', type: 'textSelect', value: '' },
      ' выравнивание ',
      { key: 'align', type: 'select', value: 'left', options: ['left', 'center', 'right'] }
    ]
  });

  def('textSetRotation', {
    cat: 'text',
    cls: 'cat-text',
    parts: [
      'текст ',
      { key: 'text', type: 'textSelect', value: '' },
      ' поворот ',
      { key: 'rotation', type: 'text', value: '0', size: 54 },
      '°'
    ]
  });

  def('textSetOpacity', {
    cat: 'text',
    cls: 'cat-text',
    parts: [
      'текст ',
      { key: 'text', type: 'textSelect', value: '' },
      ' прозрачность ',
      { key: 'opacity', type: 'text', value: '100', size: 54 },
      ' %'
    ]
  });

  def('textShow', {
    cat: 'text',
    cls: 'cat-text',
    parts: ['текст ', { key: 'text', type: 'textSelect', value: '' }, ' показать']
  });

  def('textHide', {
    cat: 'text',
    cls: 'cat-text',
    parts: ['текст ', { key: 'text', type: 'textSelect', value: '' }, ' спрятать']
  });

  def('textSetShadow', {
    cat: 'text',
    cls: 'cat-text',
    parts: [
      'текст ',
      { key: 'text', type: 'textSelect', value: '' },
      ' тень ',
      { key: 'value', type: 'select', value: 'on', options: ['on', 'off'] }
    ]
  });

  def('textSetStroke', {
    cat: 'text',
    cls: 'cat-text',
    parts: [
      'текст ',
      { key: 'text', type: 'textSelect', value: '' },
      ' обводка ',
      { key: 'value', type: 'select', value: 'on', options: ['on', 'off'] },
      ' цвет ',
      { key: 'color', type: 'color', value: '#000000' }
    ]
  });

  def('textSetBackground', {
    cat: 'text',
    cls: 'cat-text',
    parts: [
      'текст ',
      { key: 'text', type: 'textSelect', value: '' },
      ' фон ',
      { key: 'color', type: 'color', value: '#222732' },
      ' отступ ',
      { key: 'padding', type: 'text', value: '4', size: 48 }
    ]
  });

  def('textDelete', {
    cat: 'text',
    cls: 'cat-text',
    parts: ['удалить текст ', { key: 'text', type: 'textSelect', value: '' }]
  });

  def('textClearAll', {
    cat: 'text',
    cls: 'cat-text',
    parts: ['удалить все тексты']
  });

  // -----------------------------
  // Text helpers
  // -----------------------------

  function normalizeColor(c) {
    c = U.trim(String(c == null ? '' : c));
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c)) return c;
    return '#ffffff';
  }

  pack.getTextNames = function () {
    var arr = [];
    for (var i = 0; i < M.texts.length; i++) {
      arr.push(M.texts[i].name);
    }
    return arr;
  };

  pack.findText = function (name) {
    name = U.trim(String(name == null ? '' : name));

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
  };

  pack.removeTextDom = function (t) {
    if (t && t.el && t.el.parentNode) {
      t.el.parentNode.removeChild(t.el);
    }
    if (t) t.el = null;
  };

  pack.loadText = function (data) {
    data = data || {};

    var t = {
      id: String(data.id || ('t' + M.nextTextId)),
      name: U.trim(String(data.name || ('text' + M.nextTextId))),
      content: data.content == null ? '' : String(data.content),
      x: U.num(data.x),
      y: U.num(data.y),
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

  pack.cloneText = function (t) {
    return {
      id: t.id,
      name: t.name,
      content: t.content,
      x: t.x,
      y: t.y,
      color: t.color,
      size: t.size,
      font: t.font,
      align: t.align,
      rotation: t.rotation,
      opacity: t.opacity,
      visible: t.visible,
      shadow: t.shadow,
      stroke: t.stroke,
      strokeColor: t.strokeColor,
      bg: t.bg,
      padding: t.padding,
      z: t.z
    };
  };

  pack.cloneTexts = function () {
    var arr = [];
    for (var i = 0; i < M.texts.length; i++) {
      arr.push(pack.cloneText(M.texts[i]));
    }
    return arr;
  };

  pack.clearTexts = function (render) {
    for (var i = 0; i < M.texts.length; i++) {
      pack.removeTextDom(M.texts[i]);
    }
    M.texts = [];
    if (render !== false) {
      pack.renderTexts();
      pack.renderTextList();
      pack.refreshTextSelects();
    }
  };

  pack.restoreTexts = function (arr) {
    pack.clearTexts(false);

    if (arr) {
      for (var i = 0; i < arr.length; i++) {
        pack.loadText(arr[i]);
      }
    }

    pack.renderTexts();
    pack.renderTextList();
    pack.refreshTextSelects();
  };

  pack.renderTexts = function () {
    var stage = U.$('stage');
    if (!stage) return;

    for (var i = 0; i < M.texts.length; i++) {
      var t = M.texts[i];

      if (!t.el) {
        var el = document.createElement('div');
        el.className = 'stage-text';
        stage.appendChild(el);
        t.el = el;
      }

      if (!t.visible) {
        t.el.style.display = 'none';
        continue;
      }

      t.el.style.display = 'block';
      t.el.style.left = Math.round(t.x) + 'px';
      t.el.style.top = Math.round(t.y) + 'px';
      t.el.style.color = t.color;
      t.el.style.fontSize = Math.round(t.size) + 'px';
      t.el.style.fontFamily = t.font;
      t.el.style.textAlign = t.align;
      t.el.style.opacity = (t.opacity / 100);
      t.el.style.zIndex = 400 + Math.round(t.z);

      var transform = 'rotate(' + (Math.round(t.rotation * 10) / 10) + 'deg)';
      t.el.style.webkitTransform = transform;
      t.el.style.MozTransform = transform;
      t.el.style.msTransform = transform;
      t.el.style.OTransform = transform;
      t.el.style.transform = transform;

      if (t.shadow) {
        t.el.style.textShadow = '0 2px 8px rgba(0,0,0,0.55)';
      } else {
        t.el.style.textShadow = '';
      }

      if (t.stroke) {
        t.el.style.webkitTextStroke = '1px ' + t.strokeColor;
      } else {
        t.el.style.webkitTextStroke = '';
      }

      if (t.bg) {
        t.el.style.background = t.bg;
        t.el.style.padding = Math.round(t.padding) + 'px';
        t.el.style.borderRadius = '4px';
      } else {
        t.el.style.background = '';
        t.el.style.padding = '0';
        t.el.style.borderRadius = '';
      }

      t.el.innerHTML = U.escapeHtml(t.content);
    }
  };

  pack.textSelectOptionsHtml = function (selected) {
    var names = pack.getTextNames();

    if (selected && U.inArray(names, selected) < 0) {
      names.push(selected);
    }

    var html = '';

    for (var i = 0; i < names.length; i++) {
      html += '<option value="' + U.escapeHtml(names[i]) + '"' +
        (names[i] == selected ? ' selected' : '') + '>' +
        U.escapeHtml(names[i]) +
        '</option>';
    }

    return html;
  };

  pack.renderTextList = function () {
    var host = U.$('textList');
    if (!host) return;

    U.clearChildren(host);

    for (var i = 0; i < M.texts.length; i++) {
      var t = M.texts[i];

      var row = document.createElement('div');
      row.className = 'text-row';

      var name = document.createElement('span');
      name.className = 'text-row-name';
      name.innerHTML = U.escapeHtml(t.name);

      var preview = document.createElement('span');
      preview.className = 'text-row-preview';
      preview.innerHTML = U.escapeHtml(String(t.content || '').substring(0, 28));

      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'mini-btn';
      del.innerHTML = '×';

      (function (textName) {
        U.addEvent(del, 'click', function () {
          if (M.running) return;
          var tt = pack.findText(textName);
          if (!tt) return;
          pack.removeTextDom(tt);
          for (var j = 0; j < M.texts.length; j++) {
            if (M.texts[j].id == tt.id) {
              M.texts.splice(j, 1);
              break;
            }
          }
          M.invalidateSnapshot();
          pack.renderTexts();
          pack.renderTextList();
          pack.refreshTextSelects();
        });
      })(t.name);

      row.appendChild(name);
      row.appendChild(preview);
      row.appendChild(del);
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
    sec.id = 'secTexts';
    sec.className = 'section sec-texts';

    sec.innerHTML =
      '<div class="panel-title collapsible">Тексты</div>' +
      '<div class="section-body">' +
        '<div class="form">' +
          '<button id="addSampleTextBtn" type="button">Создать демо-текст</button> ' +
          '<button id="clearTextsBtn" type="button">Удалить все тексты</button>' +
          '<div id="textList"></div>' +
        '</div>' +
        '<div class="hint">' +
          'Тексты создаются блоками или кнопкой. Имя текста используется в блоках и выражениях.' +
        '</div>' +
      '</div>';

    inspector.appendChild(sec);

    U.addEvent(U.$('addSampleTextBtn'), 'click', function () {
      if (M.running) return;

      var name = 'demo' + M.nextTextId;
      pack.loadText({
        name: name,
        content: 'Pocket Slop',
        x: 20 + (M.texts.length * 10) % 120,
        y: 20 + (M.texts.length * 14) % 100,
        color: '#ffffff',
        size: 18,
        shadow: true
      });

      M.invalidateSnapshot();
      pack.renderTexts();
      pack.renderTextList();
      pack.refreshTextSelects();
      ed.updateStatus('демо-текст создан');
    });

    U.addEvent(U.$('clearTextsBtn'), 'click', function () {
      if (M.running) return;
      if (!confirm('Удалить все тексты?')) return;

      pack.clearTexts(true);
      M.invalidateSnapshot();
      ed.updateStatus('тексты удалены');
    });
  };

  // -----------------------------
  // Editor UI patch
  // -----------------------------

  var origBuildBlockHtml = ed.buildBlockHtml;

  ed.buildBlockHtml = function (b) {
    var blockDef = M.BLOCK_DEFS[b.defId];
    var html = '<div class="block-content">';

    for (var i = 0; i < blockDef.parts.length; i++) {
      var p = blockDef.parts[i];

      if (typeof p === 'string') {
        html += U.escapeHtml(p);
      } else if (p.type == 'varSelect' || p.type == 'listSelect') {
        var kind = p.type == 'varSelect' ? 'var' : 'list';
        html += '<select class="block-input" data-block="' + U.escapeHtml(b.id) + '" data-key="' + U.escapeHtml(p.key) + '" data-kind="' + kind + '" data-actor="' + U.escapeHtml(b.actorId) + '">' +
          ed.selectOptionsHtml(kind, b.values[p.key], b.actorId) +
          '</select>';
      } else if (p.type == 'textSelect') {
        html += '<select class="block-input" data-key="' + U.escapeHtml(p.key) + '" data-kind="text">' +
          pack.textSelectOptionsHtml(b.values[p.key]) +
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
        html += '<input class="block-input block-color" type="color" data-key="' +
          U.escapeHtml(p.key) +
          '" value="' +
          U.escapeHtml(normalizeColor(b.values[p.key] === undefined ? p.value : b.values[p.key])) +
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

    if (kind == 'text') {
      var selected = sel.value;
      var names = pack.getTextNames();

      if (selected && U.inArray(names, selected) < 0) {
        names.push(selected);
      }

      U.clearChildren(sel);

      for (var i = 0; i < names.length; i++) {
        var opt = document.createElement('option');
        opt.value = names[i];
        opt.innerHTML = U.escapeHtml(names[i]);
        if (names[i] == selected) opt.selected = true;
        sel.appendChild(opt);
      }

      sel.value = selected;
      return;
    }

    if (kind == 'static') {
      return;
    }

    origPopulateSelect(sel);
  };

  var origRenderStage = ed.renderStage;

  ed.renderStage = function () {
    origRenderStage();
    pack.renderTexts();
  };

  var origCreateActor = ed.createActor;

  ed.createActor = function (name, x, y, artOffset) {
    var a = origCreateActor(name, x, y, artOffset);
    pack.initActorPhysics(a);
    return a;
  };

  // -----------------------------
  // Physics helpers
  // -----------------------------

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

    a.vx = U.num(a.vx);
    a.vy = U.num(a.vy);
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
    for (var i = 0; i < M.actors.length; i++) {
      if (pack.phys(M.actors[i]).physicsEnabled) return true;
    }
    return false;
  };

  pack.actorRect = function (a) {
    var size = M.ACTOR_SIZE * ((a && a.size) || 100) / 100;
    return {
      x: a.x,
      y: a.y,
      w: size,
      h: size,
      cx: a.x + size / 2,
      cy: a.y + size / 2
    };
  };

  pack.resetActorPhysics = function () {
    for (var i = 0; i < M.actors.length; i++) {
      var a = M.actors[i];
      a.vx = 0;
      a.vy = 0;
      a.mass = 1;
      a.friction = 0.02;
      a.bounce = 0.2;
      a.gravityScale = 1;
      a.physicsEnabled = false;
      a.collidable = true;
      a.edgeCollide = true;
    }
  };

  pack.physicsStep = function () {
    if (!M.running) return;

    var i, j;
    var any = false;

    for (i = 0; i < M.actors.length; i++) {
      if (pack.phys(M.actors[i]).physicsEnabled) {
        any = true;
        break;
      }
    }

    if (!any) return;

    var gx = U.num(M.physics.gravityX);
    var gy = U.num(M.physics.gravityY);

    for (i = 0; i < M.actors.length; i++) {
      var a = pack.phys(M.actors[i]);

      if (!a.physicsEnabled) continue;

      a.vx += gx * a.gravityScale;
      a.vy += gy * a.gravityScale;

      a.vx *= (1 - a.friction);
      a.vy *= (1 - a.friction);

      if (Math.abs(a.vx) < 0.02) a.vx = 0;
      if (Math.abs(a.vy) < 0.02) a.vy = 0;

      a.x += a.vx;
      a.y += a.vy;

      if (a.edgeCollide) {
        var size = M.ACTOR_SIZE * ((a.size || 100) / 100);

        if (a.x < 0) {
          a.x = 0;
          a.vx = -a.vx * a.bounce;
        }

        if (a.x + size > M.STAGE_W) {
          a.x = M.STAGE_W - size;
          a.vx = -a.vx * a.bounce;
        }

        if (a.y < 0) {
          a.y = 0;
          a.vy = -a.vy * a.bounce;
        }

        if (a.y + size > M.STAGE_H) {
          a.y = M.STAGE_H - size;
          a.vy = -a.vy * a.bounce;
        }
      }
    }

    for (i = 0; i < M.actors.length; i++) {
      for (j = i + 1; j < M.actors.length; j++) {
        var aa = pack.phys(M.actors[i]);
        var bb = pack.phys(M.actors[j]);

        if (!aa.collidable || !bb.collidable) continue;

        var ra = pack.actorRect(aa);
        var rb = pack.actorRect(bb);

        var overlap = ra.x < rb.x + rb.w &&
                      ra.x + ra.w > rb.x &&
                      ra.y < rb.y + rb.h &&
                      ra.y + ra.h > rb.y;

        if (!overlap) continue;

        var ox = Math.min(ra.x + ra.w, rb.x + rb.w) - Math.max(ra.x, rb.x);
        var oy = Math.min(ra.y + ra.h, rb.y + rb.h) - Math.max(ra.y, rb.y);
        var bounce = (aa.bounce + bb.bounce) / 2;

        if (ox < oy) {
          if (ra.cx < rb.cx) {
            aa.x -= ox / 2;
            bb.x += ox / 2;
          } else {
            aa.x += ox / 2;
            bb.x -= ox / 2;
          }

          var tvx = aa.vx;
          aa.vx = bb.vx * bounce;
          bb.vx = tvx * bounce;
        } else {
          if (ra.cy < rb.cy) {
            aa.y -= oy / 2;
            bb.y += oy / 2;
          } else {
            aa.y += oy / 2;
            bb.y -= oy / 2;
          }

          var tvy = aa.vy;
          aa.vy = bb.vy * bounce;
          bb.vy = tvy * bounce;
        }
      }
    }

    ed.renderStage();
    ed.updateActorUI();
  };

  // -----------------------------
  // HTTP helpers
  // -----------------------------

  pack.abortHttp = function () {
    if (!M.http || !M.http.active) return;

    for (var i = 0; i < M.http.active.length; i++) {
      var rec = M.http.active[i];
      try {
        if (rec && rec.xhr) rec.xhr.abort();
      } catch (e) {}
    }

    M.http.active = [];
  };

  function removeHttpActive(rec) {
    if (!M.http || !M.http.active) return;

    for (var i = 0; i < M.http.active.length; i++) {
      if (M.http.active[i] === rec) {
        M.http.active.splice(i, 1);
        return;
      }
    }
  }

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

  function setVarValue(varName, actorId, value) {
    if (!varName) return;

    var v = M.findVarForActor(varName, actorId);
    if (!v) return;

    v.value = value;
    ed.renderMonitors();
  }

  // -----------------------------
  // Handlers
  // -----------------------------

  pack.handlers = {};

  pack.handlers.httpRequest = function (b, act, token, done) {
    var method = U.trim(String(b.values.method || 'GET')).toUpperCase();
    var url = U.trim(rt.evalBlockText(b, 'url'));

    if (!url) {
      M.http.byActor[act.id] = {
        status: 0,
        statusText: '',
        headers: {},
        text: '',
        json: null
      };
      setVarValue(b.values.response, act.id, '');
      setVarValue(b.values.status, act.id, 0);
      done();
      return;
    }

    var headers = evalJsonObject(b.values.headers, act.id);
    var bodyVal = X && X.evalExpr ? X.evalExpr(b.values.body, act.id) : b.values.body;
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

      if (xhr.overrideMimeType) {
        xhr.overrideMimeType('text/plain; charset=utf-8');
      }

      for (var k in headers) {
        if (Object.prototype.hasOwnProperty.call(headers, k)) {
          xhr.setRequestHeader(k, U.displayValue(headers[k]));
        }
      }

      if (timeout) xhr.timeout = timeout;

      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;

        var status = xhr.status || 0;
        var text = xhr.responseText || '';
        var respHeaders = {};

        try {
          respHeaders = parseHeaders(xhr.getAllResponseHeaders());
        } catch (e) {}

        M.http.byActor[act.id] = {
          status: status,
          statusText: xhr.statusText || '',
          headers: respHeaders,
          text: text,
          json: tryParseJson(text)
        };

        setVarValue(b.values.response, act.id, text);
        setVarValue(b.values.status, act.id, status);

        finish();
      };

      xhr.onerror = function () {
        M.http.byActor[act.id] = {
          status: 0,
          statusText: 'error',
          headers: {},
          text: '',
          json: null
        };

        setVarValue(b.values.response, act.id, '');
        setVarValue(b.values.status, act.id, 0);

        finish();
      };

      xhr.ontimeout = function () {
        M.http.byActor[act.id] = {
          status: 0,
          statusText: 'timeout',
          headers: {},
          text: '',
          json: null
        };

        setVarValue(b.values.response, act.id, '');
        setVarValue(b.values.status, act.id, 0);

        finish();
      };

      if (method === 'GET' || method === 'HEAD') {
        xhr.send(null);
      } else {
        xhr.send(body);
      }
    } catch (e) {
      finish();
    }
  };

  pack.handlers.httpAbortAll = function (b, act, token, done) {
    pack.abortHttp();
    done();
  };

  pack.handlers.physicsEnable = function (b, act, token, done) {
    pack.phys(act).physicsEnabled = true;
    ed.renderStage();
    done();
  };

  pack.handlers.physicsDisable = function (b, act, token, done) {
    var p = pack.phys(act);
    p.physicsEnabled = false;
    p.vx = 0;
    p.vy = 0;
    ed.renderStage();
    done();
  };

  pack.handlers.physicsSetVelocity = function (b, act, token, done) {
    var p = pack.phys(act);
    p.vx = rt.evalBlockNumber(b, 'vx');
    p.vy = rt.evalBlockNumber(b, 'vy');
    p.physicsEnabled = true;
    ed.renderStage();
    done();
  };

  pack.handlers.physicsAddVelocity = function (b, act, token, done) {
    var p = pack.phys(act);
    p.vx += rt.evalBlockNumber(b, 'dx');
    p.vy += rt.evalBlockNumber(b, 'dy');
    p.physicsEnabled = true;
    ed.renderStage();
    done();
  };

  pack.handlers.physicsAddForce = function (b, act, token, done) {
    var p = pack.phys(act);
    p.vx += rt.evalBlockNumber(b, 'fx') / p.mass;
    p.vy += rt.evalBlockNumber(b, 'fy') / p.mass;
    p.physicsEnabled = true;
    ed.renderStage();
    done();
  };

  pack.handlers.physicsSetMass = function (b, act, token, done) {
    pack.phys(act).mass = Math.max(0.01, rt.evalBlockNumber(b, 'mass'));
    done();
  };

  pack.handlers.physicsSetFriction = function (b, act, token, done) {
    pack.phys(act).friction = U.clamp(rt.evalBlockNumber(b, 'friction'), 0, 0.99);
    done();
  };

  pack.handlers.physicsSetBounce = function (b, act, token, done) {
    pack.phys(act).bounce = U.clamp(rt.evalBlockNumber(b, 'bounce'), 0, 1);
    done();
  };

  pack.handlers.physicsSetGravityScale = function (b, act, token, done) {
    pack.phys(act).gravityScale = rt.evalBlockNumber(b, 'scale');
    done();
  };

  pack.handlers.physicsSetWorldGravity = function (b, act, token, done) {
    M.physics.gravityX = rt.evalBlockNumber(b, 'gx');
    M.physics.gravityY = rt.evalBlockNumber(b, 'gy');
    done();
  };

  pack.handlers.physicsStop = function (b, act, token, done) {
    var p = pack.phys(act);
    p.vx = 0;
    p.vy = 0;
    ed.renderStage();
    done();
  };

  pack.handlers.physicsJump = function (b, act, token, done) {
    var p = pack.phys(act);
    p.vy -= rt.evalBlockNumber(b, 'power');
    p.physicsEnabled = true;
    ed.renderStage();
    done();
  };

  pack.handlers.physicsMoveTowards = function (b, act, token, done) {
    var p = pack.phys(act);
    var size = M.ACTOR_SIZE * ((p.size || 100) / 100);
    var tx = rt.evalBlockNumber(b, 'x');
    var ty = rt.evalBlockNumber(b, 'y');
    var force = rt.evalBlockNumber(b, 'force');

    var dx = tx - (p.x + size / 2);
    var dy = ty - (p.y + size / 2);
    var len = Math.sqrt(dx * dx + dy * dy);

    if (len > 0) {
      p.vx += (dx / len) * force / p.mass;
      p.vy += (dy / len) * force / p.mass;
      p.physicsEnabled = true;
    }

    ed.renderStage();
    done();
  };

  pack.handlers.physicsRepel = function (b, act, token, done) {
    var p = pack.phys(act);
    var size = M.ACTOR_SIZE * ((p.size || 100) / 100);
    var tx = rt.evalBlockNumber(b, 'x');
    var ty = rt.evalBlockNumber(b, 'y');
    var force = rt.evalBlockNumber(b, 'force');

    var dx = p.x + size / 2 - tx;
    var dy = p.y + size / 2 - ty;
    var len = Math.sqrt(dx * dx + dy * dy);

    if (len > 0) {
      p.vx += (dx / len) * force / p.mass;
      p.vy += (dy / len) * force / p.mass;
      p.physicsEnabled = true;
    }

    ed.renderStage();
    done();
  };

  pack.handlers.physicsDamp = function (b, act, token, done) {
    var p = pack.phys(act);
    var factor = U.clamp(rt.evalBlockNumber(b, 'factor'), 0, 100) / 100;
    p.vx *= factor;
    p.vy *= factor;
    ed.renderStage();
    done();
  };

  pack.handlers.physicsSetCollider = function (b, act, token, done) {
    pack.phys(act).collidable = String(b.values.value || 'on') == 'on';
    done();
  };

  pack.handlers.physicsSetEdgeCollide = function (b, act, token, done) {
    pack.phys(act).edgeCollide = String(b.values.value || 'on') == 'on';
    done();
  };

  pack.handlers.textCreate = function (b, act, token, done) {
    var name = U.trim(String(b.values.name || ''));

    if (!name) {
      done();
      return;
    }

    var t = pack.findText(name);

    if (!t) {
      t = pack.loadText({ name: name });
    }

    t.content = rt.evalBlockText(b, 'content');
    t.x = rt.evalBlockNumber(b, 'x');
    t.y = rt.evalBlockNumber(b, 'y');

    M.invalidateSnapshot();
    pack.renderTexts();
    pack.renderTextList();
    pack.refreshTextSelects();
    done();
  };

  function withText(b, done, fn) {
    var t = pack.findText(b.values.text);

    if (!t) {
      done();
      return;
    }

    fn(t);
    M.invalidateSnapshot();
    pack.renderTexts();
    pack.renderTextList();
    pack.refreshTextSelects();
    done();
  }

  pack.handlers.textSetContent = function (b, act, token, done) {
    withText(b, done, function (t) {
      t.content = rt.evalBlockText(b, 'content');
    });
  };

  pack.handlers.textAppend = function (b, act, token, done) {
    withText(b, done, function (t) {
      t.content = String(t.content || '') + rt.evalBlockText(b, 'content');
    });
  };

  pack.handlers.textSetPosition = function (b, act, token, done) {
    withText(b, done, function (t) {
      t.x = rt.evalBlockNumber(b, 'x');
      t.y = rt.evalBlockNumber(b, 'y');
    });
  };

  pack.handlers.textSetColor = function (b, act, token, done) {
    withText(b, done, function (t) {
      t.color = normalizeColor(b.values.color);
    });
  };

  pack.handlers.textSetSize = function (b, act, token, done) {
    withText(b, done, function (t) {
      t.size = U.clamp(rt.evalBlockNumber(b, 'size'), 6, 96);
    });
  };

  pack.handlers.textSetFont = function (b, act, token, done) {
    withText(b, done, function (t) {
      t.font = rt.evalBlockText(b, 'font') || 'Tahoma, Verdana, sans-serif';
    });
  };

  pack.handlers.textSetAlign = function (b, act, token, done) {
    withText(b, done, function (t) {
      t.align = String(b.values.align || 'left');
    });
  };

  pack.handlers.textSetRotation = function (b, act, token, done) {
    withText(b, done, function (t) {
      t.rotation = rt.evalBlockNumber(b, 'rotation');
    });
  };

  pack.handlers.textSetOpacity = function (b, act, token, done) {
    withText(b, done, function (t) {
      t.opacity = U.clamp(rt.evalBlockNumber(b, 'opacity'), 0, 100);
    });
  };

  pack.handlers.textShow = function (b, act, token, done) {
    withText(b, done, function (t) {
      t.visible = true;
    });
  };

  pack.handlers.textHide = function (b, act, token, done) {
    withText(b, done, function (t) {
      t.visible = false;
    });
  };

  pack.handlers.textSetShadow = function (b, act, token, done) {
    withText(b, done, function (t) {
      t.shadow = String(b.values.value || 'off') == 'on';
    });
  };

  pack.handlers.textSetStroke = function (b, act, token, done) {
    withText(b, done, function (t) {
      t.stroke = String(b.values.value || 'off') == 'on';
      t.strokeColor = normalizeColor(b.values.color);
    });
  };

  pack.handlers.textSetBackground = function (b, act, token, done) {
    withText(b, done, function (t) {
      t.bg = normalizeColor(b.values.color);
      t.padding = U.clamp(rt.evalBlockNumber(b, 'padding'), 0, 40);
    });
  };

  pack.handlers.textDelete = function (b, act, token, done) {
    var t = pack.findText(b.values.text);

    if (!t) {
      done();
      return;
    }

    pack.removeTextDom(t);

    for (var i = 0; i < M.texts.length; i++) {
      if (M.texts[i].id == t.id) {
        M.texts.splice(i, 1);
        break;
      }
    }

    M.invalidateSnapshot();
    pack.renderTexts();
    pack.renderTextList();
    pack.refreshTextSelects();
    done();
  };

  pack.handlers.textClearAll = function (b, act, token, done) {
    pack.clearTexts(true);
    M.invalidateSnapshot();
    done();
  };

  // -----------------------------
  // Runtime patch
  // -----------------------------

  var origExecuteSimple = rt.executeSimple;

  rt.executeSimple = function (b, act, token, done) {
    var h = pack.handlers[b.defId];

    if (h) {
      h(b, act, token, done);
      return;
    }

    origExecuteSimple(b, act, token, done);
  };

  var origStopExecutionOnly = rt.stopExecutionOnly;

  rt.stopExecutionOnly = function () {
    pack.abortHttp();
    origStopExecutionOnly();
  };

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
      if (!M.running) {
        M.frameTimer = null;
        return;
      }

      if (rt.processWhileHats) rt.processWhileHats();
      pack.physicsStep();

      M.frameTimer = setTimeout(tick, 33);
    }

    tick();
  };

  var origStartRun = rt.startRun;

  rt.startRun = function () {
    origStartRun();
    rt.startFrameLoop();
  };

  // -----------------------------
  // State patch
  // -----------------------------

  var origCloneState = M.cloneState;

  M.cloneState = function () {
    var st = origCloneState();
    st.texts = pack.cloneTexts();
    return st;
  };

  var origRestoreState = M.restoreState;

  M.restoreState = function (st) {
    origRestoreState(st);

    if (st && st.texts) {
      pack.restoreTexts(st.texts);
    } else {
      pack.clearTexts(false);
    }
  };

  if (io) {
    var origSerializeProject = io.serializeProject;

    io.serializeProject = function () {
      var proj = origSerializeProject();

      if (proj && proj.state) {
        proj.state.texts = pack.cloneTexts();
      }

      return proj;
    };

    var origImportProjectData = io.importProjectData;

    io.importProjectData = function (obj, silent) {
      pack.clearTexts(false);
      pack.abortHttp();
      M.http.byActor = {};

      var ok = origImportProjectData(obj, silent);

      if (ok) {
        if (obj && obj.state && obj.state.texts) {
          pack.restoreTexts(obj.state.texts);
        }

        pack.renderTexts();
        pack.renderTextList();
        pack.refreshTextSelects();
        M.captureBaseline();
      }

      return ok;
    };
  }

  // -----------------------------
  // Init
  // -----------------------------

  pack.init = function () {
    pack.injectTextSection();
    pack.resetActorPhysics();
    pack.renderTexts();
    pack.renderTextList();
    pack.refreshTextSelects();
  };

  pack.init();

})(window.PS = window.PS || {});