(function (PS) {
  PS.util = {
    $: function (id) {
      return document.getElementById(id);
    },

    addEvent: function (el, type, fn) {
      if (!el) return;
      if (el.addEventListener) {
        el.addEventListener(type, fn, false);
      } else {
        el.attachEvent('on' + type, fn);
      }
    },

    removeEvent: function (el, type, fn) {
      if (!el) return;
      if (el.removeEventListener) {
        el.removeEventListener(type, fn, false);
      } else {
        el.detachEvent('on' + type, fn);
      }
    },

    preventDefault: function (e) {
      e = e || window.event;
      if (e.preventDefault) {
        e.preventDefault();
      } else {
        e.returnValue = false;
      }
    },

    getTarget: function (e) {
      e = e || window.event;
      return e.target || e.srcElement;
    },

    getTagName: function (e) {
      var t = PS.util.getTarget(e);
      return t && t.tagName ? String(t.tagName).toUpperCase() : '';
    },

    hasClass: function (el, c) {
      return el && (' ' + el.className + ' ').indexOf(' ' + c + ' ') > -1;
    },

    addClass: function (el, c) {
      if (el && !PS.util.hasClass(el, c)) {
        el.className = (el.className + ' ' + c).replace(/^\s+/, '');
      }
    },

    removeClass: function (el, c) {
      if (el) {
        el.className = (' ' + el.className + ' ')
          .replace(' ' + c + ' ', ' ')
          .replace(/^\s+|\s+$/g, '');
      }
    },

    toggleClass: function (el, c) {
      if (!el) return;
      if (PS.util.hasClass(el, c)) PS.util.removeClass(el, c);
      else PS.util.addClass(el, c);
    },

    escapeHtml: function (s) {
      return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    },

    trim: function (s) {
      return String(s).replace(/^\s+|\s+$/g, '');
    },

    num: function (v) {
      var n = parseFloat(v);
      return isNaN(n) ? 0 : n;
    },

    normDir: function (d) {
      d = d % 360;
      if (d < 0) d += 360;
      return d;
    },

    clamp: function (v, a, b) {
      return v < a ? a : (v > b ? b : v);
    },

    clearChildren: function (el) {
      while (el && el.firstChild) {
        el.removeChild(el.firstChild);
      }
    },

    isArray: function (v) {
      return Object.prototype.toString.call(v) === '[object Array]';
    },

    inArray: function (arr, val) {
      for (var i = 0; i < arr.length; i++) {
        if (arr[i] == val) return i;
      }
      return -1;
    },

    cloneValue: function (v) {
      if (PS.util.isArray(v)) {
        var out = [];
        for (var i = 0; i < v.length; i++) out.push(PS.util.cloneValue(v[i]));
        return out;
      }
      return v;
    },

    displayValue: function (v) {
      if (v === undefined || v === null) return '';
      if (PS.util.isArray(v)) {
        var parts = [];
        for (var i = 0; i < v.length; i++) parts.push(PS.util.displayValue(v[i]));
        return parts.join(', ');
      }
      return String(v);
    },

        setTransform: function (el, rot, scale) {
      if (!el) return;
      var value = 'rotate(' + (Math.round(rot * 10) / 10) + 'deg) scale(' + (Math.round(scale * 100) / 100) + ')';
      el.style.webkitTransform = value;
      el.style.MozTransform = value;
      el.style.msTransform = value;
      el.style.OTransform = value;
      el.style.transform = value;
    },

    getStageScale: function () {
      var M = window.PS && window.PS.model;
      var stage = document.getElementById('stage');

      if (!M || !stage || !M.STAGE_W || !M.STAGE_H) {
        return 1;
      }

      var rect = stage.getBoundingClientRect();

      if (!rect.width || !rect.height) {
        return 1;
      }

      return rect.width / M.STAGE_W;
    },

    stagePointFromEvent: function (e) {
      var M = window.PS && window.PS.model;
      var stage = document.getElementById('stage');

      if (!M || !stage) {
        return { x: 0, y: 0 };
      }

      var rect = stage.getBoundingClientRect();
      var src = e || window.event;

      if (src && src.touches && src.touches.length) {
        src = src.touches[0];
      } else if (src && src.changedTouches && src.changedTouches.length) {
        src = src.changedTouches[0];
      }

      if (!src) {
        return { x: 0, y: 0 };
      }

      var scaleX = rect.width / M.STAGE_W;
      var scaleY = rect.height / M.STAGE_H;

      if (!scaleX || !isFinite(scaleX)) scaleX = 1;
      if (!scaleY || !isFinite(scaleY)) scaleY = 1;

      return {
        x: Math.round((src.clientX - rect.left) / scaleX),
        y: Math.round((src.clientY - rect.top) / scaleY)
      };
    }
  };
})(window.PS = window.PS || {});