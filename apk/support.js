/* Wersja APK: „Wspieraj” = okno z kodem QR do strony wsparcia (skanuje się drugim telefonem),
   a na ekranie kiosku raz na 1–2 miesiące (losowo) dymek z informacją o wsparciu. ES5. */
(function () {
  'use strict';

  var URL_SUPPORT = 'https://kalendarz.d4g.pl/wspieraj';
  var KEY_NEXT = 'kal_support_next';
  var DAY = 86400000;
  var MIN_DAYS = 30, MAX_DAYS = 60;      // następny dymek losowo za 30–60 dni
  var FROM_H = 9, TO_H = 21;             // dymek tylko w dzień (nie budzi nikogo nocą)

  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function schedule() {
    var days = MIN_DAYS + Math.random() * (MAX_DAYS - MIN_DAYS);
    store(KEY_NEXT, String(Date.now() + Math.round(days * DAY)));
  }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html) e.innerHTML = html;
    return e;
  }

  // ---------- okno z kodem QR ----------
  function showQr() {
    if (document.querySelector('.sup-modal')) return;
    var overlay = el('div', 'sup-modal');
    var box = el('div', 'sup-box');
    box.appendChild(el('h3', '', '💛 Wspieraj kalendarz'));
    box.appendChild(el('p', 'sup-txt', 'Kalendarz jest darmowy i bez reklam. Zeskanuj kod drugim telefonem – ' +
      'na stronie znajdziesz polecane oferty Allegro. Zakupy przez te linki wspierają rozwój aplikacji, a Ciebie nic dodatkowo nie kosztują.'));
    var img = el('img', 'sup-qr');
    img.src = 'wspieraj-qr.svg';
    img.alt = URL_SUPPORT;
    box.appendChild(img);
    box.appendChild(el('p', 'sup-url', 'kalendarz.d4g.pl/wspieraj'));
    var row = el('div', 'sup-row');
    var open = el('a', 'kal-btn', 'Otwórz w przeglądarce');
    open.href = URL_SUPPORT;
    open.target = '_blank';
    var close = el('button', 'kal-btn kal-primary', 'Zamknij');
    close.type = 'button';
    row.appendChild(open);
    row.appendChild(close);
    box.appendChild(row);
    overlay.appendChild(box);
    function hide(ev) { if (ev) ev.stopPropagation(); if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }
    close.onclick = hide;
    overlay.onclick = function (ev) { if (ev.target === overlay) hide(ev); else ev.stopPropagation(); };
    document.body.appendChild(overlay);
  }

  // linki „Wspieraj” (ustawienia, pomoc) otwierają okno z QR zamiast przeglądarki
  document.addEventListener('click', function (ev) {
    var a = ev.target;
    while (a && a.tagName !== 'A') a = a.parentNode;
    if (!a || !a.getAttribute || a.getAttribute('href') !== URL_SUPPORT || a.className === 'kal-btn') return;
    ev.preventDefault();
    ev.stopPropagation();
    showQr();
  }, true);

  // ---------- dymek na kiosku ----------
  function bubble() {
    if (!document.getElementById('screen') || document.querySelector('.sup-bubble')) return;
    var b = el('div', 'sup-bubble');
    b.appendChild(el('span', 'sup-b-txt', '💛 Podoba Ci się kalendarz? Możesz wesprzeć jego rozwój.'));
    var qr = el('button', 'kal-btn kal-primary', 'Pokaż kod QR');
    var x = el('button', 'kal-btn sup-x', '✕');
    qr.type = x.type = 'button';
    b.appendChild(qr);
    b.appendChild(x);
    function done(ev) { ev.stopPropagation(); schedule(); if (b.parentNode) b.parentNode.removeChild(b); }
    qr.onclick = function (ev) { done(ev); showQr(); };
    x.onclick = done;
    document.body.appendChild(b);
  }
  function check() {
    var next = +load(KEY_NEXT) || 0, h = new Date().getHours();
    if (!next) { schedule(); return; }           // pierwsze uruchomienie – pierwszy dymek za 1–2 miesiące
    var shown = document.querySelector('.sup-bubble');
    if (Date.now() >= next && h >= FROM_H && h < TO_H) bubble();
    else if (shown && (h < FROM_H || h >= TO_H)) shown.parentNode.removeChild(shown);  // nocą chowamy (wróci rano)
  }

  window.KalSupport = { showQr: showQr, bubble: bubble };
  if (document.getElementById('screen')) {
    setTimeout(check, 5000);
    setInterval(check, 10 * 60000);
  }
})();
