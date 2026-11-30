(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var meta = PS.docMeta || { categories: {}, blocks: {}, expr: {}, exprBuiltins: [], chapters: [] };

  if (!U || !M) return;

  var docs = PS.docs = {};

  function esc(s) {
    return U.escapeHtml(String(s == null ? '' : s));
  }

  function el(tag, className, html) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (html !== undefined && html !== null) e.innerHTML = html;
    return e;
  }

  function getQueryTopic() {
    var q = location.search || '';
    var m = q.match(/[?&]topic=([^&]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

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
      return '<code>[текстовый объект: ' + esc(p.key) + ']</code>';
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

    function blockFields(def, defId) {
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
      return '<p class="docs-muted">У этого блока нет полей. Просто поставь его в стек.</p>';
    }

    return '<table class="docs-table"><thead><tr>' +
      '<th>Поле</th>' +
      '<th>Простыми словами</th>' +
      '<th>Зачем</th>' +
      '<th>Пример</th>' +
      '</tr></thead><tbody>' + rows.join('') + '</tbody></table>';
  }

  function renderChapter(ch) {
    var section = el('section', 'docs-section docs-chapter');
    section.id = 'chapter_' + ch.id;

    section.appendChild(el('h2', 'docs-h2', esc(ch.title)));
    section.appendChild(el('div', 'docs-html', ch.html || ''));

    return section;
  }

    function renderBlock(defId) {
    var def = M.BLOCK_DEFS[defId];
    if (!def) return null;

    var info = PS.docSimple && PS.docSimple.getBlockInfo
      ? PS.docSimple.getBlockInfo(defId)
      : (meta.blocks[defId] || {});

    var section = el('section', 'docs-section docs-block');
    section.id = 'block_' + defId;

    section.appendChild(el('h3', 'docs-h3', esc(defId)));

    var cat = el('div', 'docs-badge');
    cat.innerHTML = 'Категория: <b>' + esc(categoryTitle(def.cat)) + '</b>';
    section.appendChild(cat);

    if (info.summary) {
      section.appendChild(el('p', 'docs-summary', esc(info.summary)));
    } else {
      section.appendChild(el('p', 'docs-muted', 'Короткое описание пока не задано. Ниже — поля блока простыми словами.'));
    }

    section.appendChild(el('div', 'docs-block-label', blockLabel(def)));

    if (info.example) {
      section.appendChild(el('h4', 'docs-h4', 'Пример'));
      section.appendChild(el('pre', 'docs-pre', esc(info.example)));
    }

    if (info.tips) {
      section.appendChild(el('h4', 'docs-h4', 'Подсказка'));
      section.appendChild(el('p', '', esc(info.tips)));
    }

    section.appendChild(el('h4', 'docs-h4', 'Поля простым языком'));
    section.appendChild(el('div', '', blockFields(def, defId)));

    return section;
  }

  function renderBlocksReference() {
    var wrap = el('section', 'docs-section docs-reference');
    wrap.id = 'blocks-reference';
    wrap.appendChild(el('h2', 'docs-h2', 'Справочник блоков'));

    for (var ci = 0; ci < M.CATEGORIES.length; ci++) {
      var cat = M.CATEGORIES[ci];
      var catWrap = el('div', 'docs-category');
      catWrap.id = 'category_' + cat.id;

      catWrap.appendChild(el('h3', 'docs-h3', esc(cat.title)));

      if (meta.categories[cat.id]) {
        catWrap.appendChild(el('p', 'docs-muted', esc(meta.categories[cat.id])));
      }

      var count = 0;

      for (var id in M.BLOCK_DEFS) {
        if (!Object.prototype.hasOwnProperty.call(M.BLOCK_DEFS, id)) continue;
        if (M.BLOCK_DEFS[id].cat != cat.id) continue;

        var block = renderBlock(id);
        if (block) {
          catWrap.appendChild(block);
          count++;
        }
      }

      if (!count) {
        catWrap.appendChild(el('p', 'docs-muted', 'В этой категории пока нет блоков.'));
      }

      wrap.appendChild(catWrap);
    }

    return wrap;
  }

  function renderExpressionsReference() {
    var wrap = el('section', 'docs-section docs-reference');
    wrap.id = 'expressions-reference';
    wrap.appendChild(el('h2', 'docs-h2', 'Справочник выражений'));

    wrap.appendChild(el('p', 'docs-muted', 'Это функции, которые можно использовать внутри полей блоков и в редакторе fx.'));

    var names = {};
    var i;

    for (i = 0; i < (meta.exprBuiltins || []).length; i++) {
      names[String(meta.exprBuiltins[i]).toLowerCase()] = true;
    }

    if (M.exprFunctions) {
      for (var k in M.exprFunctions) {
        if (Object.prototype.hasOwnProperty.call(M.exprFunctions, k)) {
          names[String(k).toLowerCase()] = true;
        }
      }
    }

    var arr = [];
    for (var n in names) {
      if (Object.prototype.hasOwnProperty.call(names, n)) arr.push(n);
    }

    arr.sort();

    for (i = 0; i < arr.length; i++) {
      var name = arr[i];
      var desc = meta.expr[name] || meta.expr[name.toLowerCase()] || 'Функция доступна через редактор выражений или ручной ввод.';

      var item = el('div', 'docs-expr');
      item.id = 'expr_' + name;
      item.innerHTML =
        '<code class="docs-expr-name">' + esc(name) + '()</code>' +
        '<div class="docs-expr-desc">' + esc(desc) + '</div>';

      wrap.appendChild(item);
    }

    return wrap;
  }

  function renderSidebar(chapters) {
    var side = U.$('docsSidebar');
    if (!side) return;

    U.clearChildren(side);

    var group = el('div', 'docs-side-group');
    group.appendChild(el('div', 'docs-side-title', 'Главы'));

    for (var i = 0; i < chapters.length; i++) {
      var a = el('a', 'docs-side-link', esc(chapters[i].title));
      a.href = '#chapter_' + chapters[i].id;
      group.appendChild(a);
    }

    side.appendChild(group);

    var group2 = el('div', 'docs-side-group');
    group2.appendChild(el('div', 'docs-side-title', 'Справочники'));

    var b1 = el('a', 'docs-side-link', 'Все блоки');
    b1.href = '#blocks-reference';
    group2.appendChild(b1);

    var b2 = el('a', 'docs-side-link', 'Все выражения');
    b2.href = '#expressions-reference';
    group2.appendChild(b2);

    side.appendChild(group2);

    var group3 = el('div', 'docs-side-group');
    group3.appendChild(el('div', 'docs-side-title', 'Категории'));

    for (var ci = 0; ci < M.CATEGORIES.length; ci++) {
      var cat = M.CATEGORIES[ci];
      var ca = el('a', 'docs-side-link', esc(cat.title));
      ca.href = '#category_' + cat.id;
      group3.appendChild(ca);
    }

    side.appendChild(group3);
  }

  function renderContent() {
    var host = U.$('docsContent');
    if (!host) return;

    U.clearChildren(host);

    host.appendChild(el('div', 'docs-hero',
      '<h1>Pocket Slop Docs</h1>' +
      '<p>Документация, примеры и справочник карманного движка.</p>' +
      '<div class="docs-hero-actions">' +
        '<a class="docs-btn" href="editor.html">Открыть редактор</a>' +
        '<a class="docs-btn" href="mobile.html">Мобильная версия</a>' +
        '<a class="docs-btn" href="index.html">Главная</a>' +
      '</div>'
    ));

    var chapters = meta.chapters || [];

    for (var i = 0; i < chapters.length; i++) {
      host.appendChild(renderChapter(chapters[i]));
    }

    host.appendChild(renderBlocksReference());
    host.appendChild(renderExpressionsReference());

    renderSidebar(chapters);
    applySearch();
    scrollToTopic(getQueryTopic());
  }

  function applySearch() {
    var input = U.$('docsSearch');
    var content = U.$('docsContent');
    if (!input || !content) return;

    var q = U.trim(input.value || '').toLowerCase();
    var sections = content.getElementsByTagName('section');

    for (var i = 0; i < sections.length; i++) {
      var s = sections[i];
      var text = (s.textContent || s.innerText || '').toLowerCase();

      if (!q || text.indexOf(q) >= 0) {
        s.style.display = '';
      } else {
        s.style.display = 'none';
      }
    }
  }

  function scrollToTopic(topic) {
    if (!topic) return;

    var id = topic;

    if (id.indexOf('block_') !== 0 && id.indexOf('expr_') !== 0 && id.indexOf('chapter_') !== 0 && id.indexOf('category_') !== 0) {
      id = 'chapter_' + id;
    }

    var target = document.getElementById(id);

    if (target && target.scrollIntoView) {
      setTimeout(function () {
        target.scrollIntoView(true);
      }, 50);
    }
  }

  docs.render = renderContent;

  function init() {
    renderContent();

    var input = U.$('docsSearch');
    if (input) {
      U.addEvent(input, 'keyup', applySearch);
      U.addEvent(input, 'change', applySearch);
    }
  }

  if (document.readyState === 'loading') {
    U.addEvent(document, 'DOMContentLoaded', init);
  } else {
    init();
  }

})(window.PS = window.PS || {});