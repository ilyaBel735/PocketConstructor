(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;
  var io = PS.io;

  if (!U || !M || !ed) return;
  if (M.__psActorFocusV2) return;
  M.__psActorFocusV2 = true;

  var af = PS.actorFocus = {};
  var lastActorId = M.selectedActorId;
  var anim = null, focusTimer = null, pollTimer = null;

  function now() { return Date.now ? Date.now() : +new Date(); }
  function mobile() { return document.body && U.hasClass(document.body, 'mobile'); }
  function scale() { return (ed.getScale && ed.getScale()) || 1; }
  function clampN(n, a, b) { return n < a ? a : (n > b ? b : n); }

  function closeDrawers() {
    if (!mobile()) return;
    var p = U.$('palette'), i = U.$('inspector');
    if (p) U.removeClass(p, 'open');
    if (i) U.removeClass(i, 'open');
    var nav = U.$('bottomNav');
    if (nav) {
      var bs = nav.getElementsByTagName('button');
      for (var k = 0; k < bs.length; k++) {
        if (bs[k].getAttribute('data-target')) U.removeClass(bs[k], 'active');
      }
    }
  }

  function host() { return U.$('workspaceWrap'); }

  function bounds(actorId) {
    if (ed.actorBounds) return ed.actorBounds(actorId);
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, n = 0;
    for (var id in M.blocks) {
      if (!Object.prototype.hasOwnProperty.call(M.blocks, id)) continue;
      var b = M.blocks[id];
      if (!b || b.actorId != actorId) continue;
      var w = (b.el && b.el.offsetWidth) || 240;
      var h = (ed.getBlockHeight && ed.getBlockHeight(b)) || 40;
      if (b.x < minX) minX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.x + w > maxX) maxX = b.x + w;
      if (b.y + h > maxY) maxY = b.y + h;
      n++;
    }
    if (!n) return null;
    return { minX: minX, minY: minY, w: maxX - minX, h: maxY - minY, count: n };
  }

  function stopAnim() {
    if (!anim) return;
    if (anim.raf && window.cancelAnimationFrame) window.cancelAnimationFrame(anim.raf);
    if (anim.timer) clearTimeout(anim.timer);
    anim = null;
  }

  function animate(h, left, top) {
    stopAnim();
    var l0 = h.scrollLeft || 0, t0 = h.scrollTop || 0;
    var dl = Math.round(left) - l0, dt = Math.round(top) - t0;
    if (Math.abs(dl) < 2 && Math.abs(dt) < 2) {
      h.scrollLeft = Math.round(left); h.scrollTop = Math.round(top);
      return;
    }
    var dur = 260, start = now();
    function ease(t) { return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; }
    function step() {
      var t = (now() - start) / dur;
      if (t > 1) t = 1;
      var e = ease(t);
      h.scrollLeft = Math.round(l0 + dl * e);
      h.scrollTop = Math.round(t0 + dt * e);
      if (t < 1) {
        if (window.requestAnimationFrame) anim.raf = window.requestAnimationFrame(step);
        else anim.timer = setTimeout(step, 16);
      } else anim = null;
    }
    anim = {};
    if (window.requestAnimationFrame) anim.raf = window.requestAnimationFrame(step);
    else anim.timer = setTimeout(step, 16);
  }

  af.focusActorBlocks = function (actorId, opts) {
    opts = opts || {};
    actorId = actorId || M.selectedActorId;
    if (!actorId) return false;
    var h = host();
    if (!h) return false;

    if (ed.isDragging && ed.isDragging()) return false;

    var s = scale();
    var b = bounds(actorId);
    var pad = opts.padding || (mobile() ? 20 : 44);
    var vw = h.clientWidth || 800;
    var vh = h.clientHeight || 600;

    var left = 0, top = 0;

    if (b) {
      var sw = b.w * s, sh = b.h * s;
      if (sw + pad * 2 <= vw) left = b.minX * s - (vw - sw) / 2;
      else left = b.minX * s - pad;
      if (sh + pad * 2 <= vh) top = b.minY * s - (vh - sh) / 2;
      else top = b.minY * s - pad;
    }

    var maxL = Math.max(0, (h.scrollWidth || 0) - vw);
    var maxT = Math.max(0, (h.scrollHeight || 0) - vh);
    left = clampN(left, 0, maxL);
    top = clampN(top, 0, maxT);

    if (opts.instant) {
      stopAnim();
      h.scrollLeft = Math.round(left);
      h.scrollTop = Math.round(top);
    } else animate(h, left, top);

    return true;
  };

  function schedule(actorId, delay, opts) {
    if (focusTimer) clearTimeout(focusTimer);
    focusTimer = setTimeout(function () {
      focusTimer = null;
      af.focusActorBlocks(actorId, opts);
    }, delay == null ? 40 : delay);
  }

  function afterChange(actorId, closePanels) {
    if (!actorId) return;
    if (closePanels) closeDrawers();
    if (ed.layoutActorStacks) {
      try { ed.layoutActorStacks(actorId); } catch (e) {}
    }
    schedule(actorId, 30);
    schedule(actorId, 180);
  }

  function bindList() {
    var list = U.$('actorList');
    if (!list || list.psFocusBound) return;
    list.psFocusBound = true;
    U.addEvent(list, 'click', function (e) {
      var t = U.getTarget(e), guard = 0, id = null;
      while (t && t != list && guard < 25) {
        if (t.getAttribute && t.getAttribute('data-actor-id')) { id = t.getAttribute('data-actor-id'); break; }
        t = t.parentNode; guard++;
      }
      setTimeout(function () { afterChange(id || M.selectedActorId, true); }, 20);
    });
  }

  function patch() {
    if (typeof ed.selectActor === 'function' && !ed.selectActor.psFocus) {
      var origSelect = ed.selectActor;
      ed.selectActor = function (id) {
        var r = origSelect.apply(this, arguments);
        afterChange(id || M.selectedActorId, false);
        return r;
      };
      ed.selectActor.psFocus = true;
    }
    if (io && typeof io.importProjectData === 'function' && !io.importProjectData.psFocus) {
      var origImport = io.importProjectData;
      io.importProjectData = function () {
        var ok = origImport.apply(this, arguments);
        setTimeout(function () { afterChange(M.selectedActorId, false); }, 90);
        return ok;
      };
      io.importProjectData.psFocus = true;
    }
  }

  function poll() {
    if (pollTimer) return;
    lastActorId = M.selectedActorId;
    pollTimer = setInterval(function () {
      if (M.selectedActorId !== lastActorId) {
        lastActorId = M.selectedActorId;
        afterChange(lastActorId, false);
      }
    }, 180);
  }

  af.init = function () {
    bindList();
    patch();
    poll();
    setTimeout(function () { afterChange(M.selectedActorId, false); }, 140);
  };

  af.init();
  setTimeout(af.init, 500);

})(window.PS = window.PS || {});