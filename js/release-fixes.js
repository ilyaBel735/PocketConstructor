/* Pocket Slop — release-fixes.js : тонкий compat-шим над editor.
   Если PS.releaseFixes нигде не используется — можно убрать из html и в архив. */
(function (PS) {
  var M = PS.model, ed = PS.editor;
  if (!M || !ed || M.__psReleaseFixesV3) return;
  M.__psReleaseFixesV3 = true;
  var rf = PS.releaseFixes = {};
  rf.blockId = function (v) { return typeof v === 'string' ? v : (v && v.id) || ''; };
  rf.getBlock = function (v) { var id = rf.blockId(v); return id ? M.blocks[id] : null; };
  rf.getStackIds = function (id) { return ed.getStackIds(id); };
  rf.getStackTail = function (id) { return ed.getStackTail(id); };
  rf.detachFromPrev = function (id) { ed.detachStack(id); };
  rf.containsId = function (a, id) { for (var i = 0; i < (a || []).length; i++) if (a[i] == id) return true; return false; };
  rf.allowDelete = function () {};
  rf.init = function () {};
})(window.PS = window.PS || {});