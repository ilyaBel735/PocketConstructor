(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;
  var cb = PS.customBlocks;
  var io = PS.io;

  if (!U || !M || !cb) return;
  if (M.__psCustomBlockUI) return;

  M.__psCustomBlockUI = true;

  var cbu = PS.customBlockUI = {};

  var STORE_KEY = 'pocket-slop:custom-blocks:v1';
  var store = [];
  var modal = null;
  var editingId = null;

  function now() {
    return Date.now ? Date.now() : +new Date();
  }

  function hasOwn(obj, key) {
    return obj && Object.prototype.hasOwnProperty.call(obj, key);
  }

  function trim(s) {
    return String(s == null ? '' : s).replace(/^\s+|\s+$/g, '');
  }

  function esc(s) {
    return U.escapeHtml(String(s == null ? '' : s));
  }

  function assign(target, src) {
    if (!src) return target;

    for (var k in src) {
      if (hasOwn(src, k)) {
        target[k] = src[k];
      }
    }

    return target;
  }

  function toast(msg) {
    if (PS.qol && PS.qol.toast) {
      PS.qol.toast(msg);
      return;
    }

    if (ed && ed.updateStatus) {
      ed.updateStatus(msg);
    }
  }

  function refreshPalette() {
    if (ed && ed.renderPalette) {
      ed.renderPalette();
      return;
    }

    if (ed && ed.refreshPalette) {
      ed.refreshPalette();
    }
  }

  function injectStyles() {
    if (document.getElementById('ps-cbu-style')) return;

    var css = [
      '.custom-block-btn {',
      '  min-height: 32px;',
      '  padding: 7px 10px;',
      '  margin-left: 8px;',
      '  background: rgba(122, 94, 168, 0.18);',
      '  border: 1px solid rgba(122, 94, 168, 0.52);',
      '  color: #e4d9ff;',
      '  border-radius: 8px;',
      '  cursor: pointer;',
      '  font: 12px Tahoma, Verdana, sans-serif;',
      '  white-space: nowrap;',
      '}',
      '',
      '.custom-block-btn:hover {',
      '  background: rgba(122, 94, 168, 0.32);',
      '  color: #ffffff;',
      '}',
      '',
      '.ps-cbu-modal {',
      '  position: fixed;',
      '  inset: 0;',
      '  z-index: 1500;',
      '  display: none;',
      '  align-items: center;',
      '  justify-content: center;',
      '  padding: 16px;',
      '  box-sizing: border-box;',
      '  background: rgba(0, 0, 0, 0.68);',
      '  overflow: hidden;',
      '}',
      '',
      '.ps-cbu-modal.open {',
      '  display: flex !important;',
      '}',
      '',
      '.ps-cbu-box {',
      '  width: 860px;',
      '  max-width: 100%;',
      '  max-height: calc(100vh - 32px);',
      '  display: flex;',
      '  flex-direction: column;',
      '  overflow: hidden;',
      '  background: #12151d;',
      '  border: 1px solid #394050;',
      '  border-radius: 14px;',
      '  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.58);',
      '  color: #d5d8df;',
      '  font: 13px Tahoma, Verdana, sans-serif;',
      '}',
      '',
      '.ps-cbu-head {',
      '  flex: 0 0 auto;',
      '  padding: 12px 14px;',
      '  border-bottom: 1px solid #262b36;',
      '  background: #171b25;',
      '  color: #ffffff;',
      '  font-weight: bold;',
      '  overflow: hidden;',
      '}',
      '',
      '.ps-cbu-close {',
      '  float: right;',
      '  background: transparent;',
      '  border: 0;',
      '  color: #8e96a5;',
      '  font-size: 18px;',
      '  line-height: 18px;',
      '  cursor: pointer;',
      '  padding: 0;',
      '}',
      '',
      '.ps-cbu-close:hover {',
      '  color: #ffffff;',
      '}',
      '',
      '.ps-cbu-body {',
      '  flex: 1 1 auto;',
      '  min-height: 0;',
      '  overflow: auto;',
      '  padding: 14px;',
      '}',
      '',
      '.ps-cbu-foot {',
      '  flex: 0 0 auto;',
      '  padding: 12px 14px;',
      '  border-top: 1px solid #262b36;',
      '  background: #151821;',
      '  text-align: right;',
      '}',
      '',
      '.ps-cbu-foot button {',
      '  margin-left: 8px;',
      '  min-height: 34px;',
      '  padding: 8px 12px;',
      '  border-radius: 8px;',
      '  border: 1px solid #34405d;',
      '  background: rgba(29, 36, 51, 0.85);',
      '  color: #dce5ff;',
      '  cursor: pointer;',
      '  font: 12px Tahoma, Verdana, sans-serif;',
      '}',
      '',
      '.ps-cbu-foot button:hover {',
      '  background: rgba(39, 48, 68, 0.95);',
      '}',
      '',
      '.ps-cbu-foot .ps-cbu-danger {',
      '  background: rgba(93, 47, 53, 0.82);',
      '  border-color: #7a3f48;',
      '  color: #ffffff;',
      '}',
      '',
      '.ps-cbu-foot .ps-cbu-primary {',
      '  background: rgba(49, 95, 157, 0.88);',
      '  border-color: #4776b7;',
      '  color: #ffffff;',
      '}',
      '',
      '.ps-cbu-row {',
      '  margin: 10px 0;',
      '}',
      '',
      '.ps-cbu-label {',
      '  display: block;',
      '  margin-bottom: 5px;',
      '  color: #b7c0d2;',
      '  font-size: 12px;',
      '}',
      '',
      '.ps-cbu-input,',
      '.ps-cbu-select,',
      '.ps-cbu-textarea {',
      '  width: 100%;',
      '  box-sizing: border-box;',
      '  min-height: 34px;',
      '  padding: 8px 10px;',
      '  background: #10131a;',
      '  border: 1px solid #343b4a;',
      '  color: #d5d8df;',
      '  border-radius: 8px;',
      '  font: 13px Tahoma, Verdana, sans-serif;',
      '}',
      '',
      '.ps-cbu-textarea {',
      '  min-height: 180px;',
      '  font-family: Consolas, "Courier New", monospace;',
      '  line-height: 1.45;',
      '  resize: vertical;',
      '}',
      '',
      '.ps-cbu-grid2 {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  gap: 10px;',
      '}',
      '',
      '.ps-cbu-grid2 > div {',
      '  flex: 1 1 240px;',
      '  min-width: 220px;',
      '}',
      '',
      '.ps-cbu-fields {',
      '  margin: 10px 0;',
      '}',
      '',
      '.ps-cbu-field-row {',
      '  display: flex;',
      '  flex-wrap: wrap;',
      '  gap: 6px;',
      '  align-items: center;',
      '  padding: 8px;',
      '  margin: 6px 0;',
      '  border: 1px solid #262b36;',
      '  border-radius: 10px;',
      '  background: rgba(10, 12, 17, 0.58);',
      '}',
      '',
      '.ps-cbu-field-row input,',
      '.ps-cbu-field-row select {',
      '  min-height: 32px;',
      '  padding: 6px 8px;',
      '  background: #10131a;',
      '  border: 1px solid #343b4a;',
      '  color: #d5d8df;',
      '  border-radius: 7px;',
      '  font: 12px Tahoma, Verdana, sans-serif;',
      '  box-sizing: border-box;',
      '}',
      '',
      '.ps-cbu-field-key {',
      '  flex: 1 1 100px;',
      '  min-width: 90px;',
      '}',
      '',
      '.ps-cbu-field-type {',
      '  flex: 0 1 150px;',
      '  min-width: 130px;',
      '}',
      '',
      '.ps-cbu-field-default {',
      '  flex: 1 1 120px;',
      '  min-width: 100px;',
      '}',
      '',
      '.ps-cbu-field-options {',
      '  flex: 1 1 140px;',
      '  min-width: 120px;',
      '}',
      '',
      '.ps-cbu-field-size {',
      '  flex: 0 1 70px;',
      '  min-width: 60px;',
      '  max-width: 80px;',
      '}',
      '',
      '.ps-cbu-field-del {',
      '  flex: 0 0 auto;',
      '  min-width: 32px;',
      '  min-height: 32px;',
      '  background: rgba(93, 47, 53, 0.78);',
      '  border: 1px solid #7a3f48;',
      '  color: #ffffff;',
      '  border-radius: 7px;',
      '  cursor: pointer;',
      '}',
      '',
      '.ps-cbu-help {',
      '  padding: 10px;',
      '  margin: 10px 0;',
      '  border: 1px solid #252b3a;',
      '  border-left: 4px solid #7a5ea8;',
      '  border-radius: 9px;',
      '  background: rgba(18, 21, 29, 0.62);',
      '  color: #9fabbd;',
      '  font-size: 12px;',
      '  line-height: 1.45;',
      '}',
      '',
      '.ps-cbu-help code {',
      '  color: #cfd8ff;',
      '}',
      '',
      '@media (max-width: 700px) {',
      '  .ps-cbu-modal {',
      '    padding: 0;',
      '  }',
      '',
      '  .ps-cbu-box {',
      '    width: 100%;',
      '    height: 100%;',
      '    max-height: 100%;',
      '    border-radius: 0;',
      '  }',
      '',
      '  .ps-cbu-field-row {',
      '    flex-direction: column;',
      '    align-items: stretch;',
      '  }',
      '',
      '  .ps-cbu-field-row input,',
      '  .ps-cbu-field-row select {',
      '    width: 100%;',
      '  }',
      '}'
    ].join('\n');

    var style = document.createElement('style');
    style.id = 'ps-cbu-style';
    style.type = 'text/css';

    if (style.styleSheet) {
      style.styleSheet.cssText = css;
    } else {
      style.appendChild(document.createTextNode(css));
    }

    document.head.appendChild(style);
  }

  injectStyles();
  
    function isMobileShell() {
    return document.body && U.hasClass(document.body, 'mobile');
  }

  function injectCustomBtnStyles() {
    if (document.getElementById('ps-cbu-btn-style')) return;

    var css = [
      '.custom-block-btn {',
      '  flex: 0 0 auto;',
      '  white-space: nowrap;',
      '}',
      '',
      'body.mobile .custom-block-btn {',
      '  min-width: 64px;',
      '  font-size: 11px;',
      '  padding: 6px 8px;',
      '}',
      '',
      'body.mobile #bottomNav .custom-block-btn {',
      '  flex: 0 0 auto;',
      '  min-width: 58px;',
      '  margin: 0;',
      '  border: 0;',
      '  border-right: 1px solid #222836;',
      '  border-radius: 0;',
      '  background: rgba(122, 94, 168, 0.18);',
      '  color: #e4d9ff;',
      '  font-size: 11px;',
      '  min-height: 56px;',
      '}',
      '',
      'body.mobile #bottomNav .custom-block-btn:hover {',
      '  background: rgba(122, 94, 168, 0.32);',
      '  color: #ffffff;',
      '}',
      '',
      '.ps-cbu-floating {',
      '  position: fixed;',
      '  right: 10px;',
      '  bottom: 126px;',
      '  z-index: 1490;',
      '  min-height: 42px;',
      '  padding: 10px 12px;',
      '  border-radius: 12px;',
      '  background: rgba(122, 94, 168, 0.92);',
      '  border: 1px solid #8b6fc0;',
      '  color: #ffffff;',
      '  font: bold 12px Tahoma, Verdana, sans-serif;',
      '  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);',
      '  cursor: pointer;',
      '}'
    ].join('\n');

    var style = document.createElement('style');
    style.id = 'ps-cbu-btn-style';
    style.type = 'text/css';

    if (style.styleSheet) {
      style.styleSheet.cssText = css;
    } else {
      style.appendChild(document.createTextNode(css));
    }

    document.head.appendChild(style);
  }

  injectCustomBtnStyles();

  function isValidId(id) {
    return /^[A-Za-z_][A-Za-z0-9_]*$/.test(String(id || ''));
  }

  function getFieldTypes() {
    return [
      'text',
      'select',
      'color',
      'varSelect',
      'varSelectOptional',
      'listSelect',
      'functionSelect',
      'textSelect'
    ];
  }

  function categoryOptionsHtml() {
    var html = '';

    for (var i = 0; i < M.CATEGORIES.length; i++) {
      var c = M.CATEGORIES[i];
      html += '<option value="' + esc(c.id) + '">' + esc(c.title || c.id) + '</option>';
    }

    return html;
  }

  function ensureModal() {
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'psCustomBlockModal';
    modal.className = 'ps-cbu-modal';

    modal.innerHTML =
      '<div class="ps-cbu-box">' +
        '<div class="ps-cbu-head">' +
          '<button type="button" class="ps-cbu-close" id="psCbuClose">×</button>' +
          '<span id="psCbuTitle">Создать свой блок</span>' +
        '</div>' +

        '<div class="ps-cbu-body">' +
          '<div class="ps-cbu-grid2">' +
            '<div>' +
              '<label class="ps-cbu-label">ID блока <small>(латиница, цифры, _)</small></label>' +
              '<input id="psCbuId" class="ps-cbu-input" type="text" placeholder="myCustomBlock">' +
            '</div>' +

            '<div>' +
              '<label class="ps-cbu-label">Категория</label>' +
              '<input id="psCbuCategory" class="ps-cbu-input" list="psCbuCatList" placeholder="custom">' +
              '<datalist id="psCbuCatList">' + categoryOptionsHtml() + '</datalist>' +
            '</div>' +

            '<div>' +
              '<label class="ps-cbu-label">Название категории</label>' +
              '<input id="psCbuCategoryTitle" class="ps-cbu-input" type="text" placeholder="Свои блоки">' +
            '</div>' +

            '<div>' +
              '<label class="ps-cbu-label">Форма блока</label>' +
              '<select id="psCbuShape" class="ps-cbu-select">' +
                '<option value="statement">обычный блок</option>' +
                '<option value="hat">шляпа / событие</option>' +
              '</select>' +
            '</div>' +
          '</div>' +

          '<div class="ps-cbu-row">' +
            '<label class="ps-cbu-label">Шаблон блока. Поля пишутся как {key}</label>' +
            '<input id="psCbuTemplate" class="ps-cbu-input" type="text" placeholder="сказать {msg}"> ' +
          '</div>' +

          '<div class="ps-cbu-row">' +
            '<label class="ps-cbu-label">Поля блока</label>' +
            '<div id="psCbuFields" class="ps-cbu-fields"></div>' +
            '<button type="button" id="psCbuAddField" class="ps-cbu-input" style="width:auto;display:inline-block;">Добавить поле</button>' +
          '</div>' +

          '<div class="ps-cbu-help">' +
            '<b>Доступные объекты в JS-коде:</b><br>' +
            '<code>ctx.actor</code> — актёр, выполнивший блок.<br>' +
            '<code>ctx.block</code> — сам блок.<br>' +
            '<code>ctx.value(key)</code> — значение поля как есть.<br>' +
            '<code>ctx.number(key)</code> — число из поля.<br>' +
            '<code>ctx.text(key)</code> — текст из поля.<br>' +
            '<code>ctx.bool(key)</code> — правда/ложь из поля.<br>' +
            '<code>ctx.setVar(name, value)</code> — записать переменную.<br>' +
            '<code>ctx.getVar(name)</code> — прочитать переменную.<br>' +
            '<code>ctx.renderStage()</code> — перерисовать сцену.<br>' +
            '<code>ctx.toast(text)</code> — показать короткое сообщение.<br>' +
            '<code>ctx.status(text)</code> — текст в статус-бар.<br>' +
            '<code>ctx.done()</code> — обязательно завершить блок.' +
          '</div>' +

          '<div class="ps-cbu-row">' +
            '<label class="ps-cbu-label">JavaScript-логика блока</label>' +
            '<textarea id="psCbuCode" class="ps-cbu-textarea" spellcheck="false"></textarea>' +
          '</div>' +
        '</div>' +

        '<div class="ps-cbu-foot">' +
          '<button type="button" id="psCbuDelete" class="ps-cbu-danger">Удалить</button>' +
          '<button type="button" id="psCbuTest">Проверить код</button>' +
          '<button type="button" id="psCbuCancel">Отмена</button>' +
          '<button type="button" id="psCbuSave" class="ps-cbu-primary">Сохранить блок</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(modal);

    U.addEvent(U.$('psCbuClose'), 'click', closeModal);
    U.addEvent(U.$('psCbuCancel'), 'click', closeModal);
    U.addEvent(U.$('psCbuAddField'), 'click', function () {
      addFieldRow({});
    });
    U.addEvent(U.$('psCbuSave'), 'click', saveCurrent);
    U.addEvent(U.$('psCbuDelete'), 'click', deleteCurrent);
    U.addEvent(U.$('psCbuTest'), 'click', testCurrentCode);

    U.addEvent(modal, 'click', function (e) {
      if (U.getTarget(e) == modal) closeModal();
    });

    U.addEvent(document, 'keydown', function (e) {
      e = e || window.event;

      if (e.keyCode == 27 && modal && U.hasClass(modal, 'open')) {
        closeModal();
      }
    });

    return modal;
  }

  function openModal() {
    ensureModal();
    U.addClass(modal, 'open');
  }

  function closeModal() {
    if (modal) U.removeClass(modal, 'open');
    editingId = null;
  }

  function fieldsHost() {
    return U.$('psCbuFields');
  }

  function clearFields() {
    var host = fieldsHost();
    if (host) U.clearChildren(host);
  }

  function addFieldRow(field) {
    field = field || {};

    var host = fieldsHost();
    if (!host) return;

    var row = document.createElement('div');
    row.className = 'ps-cbu-field-row';

    var types = getFieldTypes();
    var typeOptions = '';

    for (var i = 0; i < types.length; i++) {
      typeOptions += '<option value="' + esc(types[i]) + '"' +
        ((field.type || 'text') == types[i] ? ' selected' : '') +
        '>' + esc(types[i]) + '</option>';
    }

    row.innerHTML =
      '<input class="ps-cbu-field-key" type="text" placeholder="key" value="' + esc(field.key || '') + '">' +
      '<select class="ps-cbu-field-type">' + typeOptions + '</select>' +
      '<input class="ps-cbu-field-default" type="text" placeholder="по умолчанию" value="' + esc(field.value === undefined ? '' : field.value) + '">' +
      '<input class="ps-cbu-field-options" type="text" placeholder="options: a,b,c" value="' + esc((field.options || []).join(',')) + '">' +
      '<input class="ps-cbu-field-size" type="text" placeholder="size" value="' + esc(field.size || '') + '">' +
      '<button type="button" class="ps-cbu-field-del">×</button>';

    var del = row.getElementsByTagName('button')[0];

    U.addEvent(del, 'click', function () {
      if (row.parentNode) row.parentNode.removeChild(row);
    });

    host.appendChild(row);
  }

  function collectFields() {
    var host = fieldsHost();
    if (!host) return [];

    var rows = host.getElementsByTagName('div');
    var out = [];

    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];

      if (!U.hasClass(row, 'ps-cbu-field-row')) continue;

      var keyInput = row.getElementsByTagName('input')[0];
      var typeSelect = row.getElementsByTagName('select')[0];
      var defaultInput = row.getElementsByTagName('input')[1];
      var optionsInput = row.getElementsByTagName('input')[2];
      var sizeInput = row.getElementsByTagName('input')[3];

      var key = trim(keyInput && keyInput.value);

      if (!key) continue;

      if (!isValidId(key)) {
        throw new Error('Неверное имя поля: ' + key);
      }

      var optionsRaw = trim(optionsInput && optionsInput.value);
      var options = [];

      if (optionsRaw) {
        var parts = optionsRaw.split(',');

        for (var j = 0; j < parts.length; j++) {
          var op = trim(parts[j]);
          if (op) options.push(op);
        }
      }

      var size = parseInt(sizeInput && sizeInput.value, 10);

      out.push({
        key: key,
        type: typeSelect ? typeSelect.value : 'text',
        value: defaultInput ? defaultInput.value : '',
        options: options,
        size: isFinite(size) && size > 0 ? size : ''
      });
    }

    return out;
  }

  function fieldMapFromFields(fields) {
    var map = {};

    for (var i = 0; i < fields.length; i++) {
      map[fields[i].key] = fields[i];
    }

    return map;
  }

  function makePartFromField(f) {
    var part = {
      key: f.key,
      type: f.type || 'text',
      value: f.value === undefined ? '' : f.value
    };

    if (f.options && f.options.length) {
      part.options = f.options;
    }

    if (f.size) {
      part.size = f.size;
    }

    return part;
  }

  function parseTemplate(template, fields) {
    template = String(template == null ? '' : template);
    fields = fields || [];

    var map = fieldMapFromFields(fields);
    var parts = [];
    var re = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;
    var last = 0;
    var m;

    while ((m = re.exec(template))) {
      if (m.index > last) {
        parts.push(template.substring(last, m.index));
      }

      var key = m[1];
      var f = map[key];

      if (!f) {
        throw new Error('В шаблоне есть {' + key + '}, но поле с таким key не добавлено.');
      }

      parts.push(makePartFromField(f));
      last = re.lastIndex;
    }

    if (last < template.length) {
      parts.push(template.substring(last));
    }

    if (!parts.length) {
      parts.push(template || 'мой блок');
    }

    return parts;
  }

  function compileCode(code) {
    code = String(code == null ? '' : code);

    if (!/ctx\s*\.\s*done\s*\(/.test(code)) {
      code += '\nctx.done();';
    }

    try {
      var fn = new Function('ctx', '"use strict";\n' + code);

      return function (ctx) {
        var called = false;
        var originalDone = ctx.done;

        ctx.done = function () {
          if (called) return;
          called = true;
          originalDone();
        };

        try {
          fn(ctx);
        } catch (e) {
          if (window.console && console.error) {
            console.error('[Pocket Slop] custom block runtime error:', e);
          }

          ctx.done();
        }
      };
    } catch (e) {
      if (window.console && console.error) {
        console.error('[Pocket Slop] custom block compile error:', e);
      }

      return null;
    }
  }

  function storedFromForm() {
    var id = trim(U.$('psCbuId').value);
    var category = trim(U.$('psCbuCategory').value) || 'custom';
    var categoryTitle = trim(U.$('psCbuCategoryTitle').value) || 'Свои блоки';
    var shape = U.$('psCbuShape').value || 'statement';
    var template = trim(U.$('psCbuTemplate').value) || id || 'мой блок';
    var code = U.$('psCbuCode').value || 'ctx.done();';
    var fields = collectFields();

    if (!isValidId(id)) {
      throw new Error('ID блока должен быть на латинице: буквы, цифры и _ , начинаться с буквы или _.');
    }

    parseTemplate(template, fields);

    if (!compileCode(code)) {
      throw new Error('JavaScript-код блока не компилируется. Проверь синтаксис.');
    }

    return {
      id: id,
      category: category,
      categoryTitle: categoryTitle,
      shape: shape,
      template: template,
      fields: fields,
      code: code,
      updatedAt: now()
    };
  }

  function fillForm(stored) {
    ensureModal();
      
    stored = stored || {
      id: '',
      category: 'custom',
      categoryTitle: 'Свои блоки',
      shape: 'statement',
      template: 'мой блок',
      fields: [],
      code: '// ctx.text(key), ctx.number(key), ctx.bool(key)\n// ctx.setVar(name, value)\n// ctx.renderStage();\nctx.toast("Мой блок работает");\nctx.done();'
    };

    U.$('psCbuId').value = stored.id || '';
    U.$('psCbuCategory').value = stored.category || 'custom';
    U.$('psCbuCategoryTitle').value = stored.categoryTitle || 'Свои блоки';
    U.$('psCbuShape').value = stored.shape || 'statement';
    U.$('psCbuTemplate').value = stored.template || 'мой блок';
    U.$('psCbuCode').value = stored.code || 'ctx.done();';

    clearFields();

    var fields = stored.fields || [];

    for (var i = 0; i < fields.length; i++) {
      addFieldRow(fields[i]);
    }

    if (!fields.length) {
      addFieldRow({});
    }

    U.$('psCbuTitle').innerHTML = stored.id
      ? 'Редактировать блок: ' + esc(stored.id)
      : 'Создать свой блок';

    U.$('psCbuDelete').style.display = stored.id ? '' : 'none';
  }

  function findStored(id) {
    for (var i = 0; i < store.length; i++) {
      if (store[i].id == id) return store[i];
    }

    return null;
  }

  function removeStored(id) {
    for (var i = 0; i < store.length; i++) {
      if (store[i].id == id) {
        store.splice(i, 1);
        return true;
      }
    }

    return false;
  }

  function registerStored(stored, overwrite) {
    if (!stored || !stored.id) return false;

    var parts;

    try {
      parts = parseTemplate(stored.template, stored.fields || []);
    } catch (e) {
      if (window.console && console.warn) {
        console.warn('[Pocket Slop] custom block template error:', stored.id, e);
      }

      parts = [stored.template || stored.id];
    }

    var onRun = compileCode(stored.code || 'ctx.done();');

    if (!onRun) return false;

    var def = {
      id: stored.id,
      category: stored.category || 'custom',
      categoryTitle: stored.categoryTitle || 'Свои блоки',
      shape: stored.shape || 'statement',
      parts: parts,
      onRun: onRun,
      overwrite: !!overwrite
    };

    cb.define(def);
    return true;
  }

  function unregisterCustom(id) {
    if (!cb.defs[id]) return false;

    delete M.BLOCK_DEFS[id];
    delete cb.defs[id];
    delete cb.handlers[id];

    refreshPalette();
    return true;
  }

  function registerAll(overwrite) {
    for (var i = 0; i < store.length; i++) {
      registerStored(store[i], overwrite !== false);
    }

    refreshPalette();
  }

  function loadStore() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      store = raw ? JSON.parse(raw) : [];
    } catch (e) {
      store = [];
    }

    if (!store || typeof store.length !== 'number') {
      store = [];
    }
  }

  function saveStore() {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch (e) {
      toast('Не удалось сохранить свои блоки локально');
    }
  }

  function upsertStored(stored) {
    removeStored(stored.id);
    store.push(stored);
    saveStore();
    registerStored(stored, true);
    refreshPalette();
  }

  function openEditor(id) {
    ensureModal();

    editingId = id || null;
    fillForm(id ? findStored(id) : null);

    if (modal) {
      U.addClass(modal, 'open');
    }
  }

  function testCurrentCode() {
    try {
      var code = U.$('psCbuCode').value || '';
      var fn = compileCode(code);

      if (!fn) {
        alert('Код не компилируется. Смотри ошибку в консоли: F12 -> Console.');
        return;
      }

      toast('Код компилируется нормально');
    } catch (e) {
      alert('Ошибка: ' + (e && e.message ? e.message : e));
    }
  }

  function saveCurrent() {
    try {
      var stored = storedFromForm();

      if (editingId && editingId != stored.id) {
        unregisterCustom(editingId);
        removeStored(editingId);
      }

      if (M.BLOCK_DEFS[stored.id] && !cb.defs[stored.id]) {
        alert('ID уже занят встроенным блоком. Выбери другой ID.');
        return;
      }

      upsertStored(stored);
      closeModal();
      toast('Свой блок сохранён: ' + stored.id);
    } catch (e) {
      alert('Ошибка сохранения: ' + (e && e.message ? e.message : e));
    }
  }

  function deleteCurrent() {
    if (!editingId) return;

    if (!confirm('Удалить свой блок "' + editingId + '"?')) return;

    unregisterCustom(editingId);
    removeStored(editingId);
    saveStore();
    refreshPalette();
    closeModal();
    toast('Блок удалён');
  }

    function ensureTopButton() {
    if (U.$('createCustomBlockBtn')) return;

    var mobile = isMobileShell();
    var bottomNav = U.$('bottomNav');
    var topbar = U.$('topbar');

    var btn = document.createElement('button');
    btn.id = 'createCustomBlockBtn';
    btn.type = 'button';
    btn.className = 'custom-block-btn';
    btn.title = 'Создать свой блок';

    if (mobile && bottomNav) {
      btn.innerHTML = 'Блок';
      bottomNav.appendChild(btn);
    } else if (topbar) {
      btn.innerHTML = mobile ? 'Блок' : 'Свой блок';

      var status = U.$('status');

      if (status && status.parentNode === topbar) {
        topbar.insertBefore(btn, status);
      } else {
        topbar.appendChild(btn);
      }
    } else {
      btn.className += ' ps-cbu-floating';
      btn.innerHTML = '+ Блок';
      document.body.appendChild(btn);
    }

    U.addEvent(btn, 'click', function (e) {
      e = e || window.event;

      if (e.preventDefault) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();

      openEditor(null);
    });
  }

  function sanitizeImported(arr) {
    if (!arr || typeof arr.length !== 'number') return [];

    var out = [];

    for (var i = 0; i < arr.length; i++) {
      var item = arr[i];

      if (!item || typeof item !== 'object') continue;
      if (!isValidId(item.id)) continue;

      out.push({
        id: String(item.id),
        category: String(item.category || 'custom'),
        categoryTitle: String(item.categoryTitle || 'Свои блоки'),
        shape: String(item.shape || 'statement'),
        template: String(item.template || item.id),
        fields: item.fields && typeof item.fields.length === 'number' ? item.fields : [],
        code: String(item.code || 'ctx.done();'),
        updatedAt: item.updatedAt || now()
      });
    }

    return out;
  }

  function patchIO() {
    if (!io) return;

    if (typeof io.serializeProject === 'function') {
      var origSerialize = io.serializeProject;

      io.serializeProject = function () {
        var proj = origSerialize.apply(this, arguments);

        if (proj && proj.state) {
          proj.state.customBlocks = store.slice();
        }

        return proj;
      };
    }

    if (typeof io.importProjectData === 'function') {
      var origImport = io.importProjectData;

      io.importProjectData = function (obj, silent) {
        var hasIncoming = !!(obj && obj.state && hasOwn(obj.state, 'customBlocks'));
        var incoming = hasIncoming ? sanitizeImported(obj.state.customBlocks) : [];

        if (incoming.length && !silent) {
          var ok = confirm(
            'Проект содержит пользовательские JS-блоки в количестве: ' + incoming.length + '.\n\n' +
            'JS-блоки выполняют код прямо в браузере.\n' +
            'Разрешить их загрузку и выполнение только если ты доверяешь этому проекту.\n\n' +
            'Нажать ОК — загрузить блоки.\nОтмена — импортировать проект без своих блоков.'
          );

          if (!ok) {
            incoming = [];
            hasIncoming = false;
          }
        }

        var result = origImport.apply(this, arguments);

        if (result && hasIncoming) {
          for (var i = 0; i < store.length; i++) {
            unregisterCustom(store[i].id);
          }

          store = incoming.slice();
          saveStore();
          registerAll(true);
          refreshPalette();
        }

        return result;
      };
    }
  }

  cbu.open = openEditor;
  cbu.save = saveCurrent;
  cbu.registerAll = registerAll;
  cbu.getStore = function () {
    return store.slice();
  };

    cbu.init = function () {
    loadStore();
    registerAll(true);
    ensureTopButton();
    patchIO();

    setTimeout(function () {
      ensureTopButton();
      refreshPalette();
    }, 60);

    setTimeout(function () {
      ensureTopButton();
      refreshPalette();
    }, 300);

    setTimeout(function () {
      ensureTopButton();
      refreshPalette();
    }, 900);
  };

  cbu.init();

  cbu.init();

})(window.PS = window.PS || {});