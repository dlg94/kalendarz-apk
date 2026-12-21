/* Ustawienia: połączenie konta Smart Life (Tuya) i wybór urządzeń do kafelka „Dom”. ES5.
   Zapisuje od razu (bez przycisku „Zapisz”). Sekcja widoczna tylko, gdy serwer ją włączył (/api/tuya/status). */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function flash(t, bad) { if (window.KalFlash) KalFlash(t, bad); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.appendChild(document.createTextNode(text));
    return e;
  }
  function button(text, fn, cls) {
    var b = el('button', 'kal-btn ' + (cls || ''), text);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  function msg(text, bad) {
    var m = $('tuya-msg');
    m.innerHTML = '';
    m.className = 'hint' + (bad ? ' kal-bad' : '');
    if (text) m.appendChild(document.createTextNode(text));
  }

  var box = $('tuya-box'), pollTimer = null, chosen = [], chosenSc = [], allScenes = [], allDevs = [], layout = [], names = {};

  function stopPoll() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }

  function status() {
    KalAuth.api('GET', '/api/tuya/status', null, function (st, d) {
      if (st !== 200 || !d.enabled) { box.className = 'hidden'; return; }
      box.className = '';
      chosen = d.chosen || [];
      if (d.linked) showLinked(d.name); else showConnect();
    });
  }

  function showConnect() {
    stopPoll();
    $('tuya-linked').className = 'hidden';
    $('tuya-connect').className = '';
    $('tuya-qr').innerHTML = '';
    msg('');
  }

  $('tuya-start').onclick = function () {
    var code = ($('tuya-code').value || '').replace(/\s+/g, '');
    if (!code) { msg('Wpisz kod użytkownika ze Smart Life.', true); return; }
    var b = this;
    b.disabled = true;
    msg('Pytam Tuya o kod QR…');
    KalAuth.api('POST', '/api/tuya/qr', { user_code: code }, function (st, d) {
      b.disabled = false;
      if (st !== 200) { msg(d.message || 'Nie udało się.', true); return; }
      $('tuya-qr').innerHTML = d.svg;  // SVG z serwera (segno)
      msg('Zeskanuj kod aplikacją Smart Life (zakładka „Ja” → ikona skanera w prawym górnym rogu) i potwierdź. ' +
          'Aplikacja zapyta o zgodę dla „Home Assistant” – to normalne, kalendarz korzysta z tego samego mechanizmu.');
      stopPoll();
      var started = Date.now();
      pollTimer = setInterval(function () {
        if (Date.now() - started > 9 * 60000) { stopPoll(); msg('Kod QR wygasł – wygeneruj nowy.', true); return; }
        KalAuth.api('POST', '/api/tuya/poll', {}, function (st2, d2) {
          if (st2 === 200 && d2.ok) { stopPoll(); flash('Połączono z Smart Life'); status(); }
          else if (st2 !== 200) { stopPoll(); msg(d2.message || 'Błąd połączenia.', true); }
        });
      }, 4000);
    });
  };

  function showLinked(name) {
    stopPoll();
    $('tuya-connect').className = 'hidden';
    $('tuya-linked').className = '';
    $('tuya-name').innerHTML = '';
    $('tuya-name').appendChild(document.createTextNode(name ? 'Połączone konto: ' + name : 'Konto połączone'));
    loadDevices(false);
  }

  function loadDevices(fresh) {
    var list = $('tuya-devs');
    list.innerHTML = '';
    list.appendChild(el('li', 'hint', 'Ładuję urządzenia…'));
    KalAuth.api('GET', '/api/tuya/devices' + (fresh ? '?fresh=1' : ''), null, function (st, d) {
      list.innerHTML = '';
      if (st !== 200) { list.appendChild(el('li', 'kal-bad', d.message || 'Nie udało się pobrać urządzeń.')); return; }
      chosen = d.chosen || []; chosenSc = d.chosen_scenes || [];
      allScenes = d.scenes || []; allDevs = d.devices || []; layout = d.layout || []; names = d.names || {};
      $('tuya-size').value = d.size || 'm';
      renderScenes(allScenes);
      renderOrder();
      if (window.KalGuests && $('tuya-guests')) KalGuests.list($('tuya-guests'), function () { return allScenes; });
      if (!d.devices.length) { list.appendChild(el('li', 'hint', 'Brak urządzeń na tym koncie Smart Life.')); return; }
      for (var i = 0; i < d.devices.length; i++) (function (dev) {
        var li = el('li'), lab = el('label', 'check'), cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = chosen.indexOf(dev.id) >= 0;
        cb.disabled = !dev.code;
        cb.onchange = function () { toggleChoice(dev.id, cb.checked, cb); };
        lab.appendChild(cb);
        var info = dev.code ? (dev.online ? (dev.on ? 'włączone' : 'wyłączone') : 'offline') : 'bez przełącznika';
        lab.appendChild(document.createTextNode(' ' + dev.name + ' (' + info + ')'));
        li.appendChild(lab);
        list.appendChild(li);
      })(d.devices[i]);
    });
  }

  function renderScenes(scenes) {
    var list = $('tuya-scenes');
    list.innerHTML = '';
    if (!scenes.length) { list.appendChild(el('li', 'hint', 'Brak scen „Uruchom jednym dotknięciem” w Smart Life.')); return; }
    for (var i = 0; i < scenes.length; i++) (function (sc) {
      var li = el('li'), lab = el('label', 'check'), cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = chosenSc.indexOf(sc.id) >= 0;
      cb.onchange = function () {
        var next = [];
        for (var j = 0; j < chosenSc.length; j++) if (chosenSc[j] !== sc.id) next.push(chosenSc[j]);
        if (cb.checked) next.push(sc.id);
        KalAuth.api('POST', '/api/tuya/choose', { scenes: next }, function (st, d) {
          if (st !== 200) { cb.checked = !cb.checked; flash(d.message || 'Nie zapisano', true); return; }
          chosenSc = d.chosen_scenes; layout = d.layout || layout; renderOrder();
          flash(cb.checked ? 'Dodano scenę do kafelka „Dom”' : 'Usunięto scenę z kafelka „Dom”');
        });
      };
      lab.appendChild(cb);
      lab.appendChild(document.createTextNode(' ▶ ' + sc.name));
      li.appendChild(lab);
      list.appendChild(li);
    })(scenes[i]);
  }

  function toggleChoice(id, on, cb) {
    var next = [];
    for (var i = 0; i < chosen.length; i++) if (chosen[i] !== id) next.push(chosen[i]);
    if (on) next.push(id);
    KalAuth.api('POST', '/api/tuya/choose', { devices: next }, function (st, d) {
      if (st !== 200) { cb.checked = !on; flash(d.message || 'Nie zapisano', true); return; }
      chosen = d.chosen; layout = d.layout || layout; renderOrder();
      flash(on ? 'Dodano do kafelka „Dom”' : 'Usunięto z kafelka „Dom”');
    });
  }

  // ── kolejność i linie podziału (layout: "s:<scena>", "d:<urządzenie>", "-:<nazwa grupy>") ──
  function itemName(it) {
    if (it === 'x:timer') return '⏲ Wyłącz za… (wybór urządzenia i czasu)';
    var o = origName(it);
    return o === null ? null : (it.charAt(0) === 's' ? '▶ ' : '🔌 ') + o;
  }
  function origName(it) {  // nazwa ze Smart Life
    var t = it.charAt(0), v = it.substring(2), i, list = t === 's' ? allScenes : allDevs;
    for (i = 0; i < list.length; i++) if (list[i].id === v) return list[i].name;
    return null;  // nie ma już na koncie
  }
  function saveName(key, val, inp) {
    var ch = {}; ch[key] = val;
    KalAuth.api('POST', '/api/tuya/choose', { names: ch }, function (st, d) {
      if (st !== 200) { flash(d.message || 'Nie zapisano', true); return; }
      names = d.names || {}; inp.value = names[key] || '';
      flash(names[key] ? 'Zapisano nazwę' : 'Przywrócono nazwę ze Smart Life');
    });
  }
  function saveOrder(next) {
    KalAuth.api('POST', '/api/tuya/choose', { layout: next }, function (st, d) {
      if (st !== 200) { flash(d.message || 'Nie zapisano', true); renderOrder(); return; }
      layout = d.layout || next; renderOrder(); flash('Zapisano kolejność');
    });
  }
  function renderOrder() {
    var ul = $('tuya-order');
    if (!ul) return;
    ul.innerHTML = '';
    if (!layout.length) { ul.appendChild(el('li', 'hint', 'Zaznacz najpierw urządzenia albo sceny.')); return; }
    for (var i = 0; i < layout.length; i++) (function (it, idx) {
      var li = el('li', it.charAt(0) === '-' ? 'sep' : '');
      if (it.charAt(0) === '-') {
        var inp = document.createElement('input');
        inp.type = 'text'; inp.maxLength = 40; inp.className = 'kal-input';
        inp.placeholder = '— linia podziału (nazwa grupy, opcjonalnie) —';
        inp.value = it.substring(2);
        inp.onchange = function () { var n = layout.slice(); n[idx] = '-:' + inp.value.replace(/^\s+|\s+$/g, ''); saveOrder(n); };
        li.appendChild(inp);
      } else if (it.charAt(0) === 's' || it.charAt(0) === 'd') {
        var orig = origName(it);
        if (orig === null) li.appendChild(el('span', 'nm', '(usunięte z konta)'));
        else {
          li.appendChild(el('span', 'ic', it.charAt(0) === 's' ? '▶' : '🔌'));
          var nm = document.createElement('input');
          nm.type = 'text'; nm.maxLength = 40; nm.className = 'kal-input';
          nm.placeholder = orig; nm.value = names[it] || '';
          nm.title = 'Nazwa w Smart Life: ' + orig + ' (puste pole = ta nazwa)';
          nm.onchange = function () { saveName(it, nm.value.replace(/^\s+|\s+$/g, ''), nm); };
          li.appendChild(nm);
        }
      } else {
        li.appendChild(el('span', 'nm', itemName(it) || '(usunięte z konta)'));
      }
      var up = button('↑', function () { var n = layout.slice(); n[idx] = n[idx - 1]; n[idx - 1] = it; saveOrder(n); });
      var dn = button('↓', function () { var n = layout.slice(); n[idx] = n[idx + 1]; n[idx + 1] = it; saveOrder(n); });
      up.disabled = idx === 0; dn.disabled = idx === layout.length - 1;
      up.title = 'Wyżej'; dn.title = 'Niżej';
      li.appendChild(up); li.appendChild(dn);
      if (it.charAt(0) === '-') {
        var x = button('✕', function () { var n = layout.slice(); n.splice(idx, 1); saveOrder(n); });
        x.title = 'Usuń linię';
        li.appendChild(x);
      }
      ul.appendChild(li);
    })(layout[i], i);
  }
  $('tuya-sep').onclick = function () {
    var n = layout.slice(); n.push('-:'); saveOrder(n);
  };

  $('tuya-size').onchange = function () {
    var s = this, v = s.value;
    KalAuth.api('POST', '/api/tuya/choose', { size: v }, function (st, d) {
      if (st !== 200) { flash(d.message || 'Nie zapisano', true); return; }
      s.value = d.size || v; flash('Zapisano wielkość przycisków');
    });
  };

  $('tuya-refresh').onclick = function () { loadDevices(true); };
  $('tuya-unlink').onclick = function () {
    if (!window.confirm('Odłączyć konto Smart Life? Kalendarz usunie swój dostęp, a urządzenia znikną z kafelka „Dom”.')) return;
    KalAuth.api('POST', '/api/tuya/unlink', {}, function (st, d) {
      if (st !== 200) { flash(d.message || 'Nie udało się', true); return; }
      flash('Odłączono Smart Life');
      status();
    });
  };

  status();
})();
