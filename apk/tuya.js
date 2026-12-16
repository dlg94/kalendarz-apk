/* Wersja APK: STARY sposób – sceny Tuya po e-mailu i haśle (px1.tuyaus.com). Od 16.12.2026 nowe połączenie
   (kod użytkownika + QR, gniazdka) robi sekcja ze strony (ustawienia-tuya.js + local-api.js: /api/tuya/status…).
   Ta sekcja pokazuje się tylko komuś, kto ma jeszcze połączone stare konto – żeby mógł je zostawić albo rozłączyć.
   Sceny Tuya / Smart Life w ustawieniach (sekcja „Smart Home”).
   Logowanie, lista scen i wybór przycisków do kafelka „Dom”. Całą rozmowę z Tuya prowadzi telefon
   (local-api.js: /api/tuya…) – działa też z komputera przez „Zarządzanie z komputera”. ES5. */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function api(method, path, body) {
    return new Promise(function (resolve) {
      KalAuth.api(method, path, body === undefined ? null : body, function (st, d) { resolve([st, d || {}]); });
    });
  }
  function flash(t, bad) { if (window.KalFlash) KalFlash(t, bad); }
  function date(ts) { var d = new Date(ts * 1000); return d.getDate() + '.' + (d.getMonth() < 9 ? '0' : '') + (d.getMonth() + 1); }

  function addSection() {
    var home = $('ap-home'), content = $('content');
    if (!home || !content || $('tuya-old-box') || !window.KalAuth) return;
    var sec = home;
    while (sec && sec.tagName !== 'SECTION') sec = sec.parentNode;
    if (!sec) return;
    var box = document.createElement('div');
    box.id = 'tuya-old-box';
    sec.appendChild(box);

    var S = { connected: false }, filter = '', busy = false;

    function render() {
      box.className = S.connected ? '' : 'hidden';  // stary sposób – tylko gdy konto jest jeszcze połączone
      if (!S.connected) { box.innerHTML = ''; return; }
      var html = '<h3 class="sub">✨ Sceny Tuya (stary sposób – e-mail i hasło)</h3>' +
        '<p class="hint">Nowe połączenie (gniazdka, moc, „Wyłącz za…”) jest niżej, w sekcji „🔌 Smart Life / Tuya”. ' +
        'Po połączeniu tam możesz tu „Rozłączyć”.</p>' +
        '<p class="hint">Sceny „Dotknij, aby uruchomić” z aplikacji <b>Smart Life</b> albo <b>Tuya Smart</b> (także np. LSC Smart Connect) ' +
        'jako przyciski w kafelku „Dom”. Telefon łączy się z chmurą Tuya sam – bez serwera kalendarza. ' +
        'Hasło nie jest zapisywane, zostaje tylko klucz logowania od Tuya (odnawia się sam).</p>';
      if (!S.connected) {
        html += '<div class="row"><label>E-mail z aplikacji<input id="ty-user" type="email" autocomplete="username" value="' + esc(S.user || '') + '"></label>' +
          '<label>Hasło<input id="ty-pass" type="password" autocomplete="current-password"></label></div>' +
          '<label>Aplikacja<select id="ty-biz"><option value="smart_life">Smart Life</option>' +
          '<option value="tuya">Tuya Smart (też LSC Smart Connect i inne na Tuya)</option></select></label>' +
          '<button type="button" class="kal-btn kal-primary" id="ty-login">Połącz</button>' +
          '<p class="hint">Tuya pozwala logować się raz na 3 minuty.</p>';
      } else {
        var sc = S.scenes || [], f = filter.toLowerCase(), shown = sc.filter(function (x) { return !f || x.name.toLowerCase().indexOf(f) >= 0; });
        html += '<p>Połączono: <b>' + esc(S.user) + '</b> <span class="hint">(klucz ważny do ' + date(S.exp) + ', odnawia się sam)</span></p>';
        html += sc.length ? '<p class="hint">Zaznacz sceny, które mają być przyciskami w kafelku „Dom” (zapisuje się od razu). ▶ uruchamia scenę na próbę.</p>' +
          (sc.length > 8 ? '<input id="ty-filter" placeholder="🔎 filtruj, np. początek nazwy" value="' + esc(filter) + '">' : '') +
          '<ul id="ty-list" class="ty-list"></ul>' : '<p class="hint">Na koncie nie ma scen „Dotknij, aby uruchomić”.</p>';
        html += '<button type="button" class="kal-btn" id="ty-refresh">↻ Odśwież listę scen</button> ' +
          '<button type="button" class="kal-btn" id="ty-logout">Rozłącz</button>';
        box.innerHTML = html;
        var ul = $('ty-list');
        if (ul) shown.forEach(function (x) {
          var li = document.createElement('li');
          li.innerHTML = '<label class="check"><input type="checkbox"' + (x.picked ? ' checked' : '') + '> ' + esc(x.name) + '</label>' +
            '<button type="button" class="kal-btn ty-run" title="Uruchom na próbę">▶</button>';
          li.querySelector('input').onchange = function () { x.picked = this.checked; savePick(x.id, this.checked); };
          li.querySelector('button').onclick = function () {
            var b = this;
            b.disabled = true;
            api('POST', '/api/tuya/run', { id: x.id }).then(function (r) {
              b.disabled = false;
              flash(r[0] === 200 ? '✨ Uruchomiono: ' + x.name : (r[1].message || 'Nie zadziałało.'), r[0] !== 200);
            });
          };
          ul.appendChild(li);
        });
        if ($('ty-filter')) $('ty-filter').oninput = function () {
          filter = this.value;
          var pos = this.selectionStart;
          render();
          var fi = $('ty-filter');
          fi.focus(); try { fi.setSelectionRange(pos, pos); } catch (e) {}
        };
        $('ty-refresh').onclick = function () { run('POST', '/api/tuya/scenes', {}, '✓ Lista scen odświeżona.'); };
        $('ty-logout').onclick = function () {
          if (confirm('Rozłączyć konto Tuya? Przyciski scen znikną z kafelka „Dom”.')) run('POST', '/api/tuya/logout', {});
        };
        return;
      }
      box.innerHTML = html;
      $('ty-biz').value = S.biz === 'tuya' ? 'tuya' : 'smart_life';
      $('ty-login').onclick = function () {
        var user = $('ty-user').value.trim(), pass = $('ty-pass').value;
        if (!user || !pass) { flash('Podaj e-mail i hasło z aplikacji.', true); return; }
        run('POST', '/api/tuya/login', { email: user, password: pass, biz: $('ty-biz').value }, '✓ Połączono z Tuya.');
      };
    }
    function run(method, path, body, ok) {
      if (busy) return;
      busy = true;
      var btns = box.querySelectorAll('button');
      for (var i = 0; i < btns.length; i++) btns[i].disabled = true;
      api(method, path, body).then(function (r) {
        busy = false;
        if (r[0] === 200) { S = r[1]; if (ok) flash(r[1].message || ok, !!r[1].message); }
        else flash(r[1].message || 'Nie udało się.', true);
        render();
      });
    }
    function savePick(id, on) {
      var ids = (S.picked || []).filter(function (x) { return x !== id; });
      if (on) ids.push(id);
      S.picked = ids;
      api('POST', '/api/tuya/pick', { ids: ids }).then(function (r) {
        if (r[0] === 200) S.picked = r[1].picked || ids; else flash(r[1].message || 'Nie zapisano.', true);
      });
    }
    // gdy ustawienia są widoczne (na komputerze najpierw PIN)
    (function load() {
      if (content.className.indexOf('hidden') >= 0) { setTimeout(load, 700); return; }
      api('GET', '/api/tuya').then(function (r) {
        if (r[0] !== 200) { setTimeout(load, 2000); return; }
        S = r[1];
        render();
      });
    })();
    render();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addSection);
  else addSection();
})();
