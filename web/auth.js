/* Wspólne: zapytania do API i okno logowania (e-mail -> 6-cyfrowy kod). ES5. */
var KalAuth = (function () {
  'use strict';

  function store(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function token() { return load('kal_token') || ''; }

  function api(method, path, body, cb) {
    var xhr = new XMLHttpRequest();
    xhr.open(method, path, true);
    xhr.timeout = 25000;
    if (token()) xhr.setRequestHeader('X-Device-Token', token());
    if (body !== null && body !== undefined) xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.onload = function () {
      var data = {};
      try { data = JSON.parse(xhr.responseText); } catch (e) {}
      cb(xhr.status, data);
    };
    xhr.onerror = xhr.ontimeout = function () { cb(0, { message: 'Brak połączenia z serwerem.' }); };
    xhr.send(body !== null && body !== undefined ? JSON.stringify(body) : null);
  }

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in attrs) if (attrs.hasOwnProperty(k)) e.setAttribute(k, attrs[k]);
    if (text) e.appendChild(document.createTextNode(text));
    return e;
  }

  function open(onDone, opts) {
    opts = opts || {};
    var overlay = el('div', { 'class': 'kal-modal' });
    var box = el('div', { 'class': 'kal-box' });
    var title = el('h3', {}, 'Zaloguj się');
    var msg = el('p', { 'class': 'kal-msg' }, 'Podaj e-mail – wyślemy 6-cyfrowy kod.');
    var email = el('input', { type: 'email', placeholder: 'twoj@email.pl', autocomplete: 'email', 'class': 'kal-input' });
    email.value = load('kal_email') || '';
    var code = el('input', { type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '6',
      autocomplete: 'one-time-code', placeholder: '000000', 'class': 'kal-input kal-code' });
    var btn = el('button', { type: 'button', 'class': 'kal-btn kal-primary' }, 'Wyślij kod');
    var back = el('button', { type: 'button', 'class': 'kal-btn kal-link' }, 'Zmień e-mail / wyślij ponownie');
    var cancel = el('button', { type: 'button', 'class': 'kal-btn' }, 'Anuluj');
    var legal = el('p', { 'class': 'kal-legal' }, 'Logując się, akceptujesz ');
    legal.appendChild(el('a', { href: '/regulamin', target: '_blank' }, 'regulamin'));
    legal.appendChild(document.createTextNode(' i '));
    legal.appendChild(el('a', { href: '/polityka-prywatnosci', target: '_blank' }, 'politykę prywatności'));
    legal.appendChild(document.createTextNode('.'));
    var step = 1, busy = false;

    function show() {
      email.style.display = step === 1 ? '' : 'none';
      code.style.display = back.style.display = step === 2 ? '' : 'none';
      btn.innerHTML = step === 1 ? 'Wyślij kod' : 'Zaloguj';
      (step === 1 ? email : code).focus();
    }
    function say(text, bad) { msg.innerHTML = ''; msg.appendChild(document.createTextNode(text)); msg.className = 'kal-msg' + (bad ? ' kal-bad' : ''); }
    function close() { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }

    function submit() {
      if (busy) return;
      busy = true; btn.disabled = true;
      if (step === 1) {
        var e = email.value.replace(/^\s+|\s+$/g, '').toLowerCase();
        say('Wysyłam…');
        api('POST', '/api/auth/request', { email: e }, function (st, d) {
          busy = false; btn.disabled = false;
          if (st === 200) { store('kal_email', e); step = 2; code.value = ''; say('Kod wysłany na ' + e + '. Sprawdź pocztę (także spam).'); show(); }
          else say(d.message || 'Błąd (' + st + ')', true);
        });
      } else {
        say('Sprawdzam…');
        api('POST', '/api/auth/verify', { email: load('kal_email'), code: code.value }, function (st, d) {
          busy = false; btn.disabled = false;
          if (st === 200 && d.token) { store('kal_token', d.token); close(); if (onDone) onDone(); }
          else say(d.message || 'Błąd (' + st + ')', true);
        });
      }
    }

    btn.onclick = submit;
    back.onclick = function () { step = 1; say('Podaj e-mail – wyślemy 6-cyfrowy kod.'); show(); };
    cancel.onclick = close;
    email.onkeydown = code.onkeydown = function (ev) { if ((ev.keyCode || ev.which) === 13) submit(); };
    code.oninput = function () { if (code.value.replace(/\D/g, '').length === 6) submit(); };
    overlay.onclick = function (ev) { ev.stopPropagation(); };

    box.appendChild(title); box.appendChild(msg); box.appendChild(email); box.appendChild(code);
    box.appendChild(btn); box.appendChild(back);
    if (!opts.noCancel) box.appendChild(cancel);
    box.appendChild(legal);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    show();
  }

  return { api: api, open: open, token: token, store: store, load: load };
})();
