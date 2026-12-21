/* Wersja mobilna kalendarza (/m): Dziś, Kalendarz (wpisy), Notatki, Grafik, Więcej (śmieci, pogoda, zdjęcia,
   oferty, ustawienia). ES5. Logowanie: ten sam token co kalendarz (kal_token), e-mailem albo kodem QR z kiosku
   (/m#c=KOD → /api/mobile/redeem). Dane: /api/data, /api/weather, /api/notes, /api/memos, /api/events, /api/warnings. */
(function () {
  'use strict';
  var A = KalAuth;
  function $(id) { return document.getElementById(id); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function parseYmd(s) { var p = s.split('-'); return new Date(+p[0], p[1] - 1, +p[2]); }
  function hm(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.appendChild(document.createTextNode(text));
    return e;
  }
  function btn(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; }
  function store(k, v) { A.store(k, v); }
  function load(k) { return A.load(k); }
  function cacheGet(k) { try { return JSON.parse(load(k)); } catch (e) { return null; } }

  var DAYS = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
  var DSH = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
  var MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień',
    'październik', 'listopad', 'grudzień'];
  var MGEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września',
    'października', 'listopada', 'grudnia'];
  function dayLabel(key) {
    var d = parseYmd(key), t = ymd(new Date()), j = ymd(addDays(new Date(), 1));
    var base = d.getDate() + ' ' + MGEN[d.getMonth()];
    return key === t ? 'Dziś, ' + base : key === j ? 'Jutro, ' + base : DAYS[d.getDay()] + ', ' + base;
  }

  // ───────── stan ─────────
  var data = cacheGet('m_data'), weather = cacheGet('m_weather'), notes = cacheGet('kal_notes') || [],
    memos = cacheGet('kal_memos') || [], events = cacheGet('m_events'), warns = null, warnArea = '';
  var tab = load('m_tab') || 'dzis', sub = null;
  var calOff = 0, calPick = ymd(new Date()), shOff = 0, shWho = -1, memoTag = 'all', wxDay = 0;
  var dataAt = 0;
  var dom = cacheGet('kal_tuya'), domMsg = {}, domBusy = false, domTimer = null;  // Smart Life (Tuya): wybrane urządzenia i sceny; domMsg – chwilowe napisy na przyciskach

  // ───────── święta (jak w kiosku) ─────────
  var holCache = {};
  function easter(y) {
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
      g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
      l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, mo - 1, da);
  }
  function holidays(y) {
    if (holCache[y]) return holCache[y];
    var h = {};
    function add(d, name, free) { h[ymd(d)] = { name: name, free: !!free }; }
    function fix(mo, d, name, free) { add(new Date(y, mo - 1, d), name, free); }
    fix(1, 1, 'Nowy Rok', 1); fix(1, 6, 'Trzech Króli', 1);
    fix(1, 21, 'Dzień Babci'); fix(1, 22, 'Dzień Dziadka'); fix(2, 14, 'Walentynki');
    fix(3, 8, 'Dzień Kobiet'); fix(4, 1, 'Prima aprilis');
    fix(5, 1, 'Święto Pracy', 1); fix(5, 2, 'Dzień Flagi'); fix(5, 3, 'Święto Konstytucji 3 Maja', 1);
    fix(5, 26, 'Dzień Matki'); fix(6, 1, 'Dzień Dziecka'); fix(6, 23, 'Dzień Ojca');
    fix(8, 15, 'Wniebowzięcie NMP / Święto Wojska Polskiego', 1);
    fix(9, 30, 'Dzień Chłopaka'); fix(10, 14, 'Dzień Nauczyciela');
    fix(11, 1, 'Wszystkich Świętych', 1); fix(11, 2, 'Zaduszki');
    fix(11, 11, 'Narodowe Święto Niepodległości', 1); fix(11, 29, 'Andrzejki (wieczór)');
    fix(12, 6, 'Mikołajki'); fix(12, 24, 'Wigilia', y >= 2025);
    fix(12, 25, 'Boże Narodzenie', 1); fix(12, 26, 'Drugi dzień Bożego Narodzenia', 1);
    fix(12, 31, 'Sylwester');
    var e = easter(y);
    add(addDays(e, -52), 'Tłusty czwartek'); add(addDays(e, -46), 'Środa Popielcowa');
    add(addDays(e, -7), 'Niedziela Palmowa'); add(addDays(e, -2), 'Wielki Piątek');
    add(e, 'Wielkanoc', 1); add(addDays(e, 1), 'Poniedziałek Wielkanocny', 1);
    add(addDays(e, 49), 'Zielone Świątki', 1); add(addDays(e, 60), 'Boże Ciało', 1);
    holCache[y] = h;
    return h;
  }
  function holidayOf(key) { return holidays(+key.slice(0, 4))[key] || null; }

  // ───────── pogoda (kody WMO jak w kiosku) ─────────
  var WMO = [[[0], '☀', '☾', 'bezchmurnie'], [[1], '🌤', '☾', 'pogodnie'], [[2], '⛅', '☁', 'małe zachmurzenie'],
    [[3], '☁', '☁', 'pochmurno'], [[45, 48], '🌫', '🌫', 'mgła'], [[51, 53, 55], '🌦', '🌧', 'mżawka'],
    [[56, 57], '🌧', '🌧', 'marznąca mżawka'], [[61, 63, 65], '🌧', '🌧', 'deszcz'],
    [[66, 67], '🌧', '🌧', 'marznący deszcz'], [[71, 73, 75, 77], '❄', '❄', 'śnieg'],
    [[80, 81, 82], '🌦', '🌧', 'przelotny deszcz'], [[85, 86], '🌨', '🌨', 'przelotny śnieg'],
    [[95], '⛈', '⛈', 'burza'], [[96, 99], '⛈', '⛈', 'burza z gradem']];
  function wmo(c) {
    for (var i = 0; i < WMO.length; i++) for (var j = 0; j < WMO[i][0].length; j++) if (WMO[i][0][j] === c) return WMO[i];
    return [[], '', '', ''];
  }
  function deg(t) { return t === null || t === undefined ? '–' : (t < 0 ? '−' : '') + Math.abs(t) + '°'; }

  // ───────── grafik (jak w kiosku: ręczne dni mają pierwszeństwo przed cyklem) ─────────
  var SH_COLORS = ['#2f6fd6', '#2e9e4f', '#b3412e', '#8e44ad', '#c27c0e', '#16a085', '#d35400', '#c2185b', '#5d4037',
    '#00838f', '#6a8f1f', '#3949ab', '#ad1457', '#7f8c8d'];
  function apps() { return (data && data.apps) || {}; }
  function hasManual(p) { for (var k in p.manual || {}) if (p.manual.hasOwnProperty(k)) return true; return false; }
  function people() {
    var sh = apps().shift || {}, out = [], more = sh.more || [];
    if ((sh.start && sh.cycle && sh.cycle.length) || hasManual(sh)) out.push(sh);
    for (var i = 0; i < more.length; i++) if ((more[i].start && more[i].cycle && more[i].cycle.length) || hasManual(more[i])) out.push(more[i]);
    return out;
  }
  function pName(p, i) { return ((p.icon || '') + ' ' + (p.name || '')).replace(/^ +| +$/g, '') || (i ? 'Osoba ' + (i + 1) : 'Ja'); }
  function pMark(p) { return p.icon || p.name || ''; }
  function shiftAt(p, key) {
    var m = p.manual && p.manual[key];
    if (m) return m;
    if (!p.start || !p.cycle || !p.cycle.length) return '';
    var s = p.start.split('-'), d = parseYmd(key);
    var diff = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(+s[0], s[1] - 1, +s[2])) / 864e5);
    return diff < 0 ? '' : (p.cycle[diff % p.cycle.length] || 'wolne');
  }
  function isFree(l) { return /^wolne$/i.test(l || ''); }
  function shColor(p, l) {
    if (!l || isFree(l)) return '';
    if (!p._labs) {
      var seen = [], cyc = p.cycle || [], man = p.manual || {}, mk = [], i;
      for (i = 0; i < cyc.length; i++) if (cyc[i] && !isFree(cyc[i]) && seen.indexOf(cyc[i]) < 0) seen.push(cyc[i]);
      for (var d in man) if (man.hasOwnProperty(d)) mk.push(d);
      mk.sort();
      for (i = 0; i < mk.length; i++) if (!isFree(man[mk[i]]) && seen.indexOf(man[mk[i]]) < 0) seen.push(man[mk[i]]);
      p._labs = seen;
    }
    var k = p._labs.indexOf(l);
    return SH_COLORS[(k < 0 ? 0 : k) % SH_COLORS.length];
  }
  function shiftText(key) {
    var ppl = people(), parts = [];
    for (var i = 0; i < ppl.length; i++) {
      var l = shiftAt(ppl[i], key), m = ppl.length > 1 || pMark(ppl[i]) ? pMark(ppl[i]) : '';
      if (l) parts.push((m ? m + ' ' : '') + l);
    }
    return parts.join(', ');
  }

  // ───────── śmieci ─────────
  var GAR = { zmieszane: '#6b6b6b', plastik: '#f2c200', papier: '#2f6fd6', szklo: '#2e9e4f', bio: '#8b5a2b',
    gabaryty: '#a050c0', popiol: '#9a9a9a', elektro: '#e05a2b', platnosc: '#bbb', inne: '#777' };
  function garbage() { return (data && data.garbage) || []; }
  function garOn(key) { var g = garbage(), out = []; for (var i = 0; i < g.length; i++) if (g[i].date === key) out.push(g[i]); return out; }

  // ───────── wydarzenia z kalendarzy (ICS) i własne wpisy ─────────
  function evOn(key) {
    var out = [], it = (events && events.items) || [];
    for (var i = 0; i < it.length; i++) if (it[i].date === key) out.push(it[i]);
    return out;
  }
  function notesOn(key) { var o = []; for (var i = 0; i < notes.length; i++) if (notes[i].date === key) o.push(notes[i]); return o; }

  // ───────── pobieranie ─────────
  function say(t) { $('msync').innerHTML = ''; $('msync').appendChild(document.createTextNode(t || '')); }
  function loadAll(force) {
    if (!force && Date.now() - dataAt < 60000) return;
    dataAt = Date.now();
    say('⟳');
    A.api('GET', '/api/data?_=' + Date.now(), null, function (st, d) {
      if (st === 401) { showLogin(); return; }
      if (st !== 200) { say(st ? 'błąd ' + st : 'offline'); render(); return; }
      data = d; store('m_data', JSON.stringify(d)); say('');
      $('mnav').className = '';
      render();
      A.api('GET', '/api/notes?_=' + Date.now(), null, function (s2, r) { if (s2 === 200) { notes = r.items || []; store('kal_notes', JSON.stringify(notes)); render(); } });
      A.api('GET', '/api/memos?_=' + Date.now(), null, function (s2, r) { if (s2 === 200) { memos = r.items || []; store('kal_memos', JSON.stringify(memos)); render(); } });
      A.api('GET', '/api/weather?_=' + Date.now(), null, function (s2, r) { if (s2 === 200 && r && r.days) { weather = r; store('m_weather', JSON.stringify(r)); render(); } });
      A.api('GET', '/api/warnings?_=' + Date.now(), null, function (s2, r) { if (s2 === 200) { warns = r.items || []; warnArea = r.area || ''; render(); } });
      loadDom();
      if ((apps().ics || []).length) A.api('GET', '/api/events?_=' + Date.now(), null, function (s2, r) {
        if (s2 === 200) { events = r; store('m_events', JSON.stringify(r)); render(); }
      });
    });
  }

  // co 30 s nowy stan i moc – tylko gdy widać rozwiniętą kartę „Dom” (zakładka „Dziś”, aplikacja na wierzchu)
  setInterval(function () {
    if (tab === 'dzis' && !sub && load('m_dom_open') === '1' && !document.hidden && !domTimer && dom && !dom.error &&
        apps().tuya > 0) loadDom(true, true);
  }, 30000);
  function loadDom(fresh, quiet) {
    if (!(apps().tuya > 0)) { dom = null; store('kal_tuya', null); return; }
    if (!quiet) { domBusy = true; render(); }
    A.api('GET', '/api/tuya/devices?kiosk=1' + (fresh ? '&fresh=1' : '') + '&_=' + Date.now(), null, function (s2, r) {
      domBusy = false;
      if (s2 === 200) {
        dom = r; store('kal_tuya', JSON.stringify({ devices: r.devices || [], scenes: r.scenes || [], layout: r.layout || [], size: r.size || 'm' }));
      } else if (dom && !dom.error) {  // nieudane odświeżenie – zostaw ostatni znany stan
        dom.stale = r.message || 'Smart Life nie odpowiada.';
      } else {
        dom = { error: r.message || 'Smart Life nie odpowiada.' };
      }
      render();
    });
  }

  // ───────── Dom (Smart Home) ─────────
  function domFlash(key, text) {
    domMsg[key] = text; render();
    setTimeout(function () { if (domMsg[key] === text) { delete domMsg[key]; render(); } }, 4000);
  }
  function domBtn(key, icon, name, state, cls, fn) {
    var b = btn('dom-b ' + (cls || ''), '', fn);
    b.appendChild(el('span', 'dom-i', icon));
    b.appendChild(el('span', 'dom-n', name));
    b.appendChild(el('span', 'dom-s', domMsg[key] || state || ''));
    return b;
  }
  // Kolejność z ustawień: layout = ["s:<scena>", "d:<urządzenie>", "-:<nazwa grupy>"]; reszta wybranych na końcu.
  function domOrder(d) {
    var dv = d.devices || [], sc = d.scenes || [], byS = {}, byD = {}, out = [], used = {}, i, lay = d.layout || [];
    for (i = 0; i < sc.length; i++) byS[sc[i].id] = sc[i];
    for (i = 0; i < dv.length; i++) byD[dv[i].id] = dv[i];
    for (i = 0; i < lay.length; i++) {
      var t = lay[i].charAt(0), v = lay[i].substring(2);
      if (t === '-') out.push({ t: '-', label: v });
      else if (t === 's' && byS[v] && !used['s' + v]) { out.push({ t: 's', x: byS[v] }); used['s' + v] = 1; }
      else if (t === 'd' && byD[v] && !used['d' + v]) { out.push({ t: 'd', x: byD[v] }); used['d' + v] = 1; }
      else if (lay[i] === 'x:timer') out.push({ t: 'x' });
    }
    for (i = 0; i < sc.length; i++) if (!used['s' + sc[i].id]) out.push({ t: 's', x: sc[i] });
    for (i = 0; i < dv.length; i++) if (!used['d' + dv[i].id]) out.push({ t: 'd', x: dv[i] });
    return out;
  }
  function domW(w) { return (w >= 1000 ? (w / 1000).toFixed(2) + ' kW' : (w < 10 ? w.toFixed(1) : Math.round(w)) + ' W').replace('.', ','); }
  function domState(x) {  // „włączone · 10,8 W · ⏲ 25 min”
    return !x.online ? 'offline' : (x.on ? 'włączone' : 'wyłączone') +
      (x.on && typeof x.power === 'number' ? ' · ' + domW(x.power) : '') +
      (x.on && x.left > 0 ? ' · ⏲ ' + domMin(x.left) : '');
  }
  function domMin(sec) { var m = Math.ceil(sec / 60); return m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '') : m + ' min'; }
  function domTimerPanel() {
    var p = el('div', 'dom-tpanel'), g = el('div', 'dom-grid'), dv = dom.devices || [], i;
    if (domTimer.step === 'dev') {
      p.appendChild(el('div', 'muted small', '⏲ Które urządzenie wyłączyć? (wyłączone najpierw się włączy)'));
      for (i = 0; i < dv.length; i++) (function (x) {
        if (!x.timer) return;
        g.appendChild(domBtn('t' + x.id, '🔌', x.name, domState(x), !x.online ? 'bad' : '', function () {
          if (x.online) { domTimer = { step: 'time', dev: x }; render(); }
        }));
      })(dv[i]);
    } else {
      var x = domTimer.dev, mins = [5, 15, 30, 45, 60, 90, 120, 180];
      p.appendChild(el('div', 'muted small', '⏲ ' + x.name + ' – wyłącz za:'));
      for (i = 0; i < mins.length; i++) (function (m) {
        g.appendChild(domBtn('tm' + m, '', m % 60 ? m + ' min' : (m / 60) + ' h', '', '', function () {
          domTimer = null;
          domFlash('timer', '…');
          A.api('POST', '/api/tuya/timer/' + x.id, { minutes: m }, function (st, d) {
            domFlash('timer', st === 200 ? '✓ ' + x.name + ': ' + domMin(m * 60) : '✗ ' + (d.message || 'błąd'));
            if (st === 200) { x.on = d.on; x.left = d.left; render(); setTimeout(function () { loadDom(true); }, 3000); }
          });
        }));
      })(mins[i]);
      if (x.on && x.left > 0) g.appendChild(domBtn('tm0', '⏹', 'Anuluj odliczanie', '', '', function () {
        domTimer = null;
        A.api('POST', '/api/tuya/timer/' + x.id, { minutes: 0 }, function (st, d) {
          domFlash('timer', st === 200 ? '✓ anulowano' : '✗ ' + (d.message || 'błąd'));
          if (st === 200) { x.left = 0; render(); }
        });
      }));
    }
    p.appendChild(g);
    var b = el('div', 'btns');
    b.appendChild(btn('mbtn', domTimer.step === 'dev' ? '✕ Zamknij' : '← Wróć', function () {
      domTimer = domTimer.step === 'dev' ? null : { step: 'dev' }; render();
    }));
    p.appendChild(b);
    return p;
  }
  function domCard() {
    var open = load('m_dom_open') === '1', home = apps().home || [];
    var n = home.length + ((dom && dom.scenes) || []).length + ((dom && dom.devices) || []).length;
    var c = card('🏠 Dom', btn('linkbtn', open ? 'Zwiń ▴' : 'Pokaż (' + n + ') ▾', function () {
      store('m_dom_open', open ? '0' : '1'); render();
    })), g = el('div', 'dom-grid dom-sz-' + ((dom && dom.size) || 'm'));  // wielkość przycisków z ustawień
    c.firstChild.style.cursor = 'pointer';
    c.firstChild.onclick = function (ev) { if (ev.target === c.firstChild) { store('m_dom_open', open ? '0' : '1'); render(); } };
    if (!open) { c.className = 'card dom-closed'; return c; }
    for (var i = 0; i < home.length; i++) (function (b, idx) {
      g.appendChild(domBtn('h' + idx, b.icon || '🔘', b.label, '', '', function () {
        if (b.confirm && !confirm('Wykonać „' + b.label + '”?')) return;
        domFlash('h' + idx, '…');
        A.api('POST', '/api/home/' + idx, {}, function (st, d) { domFlash('h' + idx, st === 200 ? '✓ wykonano' : '✗ ' + (d.message || 'błąd')); });
      }));
    })(home[i], i);
    if (dom && dom.error) c.appendChild(el('div', 'muted small', 'Smart Life: ' + dom.error));
    var order = (dom && !dom.error) ? domOrder(dom) : [];
    for (var o = 0; o < order.length; o++) {
      if (order[o].t === '-') g.appendChild(el('div', 'dom-sep' + (order[o].label ? '' : ' dom-sep-empty'), order[o].label || ''));
      else if (order[o].t === 's') sceneB(order[o].x);
      else if (order[o].t === 'x') timerB();
      else devB(order[o].x);
    }
    function timerB() {  // ⏲ „Wyłącz za…”: wybór urządzenia i czasu (licznik działa w samym gniazdku)
      var dv = (dom && dom.devices) || [], ok = false;
      for (var i = 0; i < dv.length; i++) if (dv[i].timer) ok = true;
      if (ok) g.appendChild(domBtn('timer', '⏲', 'Wyłącz za…', '', '', function () { domTimer = domTimer ? null : { step: 'dev' }; render(); }));
    }
    function sceneB(x) {
      g.appendChild(domBtn('s' + x.id, '▶', x.name, '', '', function () {
        domFlash('s' + x.id, '…');
        A.api('POST', '/api/tuya/scene', { id: x.id }, function (st, d) {
          domFlash('s' + x.id, st === 200 ? '✓ wykonano' : '✗ ' + (d.message || 'błąd'));
          if (st === 200) {  // scena zmienia urządzenia z opóźnieniem – stan pobieramy po chwili i jeszcze raz później
            setTimeout(function () { loadDom(true); }, 3000);
            setTimeout(function () { loadDom(true); }, 8000);
          }
        });
      }));
    }
    function devB(x) {
      var cls = !x.online ? 'bad' : (x.on ? 'on' : '');
      g.appendChild(domBtn('d' + x.id, '🔌', x.name, domState(x), cls, function () {
        if (!x.online) return;
        domFlash('d' + x.id, '…');
        A.api('POST', '/api/tuya/toggle/' + x.id, {}, function (st, d) {
          if (st === 200) { x.on = d.on; delete domMsg['d' + x.id]; render(); }
          else domFlash('d' + x.id, '✗ ' + (d.message || 'błąd'));
        });
      }));
    }
    if (dom && dom.stale) c.appendChild(el('div', 'muted small', 'Smart Life: ' + dom.stale + ' (stan sprzed chwili)'));
    if (domBusy && dom && !dom.error) { var sp = el('span', 'dom-spin', '⟳'); sp.title = 'Sprawdzam aktualny stan…'; g.appendChild(sp); }
    if (!dom && apps().tuya > 0) c.appendChild(el('div', 'muted small', 'Smart Life: ładuję…'));
    c.appendChild(g);
    if (domTimer && dom && !dom.error) c.appendChild(domTimerPanel());
    if (dom && !dom.error && window.KalGuests) {
      var gb = el('div', 'btns');
      gb.appendChild(btn('mbtn', '👤 Dostęp dla gościa', function () { KalGuests.manage(); }));
      c.appendChild(gb);
    }
    return c;
  }

  // ───────── logowanie ─────────
  function showLogin() {
    $('mnav').className = 'hidden';
    var v = $('mview'); v.innerHTML = '';
    var box = el('div', 'login');
    var img = el('img'); img.src = '/static/icon.svg'; img.alt = '';
    box.appendChild(img);
    box.appendChild(el('h2', '', 'Kalendarz na telefonie'));
    box.appendChild(el('p', 'muted', 'Zaloguj się tym samym e-mailem co w kalendarzu – albo zeskanuj kod QR z kafelka „📱 Na telefon” na ekranie kalendarza.'));
    box.appendChild(btn('mbtn pri', 'Zaloguj e-mailem', function () { A.open(function () { loadAll(true); }, { noCancel: false }); }));
    v.appendChild(box);
  }
  function redeemFromHash(cb) {
    var m = /[#&]c=([A-Za-z0-9_\-]{8,64})/.exec(location.hash || '');
    if (!m) { cb(); return; }
    try { history.replaceState(null, '', location.pathname); } catch (e) { location.hash = ''; }
    say('Loguję…');
    A.api('POST', '/api/mobile/redeem', { code: m[1] }, function (st, d) {
      if (st === 200 && d.token) store('kal_token', d.token);
      else alert(d.message || 'Nie udało się zalogować kodem QR.');
      cb();
    });
  }

  // ───────── okna ─────────
  function dialog(title, build) {
    var box = el('div', 'dlg'), card = el('div', 'dlg-box');
    card.appendChild(el('h3', '', title));
    var msg = el('div', 'dlg-msg', '');
    function close() { if (box.parentNode) box.parentNode.removeChild(box); }
    function err(t) { msg.innerHTML = ''; msg.appendChild(document.createTextNode(t || '')); }
    build(card, close, err);
    card.appendChild(msg);
    box.appendChild(card);
    box.onclick = function (ev) { if (ev.target === box) close(); };
    document.body.appendChild(box);
    var f = card.getAttribute('data-nofocus') ? null : card.querySelector('input[type=text], textarea');
    if (f) setTimeout(function () { try { f.focus(); } catch (e) {} }, 60);
  }
  function noteDialog(note, day) {
    dialog(note ? 'Popraw wpis' : 'Nowy wpis w kalendarzu', function (c, close, err) {
      var d = el('input'); d.type = 'date'; d.value = note ? note.date : day || ymd(new Date());
      var t = el('input'); t.type = 'text'; t.maxLength = 120; t.placeholder = 'np. Wizyta u dentysty 16:00';
      if (note) t.value = note.title;
      c.appendChild(d); c.appendChild(t);
      var b = el('div', 'btns');
      var ok = btn('mbtn pri', 'Zapisz', function () {
        var title = t.value.replace(/\s+/g, ' ').replace(/^ | $/g, '');
        if (!title) { err('Wpisz treść.'); return; }
        ok.disabled = true;
        A.api('POST', '/api/notes' + (note ? '/' + note.id : ''), { date: d.value, title: title }, function (st, r) {
          ok.disabled = false;
          if (st !== 200) { err((r && r.message) || 'Nie udało się zapisać.'); return; }
          if (note) { for (var i = 0; i < notes.length; i++) if (notes[i].id === note.id) notes[i] = r.item; }
          else notes.push(r.item);
          store('kal_notes', JSON.stringify(notes));
          calPick = r.item.date;
          var p = parseYmd(r.item.date), n = new Date();
          calOff = (p.getFullYear() - n.getFullYear()) * 12 + p.getMonth() - n.getMonth();
          close(); render();
        });
      });
      b.appendChild(ok);
      if (note) b.appendChild(btn('mbtn danger', 'Usuń', function () {
        if (!confirm('Usunąć wpis „' + note.title + '”?')) return;
        A.api('POST', '/api/notes/' + note.id + '/delete', {}, function (st) {
          if (st !== 200 && st !== 404) { err('Nie udało się usunąć.'); return; }
          for (var i = notes.length - 1; i >= 0; i--) if (notes[i].id === note.id) notes.splice(i, 1);
          store('kal_notes', JSON.stringify(notes)); close(); render();
        });
      }));
      b.appendChild(btn('mbtn', 'Anuluj', close));
      t.onkeydown = function (ev) { if (ev.keyCode === 13) ok.onclick(); };
      c.appendChild(b);
    });
  }
  function memoTags() { return apps().memo_tags || []; }
  function tagName(id) { var t = memoTags(); for (var i = 0; i < t.length; i++) if (t[i].id === id) return (t[i].icon || '') + ' ' + (t[i].name || ''); return ''; }
  function memoDialog(memo) {
    dialog(memo ? 'Popraw notatkę' : 'Nowa notatka', function (c, close, err) {
      var t = el('textarea'); t.maxLength = 300; t.placeholder = 'np. kupić żarówki';
      if (memo) t.value = memo.text;
      var s = el('select'), tags = memoTags(), o = el('option', '', 'bez kategorii'); o.value = ''; s.appendChild(o);
      for (var i = 0; i < tags.length; i++) { o = el('option', '', (tags[i].icon || '') + ' ' + (tags[i].name || '')); o.value = tags[i].id; s.appendChild(o); }
      s.value = memo ? memo.tag || '' : (memoTag !== 'all' && memoTag !== 'none' ? memoTag : '');
      c.appendChild(t); c.appendChild(s);
      var b = el('div', 'btns');
      var ok = btn('mbtn pri', 'Zapisz', function () {
        var text = t.value.replace(/^\s+|\s+$/g, '');
        if (!text) { err('Wpisz treść.'); return; }
        ok.disabled = true;
        A.api('POST', '/api/memos' + (memo ? '/' + memo.id : ''), { text: text, tag: s.value }, function (st, r) {
          ok.disabled = false;
          if (st !== 200) { err((r && r.message) || 'Nie udało się zapisać.'); return; }
          if (memo) { for (var i = 0; i < memos.length; i++) if (memos[i].id === memo.id) memos[i] = r.item; }
          else memos.push(r.item);
          store('kal_memos', JSON.stringify(memos)); close(); render();
        });
      });
      b.appendChild(ok);
      if (memo) b.appendChild(btn('mbtn danger', 'Usuń', function () {
        if (!confirm('Usunąć notatkę?')) return;
        A.api('POST', '/api/memos/' + memo.id + '/delete', {}, function (st) {
          if (st !== 200 && st !== 404) { err('Nie udało się usunąć.'); return; }
          for (var i = memos.length - 1; i >= 0; i--) if (memos[i].id === memo.id) memos.splice(i, 1);
          store('kal_memos', JSON.stringify(memos)); close(); render();
        });
      }));
      b.appendChild(btn('mbtn', 'Anuluj', close));
      c.appendChild(b);
    });
  }

  // ───────── grafik: zmiana jednego dnia ─────────
  // person: 0 = główna osoba (apps.shift), 1.. = apps.shift.more[person-1]
  function shiftPersons() {
    var sh = apps().shift || {}, out = [{ p: sh, idx: 0 }], more = sh.more || [];
    for (var i = 0; i < more.length; i++) out.push({ p: more[i], idx: i + 1 });
    return out;
  }
  function shiftLabels(p) {
    var seen = [], cyc = p.cycle || [], man = p.manual || {}, i;
    for (i = 0; i < cyc.length; i++) if (cyc[i] && !isFree(cyc[i]) && seen.indexOf(cyc[i]) < 0) seen.push(cyc[i]);
    for (var d in man) if (man.hasOwnProperty(d) && !isFree(man[d]) && seen.indexOf(man[d]) < 0) seen.push(man[d]);
    seen.push('wolne');
    return seen;
  }
  function cycleOnly(p, key) { return shiftAt({ start: p.start, cycle: p.cycle }, key); }
  function shiftDayDialog(key, personIdx) {
    var list = shiftPersons(), cur = personIdx || 0;
    dialog('🗓 Grafik – ' + dayLabel(key), function (c, close, err) {
      c.setAttribute('data-nofocus', '1');  // najpierw wybór z listy – bez klawiatury
      var body = el('div');
      c.appendChild(body);
      function draw() {
        body.innerHTML = '';
        if (list.length > 1) {  // wybór osoby
          var who = el('div', 'chips');
          list.forEach(function (o) {
            who.appendChild(btn('chip' + (o.idx === cur ? ' on' : ''), pName(o.p, o.idx), function () { cur = o.idx; draw(); }));
          });
          body.appendChild(who);
        }
        var p = list[cur].p, now = shiftAt(p, key), fromCycle = cycleOnly(p, key), manual = p.manual && p.manual[key];
        body.appendChild(el('div', 'small muted', 'Teraz: ' + (now || 'brak grafiku') + (manual ? ' (wpisane ręcznie' +
          (fromCycle ? ', z cyklu: ' + fromCycle : '') + ')' : fromCycle ? ' (z cyklu)' : '')));
        var opts = el('div', 'chips sd-opts'), labs = shiftLabels(p);
        labs.forEach(function (l) {
          var b = btn('chip' + (l === now ? ' on' : ''), l, function () { save(l); });
          var col = shColor(p, l);
          if (col) { b.style.background = col; b.style.borderColor = col; b.style.color = '#fff'; }
          opts.appendChild(b);
        });
        body.appendChild(opts);
        var t = el('input'); t.type = 'text'; t.maxLength = 30; t.placeholder = 'inna zmiana, np. 12h dzień, urlop, L4';
        t.onkeydown = function (ev) { if (ev.keyCode === 13) save(t.value); };
        body.appendChild(t);
        var bs = el('div', 'btns');
        bs.appendChild(btn('mbtn pri', 'Zapisz wpisaną', function () { save(t.value); }));
        if (manual) bs.appendChild(btn('mbtn', '↺ Wróć do cyklu' + (fromCycle ? ' (' + fromCycle + ')' : ''), function () { save(''); }));
        bs.appendChild(btn('mbtn', 'Anuluj', close));
        body.appendChild(bs);
      }
      function save(label) {
        label = String(label || '').replace(/\s+/g, ' ').replace(/^ | $/g, '');
        if (label === '' && !(list[cur].p.manual && list[cur].p.manual[key])) { err('Wybierz zmianę albo wpisz własną.'); return; }
        err('Zapisuję…');
        A.api('POST', '/api/shift/day', { person: cur, date: key, label: label }, function (st, r) {
          if (st !== 200) { err((r && r.message) || 'Nie udało się zapisać.'); return; }
          data.apps.shift = r.shift;  // nowe dane grafiku (kolory policzą się od nowa)
          store('m_data', JSON.stringify(data));
          close(); render();
        });
      }
      draw();
    });
  }

  // ───────── ostrzeżenia IMGW ─────────
  function tsLabel(ts) {
    var d = new Date(ts * 1000), k = ymd(d), t = ymd(new Date()), j = ymd(addDays(new Date(), 1));
    return (k === t ? 'dziś' : k === j ? 'jutro' : DSH[d.getDay()] + ' ' + d.getDate() + '.' + pad(d.getMonth() + 1)) + ' ' + hm(d);
  }
  function warnWhen(x) {
    var nowS = Date.now() / 1000, s = '';
    if (x.from && x.from > nowS) s += 'od ' + tsLabel(x.from) + ' ';
    if (x.to) s += 'do ' + tsLabel(x.to);
    return s || 'obowiązuje teraz';
  }
  function warnDialog(x) {
    dialog('⚠ ' + x.title, function (c, close) {
      var info = [];
      if (x.level) info.push('stopień ' + x.level);
      if (x.prob) info.push('prawdopodobieństwo ' + x.prob + '%');
      info.push(x.kind === 'hydro' ? 'hydrologiczne' : 'meteorologiczne');
      c.appendChild(el('div', 'muted small', info.join(' · ')));
      var when = el('p', '');
      when.appendChild(el('b', '', (x.from ? 'Od ' + tsLabel(x.from) : '') + (x.to ? (x.from ? ' do ' : 'Do ') + tsLabel(x.to) : '')));
      c.appendChild(when);
      if (x.text) c.appendChild(el('p', 'wr-text', x.text));
      c.appendChild(el('p', 'muted small', 'Źródło: IMGW-PIB' + (warnArea ? ' · ' + warnArea : '')));
      var b = el('div', 'btns');
      b.appendChild(btn('mbtn pri', 'Zamknij', close));
      c.appendChild(b);
    });
  }

  // ───────── widoki ─────────
  function card(title, extra) {
    var c = el('div', 'card'), h = el('h2', '', title);
    if (extra) h.appendChild(extra);
    c.appendChild(h);
    return c;
  }
  function li(when, what, color) {
    var r = el('div', 'li');
    r.appendChild(el('span', 'when', when));
    var w = el('span', 'grow');
    if (color) { var d = el('span', 'dot'); d.style.background = color; w.appendChild(d); }
    w.appendChild(document.createTextNode(what));
    r.appendChild(w);
    return r;
  }

  function viewDzis(v) {
    var now = new Date(), t = ymd(now), j = ymd(addDays(now, 1));
    var c = el('div', 'card');
    c.appendChild(el('div', 'd-date', DAYS[now.getDay()] + ', ' + now.getDate() + ' ' + MGEN[now.getMonth()]));
    var hol = holidayOf(t);
    if (hol) c.appendChild(el('div', hol.free ? 'd-hol' : 'muted', hol.name + (hol.free ? ' · dzień wolny' : '')));
    var im = window.IMIENINY && IMIENINY[now.getMonth()] && IMIENINY[now.getMonth()][now.getDate()];
    if (im) c.appendChild(el('div', 'muted small', 'Imieniny: ' + im));
    v.appendChild(c);
    if ((apps().home || []).length || apps().tuya > 0) v.appendChild(domCard());

    var nowS = Date.now() / 1000, act = [];
    for (var i = 0; warns && i < warns.length; i++) if (!warns[i].to || warns[i].to > nowS) act.push(warns[i]);
    if (act.length) {
      var w = card('⚠ Ostrzeżenia IMGW');
      w.className = 'card warn';
      for (i = 0; i < act.length && i < 6; i++) (function (x) {
        var r = el('div', 'wr');
        var t = el('div', 'grow');
        t.appendChild(el('b', '', x.title + (x.level ? ' · st. ' + x.level : '')));
        t.appendChild(el('div', 'small', warnWhen(x)));
        r.appendChild(t);
        r.appendChild(el('span', 'wr-go', '›'));
        r.onclick = function () { warnDialog(x); };
        w.appendChild(r);
      })(act[i]);
      v.appendChild(w);
    }
    if (weather && weather.now) {
      var wc = card('Pogoda' + (data && data.place ? ' · ' + data.place : ''),
        btn('linkbtn', 'Szczegóły ›', function () { wxDay = 0; go('wiecej', 'pogoda'); })), k = wmo(weather.now.code);
      var row = el('div', 'wx-now');
      row.appendChild(el('span', 'ico', weather.now.day === false ? k[2] : k[1]));
      row.appendChild(el('span', 't', deg(weather.now.temp)));
      row.appendChild(el('span', 'muted', k[3] + (weather.now.feels !== null ? ' · odczuwalna ' + deg(weather.now.feels) : '')));
      wc.appendChild(row);
      var ds = el('div', 'wx-days');
      for (i = 0; i < (weather.days || []).length; i++) (function (idx) {
        var dd = weather.days[idx], dk = wmo(dd.code), dt = parseYmd(dd.date), x = el('div', 'wx-d');
        x.appendChild(el('span', 'muted', idx === 0 ? 'dziś' : idx === 1 ? 'jutro' : DSH[dt.getDay()] + ' ' + dt.getDate()));
        x.appendChild(el('b', '', dk[1]));
        x.appendChild(el('span', '', deg(dd.max)));
        x.appendChild(el('span', 'muted small', deg(dd.min)));
        x.appendChild(el('span', 'wx-rain', dd.rain ? '☂ ' + dd.rain + '%' : '☂ 0%'));
        x.appendChild(el('span', 'wx-mm', dd.mm ? mmText(dd.mm) : '–'));
        x.onclick = function () { wxDay = idx; go('wiecej', 'pogoda'); };
        ds.appendChild(x);
      })(i);
      wc.appendChild(ds);
      v.appendChild(wc);
    }
    var sh = shiftText(t), sj = shiftText(j);
    if (sh || sj) {
      var g = card('🗓 Grafik', btn('linkbtn', 'Miesiąc ›', function () { go('grafik'); }));
      g.appendChild(li('dziś', sh || '–')); g.appendChild(li('jutro', sj || '–'));
      v.appendChild(g);
    }
    // dziś i jutro: wpisy, kalendarze, śmieci
    var ev = card('📅 Dziś i jutro', btn('linkbtn', '+ wpis', function () { noteDialog(null, t); }));
    var any = false;
    [t, j].forEach(function (key, idx) {
      var lbl = idx ? 'jutro' : 'dziś', gs = garOn(key), es = evOn(key), ns = notesOn(key), q;
      for (q = 0; q < gs.length; q++) { ev.appendChild(li(lbl, '🗑 ' + gs[q].label, GAR[gs[q].type] || GAR.inne)); any = true; }
      for (q = 0; q < es.length; q++) { ev.appendChild(li(es[q].allday ? lbl : lbl + ' ' + hm(new Date(es[q].start * 1000)), es[q].title)); any = true; }
      for (q = 0; q < ns.length; q++) (function (n) {
        var r = li(lbl, '✏️ ' + n.title); r.onclick = function () { noteDialog(n); }; ev.appendChild(r); any = true;
      })(ns[q]);
    });
    if (!any) ev.appendChild(el('div', 'muted', 'Nic zaplanowanego.'));
    v.appendChild(ev);
    var open = 0;
    for (i = 0; i < memos.length; i++) if (!memos[i].done) open++;
    var mc = card('🗒 Notatki', btn('linkbtn', '+ notatka', function () { memoDialog(null); }));
    mc.appendChild(el('div', open ? '' : 'muted', open ? 'Do zrobienia: ' + open : 'Wszystko odhaczone.'));
    mc.onclick = function (e) { if (e.target === mc || e.target.parentNode === mc) go('notatki'); };
    v.appendChild(mc);
    // najbliższe odbiory śmieci
    var gar = garbage(), next = [];
    for (i = 0; i < gar.length && next.length < 3; i++) if (gar[i].date > j) next.push(gar[i]);
    if (next.length) {
      var gc = card('🗑 Kolejne odbiory', btn('linkbtn', 'Wszystkie ›', function () { go('wiecej', 'smieci'); }));
      for (i = 0; i < next.length; i++) gc.appendChild(li(dayLabel(next[i].date).replace(/^[^,]*, /, ''), next[i].label, GAR[next[i].type] || GAR.inne));
      v.appendChild(gc);
    }
  }

  function monthHead(v, off, setOff) {
    var now = new Date(), first = new Date(now.getFullYear(), now.getMonth() + off, 1);
    var nav = el('div', 'mnav');
    nav.appendChild(btn('mbtn mini', '◀', function () { setOff(off - 1); }));
    var mid = el('b', '', MONTHS[first.getMonth()] + ' ' + first.getFullYear());
    nav.appendChild(mid);
    var right = el('span');
    if (off) right.appendChild(btn('mbtn mini', 'Dziś', function () { setOff(0); }));
    right.appendChild(btn('mbtn mini', '▶', function () { setOff(off + 1); }));
    nav.appendChild(right);
    v.appendChild(nav);
    return first;
  }
  function gridDays(v, first, cellFn) {
    var g = el('div', 'grid'), i;
    for (i = 0; i < 7; i++) g.appendChild(el('div', 'hd', DSH[(i + 1) % 7]));
    var lead = (first.getDay() + 6) % 7;
    for (i = 0; i < lead; i++) g.appendChild(el('div', 'cell empty'));
    var n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), t = ymd(new Date());
    for (var d = 1; d <= n; d++) {
      var date = new Date(first.getFullYear(), first.getMonth(), d), key = ymd(date), hol = holidayOf(key);
      var c = el('div', 'cell' + (key === t ? ' today' : '') + ((hol && hol.free) || date.getDay() === 0 ? ' red' : ''));
      c.appendChild(el('div', 'n', d));
      cellFn(c, key);
      g.appendChild(c);
    }
    v.appendChild(g);
  }

  function viewKal(v) {
    var first = monthHead(v, calOff, function (o) { calOff = o; var f = new Date(new Date().getFullYear(), new Date().getMonth() + o, 1); calPick = o ? ymd(f) : ymd(new Date()); render(); });
    var ppl = people(), one = ppl.length === 1 ? ppl[0] : null;
    gridDays(v, first, function (c, key) {
      if (key === calPick) c.className += ' pick';
      var dots = el('div', 'dots'), gs = garOn(key), i, d;
      if (notesOn(key).length) { d = el('i'); d.style.background = '#e0a800'; dots.appendChild(d); }
      if (evOn(key).length) { d = el('i'); d.style.background = 'var(--acc)'; dots.appendChild(d); }
      for (i = 0; i < gs.length && i < 2; i++) { d = el('i', 'sq'); d.style.background = GAR[gs[i].type] || GAR.inne; dots.appendChild(d); }
      c.appendChild(dots);
      if (one) {
        var l = shiftAt(one, key);
        if (l) { var tg = el('div', 'lab' + (shColor(one, l) ? '' : ' off'), l); if (shColor(one, l)) tg.style.background = shColor(one, l); c.appendChild(tg); }
      }
      c.onclick = function () { calPick = key; render(); };
    });
    var lg = el('div', 'legend');
    lg.innerHTML = '<i style="background:#e0a800"></i>wpis<i style="background:var(--acc)"></i>kalendarz<i class="sq" style="background:#6b6b6b"></i>odpady (kolor wg rodzaju)';
    v.appendChild(lg);
    // lista wybranego dnia
    var day = card(dayLabel(calPick), btn('linkbtn', '+ wpis', function () { noteDialog(null, calPick); }));
    var hol = holidayOf(calPick), any = false, i;
    if (hol) { day.appendChild(li(hol.free ? 'wolne' : 'święto', hol.name)); any = true; }
    var shownShift = false, allP = shiftPersons();
    for (i = 0; i < allP.length; i++) (function (o) {
      var l = shiftAt(o.p, calPick);
      if (!l) return;
      var r = li('grafik', (allP.length > 1 ? pName(o.p, o.idx) + ': ' : '') + l, shColor(o.p, l));
      r.appendChild(btn('mbtn mini', '✏️', function () {}));
      r.className += ' tap';
      r.onclick = function () { shiftDayDialog(calPick, o.idx); };
      day.appendChild(r); any = true; shownShift = true;
    })(allP[i]);
    if (!shownShift) {
      var add = li('grafik', '– brak –');
      add.appendChild(btn('mbtn mini', '✏️ wpisz', function () {}));
      add.className += ' tap';
      add.onclick = function () { shiftDayDialog(calPick, 0); };
      day.appendChild(add);
    }
    var gs = garOn(calPick);
    for (i = 0; i < gs.length; i++) { day.appendChild(li('odpady', gs[i].label, GAR[gs[i].type] || GAR.inne)); any = true; }
    var es = evOn(calPick);
    for (i = 0; i < es.length; i++) { day.appendChild(li(es[i].allday ? 'cały dzień' : hm(new Date(es[i].start * 1000)), es[i].title + (es[i].cal && (apps().ics || []).length > 1 ? ' · ' + es[i].cal : ''))); any = true; }
    var ns = notesOn(calPick);
    for (i = 0; i < ns.length; i++) (function (n) {
      var r = li('wpis', n.title);
      var e = btn('mbtn mini', '✏️', function () { noteDialog(n); });
      r.appendChild(e); r.onclick = function (ev) { if (ev.target !== e) noteDialog(n); };
      day.appendChild(r); any = true;
    })(ns[i]);
    if (!any) day.appendChild(el('div', 'muted', 'Brak wydarzeń. Dotknij „+ wpis”, aby dodać.'));
    v.appendChild(day);
    var fab = btn('fab', '+', function () { noteDialog(null, calPick); });
    fab.setAttribute('aria-label', 'Nowy wpis');
    v.appendChild(fab);
  }

  function viewNotatki(v) {
    var tags = memoTags(), chips = el('div', 'chips');
    function chip(id, label) { chips.appendChild(btn('chip' + (memoTag === id ? ' on' : ''), label, function () { memoTag = id; render(); })); }
    chip('all', 'Wszystkie');
    for (var i = 0; i < tags.length; i++) chip(tags[i].id, (tags[i].icon || '') + ' ' + (tags[i].name || ''));
    chip('none', 'Bez kategorii');
    v.appendChild(chips);
    var list = memos.filter(function (m) { return memoTag === 'all' || (memoTag === 'none' ? !m.tag : m.tag === memoTag); });
    list.sort(function (a, b) { return (a.done ? 1 : 0) - (b.done ? 1 : 0) || b.created - a.created; });
    var c = el('div', 'card');
    if (!list.length) c.appendChild(el('div', 'muted', 'Brak notatek. Dotknij „+”, aby dodać.'));
    list.forEach(function (m) {
      var r = el('div', 'memo' + (m.done ? ' done' : ''));
      var ck = btn('chk', m.done ? '✓' : '', function () {
        ck.disabled = true;
        A.api('POST', '/api/memos/' + m.id, { done: !m.done }, function (st, res) {
          if (st === 200) { for (var i = 0; i < memos.length; i++) if (memos[i].id === m.id) memos[i] = res.item; store('kal_memos', JSON.stringify(memos)); }
          render();
        });
      });
      r.appendChild(ck);
      var tx = el('div', 'txt', m.text);
      if (m.tag && tagName(m.tag)) tx.appendChild(el('span', 'mt', tagName(m.tag)));
      tx.onclick = function () { memoDialog(m); };
      r.appendChild(tx);
      c.appendChild(r);
    });
    v.appendChild(c);
    v.appendChild(btn('fab', '+', function () { memoDialog(null); }));
  }

  function viewGrafik(v) {
    var all = people();
    if (!all.length) {
      var c0 = card('🗓 Grafik pracy');
      c0.appendChild(el('p', 'muted', 'Grafik nie jest ustawiony. Ustaw cykl albo zaznacz dni w kalendarzu – w ustawieniach.'));
      var a0 = el('a', 'mbtn pri', '✏️ Ustaw grafik'); a0.href = '/ustawienia#grafik'; c0.appendChild(a0);
      v.appendChild(c0); return;
    }
    if (shWho >= all.length) shWho = -1;
    if (all.length > 1) {
      var chips = el('div', 'chips');
      chips.appendChild(btn('chip' + (shWho < 0 ? ' on' : ''), 'Wszyscy', function () { shWho = -1; render(); }));
      all.forEach(function (p, i) { chips.appendChild(btn('chip' + (shWho === i ? ' on' : ''), pName(p, i), function () { shWho = i; render(); })); });
      v.appendChild(chips);
    }
    var ppl = shWho < 0 ? all : [all[shWho]];
    var first = monthHead(v, shOff, function (o) { shOff = o; render(); });
    gridDays(v, first, function (c, key) {
      c.onclick = function () { shiftDayDialog(key, shWho < 0 ? 0 : shWho); };
      for (var i = 0; i < ppl.length; i++) {
        var l = shiftAt(ppl[i], key), col = shColor(ppl[i], l), m = ppl.length > 1 ? pMark(ppl[i]) : '';
        if (!l) continue;
        var tg = el('div', 'lab' + (col ? '' : ' off'), (m ? m + ' ' : '') + l);
        if (col) tg.style.background = col;
        c.appendChild(tg);
      }
    });
    // podsumowanie miesiąca
    var cnt = {}, order = [], n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    for (var d = 1; d <= n; d++) {
      var key = ymd(new Date(first.getFullYear(), first.getMonth(), d));
      for (var i = 0; i < ppl.length; i++) {
        var l = shiftAt(ppl[i], key), k = (ppl.length > 1 ? pMark(ppl[i]) + ' ' : '') + l;
        if (!l) continue;
        if (!cnt[k]) { cnt[k] = 0; order.push(k); }
        cnt[k]++;
      }
    }
    v.appendChild(el('div', 'legend', 'Dotknij dnia, aby zmienić zmianę albo wpisać własną (np. urlop).'));
    var s = card('W tym miesiącu');
    s.appendChild(el('div', '', order.map(function (k) { return k + ': ' + cnt[k]; }).join(' · ') || '–'));
    var a = el('a', 'mbtn', '✏️ Zmień grafik (ręczne dni, cykl, osoby)'); a.href = '/ustawienia#grafik';
    var bw = el('div', 'btns'); bw.appendChild(a); s.appendChild(bw);
    v.appendChild(s);
  }

  function viewSmieci(v) {
    var g = garbage(), t = ymd(new Date()), c = card('🗑 Odbiór śmieci'), n = 0;
    for (var i = 0; i < g.length; i++) if (g[i].date >= t) { c.appendChild(li(dayLabel(g[i].date).replace(/^([^,]*), (.*)$/, '$2'), g[i].label, GAR[g[i].type] || GAR.inne)); n++; }
    if (!n) c.appendChild(el('p', 'muted', 'Brak terminów. Wgraj harmonogram w ustawieniach (plik .ics albo wklejona lista).'));
    var a = el('a', 'mbtn', '⚙ Harmonogram w ustawieniach'); a.href = '/ustawienia';
    var bw = el('div', 'btns'); bw.appendChild(a); c.appendChild(bw);
    v.appendChild(c);
  }
  function dayShort(idx) {
    var dt = parseYmd(weather.days[idx].date);
    return idx === 0 ? 'dziś' : idx === 1 ? 'jutro' : DSH[dt.getDay()] + ' ' + dt.getDate();
  }
  function mmText(v) { return String(Math.round(v * 10) / 10).replace('.', ',') + ' mm'; }  // 1 miejsce po przecinku
  function viewPogoda(v) {
    if (!weather || !weather.days) { v.appendChild(el('p', 'muted', 'Brak danych pogody.')); return; }
    var days = weather.days, i;
    if (wxDay >= days.length) wxDay = 0;
    var chips = el('div', 'chips');
    for (i = 0; i < days.length; i++) (function (idx) {
      chips.appendChild(btn('chip' + (wxDay === idx ? ' on' : ''), dayShort(idx), function () { wxDay = idx; render(); }));
    })(i);
    v.appendChild(chips);
    var d = days[wxDay], k = wmo(d.code);
    var c = card(dayLabel(d.date) + (data && data.place ? ' · ' + data.place : ''));
    var row = el('div', 'wx-now');
    row.appendChild(el('span', 'ico', k[1]));
    row.appendChild(el('span', 't', deg(d.max)));
    var desc = el('span', 'muted');
    desc.appendChild(document.createTextNode(k[3] + ' · w nocy ' + deg(d.min)));
    desc.appendChild(el('br'));
    desc.appendChild(document.createTextNode((d.rain ? '☂ ' + d.rain + '%' : 'bez opadów') + (d.mm ? ' · ' + mmText(d.mm) : '')));
    row.appendChild(desc);
    c.appendChild(row);
    v.appendChild(c);
    // godziny wybranego dnia (dziś – od bieżącej godziny)
    var h = weather.hourly, nowH = Date.now(), hc = card('Godzina po godzinie'), shown = 0;
    for (i = 0; h && i < h.time.length; i++) {
      var tt = new Date(h.time[i]);
      if (ymd(tt) !== d.date || tt.getTime() < nowH - 3600000) continue;
      var kk = wmo(h.code[i]), r = el('div', 'li wx-h');
      r.appendChild(el('span', 'when', hm(tt)));
      r.appendChild(el('span', 'wx-hi', h.day[i] ? kk[1] : kk[2]));
      r.appendChild(el('b', 'wx-ht', deg(h.temp[i])));
      var extra = (h.feels[i] !== null && h.feels[i] !== h.temp[i] ? 'odcz. ' + deg(h.feels[i]) : '') +
        (h.rain[i] ? '   ☂ ' + h.rain[i] + '%' + (h.mm[i] ? ' ' + mmText(h.mm[i]) : '') : '');
      r.appendChild(el('span', 'grow muted small', extra));
      r.appendChild(el('span', 'muted small', h.wind[i] !== null ? '💨 ' + h.wind[i] : ''));
      hc.appendChild(r);
      shown++;
    }
    if (!shown) hc.appendChild(el('div', 'muted', 'Brak prognozy godzinowej dla tego dnia.'));
    v.appendChild(hc);
    var nav = el('div', 'btns');
    if (wxDay > 0) nav.appendChild(btn('mbtn', '‹ ' + dayShort(wxDay - 1), function () { wxDay--; render(); window.scrollTo(0, 0); }));
    if (wxDay < days.length - 1) nav.appendChild(btn('mbtn', dayShort(wxDay + 1) + ' ›', function () { wxDay++; render(); window.scrollTo(0, 0); }));
    v.appendChild(nav);
  }
  function viewOferty(v) {
    var c = el('div', 'card');
    c.appendChild(el('div', 'small', '💛 Kupując przez te linki, wspierasz kalendarz – Ciebie nic to nie kosztuje (Allegro Share).'));
    v.appendChild(c);
    var f = document.createElement('iframe');
    f.className = 'offers';
    var dark = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
    f.src = 'https://api-allegro.d4g.pl/karuzela?osadz=1' + (dark ? '&ciemne=1' : '');
    f.title = 'Polecane oferty';
    v.appendChild(f);
  }
  function viewWiecej(v) {
    if (sub === 'smieci') return viewSmieci(v);
    if (sub === 'pogoda') return viewPogoda(v);
    if (sub === 'oferty') return viewOferty(v);
    var m = el('div', 'card menu');
    function item(icon, title, desc, fn, href) {
      var a = href ? el('a') : el('button');
      if (href) a.href = href; else { a.type = 'button'; a.onclick = fn; }
      a.appendChild(el('span', 'i', icon));
      var t = el('span', 'grow', title); if (desc) t.appendChild(el('small', '', desc)); a.appendChild(t);
      m.appendChild(a);
    }
    item('🗑', 'Odbiór śmieci', 'wszystkie terminy', function () { go('wiecej', 'smieci'); });
    item('🌡', 'Pogoda', '7 dni, godzina po godzinie', function () { wxDay = 0; go('wiecej', 'pogoda'); });
    item('🖼', 'Zdjęcia w ramce', 'wyślij zdjęcia z telefonu na ekran kalendarza', null, '/ustawienia#frame-box');
    item('🛒', 'Oferty', 'polecane – wspierasz kalendarz', function () { go('wiecej', 'oferty'); });
    item('⚙', 'Ustawienia', 'wszystkie opcje kalendarza', null, '/ustawienia');
    item('🖥', 'Widok ekranu (kiosk)', 'pełny kalendarz na ten telefon', null, '/');
    item('📋', 'Co nowego', null, null, '/zmiany');
    v.appendChild(m);
    var acc = card('Konto');
    acc.appendChild(el('div', 'muted small', data && data.email ? 'Zalogowano: ' + data.email : ''));
    var bw = el('div', 'btns');
    bw.appendChild(btn('mbtn', '⟳ Odśwież', function () { loadAll(true); }));
    bw.appendChild(btn('mbtn danger', 'Wyloguj ten telefon', function () {
      if (!confirm('Wylogować ten telefon?')) return;
      A.api('POST', '/api/logout', {}, function () { store('kal_token', null); store('m_data', null); store('kal_tuya', null); data = null; showLogin(); });
    }));
    acc.appendChild(bw);
    v.appendChild(acc);
    if (!window.matchMedia || !matchMedia('(display-mode: standalone)').matches) {
      var ins = card('📲 Ikona na ekranie telefonu');
      ins.appendChild(el('div', 'small', 'Android (Chrome): menu ⋮ → „Zainstaluj aplikację” albo „Dodaj do ekranu głównego”. ' +
        'iPhone (Safari): przycisk Udostępnij → „Do ekranu początkowego”.'));
      if (installEvt) ins.appendChild(btn('mbtn pri', 'Zainstaluj teraz', function () { installEvt.prompt(); installEvt = null; }));
      v.appendChild(ins);
    }
  }

  var TITLES = { dzis: 'Dziś', kal: 'Kalendarz', notatki: 'Notatki', grafik: 'Grafik pracy', wiecej: 'Więcej',
    smieci: 'Odbiór śmieci', pogoda: 'Pogoda', oferty: 'Oferty' };
  function render() {
    if (!data) return;
    var v = $('mview'), y = window.scrollY;
    v.innerHTML = '';
    $('mtitle').innerHTML = '';
    if (sub) {
      $('mtitle').appendChild(btn('linkbtn', '‹ ', function () { go('wiecej'); }));
    }
    $('mtitle').appendChild(document.createTextNode(TITLES[sub || tab]));
    var bs = $('mnav').getElementsByTagName('button');
    for (var i = 0; i < bs.length; i++) bs[i].className = bs[i].getAttribute('data-tab') === tab ? 'on' : '';
    if (tab === 'dzis') viewDzis(v);
    else if (tab === 'kal') viewKal(v);
    else if (tab === 'notatki') viewNotatki(v);
    else if (tab === 'grafik') viewGrafik(v);
    else viewWiecej(v);
    window.scrollTo(0, y);
  }
  function go(t, s) {
    var changed = t !== tab || (s || null) !== sub;
    tab = t; sub = s || null; store('m_tab', t);
    render();
    if (changed) window.scrollTo(0, 0);
  }

  var navBtns = $('mnav').getElementsByTagName('button');
  for (var nb = 0; nb < navBtns.length; nb++) navBtns[nb].onclick = function () { go(this.getAttribute('data-tab')); };
  var installEvt = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; if (tab === 'wiecej') render(); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') loadAll(false); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js')['catch'](function () {});

  if (data) { $('mnav').className = ''; render(); }
  redeemFromHash(function () {
    if (!A.token()) { showLogin(); return; }
    loadAll(true);
  });
})();
