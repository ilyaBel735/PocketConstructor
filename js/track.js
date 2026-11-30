(function () {
  if (window.__pocketSlopTracked) {
    return;
  }

  window.__pocketSlopTracked = true;

  var endpoint = window.PS_TRACK_ENDPOINT || 'api/log_visit.php';

  var payload = JSON.stringify({
    t: Date.now(),
    u: location.href
  });

  function sendWithXHR() {
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', endpoint, true);
      xhr.setRequestHeader('Content-Type', 'application/json; charset=utf-8');
      xhr.send(payload);
    } catch (e) {
      // Silent fail. Tracking must not break the site.
    }
  }

  function sendWithFetch() {
    try {
      fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8'
        },
        body: payload,
        keepalive: true,
        credentials: 'same-origin'
      }).catch(function () {});
    } catch (e) {
      sendWithXHR();
    }
  }

  function sendWithBeacon() {
    try {
      var blob = new Blob([payload], { type: 'application/json' });
      return navigator.sendBeacon(endpoint, blob);
    } catch (e) {
      return false;
    }
  }

  if (navigator.sendBeacon) {
    if (sendWithBeacon()) {
      return;
    }
  }

  if (window.fetch) {
    sendWithFetch();
    return;
  }

  sendWithXHR();
})();