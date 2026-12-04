/* Wersja APK, na komputerze: strona podana przez mini serwer w telefonie (KalServerPlugin.java).
   Zapytania /api idą zwykłym XHR z auth.js do telefonu; zamiast logowania e-mailem – PIN z telefonu. ES5. */
(function () {
  'use strict';
  if (!window.KalAuth) return;

  // link z kodu QR: /?pin=123456 – PIN zapisany, znika z paska adresu
  var m = /[?&]pin=(\d{6})/.exec(location.search);
  if (m) {
    KalAuth.store('kal_token', m[1]);
    if (history.replaceState) history.replaceState(null, '', location.pathname);
  }

  var asked = 0;
  KalAuth.open = function (onDone) {
    if (document.querySelector('.kal-modal')) return;
    asked++;
    var overlay = document.createElement('div');
    overlay.className = 'kal-modal';
    overlay.innerHTML = '<div class="kal-box"><h3>📱 Kalendarz na telefonie</h3>' +
      '<p class="kal-msg' + (asked > 1 ? ' kal-bad' : '') + '">' +
      (asked > 1 ? 'Nieprawidłowy PIN – sprawdź na telefonie.' :
        'Wpisz PIN widoczny na telefonie: Ustawienia → „Zarządzanie z komputera”.') + '</p>' +
      '<input type="text" inputmode="numeric" maxlength="6" placeholder="000000" class="kal-input kal-code" id="rm-pin">' +
      '<button type="button" class="kal-btn kal-primary" id="rm-ok">Połącz</button></div>';
    document.body.appendChild(overlay);
    var input = document.getElementById('rm-pin');
    function go() {
      var pin = input.value.replace(/\D/g, '');
      if (pin.length !== 6) return;
      KalAuth.store('kal_token', pin);
      overlay.parentNode.removeChild(overlay);
      if (onDone) onDone();
    }
    document.getElementById('rm-ok').onclick = go;
    input.onkeydown = function (ev) { if ((ev.keyCode || ev.which) === 13) go(); };
    input.oninput = function () { if (input.value.replace(/\D/g, '').length === 6) go(); };
    input.focus();
  };

  // jak w aplikacji: bez kont, urządzeń, admina i „radia przez serwer”
  function hideAccountUi() {
    var ids = ['sendlink', 'devices', 'admin-box', 'ap-radio-proxy'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      while (el && el.tagName !== 'SECTION' && el.parentNode) el = el.parentNode;
      if (el && el.tagName === 'SECTION') el.style.display = 'none';
    }
    var lo = document.getElementById('logout');
    if (lo) lo.style.display = 'none';
    var h = document.querySelector('h1');
    if (h && document.getElementById('content')) h.innerHTML = 'Ustawienia <small style="font-size:55%;opacity:.7">– kalendarz na telefonie</small>';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hideAccountUi);
  else hideAccountUi();
})();
