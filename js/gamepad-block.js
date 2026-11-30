(function (PS) {
  var cb = PS.customBlocks;

  if (!cb) return;

  cb.define({
    id: 'mobileGamepadEnable',
    category: 'mobile',
    categoryTitle: 'Мобильное',
    title: 'включить мобильный геймпад',
    parts: [
      'включить мобильный геймпад',
      ' раскладка ',
      {
        key: 'layout',
        type: 'select',
        value: 'dpad',
        options: ['dpad', 'none']
      },
      ' кнопки ',
      {
        key: 'buttons',
        type: 'text',
        value: 'P',
        size: 90
      },
      ' показ ',
      {
        key: 'show',
        type: 'select',
        value: 'running',
        options: ['running', 'always']
      }
    ],

    onRun: function (ctx) {
      if (PS.mobileControls) {
        if (PS.mobileControls.enable) {
          PS.mobileControls.enable({
            dpad: ctx.value('layout') !== 'none',
            buttons: ctx.text('buttons'),
            show: ctx.value('show')
          });
        }

        if (PS.mobileControls.show) {
          PS.mobileControls.show();
        }
      }

      ctx.done();
    }
  });

  cb.define({
    id: 'mobileGamepadDisable',
    category: 'mobile',
    categoryTitle: 'Мобильное',
    title: 'выключить мобильный геймпад',
    parts: [
      'выключить мобильный геймпад'
    ],

    onRun: function (ctx) {
      if (PS.mobileControls && PS.mobileControls.disable) {
        PS.mobileControls.disable();
      }

      ctx.done();
    }
  });

})(window.PS = window.PS || {});