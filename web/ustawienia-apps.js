/* Ustawienia kafelków: widoczność, budziki, radio, grafik, Smart Home, kalendarze Google. ES5.
   Zapis razem z przyciskiem „Zapisz” (POST /api/apps). */
var KalSetApps = (function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function flash(t, bad) { if (window.KalFlash) KalFlash(t, bad); }
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in attrs) if (attrs.hasOwnProperty(k)) {
      if (k === 'class') e.className = attrs[k]; else if (k === 'value') e.value = attrs[k]; else e.setAttribute(k, attrs[k]);
    }
    if (text !== undefined && text !== null) e.appendChild(document.createTextNode(text));
    return e;
  }
  function button(text, fn, cls) {
    var b = el('button', { type: 'button', 'class': 'kal-btn ' + (cls || '') }, text);
    b.onclick = fn;
    return b;
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  var A = null, dirty = false;
  var TILES = [['timer', '⏱ Minutnik'], ['alarm', '⏰ Budzik'], ['radio', '📻 Radio'], ['shift', '🗓 Grafik'],
    ['events', '📅 Kalendarz (wydarzenia, święta)'], ['memo', '🗒 Notatki'], ['home', '🏠 Dom (Smart Home)'], ['weather', '🌡 Pogoda godzinowa'],
    ['bars', '📌 Powiadomienia (odpinanie pasków z ekranu głównego)'], ['mobile', '📱 Na telefon (kod QR do wersji mobilnej)']];
  var DAYS = [[1, 'pn'], [2, 'wt'], [3, 'śr'], [4, 'cz'], [5, 'pt'], [6, 'sb'], [0, 'nd']];
  function changed() { dirty = true; var i = $('save-info'); if (i) i.innerHTML = 'Niezapisane zmiany'; }

  function fill(me) {
    A = clone(me.apps || {});
    A.tiles = A.tiles || {}; A.alarms = A.alarms || []; A.stations = A.stations || [];
    A.shift = A.shift || { start: '', cycle: [], main: true }; A.home = A.home || []; A.ics = A.ics || [];
    dirty = false;
    renderTiles(); radioBox(); renderAlarms(); renderStations(); renderShift(); renderHome(); renderIcs(); renderCams(); renderMemo();
  }

  // ---------- kafelki ----------
  // „🎵” w „Zaawansowane” – po kilku dotknięciach pokazuje włącznik kafelka „Muzyka” (gdy włączony – widać go od razu)
  var musicTaps = 0;
  function renderMusic() {
    var row = $('ap-music-row'), cb = $('ap-music'), egg = $('ap-music-egg');
    if (!row || !cb) return;
    cb.checked = A.music === true;
    if (A.music === true) row.className = 'check';
    cb.onchange = function () { A.music = cb.checked; changed(); };
    if (egg) egg.onclick = function () {
      if (++musicTaps >= 5) { row.className = 'check'; musicTaps = 0; }
    };
  }
  function renderTiles() {
    renderMusic();
    var bb = $('ap-bars-badge');
    if (bb) {
      bb.value = A.bars_badge === undefined ? 'clock' : A.bars_badge;
      bb.onchange = function () { A.bars_badge = bb.value; changed(); };
    }
    var box = $('ap-tiles'); box.innerHTML = '';
    for (var i = 0; i < TILES.length; i++) (function (t) {
      if (t[0] === 'radio' || t[0] === 'home' || t[0] === 'camera') return;  // osobne sekcje
      var lab = el('label', { 'class': 'check' }), cb = el('input', { type: 'checkbox' });
      cb.checked = A.tiles[t[0]] !== false;
      cb.onchange = function () {
        A.tiles[t[0]] = cb.checked; changed();
        if (t[0] === 'radio') { radioBox(); renderAlarms(); }
      };
      lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + t[1]));
      box.appendChild(lab);
    })(TILES[i]);
  }

  function radioOn() { return A.tiles.radio !== false; }
  function proxyOn() { return A.radio_proxy === true; }
  function radioBox() {  // radio domyślnie wyłączone – stacje widoczne dopiero po włączeniu
    var cb = $('ap-radio-on'), body = $('ap-radio-body');
    if (cb) {
      cb.checked = radioOn();
      cb.onchange = function () { A.tiles.radio = cb.checked; changed(); radioBox(); renderAlarms(); };
    }
    if (body) body.className = radioOn() ? '' : 'hidden';
    var px = $('ap-radio-proxy');
    if (px) {
      px.checked = proxyOn();
      px.onchange = function () { A.radio_proxy = px.checked; changed(); renderStations(); };
    }
    if (!radioOn()) testStop();
  }

  // ---------- budziki ----------
  function soundOptions(sel, val) {
    var l = KalSound.list(), i;
    for (i = 0; i < l.length; i++) sel.appendChild(el('option', { value: l[i].id }, l[i].name));
    if (radioOn()) for (i = 0; i < A.stations.length; i++) sel.appendChild(el('option', { value: 'radio:' + i }, '📻 ' + A.stations[i].name));
    sel.value = val || 'alarm';
    if (sel.value !== (val || 'alarm')) sel.value = 'alarm';
  }
  function renderAlarms() {
    var box = $('ap-alarms'); box.innerHTML = '';
    if (!A.alarms.length) box.appendChild(el('p', { 'class': 'hint' }, 'Brak budzików.'));
    for (var i = 0; i < A.alarms.length; i++) (function (a, idx) {
      var row = el('div', { 'class': 'ap-card' + (a.on ? '' : ' off') });
      var top = el('div', { 'class': 'row' });
      var on = el('input', { type: 'checkbox' }); on.checked = a.on;
      on.onchange = function () { a.on = on.checked; row.className = 'ap-card' + (a.on ? '' : ' off'); changed(); };
      var lon = el('label', { 'class': 'check' }); lon.appendChild(on); lon.appendChild(document.createTextNode(' włączony'));
      var t = el('input', { type: 'time', value: a.time }); t.onchange = function () { if (t.value) { a.time = t.value; changed(); } };
      var lt = el('label', {}, 'Godzina'); lt.appendChild(t);
      var lb = el('input', { maxlength: '40', placeholder: 'np. Praca', value: a.label || '' });
      lb.oninput = function () { a.label = lb.value; changed(); };
      var ll = el('label', {}, 'Opis'); ll.appendChild(lb);
      top.appendChild(lt); top.appendChild(ll);
      row.appendChild(top);
      var days = el('div', { 'class': 'checks' });
      for (var d = 0; d < DAYS.length; d++) (function (day) {
        var lab = el('label', { 'class': 'check' }), cb = el('input', { type: 'checkbox' });
        cb.checked = a.days.indexOf(day[0]) >= 0;
        cb.onchange = function () {
          var k = a.days.indexOf(day[0]);
          if (cb.checked && k < 0) a.days.push(day[0]); else if (!cb.checked && k >= 0) a.days.splice(k, 1);
          changed();
        };
        lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + day[1]));
        days.appendChild(lab);
      })(DAYS[d]);
      days.appendChild(el('span', { 'class': 'hint' }, ' (bez zaznaczenia = jednorazowo)'));
      row.appendChild(days);
      var bot = el('div', { 'class': 'row' });
      var snd = el('select', {}); soundOptions(snd, a.sound);
      snd.onchange = function () { a.sound = snd.value; changed(); };
      var ls = el('label', {}, 'Dźwięk'); ls.appendChild(snd);
      var sn = el('select', {});
      var sv = [3, 5, 9, 10, 15];
      for (var j = 0; j < sv.length; j++) sn.appendChild(el('option', { value: sv[j] }, sv[j] + ' min'));
      sn.value = String(a.snooze || 5);
      sn.onchange = function () { a.snooze = +sn.value; changed(); };
      var lz = el('label', {}, 'Drzemka'); lz.appendChild(sn);
      bot.appendChild(ls); bot.appendChild(lz);
      row.appendChild(bot);
      row.appendChild(lon);
      row.appendChild(button('Usuń', function () { A.alarms.splice(idx, 1); changed(); renderAlarms(); }, 'kal-link'));
      box.appendChild(row);
    })(A.alarms[i], i);
  }
  $('ap-alarm-add').onclick = function () {
    A.alarms.push({ time: '07:00', days: [1, 2, 3, 4, 5], on: true, sound: 'alarm', label: '', snooze: 5 });
    changed(); renderAlarms();
  };

  // ---------- radio ----------
  var test = $('ap-radio-test'), testing = null, testInfo = null;
  function testPlay(payload, b, viaServer) {
    if (!viaServer) {
      if (testing === b) { testStop(); return; }
      testStop();
    }
    testing = b; b.innerHTML = '⏳';
    payload.proxy = !!viaServer;
    testInfo = { payload: payload, b: b, direct: false, via: !!viaServer };
    KalAuth.api('POST', '/api/radio/play', payload, function (st, d) {
      if (testing !== b) return;
      if (st !== 200) { b.innerHTML = '▶'; testing = null; flash(d.message || 'Stacja nie odpowiada.', true); return; }
      testInfo.direct = !!d.direct;
      test.src = d.src;
      var p = test.play();
      b.innerHTML = '■';
      if (p && p['catch']) p['catch'](function (e) {
        if (e && e.name === 'NotSupportedError') return;  // obsłuży zdarzenie error (np. próba przez serwer)
        flash('Nie udało się odtworzyć tej stacji.', true); testStop();
      });
    });
  }
  function testStop() {
    try { test.pause(); } catch (e) {}
    test.removeAttribute('src');
    if (testing) testing.innerHTML = '▶';
    testing = null;
  }
  test.addEventListener('error', function () {
    if (!testing) return;
    if (testInfo && testInfo.direct && !testInfo.via) { testPlay(testInfo.payload, testInfo.b, true); return; }
    flash('Nie udało się odtworzyć tej stacji.', true); testStop();
  });
  function directBadge(url) {  // https – telefon gra sam, serwer tylko podaje adres
    if (/^https:/i.test(url)) return el('span', { 'class': 'badge-direct', title: 'Telefon łączy się ze stacją sam – nie obciąża serwera' }, '⚡ bezpośrednio');
    return proxyOn() ? el('span', { 'class': 'badge-proxy', title: 'Strumień http – dźwięk idzie przez serwer kalendarza' }, 'przez serwer')
      : el('span', { 'class': 'badge-off', title: 'Włącz „Radio przez serwer” w Zaawansowane' }, 'przez serwer – wyłączone');
  }

  function renderStations() {
    var ul = $('ap-stations'); ul.innerHTML = '';
    if (!A.stations.length) ul.appendChild(el('li', { 'class': 'hint' }, 'Brak stacji – wyszukaj albo wklej link.'));
    for (var i = 0; i < A.stations.length; i++) (function (s, idx) {
      var li = el('li', {});
      li.appendChild(button('▶', function () { testPlay({ url: s.url }, this); }, 'mini'));
      var name = el('input', { value: s.name, maxlength: '60', 'class': 'st-name' });
      name.oninput = function () { s.name = name.value; changed(); };
      li.appendChild(name);
      var u = el('span', { 'class': 'hint st-url' }); u.appendChild(directBadge(s.url)); u.appendChild(document.createTextNode(' ' + s.url));
      li.appendChild(u);
      if (idx > 0) li.appendChild(button('▲', function () {
        A.stations.splice(idx - 1, 0, A.stations.splice(idx, 1)[0]); changed(); renderStations();
      }, 'mini'));
      li.appendChild(button('✕', function () { A.stations.splice(idx, 1); changed(); renderStations(); }, 'mini'));
      ul.appendChild(li);
    })(A.stations[i], i);
  }
  function addStation(name, url) {
    for (var i = 0; i < A.stations.length; i++) if (A.stations[i].url === url) { flash('Ta stacja już jest na liście.'); return; }
    if (A.stations.length >= 50) { flash('Najwyżej 50 stacji.', true); return; }
    A.stations.push({ name: name || 'Radio', url: url });
    changed(); renderStations();
    flash('Dodano „' + (name || 'Radio') + '” – kliknij Zapisz.');
  }
  $('ap-radio-find').onclick = function () {
    var q = $('ap-radio-q').value.replace(/^\s+|\s+$/g, ''), out = $('ap-radio-results'), b = this;
    if (q.length < 2) { flash('Wpisz co najmniej 2 znaki.', true); return; }
    b.disabled = true; out.innerHTML = '<li class="hint">Szukam…</li>';
    KalAuth.api('GET', '/api/radio/search?q=' + encodeURIComponent(q) + '&country=' + $('ap-radio-cc').value, null, function (st, d) {
      b.disabled = false; out.innerHTML = '';
      if (st !== 200) { out.appendChild(el('li', { 'class': 'hint' }, d.message || 'Błąd wyszukiwania.')); return; }
      var items = [], hidden = 0;
      for (var k = 0; k < d.items.length; k++) {
        if (d.items[k].direct || proxyOn()) items.push(d.items[k]); else hidden++;
      }
      if (!items.length) out.appendChild(el('li', { 'class': 'hint' }, 'Nic nie znaleziono.'));
      for (var i = 0; i < items.length; i++) (function (s) {
        var li = el('li', {});
        li.appendChild(button('▶', function () { testPlay({ url: s.url }, this); }, 'mini'));
        li.appendChild(button('+ Dodaj', function () { addStation(s.name, s.url); }, 'mini kal-primary'));
        li.appendChild(el('span', {}, ' ' + s.name + ' '));
        if (s.popular) li.appendChild(el('span', { 'class': 'badge-pop', title: 'Sprawdzona stacja z listy popularnych' }, '⭐ sprawdzona'));
        li.appendChild(directBadge(s.url));
        li.appendChild(el('span', { 'class': 'hint' }, ' ' + [s.country, s.codec, s.bitrate ? s.bitrate + ' kbps' : '', s.tags].filter(Boolean).join(' · ')));
        out.appendChild(li);
      })(items[i]);
      if (hidden) out.appendChild(el('li', { 'class': 'hint' }, 'Ukryto ' + hidden + ' stacji nadających przez http (dźwięk przez serwer) – ' +
        'można je włączyć w „Zaawansowane” → „Radio przez serwer”.'));
    });
  };
  var popBtn = $('ap-radio-popular');
  if (popBtn) popBtn.onclick = function () {
    var out = $('ap-radio-results');
    out.innerHTML = '<li class="hint">Wczytuję…</li>';
    KalAuth.api('GET', '/api/radio/popular', null, function (st, d) {
      out.innerHTML = '';
      if (st !== 200) { out.appendChild(el('li', { 'class': 'hint' }, 'Błąd (' + st + ')')); return; }
      for (var i = 0; i < d.items.length; i++) (function (s) {
        var li = el('li', {});
        li.appendChild(button('▶', function () { testPlay({ url: s.url }, this); }, 'mini'));
        li.appendChild(button('+ Dodaj', function () { addStation(s.name, s.url); }, 'mini kal-primary'));
        li.appendChild(el('span', {}, ' ' + s.name + ' '));
        li.appendChild(directBadge(s.url));
        out.appendChild(li);
      })(d.items[i]);
    });
  };
  $('ap-radio-q').onkeydown = function (ev) { if ((ev.keyCode || ev.which) === 13) $('ap-radio-find').onclick(); };
  $('ap-radio-add').onclick = function () {
    var url = $('ap-radio-url').value.replace(/^\s+|\s+$/g, '');
    if (!/^https?:\/\//.test(url)) { flash('Link musi zaczynać się od http:// lub https://', true); return; }
    if (/^http:/i.test(url) && !proxyOn()) {
      flash('Link http:// zagra tylko przez serwer – włącz „Radio przez serwer” w Zaawansowane albo poszukaj adresu https://.', true);
      return;
    }
    addStation($('ap-radio-name').value.replace(/^\s+|\s+$/g, ''), url);
    $('ap-radio-url').value = ''; $('ap-radio-name').value = '';
  };

  // ---------- grafik ----------
  var PRESETS = {
    p4: ['1zm', '2zm', 'wolne', 'wolne'],
    p21: ['1zm', '1zm', '1zm', '1zm', '1zm', '12 dzien', '12 noc', '3zm', '3zm', '3zm', '3zm', '3zm', 'wolne', '12 dzien',
      '2zm', '2zm', '2zm', '2zm', '2zm', '12 noc', 'wolne']
  };
  function renderShift() {
    $('ap-ev-shift').checked = A.events_shift === true;
    $('ap-sh-start').value = A.shift.start || '';
    $('ap-sh-icon').value = A.shift.icon || '';
    $('ap-sh-name').value = A.shift.name || '';
    $('ap-sh-cycle').value = (A.shift.cycle || []).join(', ');
    $('ap-sh-main').checked = A.shift.main !== false;
    $('ap-sh-days').value = String(A.shift.days || 2);
    $('ap-sh-days').disabled = !$('ap-sh-main').checked;
    preview();
    renderMore();
  }
  function parseCycle(text) {
    var v = text.split(/[,;\n]/), c = [];
    for (var i = 0; i < v.length; i++) c.push(v[i].replace(/^\s+|\s+$/g, ''));
    while (c.length && !c[c.length - 1]) c.pop();
    return c;
  }
  function renderMore() {  // grafiki innych osób
    var box = $('ap-sh-more');
    if (!box) return;
    if (!A.shift.more) A.shift.more = [];
    box.innerHTML = '';
    for (var i = 0; i < A.shift.more.length; i++) (function (p, idx) {
      var card = el('div', { 'class': 'ap-card' });
      var r1 = el('div', { 'class': 'row memo-tag' });
      var ic = el('input', { maxlength: '8', value: p.icon || '', placeholder: 'emoji' });
      var li = el('label', {}, 'Ikona'); li.appendChild(ic);
      var nm = el('input', { maxlength: '20', value: p.name || '', placeholder: 'np. Ania, AK' });
      var ln = el('label', {}, 'Imię lub inicjały'); ln.appendChild(nm);
      r1.appendChild(li); r1.appendChild(ln);
      var st = el('input', { type: 'date', value: p.start || '' });
      var ls = el('label', {}, 'Pierwszy dzień cyklu'); ls.appendChild(st);
      var cy = el('input', { value: (p.cycle || []).join(', '), placeholder: '1zm, 2zm, wolne, wolne' });
      var lc = el('label', {}, 'Cykl'); lc.appendChild(cy);
      var pv = el('p', { 'class': 'hint' });
      function upd() {
        p.icon = ic.value; p.name = nm.value; p.start = st.value; p.cycle = parseCycle(cy.value);
        pv.innerHTML = ''; pv.appendChild(document.createTextNode(previewText(p)));
      }
      ic.oninput = nm.oninput = cy.oninput = st.onchange = function () { upd(); changed(); };
      card.appendChild(r1); card.appendChild(ls); card.appendChild(lc);
      card.appendChild(button('Preset: 4 dni', function () { cy.value = PRESETS.p4.join(', '); upd(); changed(); }, 'mini'));
      card.appendChild(button('Preset: 21 dni', function () { cy.value = PRESETS.p21.join(', '); upd(); changed(); }, 'mini'));
      card.appendChild(button(paintLabel(p), function () {
        upd(); openPaint(function () { return A.shift.more[idx]; }, shName(p) || 'Osoba ' + (idx + 2));
      }, 'mini'));
      card.appendChild(button('Usuń osobę', function () { A.shift.more.splice(idx, 1); changed(); renderMore(); }, 'kal-link'));
      card.appendChild(pv);
      upd();
      box.appendChild(card);
    })(A.shift.more[i], i);
  }
  $('ap-sh-add').onclick = function () {
    if (!A.shift.more) A.shift.more = [];
    if (A.shift.more.length >= 5) { flash('Najwyżej 5 dodatkowych osób.', true); return; }
    A.shift.more.push({ icon: '', name: '', start: $('ap-sh-start').value || '', cycle: [] }); changed(); renderMore();
  };
  function readShift() {
    A.shift = { start: $('ap-sh-start').value, cycle: parseCycle($('ap-sh-cycle').value), main: $('ap-sh-main').checked,
      days: +$('ap-sh-days').value || 2, icon: $('ap-sh-icon').value, name: $('ap-sh-name').value,
      manual: A.shift.manual || {}, more: A.shift.more || [] };
    $('ap-sh-days').disabled = !A.shift.main;
  }
  function preview() {
    var out = $('ap-sh-preview'); out.innerHTML = '';
    out.appendChild(el('span', {}, previewText(A.shift)));
    var b = $('ap-sh-paint');
    if (b) b.innerHTML = paintLabel(A.shift);
  }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function manCount(p) { var n = 0; for (var k in p.manual || {}) if (p.manual.hasOwnProperty(k)) n++; return n; }
  function paintLabel(p) { var n = manCount(p); return '✏️ Zaznacz dni w kalendarzu' + (n ? ' (ręcznie: ' + n + ')' : ''); }
  // zmiana danego dnia: ręcznie zaznaczony dzień ma pierwszeństwo, potem cykl; '' = brak grafiku
  function cycleAt(p, d) {
    if (!p.start || !p.cycle || !p.cycle.length) return '';
    var s = p.start.split('-');
    var diff = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(+s[0], s[1] - 1, +s[2])) / 864e5);
    return diff < 0 ? '' : (p.cycle[diff % p.cycle.length] || 'wolne');
  }
  function shiftAt(p, d) { var m = p.manual && p.manual[ymd(d)]; return m || cycleAt(p, d); }
  function previewText(sh) {
    if (!(sh.start && sh.cycle && sh.cycle.length) && !manCount(sh)) return 'Wpisz datę startu i cykl albo zaznacz dni w kalendarzu.';
    var now = new Date(), names = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
    var parts = [];
    for (var i = 0; i < 14; i++) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      var v = shiftAt(sh, d) || '–';
      parts.push(names[d.getDay()] + ' ' + d.getDate() + '.' + pad(d.getMonth() + 1) + ': ' + v);
    }
    return 'Najbliższe dni: ' + parts.join(' · ');
  }

  // ---------- grafik: ręczne zaznaczanie dni („pędzel”) i wklejanie listy ----------
  // Dni zaznaczone ręcznie (p.manual = {"RRRR-MM-DD": "zmiana"}) zastępują cykl; gumka przywraca dzień z cyklu.
  var SH_COLORS = ['#2f6fd6', '#2e9e4f', '#b3412e', '#8e44ad', '#c27c0e', '#16a085', '#d35400', '#c2185b', '#5d4037', '#00838f', '#6a8f1f', '#3949ab', '#ad1457', '#7f8c8d'];
  var MONTHS = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień',
    'Październik', 'Listopad', 'Grudzień'];
  function isFree(l) { return /^wolne$/i.test(l || ''); }
  function shLabels(p) {  // ta sama kolejność (a więc i kolory) co w kiosku: cykl, potem ręczne dni wg daty
    var seen = [], cyc = p.cycle || [], man = p.manual || {}, mk = [], i;
    for (i = 0; i < cyc.length; i++) if (cyc[i] && !isFree(cyc[i]) && seen.indexOf(cyc[i]) < 0) seen.push(cyc[i]);
    for (var d in man) if (man.hasOwnProperty(d)) mk.push(d);
    mk.sort();
    for (i = 0; i < mk.length; i++) if (!isFree(man[mk[i]]) && seen.indexOf(man[mk[i]]) < 0) seen.push(man[mk[i]]);
    return seen;
  }
  function shColor(labs, l) { var k = labs.indexOf(l); return isFree(l) || !l || k < 0 ? '' : SH_COLORS[k % SH_COLORS.length]; }

  var PAINT = null;  // otwarty edytor: { get, title, brush, month, undo, extra }
  function openPaint(get, title) {
    var now = new Date();
    PAINT = { get: get, title: title, brush: null, month: new Date(now.getFullYear(), now.getMonth(), 1), undo: [], extra: [] };
    var p = get();
    if (!p.manual) p.manual = {};
    var labs = shLabels(p);
    PAINT.brush = labs.length ? labs[0] : 'wolne';
    var ov = el('div', { 'class': 'sp-ov', id: 'sp-ov' });
    document.body.appendChild(ov);
    document.body.style.overflow = 'hidden';
    paintRender();
  }
  function closePaint() {
    var ov = $('sp-ov');
    if (ov) ov.parentNode.removeChild(ov);
    document.body.style.overflow = '';
    PAINT = null;
    preview(); renderMore();
  }
  function paintSnap() {
    var p = PAINT.get();
    PAINT.undo.push(JSON.stringify(p.manual || {}));
    if (PAINT.undo.length > 50) PAINT.undo.shift();
  }
  function paintRender() {
    var ov = $('sp-ov'), p = PAINT.get();
    ov.innerHTML = '';
    var box = el('div', { 'class': 'sp-box' });
    ov.appendChild(box);
    var top = el('div', { 'class': 'sp-top' });
    top.appendChild(el('b', {}, '🗓 ' + PAINT.title));
    top.appendChild(button('Gotowe', closePaint, 'mini'));
    box.appendChild(top);
    box.appendChild(el('p', { 'class': 'hint' }, 'Wybierz zmianę, potem dotykaj dni w kalendarzu (możesz przeciągać palcem po kilku dniach). ' +
      'Ponowne dotknięcie tą samą zmianą usuwa zaznaczenie. Zaznaczone dni zastępują cykl; „Gumka” przywraca dzień z cyklu.'));

    // paleta
    var labs = shLabels(p), pal = el('div', { 'class': 'sp-pal' }), opts = labs.slice(), i;
    for (i = 0; i < PAINT.extra.length; i++) if (opts.indexOf(PAINT.extra[i]) < 0) opts.push(PAINT.extra[i]);
    if (PAINT.brush && PAINT.brush !== '\u0000' && !isFree(PAINT.brush) && opts.indexOf(PAINT.brush) < 0) opts.push(PAINT.brush);
    opts.push('wolne');
    var all = opts.slice(0, opts.length - 1);  // nowe zmiany (jeszcze nie w grafiku) dostają kolejne wolne kolory
    for (i = 0; i < opts.length; i++) (function (l) {
      var b = button(l, function () { PAINT.brush = l; paintRender(); }, 'sp-chip' + (PAINT.brush === l ? ' on' : ''));
      var c = shColor(all, l);
      if (c) { b.style.background = c; b.style.color = '#fff'; }
      pal.appendChild(b);
    })(opts[i]);
    pal.appendChild(button('+ inna zmiana', function () {
      var v = window.prompt('Nazwa zmiany (do 30 znaków), np. „12h dzień”, „urlop”, „L4”:', '');
      v = (v || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').replace(/^ | $/g, '').slice(0, 30);
      if (!v) return;
      if (PAINT.extra.indexOf(v) < 0) PAINT.extra.push(v);
      PAINT.brush = v; paintRender();
    }, 'sp-chip'));
    pal.appendChild(button('🧽 Gumka', function () { PAINT.brush = '\u0000'; paintRender(); }, 'sp-chip' + (PAINT.brush === '\u0000' ? ' on' : '')));
    box.appendChild(pal);

    // miesiąc
    var m = PAINT.month, nav = el('div', { 'class': 'sp-nav' });
    nav.appendChild(button('◀', function () { PAINT.month = new Date(m.getFullYear(), m.getMonth() - 1, 1); paintRender(); }, 'mini'));
    nav.appendChild(el('span', { 'class': 'sp-month' }, MONTHS[m.getMonth()] + ' ' + m.getFullYear()));
    nav.appendChild(button('▶', function () { PAINT.month = new Date(m.getFullYear(), m.getMonth() + 1, 1); paintRender(); }, 'mini'));
    var now = new Date();
    if (m.getFullYear() !== now.getFullYear() || m.getMonth() !== now.getMonth())
      nav.appendChild(button('Dziś', function () { PAINT.month = new Date(now.getFullYear(), now.getMonth(), 1); paintRender(); }, 'mini'));
    box.appendChild(nav);
    var grid = el('div', { 'class': 'sp-grid', id: 'sp-grid' });
    box.appendChild(grid);
    var sum = el('p', { 'class': 'hint', id: 'sp-sum' });
    box.appendChild(sum);
    paintGrid();
    paintBind(grid);

    var act = el('div', { 'class': 'sp-act' });
    act.appendChild(button('↶ Cofnij', function () {
      if (!PAINT.undo.length) return;
      PAINT.get().manual = JSON.parse(PAINT.undo.pop()); changed(); paintRender();
    }, 'mini'));
    act.appendChild(button('Wyczyść ten miesiąc', function () {
      var pp = PAINT.get(), pre = ymd(m).slice(0, 8), n = 0, k;
      for (k in pp.manual) if (pp.manual.hasOwnProperty(k) && k.slice(0, 8) === pre) n++;
      if (!n) return;
      paintSnap();
      for (k in pp.manual) if (pp.manual.hasOwnProperty(k) && k.slice(0, 8) === pre) delete pp.manual[k];
      changed(); paintRender();
    }, 'mini'));
    act.appendChild(button('Wyczyść wszystkie zaznaczone', function () {
      if (!manCount(PAINT.get()) || !confirm('Usunąć wszystkie ręcznie zaznaczone dni? Zostanie sam cykl.')) return;
      paintSnap(); PAINT.get().manual = {}; changed(); paintRender();
    }, 'mini'));
    box.appendChild(act);

    // wklejanie listy
    var det = el('details', { 'class': 'sp-paste' });
    if (PAINT.msg) det.open = true;
    det.appendChild(el('summary', {}, '📋 Wklej grafik jako listę'));
    det.appendChild(el('p', { 'class': 'hint' }, 'Jeden wiersz = data (albo zakres dat) i zmiana, np. „08.01.2027 noc”, „12.01–16.01 1zm”, ' +
      '„urlop: 20.01, 21.01, 22.01”. Rok można pominąć. Grafik ze zdjęcia lub PDF: poproś ChatGPT, Gemini albo Claude: ' +
      '„Wypisz z tego grafiku moje dni pracy, po jednym w wierszu: DD.MM.RRRR zmiana. Bez komentarzy.”'));
    var ta = el('textarea', { rows: '5', placeholder: '08.01.2027 noc\n12.01–16.01 1zm\nurlop: 20.01, 21.01' });
    det.appendChild(ta);
    var res = el('p', { 'class': 'hint' }, PAINT.msg || '');
    det.appendChild(button('Wczytaj', function () {
      var r = parseShiftList(ta.value), pp = PAINT.get(), first = '';
      if (!r.days.length) { res.innerHTML = ''; res.appendChild(document.createTextNode('Nie znaleziono dat. Przykład wiersza: „08.01.2027 noc”.')); return; }
      paintSnap();
      for (var j = 0; j < r.days.length; j++) { pp.manual[r.days[j][0]] = r.days[j][1]; if (!first || r.days[j][0] < first) first = r.days[j][0]; }
      changed();
      var f = first.split('-');
      PAINT.month = new Date(+f[0], f[1] - 1, 1);
      PAINT.msg = 'Wczytano ' + r.days.length + ' dni (od ' + f[2] + '.' + f[1] + '.' + f[0] + ') – sprawdź je w kalendarzu powyżej.' +
        (r.bad.length ? ' Pominięte wiersze (' + r.bad.length + '): ' + r.bad.slice(0, 5).join(' | ') : '');
      paintRender();
    }, 'mini'));
    det.appendChild(res);
    box.appendChild(det);
  }
  function paintGrid() {
    var grid = $('sp-grid'), p = PAINT.get(), m = PAINT.month, labs = shLabels(p), today = ymd(new Date());
    grid.innerHTML = '';
    var hd = ['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'], i;
    for (i = 0; i < 7; i++) grid.appendChild(el('div', { 'class': 'sp-hd' }, hd[i]));
    var lead = (m.getDay() + 6) % 7;
    for (i = 0; i < lead; i++) grid.appendChild(el('div', { 'class': 'sp-cell sp-empty' }));
    var days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate(), cnt = {}, order = [];
    for (var d = 1; d <= days; d++) {
      var date = new Date(m.getFullYear(), m.getMonth(), d), key = ymd(date);
      var man = p.manual && p.manual[key], lab = man || cycleAt(p, date), c = shColor(labs, lab);
      var cell = el('div', { 'class': 'sp-cell' + (man ? ' sp-man' : '') + (key === today ? ' sp-today' : ''), 'data-d': key });
      cell.appendChild(el('div', { 'class': 'sp-day' }, d));
      var tag = el('div', { 'class': 'sp-lab' + (c ? '' : ' sp-off') }, lab || '');
      if (c) tag.style.background = c;
      cell.appendChild(tag);
      grid.appendChild(cell);
      if (lab) { if (!cnt[lab]) { cnt[lab] = 0; order.push(lab); } cnt[lab]++; }
    }
    var parts = [];
    for (i = 0; i < order.length; i++) parts.push(order[i] + ': ' + cnt[order[i]]);
    var sum = $('sp-sum');
    sum.innerHTML = '';
    sum.appendChild(document.createTextNode((parts.length ? 'W tym miesiącu – ' + parts.join(' · ') : 'Brak zmian w tym miesiącu.') +
      ' Dni z obwódką = zaznaczone ręcznie (ręcznie: ' + manCount(p) + ').'));
  }
  function paintBind(grid) {
    var drag = null;  // { mode: 'set' | 'del', done: {} }
    function cellAt(x, y) {
      var t = document.elementFromPoint(x, y);
      while (t && t !== grid) { if (t.getAttribute && t.getAttribute('data-d')) return t.getAttribute('data-d'); t = t.parentNode; }
      return '';
    }
    function apply(key) {
      if (!key || drag.done[key]) return;
      drag.done[key] = 1;
      var p = PAINT.get();
      if (drag.mode === 'del') delete p.manual[key]; else p.manual[key] = PAINT.brush;
      changed(); paintGrid();
    }
    function start(x, y) {
      var key = cellAt(x, y);
      if (!key) return false;
      var p = PAINT.get(), erase = PAINT.brush === '\u0000';
      paintSnap();
      drag = { mode: erase || p.manual[key] === PAINT.brush ? 'del' : 'set', done: {} };
      apply(key);
      return true;
    }
    function move(x, y) { if (drag) apply(cellAt(x, y)); }
    function end() {
      if (!drag) return;
      var newLab = drag.mode === 'set' && PAINT.extra.indexOf(PAINT.brush) >= 0;
      drag = null;
      if (newLab) paintRender();  // nowa zmiana trafiła do grafiku – odśwież kolory palety
    }
    if (window.PointerEvent) {
      grid.addEventListener('pointerdown', function (e) {
        if (start(e.clientX, e.clientY)) { e.preventDefault(); try { grid.setPointerCapture(e.pointerId); } catch (x) {} }
      });
      grid.addEventListener('pointermove', function (e) { move(e.clientX, e.clientY); });
      grid.addEventListener('pointerup', end);
      grid.addEventListener('pointercancel', end);
    } else {
      grid.addEventListener('touchstart', function (e) { var t = e.touches[0]; if (start(t.clientX, t.clientY)) e.preventDefault(); });
      grid.addEventListener('touchmove', function (e) { var t = e.touches[0]; move(t.clientX, t.clientY); e.preventDefault(); });
      grid.addEventListener('touchend', end);
      grid.addEventListener('mousedown', function (e) { if (start(e.clientX, e.clientY)) e.preventDefault(); });
      grid.addEventListener('mousemove', function (e) { move(e.clientX, e.clientY); });
      document.addEventListener('mouseup', end);
    }
  }
  // „08.01.2027 noc”, „12.01–16.01 1zm”, „urlop: 20.01, 21.01”, „2027-01-08 noc” -> [[RRRR-MM-DD, zmiana], …]
  function parseShiftList(text) {
    var out = [], bad = [], lines = String(text || '').split(/\r?\n/), now = new Date();
    var lo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 60);
    var DRX = /(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})[.\/](\d{1,2})(?:[.\/](\d{2,4}))?\.?/g;
    var WD = /^(pn|pon|poniedziałek|wt|wto|wtorek|śr|sr|środa|sroda|cz|czw|czwartek|pt|pią|pia|piątek|piatek|sb|sob|sobota|nd|ndz|nie|niedz|niedziela)\b\.?\s*/i;
    function mk(y, mo, d, yearGiven) {
      var dt = new Date(y, mo - 1, d);
      if (dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
      if (!yearGiven && dt < lo) dt = new Date(y + 1, mo - 1, d);  // bez roku: najbliższy taki dzień
      return dt;
    }
    for (var i = 0; i < lines.length && i < 3000; i++) {
      var line = lines[i].replace(/^[\s\-*•]+/, '').replace(/\s+$/, '');
      if (!line) continue;
      var dates = [], m, prevEnd = -1, rangeFrom = null, rest = line;
      DRX.lastIndex = 0;
      while ((m = DRX.exec(line))) {
        var dt, given;
        if (m[1]) { given = true; dt = mk(+m[1], +m[2], +m[3], true); }
        else {
          var y = m[6] ? +m[6] : now.getFullYear();
          if (m[6] && m[6].length === 2) y += 2000;
          given = !!m[6]; dt = mk(y, +m[5], +m[4], given);
        }
        if (!dt) continue;
        var between = prevEnd >= 0 ? line.slice(prevEnd, m.index) : '';
        if (rangeFrom && /^\s*(-|–|—|do)\s*$/.test(between)) {  // zakres „od – do”
          var from = rangeFrom;
          if (!given && dt < from) dt = new Date(dt.getFullYear() + 1, dt.getMonth(), dt.getDate());
          for (var k = 1, x = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1); x <= dt && k <= 62;
               k++, x = new Date(x.getFullYear(), x.getMonth(), x.getDate() + 1)) dates.push(x);
          rangeFrom = null;
        } else { dates.push(dt); rangeFrom = dt; }
        prevEnd = m.index + m[0].length;
        rest = rest.replace(m[0], ' ');
      }
      var lab = rest.replace(/(\s|^)(-|–|—|do)(\s|$)/g, ' ').replace(/[,;:|]+/g, ' ').replace(/\s+/g, ' ').replace(/^ | $/g, '');
      lab = lab.replace(WD, '').replace(/[<>]/g, '').slice(0, 30);
      if (/^(w|x|-|–)$/i.test(lab)) lab = 'wolne';
      if (!dates.length || !lab) { bad.push(line.slice(0, 40)); continue; }
      for (k = 0; k < dates.length; k++) out.push([ymd(dates[k]), lab]);
    }
    return { days: out, bad: bad };
  }
  $('ap-sh-icon').oninput = $('ap-sh-name').oninput = $('ap-sh-start').onchange = $('ap-sh-cycle').oninput = $('ap-sh-main').onchange = $('ap-sh-days').onchange = function () { readShift(); preview(); changed(); };
  $('ap-sh-p4').onclick = function () { $('ap-sh-cycle').value = PRESETS.p4.join(', '); readShift(); preview(); changed(); };
  $('ap-sh-p21').onclick = function () { $('ap-sh-cycle').value = PRESETS.p21.join(', '); readShift(); preview(); changed(); };
  function shName(p) { return ((p.icon || '') + ' ' + (p.name || '')).replace(/^ +| +$/g, ''); }
  if ($('ap-sh-paint')) $('ap-sh-paint').onclick = function () {
    readShift(); openPaint(function () { return A.shift; }, shName(A.shift) || 'Mój grafik');
  };

  // ---------- Smart Home ----------
  function renderHome() {
    var box = $('ap-home'); box.innerHTML = '';
    if (!A.home.length) box.appendChild(el('p', { 'class': 'hint' }, 'Brak przycisków.'));
    for (var i = 0; i < A.home.length; i++) (function (b, idx) {
      var card = el('div', { 'class': 'ap-card' });
      var r1 = el('div', { 'class': 'row' });
      var ic = el('input', { maxlength: '8', value: b.icon || '', placeholder: '💡', 'class': 'icon-in' });
      ic.oninput = function () { b.icon = ic.value; changed(); };
      var li = el('label', { 'class': 'icon-l' }, 'Ikona'); li.appendChild(ic);
      var lb = el('input', { maxlength: '40', value: b.label || '', placeholder: 'np. Brama – otwórz' });
      lb.oninput = function () { b.label = lb.value; changed(); };
      var ll = el('label', {}, 'Opis'); ll.appendChild(lb);
      r1.appendChild(li); r1.appendChild(ll);
      card.appendChild(r1);
      var u = el('input', { value: b.url || '', placeholder: 'https://…', inputmode: 'url' });
      u.oninput = function () { b.url = u.value; changed(); };
      var lu = el('label', {}, 'Link wywołania'); lu.appendChild(u);
      card.appendChild(lu);
      var r2 = el('div', { 'class': 'row' });
      var m = el('select', {});
      m.appendChild(el('option', { value: 'GET' }, 'GET (zwykłe otwarcie linku)'));
      m.appendChild(el('option', { value: 'POST' }, 'POST'));
      m.value = b.method || 'GET';
      m.onchange = function () { b.method = m.value; changed(); };
      var lm = el('label', {}, 'Metoda'); lm.appendChild(m);
      r2.appendChild(lm);
      card.appendChild(r2);
      var cf = el('input', { type: 'checkbox' }); cf.checked = !!b.confirm;
      cf.onchange = function () { b.confirm = cf.checked; changed(); };
      var lc = el('label', { 'class': 'check' }); lc.appendChild(cf); lc.appendChild(document.createTextNode(' wymagaj potwierdzenia (drugie dotknięcie)'));
      card.appendChild(lc);
      var res = el('span', { 'class': 'hint' });
      card.appendChild(button('▶ Wywołaj teraz', function () {
        if (dirty) { flash('Najpierw kliknij Zapisz.', true); return; }
        res.innerHTML = ' …';
        KalAuth.api('POST', '/api/home/' + idx, {}, function (st, d) {
          res.innerHTML = '';
          res.appendChild(document.createTextNode(st === 200 ? ' ✓ OK (' + d.status + ')' : ' ✗ ' + (d.message || 'błąd')));
        });
      }));
      card.appendChild(button('Usuń', function () { A.home.splice(idx, 1); changed(); renderHome(); }, 'kal-link'));
      card.appendChild(res);
      box.appendChild(card);
    })(A.home[i], i);
  }
  $('ap-home-add').onclick = function () {
    A.home.push({ icon: '💡', label: '', url: '', method: 'GET', confirm: false });
    changed(); renderHome();
  };

  // ---------- kamery ----------
  var CAM_TYPES = [['image', 'Zdjęcie odświeżane co kilka sekund (najlżejsze)'], ['mjpeg', 'Strumień MJPEG'],
    ['hls', 'Strumień HLS (.m3u8)'], ['page', 'Strona z podglądem (go2rtc, Home Assistant…)']];
  function renderCams() {
    var box = $('ap-cams');
    if (!box) return;
    if (!A.cameras) A.cameras = [];
    box.innerHTML = '';
    $('ap-cam-main').checked = A.camera_main === true;
    if (!A.cameras.length) box.appendChild(el('p', { 'class': 'hint' }, 'Brak kamer.'));
    for (var i = 0; i < A.cameras.length; i++) (function (c, idx) {
      var card = el('div', { 'class': 'ap-card' });
      var n = el('input', { maxlength: '40', value: c.name || '', placeholder: 'np. Brama' });
      n.oninput = function () { c.name = n.value; changed(); };
      var ln = el('label', {}, 'Nazwa'); ln.appendChild(n);
      var u = el('input', { value: c.url || '', placeholder: 'https://…', inputmode: 'url' });
      u.oninput = function () { c.url = u.value; changed(); };
      var lu = el('label', {}, 'Adres podglądu (https)'); lu.appendChild(u);
      var t = el('select', {});
      for (var k = 0; k < CAM_TYPES.length; k++) t.appendChild(el('option', { value: CAM_TYPES[k][0] }, CAM_TYPES[k][1]));
      t.value = c.type || 'image';
      var lt = el('label', {}, 'Rodzaj'); lt.appendChild(t);
      var rf = el('select', {});
      var R = [3, 5, 10, 30, 60];
      for (k = 0; k < R.length; k++) rf.appendChild(el('option', { value: String(R[k]) }, 'co ' + R[k] + ' s'));
      rf.value = String(c.refresh || 10);
      rf.onchange = function () { c.refresh = +rf.value; changed(); };
      var lr = el('label', {}, 'Odświeżanie'); lr.appendChild(rf);
      lr.style.display = (c.type || 'image') === 'image' ? '' : 'none';
      t.onchange = function () { c.type = t.value; lr.style.display = t.value === 'image' ? '' : 'none'; changed(); };
      card.appendChild(ln); card.appendChild(lu);
      var row = el('div', { 'class': 'row' }); row.appendChild(lt); row.appendChild(lr); card.appendChild(row);
      var prev = el('div', { 'class': 'cam-prev hidden' });
      card.appendChild(button('👁 Podgląd', function () {
        prev.innerHTML = '';
        if (prev.className.indexOf('hidden') < 0) { prev.className = 'cam-prev hidden'; return; }
        if (!/^https:\/\//.test(c.url || '')) { flash('Adres musi zaczynać się od https://', true); return; }
        var m, ty = c.type || 'image';
        if (ty === 'page') m = el('iframe', { src: c.url, referrerpolicy: 'no-referrer' });
        else if (ty === 'hls') { m = el('video', { src: c.url, controls: '', playsinline: '' }); m.muted = true; try { m.play(); } catch (e) {} }
        else { m = el('img', { src: c.url + (ty === 'image' ? (c.url.indexOf('?') >= 0 ? '&' : '?') + '_kal=' + Date.now() : ''), referrerpolicy: 'no-referrer' });
          m.onerror = function () { flash('Nie udało się wczytać obrazu – sprawdź adres i rodzaj.', true); }; }
        prev.appendChild(m); prev.className = 'cam-prev';
      }, 'mini'));
      card.appendChild(button('Usuń', function () { A.cameras.splice(idx, 1); changed(); renderCams(); }, 'kal-link'));
      card.appendChild(prev);
      box.appendChild(card);
    })(A.cameras[i], i);
  }
  if ($('ap-cam-add')) $('ap-cam-add').onclick = function () {
    if (!A.cameras) A.cameras = [];
    if (A.cameras.length >= 4) { flash('Najwyżej 4 kamery.', true); return; }
    A.cameras.push({ name: '', url: '', type: 'image', refresh: 10 }); changed(); renderCams();
  };
  if ($('ap-cam-main')) $('ap-cam-main').onchange = function () { A.camera_main = this.checked; changed(); };

  // ---------- kalendarze ----------
  function renderIcs() {
    var box = $('ap-ics'); box.innerHTML = '';
    $('ap-ev-main').checked = A.events_main !== false;
    $('ap-ev-tom').checked = A.events_tomorrow === true;
    $('ap-ev-tom').disabled = !$('ap-ev-main').checked;
    $('ap-ev-hol').checked = A.events_holidays !== false;
    $('ap-ev-gar').checked = A.events_garbage === true;
    $('ap-ev-card').checked = A.events_card === true;
    $('ap-ev-days').value = String(A.events_days || 14);
    for (var i = 0; i < A.ics.length; i++) (function (c, idx) {
      var card = el('div', { 'class': 'ap-card' });
      var n = el('input', { maxlength: '40', value: c.name || '', placeholder: 'np. Rodzina' });
      n.oninput = function () { c.name = n.value; changed(); };
      var ln = el('label', {}, 'Nazwa'); ln.appendChild(n);
      var u = el('input', { value: c.url || '', placeholder: 'https://calendar.google.com/calendar/ical/…/basic.ics' });
      u.oninput = function () { c.url = u.value; changed(); };
      var lu = el('label', {}, 'Tajny adres iCal'); lu.appendChild(u);
      card.appendChild(ln); card.appendChild(lu);
      card.appendChild(button('Usuń', function () { A.ics.splice(idx, 1); changed(); renderIcs(); }, 'kal-link'));
      box.appendChild(card);
    })(A.ics[i], i);
  }
  $('ap-ev-main').onchange = function () { A.events_main = this.checked; $('ap-ev-tom').disabled = !this.checked; changed(); };
  $('ap-ev-tom').onchange = function () { A.events_tomorrow = this.checked; changed(); };
  $('ap-ev-hol').onchange = function () { A.events_holidays = this.checked; changed(); };
  $('ap-ev-gar').onchange = function () { A.events_garbage = this.checked; changed(); };
  $('ap-ev-card').onchange = function () { A.events_card = this.checked; changed(); };
  $('ap-ev-shift').onchange = function () { A.events_shift = this.checked; changed(); };
  $('ap-ev-days').onchange = function () { A.events_days = +this.value; changed(); };
  $('ap-ics-add').onclick = function () {
    if (A.ics.length >= 5) { flash('Najwyżej 5 kalendarzy.', true); return; }
    A.ics.push({ name: '', url: '' }); changed(); renderIcs();
  };
  $('ap-ics-test').onclick = function () {
    if (dirty) { flash('Najpierw kliknij Zapisz.', true); return; }
    var out = $('ap-ics-result'); out.innerHTML = 'Pobieram…';
    KalAuth.api('GET', '/api/events?_=' + Date.now(), null, function (st, d) {
      out.innerHTML = '';
      if (st !== 200) { out.appendChild(document.createTextNode('✗ Błąd.')); return; }
      var t = '✓ Wydarzeń w najbliższym miesiącu: ' + d.items.length + '.';
      if (d.items.length) t += ' Najbliższe: ' + d.items[0].date + ' – ' + d.items[0].title;
      if (d.errors && d.errors.length) t += ' ✗ Nie udało się pobrać: ' + d.errors.join(', ') + ' (sprawdź link).';
      out.appendChild(document.createTextNode(t));
    });
  };

  // ---------- notatki: kategorie ----------
  function renderMemo() {
    var box = $('ap-memo-tags');
    if (!box) return;
    if (!A.memo_tags) A.memo_tags = [];
    $('ap-memo-main').checked = A.memo_main === true;
    if (!A.memo_main_tags) A.memo_main_tags = [];
    $('ap-memo-all').checked = A.memo_main_all !== false;
    $('ap-memo-sel').checked = A.memo_main_all === false;
    memoPick();
    box.innerHTML = '';
    if (!A.memo_tags.length) box.appendChild(el('p', { 'class': 'hint' }, 'Brak kategorii – notatki będą bez oznaczeń.'));
    for (var i = 0; i < A.memo_tags.length; i++) (function (t, idx) {
      var row = el('div', { 'class': 'row memo-tag' });
      var ic = el('input', { maxlength: '8', value: t.icon || '', placeholder: '📌' });
      ic.oninput = function () { t.icon = ic.value; changed(); memoPick(); };
      var li = el('label', {}, 'Ikona'); li.appendChild(ic);
      var nm = el('input', { maxlength: '20', value: t.name || '', placeholder: 'np. Zakupy' });
      nm.oninput = function () { t.name = nm.value; changed(); memoPick(); };
      var ln = el('label', {}, 'Nazwa'); ln.appendChild(nm);
      row.appendChild(li); row.appendChild(ln);
      row.appendChild(button('Usuń', function () {
        var k = A.memo_main_tags.indexOf(t.id);
        if (k >= 0) A.memo_main_tags.splice(k, 1);
        A.memo_tags.splice(idx, 1); changed(); renderMemo();
      }, 'kal-link'));
      box.appendChild(row);
    })(A.memo_tags[i], i);
  }
  function memoPick() {  // które kategorie na karcie ekranu głównego (gdy „tylko wybrane”)
    var box = $('ap-memo-pick');
    if (!box) return;
    box.innerHTML = '';
    var off = !A.memo_main || A.memo_main_all !== false;
    $('ap-memo-all').disabled = $('ap-memo-sel').disabled = !A.memo_main;
    var list = A.memo_tags.concat([{ id: 'none', icon: '', name: 'bez kategorii' }]);
    for (var i = 0; i < list.length; i++) (function (t) {
      if (!t.id) return;
      var lab = el('label', { 'class': 'check' }), cb = el('input', { type: 'checkbox' });
      cb.checked = A.memo_main_tags.indexOf(t.id) >= 0;
      cb.disabled = off;
      cb.onchange = function () {
        var k = A.memo_main_tags.indexOf(t.id);
        if (cb.checked && k < 0) A.memo_main_tags.push(t.id);
        if (!cb.checked && k >= 0) A.memo_main_tags.splice(k, 1);
        changed();
      };
      lab.appendChild(cb); lab.appendChild(document.createTextNode(' ' + ((t.icon ? t.icon + ' ' : '') + (t.name || '…'))));
      box.appendChild(lab);
    })(list[i]);
  }
  function memoId() {  // id nowej kategorii od razu (żeby można ją było zaznaczyć przed zapisem)
    var s = '';
    while (s.length < 8) s += Math.floor(Math.random() * 36).toString(36);
    return s;
  }
  if ($('ap-memo-main')) $('ap-memo-main').onchange = function () { A.memo_main = this.checked; changed(); memoPick(); };
  if ($('ap-memo-all')) $('ap-memo-all').onchange = function () { A.memo_main_all = true; changed(); memoPick(); };
  if ($('ap-memo-sel')) $('ap-memo-sel').onchange = function () { A.memo_main_all = false; changed(); memoPick(); };
  if ($('ap-memo-add')) $('ap-memo-add').onclick = function () {
    if (!A.memo_tags) A.memo_tags = [];
    if (A.memo_tags.length >= 12) { flash('Najwyżej 12 kategorii.', true); return; }
    A.memo_tags.push({ id: memoId(), icon: '', name: '' }); changed(); renderMemo();
  };

  // ---------- zapis ----------
  function save(cb) {
    if (!A) { if (cb) cb(true); return; }
    readShift();
    for (var i = 0; i < A.home.length; i++) if (!/^https?:\/\//.test(A.home[i].url || '')) {
      flash('Smart Home: przycisk „' + (A.home[i].label || i + 1) + '” nie ma poprawnego linku (http/https).', true);
      if (cb) cb(false); return;
    }
    for (i = 0; i < A.ics.length; i++) if (!/^(https|webcal):\/\//.test(A.ics[i].url || '')) {
      flash('Kalendarz „' + (A.ics[i].name || i + 1) + '”: link musi zaczynać się od https://', true);
      if (cb) cb(false); return;
    }
    KalAuth.api('POST', '/api/apps', A, function (st, d) {
      if (st === 200) { A = clone(d.apps); dirty = false; renderAll(); }
      else flash(d.message || 'Nie udało się zapisać kafelków.', true);
      if (cb) cb(st === 200);
    });
  }
  function renderAll() { renderTiles(); radioBox(); renderAlarms(); renderStations(); renderShift(); renderHome(); renderIcs(); renderCams(); renderMemo(); }

  // „Odśwież aplikację” – w zainstalowanej aplikacji nie ma przycisku przeładowania przeglądarki.
  // Czyści pamięć podręczną (service worker pobierze wszystko na nowo) i przeładowuje stronę.
  var rl = $('app-reload');
  if (rl) rl.onclick = function () {
    var info = $('save-info');
    if ((dirty || (info && /Niezapisane/.test(info.innerHTML))) &&
        !confirm('Masz niezapisane zmiany – odświeżyć bez zapisywania?')) return;
    rl.disabled = true; rl.innerHTML = '⏳ Odświeżam…';
    var done = false;
    function go() { if (done) return; done = true; location.reload(); }
    setTimeout(go, 4000);  // gdyby coś się zawiesiło
    try {
      var p = window.caches ? caches.keys().then(function (keys) {
        return Promise.all(keys.map(function (k) { return caches['delete'](k); }));
      }) : Promise.resolve();
      p.then(function () {
        if (!navigator.serviceWorker || !navigator.serviceWorker.getRegistration) return null;
        return navigator.serviceWorker.getRegistration().then(function (r) { return r && r.update(); });
      }).then(go, go);
    } catch (e) { go(); }
  };

  return { fill: fill, save: save, dirty: function () { return dirty; } };
})();
