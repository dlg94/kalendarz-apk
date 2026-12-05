/* Wersja APK: powiadomienie o nowej wersji na GitHubie.
   - Numer wersji tej aplikacji: wersja.js (tworzy go scripts/build-web.mjs przy budowaniu).
   - Raz na dobę (i przy otwarciu ustawień) pyta GitHuba o najnowsze wydanie – publiczny adres, bez logowania.
   - Ustawienia: sekcja „📦 Wersja aplikacji” (wersja, „Pobierz”, „Co nowego”, sprawdzanie wł./wył.).
   - Kalendarz: mała linijka na dole „🆕 nowa wersja … – w ustawieniach”. Nic nie wyskakuje na ekran. ES5. */
(function () {
  'use strict';

  var REPO = 'dlg94/kalendarz-apk';
  var API = 'https://api.github.com/repos/' + REPO + '/releases/latest';
  var DOWNLOAD = 'https://github.com/' + REPO + '/releases/latest/download/Kalendarz.apk';
  var KEY = 'kal_upd', OFF_KEY = 'kal_upd_off', DAY = 24 * 3600000;
  var APP = window.KAL_APP || { version: 'dev', dev: true };

  function $(id) { return document.getElementById(id); }
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function store(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }
  function enabled() { try { return localStorage.getItem(OFF_KEY) !== '1'; } catch (e) { return true; } }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // 1.0.10 > 1.0.9 (porównanie liczb, nie tekstu)
  function newer(a, b) {
    var x = String(a).split('.'), y = String(b).split('.');
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
      var p = parseInt(x[i], 10) || 0, q = parseInt(y[i], 10) || 0;
      if (p !== q) return p > q;
    }
    return false;
  }
  // wersja testowa (kompilacja bez wydania) ma numer 1.0.<nr kompilacji> – nie porównujemy, tylko pokazujemy wydanie
  function hasUpdate(st) { return !!(st.latest && !APP.dev && newer(st.latest, APP.version)); }

  var pending = null;
  function check(force) {
    var st = load();
    if (!enabled()) return Promise.resolve(st);
    if (!force && st.at && Date.now() - st.at < DAY) return Promise.resolve(st);
    if (pending) return pending;
    pending = fetch(API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      var tag = String(d.tag_name || '').replace(/^v/i, '');
      if (!/^\d+(\.\d+)*$/.test(tag)) throw new Error('tag');
      st = { latest: tag, url: String(d.html_url || ''), at: Date.now(), date: String(d.published_at || '').slice(0, 10) };
      store(st);
      return st;
    })['catch'](function () {
      st.at = Date.now() - DAY + 3 * 3600000;  // błąd (np. brak sieci) – kolejna próba za 3 h
      st.error = true;
      store(st);
      return st;
    }).then(function (x) { pending = null; return x; });
    return pending;
  }

  // ---------- kalendarz: linijka na dole ----------
  function kiosk() {
    var status = $('status');
    if (!status || !$('screen') || !window.KalLocal) return;  // tylko w aplikacji na telefonie
    var span = document.createElement('span');
    span.id = 'upd-line';
    status.appendChild(span);
    function show(st) {
      var on = enabled() && hasUpdate(st);
      span.className = on ? '' : 'hidden';
      span.innerHTML = on ? '🆕 nowa wersja ' + esc(st.latest) + ' – w ustawieniach' : '';
    }
    show(load());
    check(false).then(show);
    setInterval(function () { check(false).then(show); }, 3600000);  // sprawdza i tak najwyżej raz na dobę
  }

  // ---------- ustawienia: sekcja „Wersja aplikacji” ----------
  function settings() {
    var content = $('content');
    if (!content || $('upd-box')) return;
    var sec = document.createElement('section');
    sec.id = 'upd-box';
    sec.innerHTML = '<h2>📦 Wersja aplikacji</h2><div id="upd-info"></div>' +
      '<label class="check"><input type="checkbox" id="upd-on"> Sprawdzaj, czy jest nowa wersja (raz dziennie – pyta GitHub)</label>' +
      '<button type="button" class="kal-btn" id="upd-now">↻ Sprawdź teraz</button>';
    content.insertBefore(sec, content.firstChild);
    function show(st, asked) {
      var info = $('upd-info'), ver = APP.dev ? 'wersja testowa ' + esc(APP.version) : esc(APP.version);
      var html = '<p>Ta aplikacja: <b>' + ver + '</b></p>';
      if (hasUpdate(st)) {
        html += '<div class="upd-new">🆕 Dostępna nowa wersja <b>' + esc(st.latest) + '</b>' + (st.date ? ' z ' + esc(st.date.split('-').reverse().join('.')) : '') +
          '<div class="upd-row"><a class="kal-btn kal-primary" href="' + DOWNLOAD + '">⬇ Pobierz</a> ' +
          (st.url ? '<a class="kal-btn" href="' + esc(st.url) + '">Co nowego</a>' : '') + '</div>' +
          '<p class="hint">Otwórz pobrany plik i zainstaluj „na” tę wersję – ustawienia, budziki i zdjęcia zostają.</p></div>';
      } else if (st.latest && APP.dev) {
        html += '<p class="hint">Najnowsze wydanie: <b>' + esc(st.latest) + '</b> – <a href="' + DOWNLOAD + '">pobierz</a>.</p>';
      } else if (st.latest && !st.error) {
        html += '<p class="hint">✓ To najnowsza wersja.</p>';
      }
      if (asked && st.error) html += '<p class="hint">Nie udało się sprawdzić – brak połączenia z GitHubem.</p>';
      if (!enabled()) html += '<p class="hint">Sprawdzanie jest wyłączone – aplikacja nie łączy się z GitHubem.</p>';
      info.innerHTML = html;
    }
    $('upd-on').checked = enabled();
    $('upd-on').onchange = function () {
      try { localStorage.setItem(OFF_KEY, this.checked ? '0' : '1'); } catch (e) {}
      if (this.checked) check(true).then(function (st) { show(st, true); }); else show(load());
    };
    $('upd-now').onclick = function () {
      var b = this;
      b.disabled = true;
      if (!enabled()) { $('upd-on').checked = true; try { localStorage.setItem(OFF_KEY, '0'); } catch (e) {} }
      check(true).then(function (st) { b.disabled = false; show(st, true); });
    };
    show(load());
    check(Date.now() - (load().at || 0) > 3600000).then(function (st) { show(st); });  // przy otwarciu ustawień – świeże (do 1 h)
  }

  function init() { kiosk(); settings(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
