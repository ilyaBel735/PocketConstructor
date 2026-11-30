(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;
  var meta = PS.docMeta || { categories: {}, blocks: {}, expr: {}, exprBuiltins: [], chapters: [] };

  if (!U || !M || !ed) return;
  if (M.__psHelpPatched) return;

  M.__psHelpPatched = true;

  var help = PS.help = {};

  var modal = null;
  var lastOpen = 0;

  function now() {
    return Date.now ? Date.now() : +new Date();
  }

  function esc(s) {
    return U.escapeHtml(String(s == null ? '' : s));
  }

  function injectStyles() {
    if (document.getElementById('ps-help-style')) return;

    var css = [
      '.top-help-btn {',
      '  min-height: 30px;',
      '  padding: 6px 10px;',
      '  margin-left: 8px;',
      '  background: rgba(122, 162, 247, 0.16);',
      '  border: 1px solid rgba(122, 162, 247, 0.42);',
      '  color: #cfd8ff;',
      '  border-radius: 8px;',
      '  cursor: pointer;',
      '  font: 12px Tahoma, Verdana, sans-serif;',
      '}',
      '',
      '.top-help-btn:hover {',
      '  background: rgba(122, 162, 247, 0.28);',
      '  color: #ffffff;',
      '}',
      '',
      '.expr-help-btn {',
      '  float: right;',
      '  margin-left: 8px;',
      '  min-height: 26px;',
      '  padding: 4px 9px;',
      '  background: rgba(122, 162, 247, 0.16);',
      '  border: 1px solid rgba(122, 162, 247, 0.42);',
      '  color: #cfd8ff;',
      '  border-radius: 7px;',
      '  cursor: pointer;',
      '  font: 12px Tahoma, Verdana, sans-serif;',
      '}',
      '',
      '.expr-help-btn:hover {',
      '  background: rgba(122, 162, 247, 0.28);',
      '  color: #ffffff;',
      '}',
      '',
      '.ps-help-modal {',
      '  position: fixed;',
      '  inset: 0;',
      '  z-index: 1400;',
      '  display: none;',
      '  background: rgba(0, 0, 0, 0.62);',
      '  padding: 16px;',
      '  box-sizing: border-box;',
      '  overflow: hidden;',
      '}',
      '',
      '.ps-help-modal.open {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '}',
      '',
      '.ps-help-box {',
      '  width: 720px;',
      '  max-width: 100%;',
      '  max-height: calc(100vh - 32px);',
      '  display: flex;',
      '  flex-direction: column;',
      '  background: #12151d;',
      '  border: 1px solid #303644;',
      '  border-radius: 14px;',
      '  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.55);',
      '  color: #d5d8df;',
      '  font: 13px Tahoma, Verdana, sans-serif;',
      '  overflow: hidden;',
      '}',
      '',
      '.ps-help-head {',
      '  flex: 0 0 auto;',
      '  padding: 12px 14px;',
      '  border-bottom: 1px solid #262b36;',
      '  background: #171b25;',
      '  font-weight: bold;',
      '  color: #ffffff;',
      '  overflow: hidden;',
      '}',
      '',
      '.ps-help-close {',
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
      '.ps-help-close:hover {',
      '  color: #ffffff;',
      '}',
      '',
      '.ps-help-body {',
      '  flex: 1 1 auto;',
      '  min-height: 0;',
      '  overflow: auto;',
      '  padding: 14px;',
      '}',
      '',
      '.ps-help-foot {',
      '  flex: 0 0 auto;',
      '  padding: 12px 14px;',
      '  border-top: 1px solid #262b36;',
      '  background: #151821;',
      '  text-align: right;',
      '}',
      '',
      '.ps-help-foot a,',
      '.ps-help-foot button {',
      '  margin-left: 8px;',
      '  min-height: 32px;',
      '  padding: 7px 11px;',
      '  border-radius: 8px;',
      '  border: 1px solid #34405d;',
      '  background: rgba(29, 36, 51, 0.85);',
      '  color: #dce5ff;',
      '  cursor: pointer;',
      '  font: 12px Tahoma, Verdana, sans-serif;',
      '  text-decoration: none;',
      '  display: inline-block;',
      '}',
      '',
      '.ps-help-foot a:hover,',
      '.ps-help-foot button:hover {',
      '  background: rgba(39, 48, 68, 0.95);',
      '}',
      '',
      '.ps-help-h3 {',
      '  margin: 0 0 8px 0;',
      '  color: #ffffff;',
      '  font-size: 18px;',
      '}',
      '',
      '.ps-help-h4 {',
      '  margin: 14px 0 6px 0;',
      '  color: #b58b3d;',
      '  font-size: 12px;',
      '  text-transform: uppercase;',
      '}',
      '',
      '.ps-help-badge {',
      '  display: inline-block;',
      '  padding: 3px 8px;',
      '  border: 1px solid #34405d;',
      '  border-radius: 999px;',
      '  background: rgba(29, 36, 51, 0.7);',
      '  color: #b7c3dc;',
      '  font-size: 11px;',
      '  margin-bottom: 8px;',
      '}',
      '',
      '.ps-help-label {',
      '  padding: 10px;',
      '  border: 1px solid #2d3548;',
      '  border-left: 4px solid #7aa2f7;',
      '  border-radius: 9px;',
      '  background: rgba(9, 11, 16, 0.68);',
      '  overflow-x: auto;',
      '}',
      '',
      '.ps-help-pre {',
      '  overflow: auto;',
      '  padding: 10px;',
      '  margin: 6px 0 0 0;',
      '  border: 1px solid #242b3a;',
      '  border-radius: 9px;',
      '  background: rgba(9, 11, 16, 0.82);',
      '  color: #c8d2ea;',
      '  white-space: pre-wrap;',
      '}',
      '',
      '.ps-help-table {',
      '  width: 100%;',
      '  border-collapse: collapse;',
      '  font-size: 12px;',
      '}',
      '',
      '.ps-help-table th,',
      '.ps-help-table td {',
      '  padding: 6px 7px;',
      '  border: 1px solid #242b3a;',
      '  text-align: left;',
      '}',
      '',
      '.ps-help-table th {',
      '  background: rgba(29, 36, 51, 0.7);',
      '  color: #dce5ff;',
      '}',
      '',
      '@media (max-width: 700px) {',
      '  .ps-help-modal {',
      '    padding: 0;',
      '  }',
      '',
      '  .ps-help-box {',
      '    width: 100%;',
      '    height: 100%;',
      '    max-height: 100%;',
      '    border-radius: 0;',
      '  }',
      '}'
    ].join('\n');

    var style = document.createElement('style');
    style.id = 'ps-help-style';
    style.type = 'text/css';

    if (style.styleSheet) {
      style.styleSheet.cssText = css;
    } else {
      style.appendChild(document.createTextNode(css));
    }

    document.head.appendChild(style);
  }

  injectStyles();

  function categoryTitle(id) {
    for (var i = 0; i < M.CATEGORIES.length; i++) {
      if (M.CATEGORIES[i].id == id) return M.CATEGORIES[i].title;
    }
    return id || 'Без категории';
  }

  function partToText(p) {
    if (typeof p === 'string') return esc(p);

    if (p.type === 'text') {
      return '<code>[' + esc(p.key) + ' = ' + esc(p.value) + ']</code>';
    }

    if (p.type === 'color') {
      return '<code>[' + esc(p.key) + ' = ' + esc(p.value) + ']</code>';
    }

    if (p.type === 'select') {
      return '<code>[' + esc(p.key) + ' ∈ ' + esc((p.options || []).join(' | ')) + ']</code>';
    }

    if (p.type === 'varSelect') {
      return '<code>[переменная: ' + esc(p.key) + ']</code>';
    }

    if (p.type === 'varSelectOptional') {
      return '<code>[переменная или пусто: ' + esc(p.key) + ']</code>';
    }

    if (p.type === 'listSelect') {
      return '<code>[список: ' + esc(p.key) + ']</code>';
    }

    if (p.type === 'textSelect') {
      return '<code>[текст: ' + esc(p.key) + ']</code>';
    }

    if (p.type === 'functionSelect') {
      return '<code>[функция: ' + esc(p.key) + ']</code>';
    }

    return '<code>[' + esc(p.key || 'field') + ']</code>';
  }

  function blockLabel(def) {
    var s = '';
    for (var i = 0; i < def.parts.length; i++) {
      s += partToText(def.parts[i]);
    }
    return s;
  }

    function blockFieldsTable(def, defId) {
    var rows = [];

    for (var i = 0; i < def.parts.length; i++) {
      var p = def.parts[i];

      if (typeof p === 'string') continue;

      var info = PS.docSimple && PS.docSimple.getFieldInfo
        ? PS.docSimple.getFieldInfo(p, defId)
        : {
            what: p.type || 'text',
            why: 'Зачем: настройка блока.',
            example: p.value === undefined ? '' : p.value,
            options: (p.options || []).join(', ')
          };

      rows.push(
        '<tr>' +
          '<td><code>' + esc(p.key) + '</code><div class="docs-muted">' + esc(p.type || 'text') + '</div></td>' +
          '<td>' + esc(info.what) + '</td>' +
          '<td>' + esc(info.why) + '</td>' +
          '<td><code>' + esc(info.example || '') + '</code>' +
            (info.options ? '<div class="docs-muted">' + esc(info.options) + '</div>' : '') +
          '</td>' +
        '</tr>'
      );
    }

    if (!rows.length) {
      return '<div class="ps-help-muted">У этого блока нет полей. Просто поставь его в стек.</div>';
    }

    return '<table class="ps-help-table"><thead><tr>' +
      '<th>Поле</th>' +
      '<th>Простыми словами</th>' +
      '<th>Зачем</th>' +
      '<th>Пример</th>' +
      '</tr></thead><tbody>' + rows.join('') + '</tbody></table>';
  }

  function ensureModal() {
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'psHelpModal';
    modal.className = 'ps-help-modal';

    modal.innerHTML =
      '<div class="ps-help-box">' +
        '<div class="ps-help-head">' +
          '<button type="button" class="ps-help-close" id="psHelpClose">×</button>' +
          '<span id="psHelpTitle">Справка</span>' +
        '</div>' +
        '<div class="ps-help-body" id="psHelpBody"></div>' +
        '<div class="ps-help-foot">' +
          '<button type="button" id="psHelpClose2">Закрыть</button>' +
          '<a href="docs.html" target="_blank" rel="noopener" id="psHelpDocsLink">Полная книга</a>' +
        '</div>' +
      '</div>';

    document.body.appendChild(modal);

    U.addEvent(U.$('psHelpClose'), 'click', help.close);
    U.addEvent(U.$('psHelpClose2'), 'click', help.close);

    U.addEvent(modal, 'click', function (e) {
      if (U.getTarget(e) == modal) help.close();
    });

    U.addEvent(document, 'keydown', function (e) {
      e = e || window.event;
      if (e.keyCode == 27 && modal && U.hasClass(modal, 'open')) {
        help.close();
      }
    });

    return modal;
  }

  function openRaw(title, html, docsTopic) {
    ensureModal();

    U.$('psHelpTitle').innerHTML = esc(title);
    U.$('psHelpBody').innerHTML = html;

    var docsLink = U.$('psHelpDocsLink');
    if (docsLink) {
      docsLink.href = 'docs.html' + (docsTopic ? '?topic=' + encodeURIComponent(docsTopic) : '');
    }

    U.addClass(modal, 'open');
  }

  help.close = function () {
    if (modal) U.removeClass(modal, 'open');
  };

  help.openBlock = function (blockId) {
    if (M.running) return;

    var t = now();
    if (t - lastOpen < 180) return;
    lastOpen = t;

    var b = M.blocks[blockId];
    var defId = b ? b.defId : blockId;
    var def = M.BLOCK_DEFS[defId];

    if (!def) {
      openRaw('Блок не найден', '<p>Не удалось найти описание блока <code>' + esc(defId) + '</code>.</p>', 'blocks');
      return;
    }

        var info = PS.docSimple && PS.docSimple.getBlockInfo
      ? PS.docSimple.getBlockInfo(defId)
      : (meta.blocks[defId] || {});
    var html = '';

    html += '<div class="ps-help-h3">' + esc(defId) + '</div>';
    html += '<div class="ps-help-badge">Категория: ' + esc(categoryTitle(def.cat)) + '</div>';

    if (info.summary) {
      html += '<p>' + esc(info.summary) + '</p>';
    }

    html += '<div class="ps-help-h4">Как выглядит</div>';
    html += '<div class="ps-help-label">' + blockLabel(def) + '</div>';

    if (info.example) {
      html += '<div class="ps-help-h4">Пример</div>';
      html += '<div class="ps-help-pre">' + esc(info.example) + '</div>';
    }

    if (info.tips) {
      html += '<div class="ps-help-h4">Подсказка</div>';
      html += '<p>' + esc(info.tips) + '</p>';
    }

    html += '<div class="ps-help-h4">Поля</div>';
    html += blockFieldsTable(def, defId);

    html += '<div class="ps-help-h4">Общее описание категории</div>';
    html += '<p>' + esc(meta.categories[def.cat] || 'Категория без описания.') + '</p>';

    openRaw('Справка: ' + defId, html, 'block_' + defId);
  };

  help.openTopic = function (topicId) {
    var html = '';
    var title = 'Справка';

    if (topicId == 'index') {
      title = 'Pocket Slop Help';

      html += '<div class="ps-help-h3">Быстрая навигация</div>';
      html += '<p>Нажми <b>Полная книга</b> внизу, чтобы открыть подробную документацию.</p>';

      html += '<div class="ps-help-h4">Что попробовать</div>';
      html += '<ul>';
      html += '<li>Добавь блок <code>когда запущено</code>.</li>';
      html += '<li>Собери движение: <code>идти</code>, <code>повторять</code>, <code>ждать</code>.</li>';
      html += '<li>Нажми <code>fx</code> в поле, чтобы собрать выражение кнопками.</li>';
      html += '<li>Используй кнопку <code>?</code> на блоке для справки по нему.</li>';
      html += '</ul>';
      
      html += '<div class="ps-help-h4">Полезные кнопки</div>';
      html += '<ul>';
      html += '<li><b>Экспорт .slop</b> — сохранить проект в файл.</li>';
      html += '<li><b>Импорт .slop</b> — загрузить проект из файла.</li>';
      html += '<li><b>Очистить актёра</b> — удалить блоки только выбранного актёра.</li>';
      html += '<li><b>Очистить проект</b> — удалить вообще всё и начать с чистого листа.</li>';
      html += '</ul>';

      html += '<div class="ps-help-h4">Горячие клавиши</div>';
      html += '<ul>';
      html += '<li><code>Ctrl + C</code> — копировать стек выбранного блока.</li>';
      html += '<li><code>Ctrl + V</code> — вставить стек.</li>';
      html += '<li><code>Ctrl + D</code> — дублировать стек.</li>';
      html += '<li><code>Delete</code> / <code>Backspace</code> — открыть меню удаления.</li>';
      html += '<li><code>Esc</code> — закрыть справку или поиск.</li>';
      html += '</ul>';
    } else if (topicId == 'expressions') {
      title = 'Выражения';

      html += '<div class="ps-help-h3">Выражения в блоках</div>';
      html += '<p>Поля многих блоков понимают выражения. Например:</p>';
      html += '<div class="ps-help-pre">$health > 50\njoin("Счёт: ", $score)\nrandom(1, 10)\nkey("space")\nactorX() + 20</div>';

      html += '<div class="ps-help-h4">Кнопка fx</div>';
      html += '<p>Если не хочешь писать руками, нажимай <code>fx</code>. Там есть вкладки: переменные, списки, актёр, ввод, математика, логика, функции.</p>';

      html += '<div class="ps-help-h4">Частые функции</div>';
      html += '<ul>';
      html += '<li><code>random(1, 10)</code> — случайное число.</li>';
      html += '<li><code>join("Текст: ", $var)</code> — сборка строки.</li>';
      html += '<li><code>actorX()</code>, <code>actorY()</code> — позиция актёра.</li>';
      html += '<li><code>key("space")</code> — нажата ли клавиша.</li>';
      html += '<li><code>httpJson("message")</code> — значение из JSON-ответа.</li>';
      html += '</ul>';

      html += '<p>Полный список функций доступен в книге документации.</p>';
    } else if (topicId == 'blocks') {
      title = 'Блоки';

      html += '<div class="ps-help-h3">Категории блоков</div>';
      html += '<ul>';

      for (var i = 0; i < M.CATEGORIES.length; i++) {
        var cat = M.CATEGORIES[i];
        html += '<li><b>' + esc(cat.title) + '</b>: ' + esc(meta.categories[cat.id] || 'без описания') + '</li>';
      }

      html += '</ul>';
      html += '<p>Наведи на блок в палитре или нажми <code>?</code> на установленном блоке, чтобы увидеть справку.</p>';
    } else {
      title = 'Справка';
      html += '<p>Тема <code>' + esc(topicId) + '</code> пока не найдена. Открой полную книгу.</p>';
    }

    openRaw(title, html, topicId == 'index' ? 'start' : topicId);
  };

  function injectTopHelp() {
    var topbar = U.$('topbar');
    if (!topbar || U.$('helpTopBtn')) return;

    var btn = document.createElement('button');
    btn.id = 'helpTopBtn';
    btn.type = 'button';
    btn.className = 'top-help-btn';
    btn.innerHTML = 'Справка';

    topbar.appendChild(btn);

    U.addEvent(btn, 'click', function () {
      help.openTopic('index');
    });
  }

  function getFirstByClass(root, cls) {
    var all = root.getElementsByTagName('div');
    for (var i = 0; i < all.length; i++) {
      if (U.hasClass(all[i], cls)) return all[i];
    }
    return null;
  }

  function injectExprHelp() {
    var exprModal = U.$('exprModal');
    if (!exprModal) return;

    var head = getFirstByClass(exprModal, 'modal-head');
    if (!head || U.$('exprHelpBtn')) return;

    var btn = document.createElement('button');
    btn.id = 'exprHelpBtn';
    btn.type = 'button';
    btn.className = 'expr-help-btn';
    btn.innerHTML = 'Справка';

    head.appendChild(btn);

    U.addEvent(btn, 'click', function () {
      help.openTopic('expressions');
    });
  }

  if (PS.exprEditor && PS.exprEditor.open) {
    var origExprOpen = PS.exprEditor.open;

    PS.exprEditor.open = function (block, key, current) {
      origExprOpen(block, key, current);

      setTimeout(function () {
        injectExprHelp();
      }, 0);
    };
  }

  help.init = function () {
    injectTopHelp();
    injectExprHelp();
  };

  help.init();

})(window.PS = window.PS || {});