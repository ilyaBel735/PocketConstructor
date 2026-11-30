(function (PS) {
  var U = PS.util;
  var M = PS.model;
  var ed = PS.editor;
  var rt = PS.runtime;
  var io = PS.io;

  if (!U || !M || !ed || !rt || !io) {
    try {
      var st = document.getElementById('status');
      if (st) st.innerHTML = 'Ошибка: не загрузились JS-модули. Проверь порядок подключения скриптов и консоль.';
    } catch (e) {}
    return;
  }

  window.onerror = function (msg, url, line) {
    try {
      var file = '';

      if (url) {
        file = String(url);
        file = file.substring(file.lastIndexOf('/') + 1);
      }

      ed.updateStatus('JS ошибка: ' + msg + (file ? ' [' + file + ':' + line + ']' : ''));
    } catch (e) {}
  };

  function bootEmptyProject() {
    if (!M.actors.length) {
      ed.createActor('Актёр 1', 80, 60, 0);
    }

    if (!M.selectedActorId && M.actors.length) {
      M.selectedActorId = M.actors[0].id;
    }

    ed.renderActorList();
    ed.renderVars();
    ed.renderLists();
    ed.updateActorUI();
    ed.updateWorkspaceVisibility();
    ed.layoutActorStacks(M.selectedActorId);
    ed.renderStage();
    ed.renderMonitors();

    M.captureBaseline();
  }

  function init() {
    ed.renderPalette();
    ed.bindActorControls();
    ed.setupResources();
    ed.initCollapsible();

    U.addEvent(U.$('runBtn'), 'click', rt.startRun);
    U.addEvent(U.$('stopBtn'), 'click', function () {
      rt.stopRun(true);
    });
    U.addEvent(U.$('clearBtn'), 'click', ed.clearSelectedActorBlocks);
    U.addEvent(document, 'keydown', ed.onKeyDown);

    io.setupTopbar();

    ed.setStageVisible(false);
    ed.updateStatus('загрузка демо из demo.slop...');

    io.loadProjectUrl('projects/demo.slop', function (ok) {
      if (ok) {
        ed.updateStatus('демо загружено из projects/demo.slop');
      } else {
        bootEmptyProject();
        ed.updateStatus('не удалось загрузить demo.slop. Открой через http/https или проверь путь projects/demo.slop');
      }

      ed.setStageVisible(false);
      ed.renderStage();
      ed.renderMonitors();
      ed.updateActorUI();
    });
  }

  init();
})(window.PS = window.PS || {});