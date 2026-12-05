/* Wersja APK, na telefonie: mini serwer WWW do zarządzania z komputera.
   1) KalRemote.handle – natywny serwer (KalServerPlugin.java) przekazuje tu zapytania /api z komputera,
      odpowiada „serwer w telefonie” (local-api.js), wynik wraca do serwera.
   2) Na stronie ustawień – sekcja „Zarządzanie z komputera”: włącz/wyłącz, adres, PIN, kod QR. ES5. */
(function () {
  'use strict';

  function nat(method, args) {
    var C = window.Capacitor;
    if (!C || !C.nativePromise || (C.isNativePlatform && !C.isNativePlatform())) return Promise.reject(new Error('Tylko w aplikacji.'));
    return C.nativePromise('KalServer', method, args || {});
  }

  // ---------- zapytania z komputera ----------
  var reloadTimer = null;
  function reloadKiosk() {  // kiosk przeładowuje się po zmianach z komputera (gdy nic nie gra)
    if (!document.getElementById('screen')) return;
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(function () {
      var audio = document.getElementById('radio-audio'), ring = document.getElementById('ring');
      var busy = (audio && !audio.paused) || (ring && ring.className.indexOf('hidden') < 0);
      if (busy) { reloadKiosk(); return; }
      location.reload();
    }, 5000);
  }
  window.KalRemote = {
    handle: function (id, method, path, bodyText) {
      var body = null;
      try { body = bodyText ? JSON.parse(bodyText) : null; } catch (e) {}
      if (!window.KalLocal) { nat('respond', { id: id, status: 503, body: '{"message":"Otwórz kalendarz na telefonie."}' }); return; }
      KalLocal.api(method, path, body, function (st, d) {
        nat('respond', { id: id, status: st, body: JSON.stringify(d || {}) })['catch'](function () {});
        if (method !== 'GET' && st === 200 && path.indexOf('/api/notifications/test') < 0 &&
            path.indexOf('/api/radio/') < 0 && path.indexOf('/api/home/') < 0 &&
            path.indexOf('/api/frame') < 0 && path.indexOf('/api/tuya/run') < 0) reloadKiosk();  // ramka sama odświeża zdjęcia i ustawienia
      });
    }
  };

  // ---------- sekcja w ustawieniach ----------
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function qrSvg(text, cb) {
    function go() { window.QRCodeLib.toString(text, { type: 'svg', margin: 2 }).then(cb, function () { cb(''); }); }
    if (window.QRCodeLib) { go(); return; }
    var s = document.createElement('script');
    s.src = 'qrcode.js';
    s.onload = go;
    s.onerror = function () { cb(''); };
    document.head.appendChild(s);
  }

  function render(st) {
    var box = $('rm-info'), on = $('rm-on');
    on.checked = !!st.running;
    if (!st.running) { box.innerHTML = ''; return; }
    if (!st.url) {
      box.innerHTML = '<p class="hint">Serwer działa, ale telefon nie jest połączony z Wi-Fi – nie ma adresu w sieci lokalnej.</p>';
      return;
    }
    var link = st.url + '/?pin=' + st.pin;
    box.innerHTML =
      '<p>Na komputerze otwórz:</p><p class="rm-url">' + esc(st.url) + '</p>' +
      '<p>PIN: <b class="rm-pin">' + esc(st.pin) + '</b></p>' +
      '<div id="rm-qr"></div>' +
      '<p class="hint">Albo zeskanuj kod drugim telefonem/tabletem – otworzy ustawienia od razu z PIN-em. ' +
      'Komputer musi być w tej samej sieci Wi-Fi. Połączenie nie jest szyfrowane – używaj tylko w domowej sieci. ' +
      'Komputer nie może się połączyć („zbyt wiele czasu”)? Wyłącz VPN na telefonie (np. WireGuard) albo wyklucz w nim aplikację Kalendarz.</p>' +
      '<button type="button" class="kal-btn" id="rm-newpin">🔑 Nowy PIN</button>';
    $('rm-newpin').onclick = function () { nat('newPin').then(render, fail); };
    qrSvg(link, function (svg) { if ($('rm-qr')) $('rm-qr').innerHTML = svg; });
  }
  function fail(e) {
    if (window.KalFlash) KalFlash((e && e.message) || 'Nie udało się.', true);
    nat('status').then(render)['catch'](function () {});
  }

  function addSection() {
    var content = $('content');
    if (!content || $('remote-box')) return;
    var sec = document.createElement('section');
    sec.id = 'remote-box';
    sec.innerHTML = '<h2>💻 Zarządzanie z komputera</h2>' +
      '<p class="hint">Telefon może udostępnić te ustawienia w domowej sieci Wi-Fi – wygodnie edytujesz je na komputerze ' +
      '(np. wklejasz harmonogram śmieci albo link do kalendarza). Zmiany od razu trafiają do kalendarza na tym telefonie.</p>' +
      '<label class="check"><input type="checkbox" id="rm-on"> Włącz mini serwer</label>' +
      '<div id="rm-info"></div>';
    // w miejscu ukrytej sekcji „Ustawienia na komputerze” (logowanie mailem), inaczej na początku
    var anchor = $('sendlink');
    while (anchor && anchor.tagName !== 'SECTION') anchor = anchor.parentNode;
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(sec, anchor.nextSibling);
    else content.insertBefore(sec, content.firstChild);
    $('rm-on').onchange = function () {
      nat(this.checked ? 'start' : 'stop').then(render, fail);
    };
    nat('status').then(render, function () { sec.style.display = 'none'; });  // w przeglądarce (bez aplikacji) – bez sekcji
    setInterval(function () { if (document.visibilityState !== 'hidden') nat('status').then(render)['catch'](function () {}); }, 30000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addSection);
  else addSection();
})();
