/* Wersja APK: kamery RTSP. WebView nie odtwarza rtsp://, więc w miejscu obrazu jest pusty prostokąt,
   a nad nim natywny odtwarzacz (KalRtspPlugin.java). Ten plik pilnuje położenia i widoczności:
   chowa obraz, gdy kafelek znika, jest przewinięty poza ekran albo zasłania go okno / budzik. ES5. */
(function () {
  'use strict';

  var C = window.Capacitor;
  var native = !!(C && C.nativePromise && (!C.isNativePlatform || C.isNativePlatform()) &&
    document.querySelector('script[src="local-api.js"]'));  // na komputerze (mini serwer) – bez natywnego podglądu
  function nat(method, args) { return native ? C.nativePromise('KalRtsp', method, args || {})['catch'](function () {}) : null; }

  var seq = 0, items = {};  // id -> {el, url, key}

  window.KalRtspMedia = function (c) {
    var m = document.createElement('div');
    m.className = 'cam-media cam-rtsp';
    if (!native) {
      m.innerHTML = '<span>📷 Kamera RTSP – podgląd tylko w aplikacji na telefonie</span>';
      return m;
    }
    var id = 'rtsp' + (++seq);
    m.setAttribute('data-rtsp', id);
    m.innerHTML = '<span>📷 Łączenie z kamerą…<br><small>Jeśli obraz się nie pojawia: sprawdź adres, login i hasło ' +
      'oraz czy telefon jest w tej samej sieci Wi-Fi.</small></span>';
    items[id] = { el: m, url: c.url, key: '' };
    setTimeout(sync, 50);
    return m;
  };

  function covered() {  // okna i budzik leżą nad kafelkami – natywny obraz by je zasłonił
    var ring = document.getElementById('ring');
    return !!(document.querySelector('.kal-modal, .sup-modal') || (ring && ring.className.indexOf('hidden') < 0) ||
      document.documentElement.className.indexOf('frame-on') >= 0);  // ramka na zdjęcia (ramka.js)
  }

  function sync() {
    if (!native) return;
    var block = covered() || document.hidden, vw = window.innerWidth, vh = window.innerHeight;
    for (var id in items) {
      var it = items[id], el = it.el;
      if (!document.body.contains(el)) {  // kafelek zamknięty / przebudowany
        nat('hide', { id: id });
        delete items[id];
        continue;
      }
      var r = el.getBoundingClientRect();
      var visible = !block && el.offsetParent !== null && r.width > 4 && r.height > 4 &&
        r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;
      var key = visible ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height), it.url].join('|') : 'hidden';
      if (key === it.key) continue;
      it.key = key;
      if (visible) nat('show', { id: id, url: it.url, x: r.left, y: r.top, w: r.width, h: r.height });
      else nat('hide', { id: id });
    }
  }

  var pending = false;
  function soon() {
    if (pending) return;
    pending = true;
    (window.requestAnimationFrame || setTimeout)(function () { pending = false; sync(); });
  }
  if (native) {
    setInterval(sync, 400);
    window.addEventListener('scroll', soon, true);
    window.addEventListener('resize', soon);
    document.addEventListener('visibilitychange', soon);
    document.addEventListener('click', function () { setTimeout(sync, 60); }, true);
    window.addEventListener('pagehide', function () { nat('hideAll'); });
  }
})();
