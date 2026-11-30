(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;

  if (!U || !M) return;

  // Отдельный флаг, чтобы не конфликтовать со старым патчем, если где-то остался.
  if (M.__psFullscreenPatchedV2) return;
  M.__psFullscreenPatchedV2 = true;

  var fs = PS.fullscreen = {};

  var stage = null;
  var box = null;
  var inner = null;
  var overlay = null;
  var btn = null;

  var fsActive = false;

  var boxOrigParent = null;
  var boxOrigNext = null;

  function now() {
    return Date.now ? Date.now() : +new Date();
  }

  function isMobile() {
    return document.body && U.hasClass(document.body, 'mobile');
  }

  function updateStatus(text) {
    if (ed && ed.updateStatus) {
      ed.updateStatus(text);
    }
  }

  function injectStyles() {
    if (document.getElementById('ps-fullscreen-style-v2')) return;

    var css = [
      /* ============================================================
         Логическая сцена всегда 1280x640.
         Визуально она масштабируется через #stageScaleInner.
         ============================================================ */
      '#stage {',
      '  position: relative !important;',
      '  width: 1280px !important;',
      '  height: 640px !important;',
      '  margin: 0 !important;',
      '  overflow: hidden !important;',
      '  background: #0b0d12 !important;',
      '  border: 0 !important;',
      '  transform-origin: 0 0 !important;',
      '  box-sizing: border-box !important;',
      '}',

      '',
      '#stageScaleBox {',
      '  position: relative;',
      '  overflow: hidden;',
      '  margin: 10px auto;',
      '  background: #05060a;',
      '  border: 1px solid #262b36;',
      '  border-radius: 10px;',
      '  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.28);',
      '}',

      '',
      '#stageScaleInner {',
      '  position: relative;',
      '  width: 1280px;',
      '  height: 640px;',
      '  transform-origin: 0 0;',
      '}',

      '',
      '#stageScaleBox #stage {',
      '  border: 0 !important;',
      '}',

      /* ============================================================
         Полный экран: контейнер центрируется через flex,
         а не через transform на самой сцене.
         ============================================================ */
      '#psFullscreenOverlay {',
      '  position: fixed;',
      '  inset: 0;',
      '  z-index: 2990;',
      '  display: none;',
      '  align-items: center;',
      '  justify-content: center;',
      '  background: rgba(0, 0, 0, 0.94);',
      '  overflow: hidden;',
      '}',

      '',
      '#psFullscreenOverlay.open {',
      '  display: flex !important;',
      '}',

      '',
      '#psFullscreenOverlay #stageScaleBox {',
      '  margin: 0 !important;',
      '  border-color: #303644;',
      '  background: #000000;',
      '  box-shadow: 0 30px 90px rgba(0, 0, 0, 0.72);',
      '}',

      '',
      'body.ps-stage-fullscreen {',
      '  overflow: hidden !important;',
      '}',

      '',
      '.fullscreen-btn,',
      '.bottom-fullscreen-btn {',
      '  min-height: 32px;',
      '  padding: 7px 10px;',
      '  margin-left: 8px;',
      '  background: rgba(122, 162, 247, 0.16);',
      '  border: 1px solid rgba(122, 162, 247, 0.42);',
      '  color: #cfd8ff;',
      '  border-radius: 8px;',
      '  cursor: pointer;',
      '  font: 12px Tahoma, Verdana, sans-serif;',
      '  white-space: nowrap;',
      '}',

      '',
      '.fullscreen-btn:hover,',
      '.bottom-fullscreen-btn:hover {',
      '  background: rgba(122, 162, 247, 0.28);',
      '  color: #ffffff;',
      '}',

      '',
      'body.ps-stage-fullscreen #fullscreenStageBtn {',
      '  position: fixed !important;',
      '  top: 12px;',
      '  right: 12px;',
      '  left: auto !important;',
      '  bottom: auto !important;',
      '  z-index: 3010 !important;',
      '  margin: 0 !important;',
      '  background: rgba(20, 24, 33, 0.92) !important;',
      '  border-color: #405074 !important;',
      '  color: #ffffff !important;',
      '}',

      '',
      '@media (max-width: 700px) {',
      '  .fullscreen-btn,',
      '  .bottom-fullscreen-btn {',
      '    font-size: 11px;',
      '    padding: 6px 8px;',
      '  }',
      '}'
    ].join('\n');

    var style = document.createElement('style');
    style.id = 'ps-fullscreen-style-v2';
    style.type = 'text/css';

    if (style.styleSheet) {
      style.styleSheet.cssText = css;
    } else {
      style.appendChild(document.createTextNode(css));
    }

    document.head.appendChild(style);
  }

  function ensureStage() {
    stage = U.$('stage');
    return !!stage;
  }

  function ensureOverlay() {
    if (overlay) return overlay;

    overlay = document.createElement('div');
    overlay.id = 'psFullscreenOverlay';

    document.body.appendChild(overlay);

    U.addEvent(overlay, 'click', function (e) {
      var target = U.getTarget(e);

      // Закрываем только если кликнули по тёмному фону вокруг сцены.
      if (target == overlay) {
        closeFs();
      }
    });

    U.addEvent(overlay, 'touchstart', function (e) {
      var target = e.target || e.srcElement;

      if (target == overlay) {
        U.preventDefault(e || window.event);
        closeFs();
      }
    });

    return overlay;
  }

  function ensureBox() {
    if (!ensureStage()) return false;

    if (!box) {
      box = document.createElement('div');
      box.id = 'stageScaleBox';

      inner = document.createElement('div');
      inner.id = 'stageScaleInner';
    }

    if (!inner) {
      inner = document.createElement('div');
      inner.id = 'stageScaleInner';
    }

    // Если сцена вдруг не внутри inner — перекладываем.
    if (stage.parentNode !== inner) {
      var stageParent = stage.parentNode;

      if (stageParent) {
        // Вставляем box туда, где сейчас лежит сцена, если box ещё нигде.
        if (!box.parentNode) {
          stageParent.insertBefore(box, stage);
        }

        inner.appendChild(stage);
      }
    }

    if (inner.parentNode !== box) {
      box.appendChild(inner);
    }

    // Если box почему-то без родителя — возвращаем в сцену/секцию.
    if (!box.parentNode) {
      var fallback =
        U.$('sectionStage') ||
        U.$('workspaceWrap') ||
        document.body;

      fallback.appendChild(box);
    }

    return true;
  }

  function getAvailableWidth() {
    var parent = null;

    if (box && box.parentNode) {
      parent = box.parentNode;
    } else {
      parent = U.$('sectionStage') || document.body;
    }

    var w = parent.clientWidth || window.innerWidth || 900;

    try {
      if (window.getComputedStyle) {
        var cs = window.getComputedStyle(parent);
        w -= (parseFloat(cs.paddingLeft) || 0);
        w -= (parseFloat(cs.paddingRight) || 0);
      }
    } catch (e) {}

    // Небольшие отступы, чтобы не липло к краям.
    w -= isMobile() ? 14 : 28;

    if (parent === document.body) {
      w -= 40;
    }

    return Math.max(240, w);
  }

  function getAvailableHeight() {
    var vh = window.innerHeight || 700;

    var topReserved = 58;
    var bottomReserved = isMobile() ? 78 : 28;

    // На мобильном секция сцены обычно ограничена снизу.
    // На ПК даём разумную высоту, чтобы не распирать всё окно.
    var ratio = isMobile() ? 0.58 : 0.82;

    var h = vh * ratio - topReserved - bottomReserved;

    return Math.max(170, h);
  }

  function applyScale(scale) {
    if (!ensureBox()) return;

    scale = Number(scale);

    if (!isFinite(scale) || scale <= 0) {
      scale = 1;
    }

    if (scale > 3) scale = 3;
    if (scale < 0.12) scale = 0.12;

    var w = Math.round(M.STAGE_W * scale);
    var h = Math.round(M.STAGE_H * scale);

    box.style.width = w + 'px';
    box.style.height = h + 'px';

    inner.style.transformOrigin = '0 0';
    inner.style.transform = 'scale(' + scale + ')';
  }

  function fitNormal() {
    if (fsActive) return;
    if (!ensureBox()) return;

    var aw = getAvailableWidth();
    var ah = getAvailableHeight();

    var scale = Math.min(
      1,
      aw / M.STAGE_W,
      ah / M.STAGE_H
    );

    // Минимальный масштаб, чтобы сцена не превращалась в ниточку.
    if (scale < 0.22) scale = 0.22;

    applyScale(scale);
  }

  function openFs() {
    if (fsActive) return;
    if (!ensureBox()) return;

    ensureOverlay();

    fsActive = true;

    boxOrigParent = box.parentNode;
    boxOrigNext = box.nextSibling;

    overlay.appendChild(box);

    U.addClass(overlay, 'open');
    U.addClass(document.body, 'ps-stage-fullscreen');

    var pad = 32;

    var scale = Math.min(
      (window.innerWidth - pad) / M.STAGE_W,
      (window.innerHeight - pad) / M.STAGE_H,
      3
    );

    if (scale < 0.15) scale = 0.15;

    applyScale(scale);

    if (btn) {
      btn.innerHTML = 'Выход из полного экрана';
    }

    updateStatus('сцена на весь экран');
  }

  function closeFs() {
    if (!fsActive) return;

    fsActive = false;

    U.removeClass(overlay, 'open');

    if (box && boxOrigParent && box.parentNode === overlay) {
      if (boxOrigNext && boxOrigParent.contains(boxOrigNext)) {
        boxOrigParent.insertBefore(box, boxOrigNext);
      } else {
        boxOrigParent.appendChild(box);
      }
    }

    boxOrigParent = null;
    boxOrigNext = null;

    U.removeClass(document.body, 'ps-stage-fullscreen');

    if (btn) {
      btn.innerHTML = 'Во весь экран';
    }

    fitNormal();

    updateStatus('обычный режим сцены');
  }

  function toggleFs() {
    if (fsActive) {
      closeFs();
    } else {
      openFs();
    }
  }

  function ensureButton() {
    if (btn && document.getElementById('fullscreenStageBtn')) return;

    var mobile = isMobile();
    var host;
    var className;

    if (mobile && U.$('bottomNav')) {
      host = U.$('bottomNav');
      className = 'bottom-fullscreen-btn';
    } else if (U.$('topbar')) {
      host = U.$('topbar');
      className = 'fullscreen-btn';
    } else {
      host = document.body;
      className = 'fullscreen-btn';
    }

    btn = document.createElement('button');
    btn.id = 'fullscreenStageBtn';
    btn.type = 'button';
    btn.className = className;
    btn.innerHTML = 'Во весь экран';

    host.appendChild(btn);

    U.addEvent(btn, 'click', function (e) {
      e = e || window.event;

      U.preventDefault(e);

      if (e.stopPropagation) {
        e.stopPropagation();
      }

      toggleFs();
    });
  }

  function bindGlobalEvents() {
    U.addEvent(document, 'keydown', function (e) {
      e = e || window.event;

      if (e.keyCode == 27 && fsActive) {
        closeFs();
      }
    });

    U.addEvent(window, 'resize', function () {
      if (fsActive) {
        var pad = 32;

        var scale = Math.min(
          (window.innerWidth - pad) / M.STAGE_W,
          (window.innerHeight - pad) / M.STAGE_H,
          3
        );

        if (scale < 0.15) scale = 0.15;

        applyScale(scale);
      } else {
        fitNormal();
      }
    });

    U.addEvent(window, 'orientationchange', function () {
      setTimeout(function () {
        if (fsActive) {
          var pad = 32;

          var scale = Math.min(
            (window.innerWidth - pad) / M.STAGE_W,
            (window.innerHeight - pad) / M.STAGE_H,
            3
          );

          if (scale < 0.15) scale = 0.15;

          applyScale(scale);
        } else {
          fitNormal();
        }
      }, 120);
    });
  }

  function patchEditorVisibility() {
    if (!ed || !ed.setStageVisible) return;

    var origSetStageVisible = ed.setStageVisible;

    ed.setStageVisible = function (visible) {
      if (origSetStageVisible) {
        origSetStageVisible(visible);
      }

      setTimeout(function () {
        if (!fsActive) {
          fitNormal();
        }
      }, 0);
    };
  }

  function patchRuntimeHooks() {
    if (!PS.runtime) return;

    if (PS.runtime.startRun) {
      var origStartRun = PS.runtime.startRun;

      PS.runtime.startRun = function () {
        origStartRun();

        setTimeout(function () {
          ensureBox();
          if (!fsActive) fitNormal();
        }, 0);
      };
    }

    if (PS.runtime.stopRun) {
      var origStopRun = PS.runtime.stopRun;

      PS.runtime.stopRun = function (restore) {
        origStopRun(restore);

        setTimeout(function () {
          if (fsActive) closeFs();
          ensureBox();
          fitNormal();
        }, 0);
      };
    }
  }

  function patchIoImport() {
    if (!PS.io || !PS.io.importProjectData) return;

    var origImport = PS.io.importProjectData;

    PS.io.importProjectData = function (obj, silent) {
      var ok = origImport(obj, silent);

      setTimeout(function () {
        ensureBox();
        if (fsActive) closeFs();
        fitNormal();
      }, 0);

      return ok;
    };
  }

  fs.open = openFs;
  fs.close = closeFs;
  fs.toggle = toggleFs;
  fs.fit = fitNormal;
  fs.isActive = function () {
    return fsActive;
  };

  fs.init = function () {
    injectStyles();
    ensureBox();
    ensureButton();
    bindGlobalEvents();
    patchEditorVisibility();
    patchRuntimeHooks();
    patchIoImport();

    fitNormal();

    // Иногда панель/шрифт/layoyt дозревают чуть позже.
    setTimeout(fitNormal, 80);
    setTimeout(fitNormal, 250);
  };

  fs.init();

})(window.PS = window.PS || {});