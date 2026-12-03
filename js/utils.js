/* ============================================================
   Pocket Slop — utils.js  (compact rewrite)
   Базовые хелперы: DOM, события, классы, значения, геометрия сцены.
   ES5, без модулей. Windows 7 (IE8-11, старый Chrome/Firefox).
   Публичный API PS.util сохранён полностью (23 метода).
   ============================================================ */
(function (PS) {
  var U = PS.util = {};

  /* ---------- DOM / events ---------- */
  U.$ = function (id) { return document.getElementById(id); };

  U.addEvent = function (el, type, fn) {
    if (!el) return;
    if (el.addEventListener) el.addEventListener(type, fn, false);
    else if (el.attachEvent) el.attachEvent('on' + type, fn);
  };
  U.removeEvent = function (el, type, fn) {
    if (!el) return;
    if (el.removeEventListener) el.removeEventListener(type, fn, false);
    else if (el.detachEvent) el.detachEvent('on' + type, fn);
  };
  U.preventDefault = function (e) {
    e = e || window.event;
    if (!e) return;
    if (e.preventDefault) e.preventDefault(); else e.returnValue = false;
  };
  U.getTarget = function (e) {
    e = e || window.event;
    return e ? (e.target || e.srcElement) : null;
  };
  U.getTagName = function (e) {
    var t = U.getTarget(e);
    return t && t.tagName ? String(t.tagName).toUpperCase() : '';
  };
  U.clearChildren = function (el) { while (el && el.firstChild) el.removeChild(el.firstChild); };

  /* ---------- classes ---------- */
  function classesOf(el) {
    var s = el && el.className ? String(el.className).replace(/^\s+|\s+$/g, '') : '';
    return s ? s.split(/\s+/) : [];
  }
  U.hasClass = function (el, c) {
    return !!(el && (' ' + el.className + ' ').indexOf(' ' + c + ' ') > -1);
  };
  U.addClass = function (el, c) {
    if (!el || U.hasClass(el, c)) return;
    var list = classesOf(el);
    list.push(c);
    el.className = list.join(' ');
  };
  U.removeClass = function (el, c) {
    if (!el) return;
    var list = classesOf(el), out = [];
    for (var i = 0; i < list.length; i++) if (list[i] !== c) out.push(list[i]);
    if (out.length !== list.length) el.className = out.join(' ');
  };
  U.toggleClass = function (el, c) {
    if (!el) return;
    if (U.hasClass(el, c)) U.removeClass(el, c); else U.addClass(el, c);
  };

  /* ---------- values ---------- */
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  U.escapeHtml = function (s) {
    return String(s).replace(/[&<>"']/g, function (ch) { return ESC[ch]; });
  };
  U.trim = function (s) { return String(s).replace(/^\s+|\s+$/g, ''); };
  U.num = function (v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; };
  U.normDir = function (d) { d = d % 360; return d < 0 ? d + 360 : d; };
  U.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  U.isArray = function (v) { return Object.prototype.toString.call(v) === '[object Array]'; };
  U.inArray = function (arr, val) {
    for (var i = 0; i < arr.length; i++) if (arr[i] == val) return i;
    return -1;
  };
  U.cloneValue = function (v) {
    if (!U.isArray(v)) return v;
    var out = [];
    for (var i = 0; i < v.length; i++) out.push(U.cloneValue(v[i]));
    return out;
  };
  U.displayValue = function (v) {
    if (v === undefined || v === null) return '';
    if (!U.isArray(v)) return String(v);
    var parts = [];
    for (var i = 0; i < v.length; i++) parts.push(U.displayValue(v[i]));
    return parts.join(', ');
  };

  /* ---------- stage geometry ---------- */
  function rectWH(r) {
    return { w: r.width || (r.right - r.left), h: r.height || (r.bottom - r.top) };
  }
  U.setTransform = function (el, rot, scale) {
    if (!el) return;
    var v = 'rotate(' + (Math.round(rot * 10) / 10) + 'deg) scale(' + (Math.round(scale * 100) / 100) + ')';
    el.style.webkitTransform = el.style.MozTransform = el.style.msTransform = el.style.OTransform = el.style.transform = v;
  };
  U.getStageScale = function () {
    var M = PS.model, stage = U.$('stage');
    if (!M || !stage || !M.STAGE_W || !M.STAGE_H) return 1;
    var wh = rectWH(stage.getBoundingClientRect());
    return wh.w ? wh.w / M.STAGE_W : 1;
  };
  U.stagePointFromEvent = function (e) {
    var M = PS.model, stage = U.$('stage');
    if (!M || !stage) return { x: 0, y: 0 };
    var src = e || window.event;
    if (src && src.touches && src.touches.length) src = src.touches[0];
    else if (src && src.changedTouches && src.changedTouches.length) src = src.changedTouches[0];
    if (!src) return { x: 0, y: 0 };
    var r = stage.getBoundingClientRect(), wh = rectWH(r);
    var sx = wh.w / M.STAGE_W, sy = wh.h / M.STAGE_H;
    if (!sx || !isFinite(sx)) sx = 1;
    if (!sy || !isFinite(sy)) sy = 1;
    return { x: Math.round((src.clientX - r.left) / sx), y: Math.round((src.clientY - r.top) / sy) };
  };
})(window.PS = window.PS || {});