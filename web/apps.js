/* Kafelki z „apkami” w kiosku: minutnik, budzik, radio, grafik, wydarzenia, Smart Home. ES5.
   Dotknięcie ekranu -> kafelki (po 10 s bez dotyku powrót). Dane: KalKiosk.data().apps (z /api/data). */
var KalApps = (function () {
  'use strict';

  var K = window.KalKiosk;
  var TILES_IDLE = 10000, APP_IDLE = 60000;
  var DAY_SHORT = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
  var DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

  function $(id) { return document.getElementById(id); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function store(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function hm(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.appendChild(document.createTextNode(text));
    return e;
  }
  function btn(cls, text, fn) {
    var b = el('button', 'ap-btn ' + (cls || ''), text);
    b.type = 'button';
    b.onclick = function (ev) { ev.stopPropagation(); touch(); fn(ev, b); };
    return b;
  }
  function closest(node, test) {
    while (node && node !== document) { if (test(node)) return node; node = node.parentNode; }
    return null;
  }
  function apps() {
    var a = (K.data() || {}).apps || {};
    return { tiles: a.tiles || {}, alarms: a.alarms || [], stations: a.stations || [],
      shift: a.shift || {}, home: a.home || [], ics: a.ics || [], events_main: a.events_main !== false, cameras: a.cameras || [], camera_main: a.camera_main === true, events_tomorrow: a.events_tomorrow === true,
      events_days: a.events_days || 14, events_holidays: a.events_holidays !== false,
      events_shift: a.events_shift === true, events_garbage: a.events_garbage === true, events_card: a.events_card === true,
      memo_tags: a.memo_tags || [], memo_main: a.memo_main === true,
      memo_main_all: a.memo_main_all !== false, memo_main_tags: a.memo_main_tags || [] };
  }

  // ======================= nakładka i kafelki =======================
  var root = $('apps'), view = null, idleTimer = null;

  var TILES = [
    { id: 'timer', icon: '⏱', name: 'Minutnik' },
    { id: 'alarm', icon: '⏰', name: 'Budzik' },
    { id: 'radio', icon: '📻', name: 'Radio', need: function (a) { return a.tiles.radio === true; } },
    { id: 'shift', icon: '🗓', name: 'Grafik', need: function (a) { return !(a.events_shift && hasShift(a)); } },
    { id: 'events', icon: '📅', name: 'Kalendarz', need: function (a) {
      return a.ics.length > 0 || a.events_holidays || (a.events_shift && hasShift(a)) || (a.events_garbage && garbageList().length > 0) ||
        true;  // własne wpisy (＋) można dodać zawsze
    } },
    { id: 'memo', icon: '🗒', name: 'Notatki' },
    { id: 'home', icon: '🏠', name: 'Dom', need: function (a) { return a.home.length > 0; } },
    { id: 'camera', icon: '📷', name: 'Kamera', need: function (a) { return a.cameras.length > 0; } },
    { id: 'weather', icon: '🌡', name: 'Pogoda', need: function () { return !!(K.weather && K.weather()); } }
  ];

  function hasShift(a) { return shPeople(a).length > 0; }
  // grafik: główna osoba (apps.shift) + grafiki innych osób (apps.shift.more), każdy z ikonką i imieniem/inicjałami
  function shPeople(a) {
    var sh = (a || apps()).shift || {}, out = [], more = sh.more || [];
    if (sh.start && sh.cycle && sh.cycle.length) out.push(sh);
    for (var i = 0; i < more.length; i++) if (more[i].start && more[i].cycle && more[i].cycle.length) out.push(more[i]);
    return out;
  }
  function shMark(p) { return p.icon || p.name || ''; }  // krótko (linijka, kratki miesiąca)
  function shName(p) { return ((p.icon || '') + ' ' + (p.name || '')).replace(/^ +| +$/g, ''); }
  function shDay(d, people) {  // „👨 1zm, 👩 wolne” (jedna osoba bez imienia – samo „1zm”, jak dawniej)
    var parts = [];
    for (var i = 0; i < people.length; i++) {
      var lab = shiftAt(people[i], d), m = people.length > 1 || shMark(people[i]) ? shMark(people[i]) : '';
      if (lab) parts.push((m ? m + ' ' : '') + lab);
    }
    return parts.join(', ');
  }
  function garbageList() { return (K.data() || {}).garbage || []; }

  function mark() {  // w aplikacji chowamy „Ustawienia / Pełny ekran”, żeby nie zasłaniały przycisków
    var c = document.body.className.replace(/\s*apps-(tiles|app)/g, '');
    document.body.className = c + (view === 'tiles' ? ' apps-tiles' : view ? ' apps-app' : '');
  }
  function touch() {
    mark();
    clearTimeout(idleTimer);
    if (!view) return;
    idleTimer = setTimeout(close, view === 'tiles' ? TILES_IDLE : APP_IDLE);
  }
  function close() {
    clearTimeout(idleTimer);
    view = null;
    root.className = 'hidden';
    root.innerHTML = '';
    mark();
    renderMain();
  }
  function frame(title) {
    root.innerHTML = '';
    root.className = '';
    var head = el('div', 'ap-head');
    head.appendChild(btn('ap-back', '← Wstecz', function () { openTiles(); }));
    head.appendChild(el('div', 'ap-title', title));
    root.appendChild(head);
    var body = el('div', 'ap-body');
    root.appendChild(body);
    return body;
  }

  function openTiles() {
    view = 'tiles';
    root.innerHTML = '';
    root.className = '';
    var a = apps(), grid = el('div', 'ap-tiles');
    for (var i = 0; i < TILES.length; i++) (function (t) {
      if (a.tiles[t.id] === false || (t.need && !t.need(a))) return;
      var b = btn('ap-tile', '', function () { openApp(t.id); });
      b.appendChild(el('span', 'ap-ico', t.icon));
      b.appendChild(el('span', 'ap-name', t.name));
      var sub = tileSub(t.id);
      if (sub) b.appendChild(el('span', 'ap-sub', sub));
      grid.appendChild(b);
    })(TILES[i]);
    var set = btn('ap-tile ap-tile-set', '', function () {  // jak przycisk „Ustawienia” w rogu (niezalogowany – logowanie)
      close();
      var acct = document.getElementById('acct');
      if (acct) acct.click();
    });
    set.appendChild(el('span', 'ap-ico', '⚙'));
    set.appendChild(el('span', 'ap-name', 'Ustawienia'));
    grid.appendChild(set);
    var back = btn('ap-tile ap-tile-back', '', close);
    back.appendChild(el('span', 'ap-ico', '↩'));
    back.appendChild(el('span', 'ap-name', 'Wstecz'));
    grid.appendChild(back);
    root.appendChild(grid);
    touch();
  }
  function tileSub(id) {
    if (id === 'timer' && timer.end) return fmtDur(timer.end - Date.now());
    if (id === 'timer' && timer.left) return '⏸ ' + fmtDur(timer.left);
    if (id === 'alarm') { var n = nextAlarm(); return n ? n.label : ''; }
    if (id === 'radio' && radio.idx !== null) return radio.name;
    if (id === 'shift' || (id === 'events' && apps().events_shift)) { var s = shDay(new Date(), shPeople()); return s ? 'dziś: ' + s : ''; }
    if (id === 'memo') { var mo = memoSorted(false).length; return mo ? 'do zrobienia: ' + mo : ''; }
    if (id === 'weather') { var w = K.weather(); return w && w.now && w.now.temp !== null ? 'teraz ' + K.deg(w.now.temp) : ''; }
    return '';
  }
  function openApp(id) {
    view = id;
    if (id === 'timer') renderTimer();
    else if (id === 'alarm') renderAlarms();
    else if (id === 'radio') renderRadio();
    else if (id === 'shift') renderShift(0);
    else if (id === 'events') { evOffset = 0; evPick = null; renderEvents(); notesTick(true); }
    else if (id === 'memo') { renderMemos(); memosTick(true); }
    else if (id === 'home') renderHome();
    else if (id === 'camera') renderCamera(0);
    else if (id === 'weather') renderWx(0);
    touch();
  }

  // dotknięcie ekranu kalendarza -> kafelki
  document.addEventListener('click', function (ev) {
    if (!K.loggedIn() || view || ring.on) return;
    if (closest(ev.target, function (n) {
      return n.id === 'buttons' || n.id === 'apps' || n.id === 'ring' || n.id === 'loginscreen' ||
        (n.className && String(n.className).indexOf('kal-modal') >= 0);
    })) return;
    // dotknięcie karty z prognozą -> od razu pogoda godzinowa
    if (apps().tiles.weather !== false && K.weather() && closest(ev.target, function (n) { return n.id === 'card-weather' || n.id === 'card-hourly'; })) {
      openApp('weather'); return;
    }
    openTiles();
  });
  root.addEventListener('click', touch);
  root.addEventListener('touchstart', touch);

  // ======================= minutnik =======================
  var timer = { end: 0, left: 0, total: 0 };
  try { var ts = JSON.parse(load('kal_timer')); if (ts) timer = ts; } catch (e) {}
  function saveTimer() { store('kal_timer', JSON.stringify(timer)); }
  function fmtDur(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
    return (h ? h + ':' + pad(m) : m) + ':' + pad(s % 60);
  }
  function timerRunning() { return !!timer.end; }
  function timerSet(ms) { timer = { end: 0, left: Math.max(0, ms), total: Math.max(0, ms) }; saveTimer(); }
  function timerStart() {
    if (!timer.left) return;
    timer.end = Date.now() + timer.left; timer.left = 0; saveTimer();
  }
  function timerPause() { if (timer.end) { timer.left = Math.max(0, timer.end - Date.now()); timer.end = 0; saveTimer(); } }
  function timerAdd(ms) {
    if (timer.end) timer.end = Math.max(Date.now() + 1000, timer.end + ms);
    else timer.left = Math.max(0, timer.left + ms);
    timer.total = Math.max(timer.total, timer.left);
    saveTimer();
  }
  function renderTimer() {
    var body = frame('⏱ Minutnik');
    var big = el('div', 'ap-big', ''); big.id = 'tm-big';
    body.appendChild(big);
    var row = el('div', 'ap-row');
    var presets = [1, 3, 5, 10, 15, 20, 30, 40, 45, 60];
    for (var i = 0; i < presets.length; i++) (function (m) {
      row.appendChild(btn('', m + ' min', function () { timerSet(m * 60000); timerStart(); renderTimer(); }));
    })(presets[i]);
    body.appendChild(row);
    var row2 = el('div', 'ap-row');
    row2.appendChild(btn('', '−1 min', function () { timerAdd(-60000); updTimer(); }));
    row2.appendChild(btn('', '+10 s', function () { timerAdd(10000); updTimer(); }));
    row2.appendChild(btn('', '+1 min', function () { timerAdd(60000); updTimer(); }));
    row2.appendChild(btn('', '+5 min', function () { timerAdd(300000); updTimer(); }));
    row2.appendChild(btn('', '+10 min', function () { timerAdd(600000); updTimer(); }));
    body.appendChild(row2);
    var row3 = el('div', 'ap-row');
    var go = btn('ap-primary', '', function () { if (timerRunning()) timerPause(); else timerStart(); updTimer(); });
    go.id = 'tm-go';
    row3.appendChild(go);
    row3.appendChild(btn('', 'Wyzeruj', function () { timerSet(0); updTimer(); }));
    body.appendChild(row3);
    updTimer();
  }
  function updTimer() {
    var big = $('tm-big'), go = $('tm-go');
    if (!big) return;
    big.innerHTML = fmtDur(timer.end ? timer.end - Date.now() : timer.left);
    go.innerHTML = timerRunning() ? '⏸ Pauza' : '▶ Start';
    go.disabled = !timerRunning() && !timer.left;
  }

  // ======================= budzik =======================
  var fired = {};
  try { fired = JSON.parse(load('kal_alarm_fired')) || {}; } catch (e) {}
  var snooze = null; // { at: ms, alarm }
  try { snooze = JSON.parse(load('kal_snooze')); } catch (e) {}

  function daysText(days) {
    if (!days || !days.length) return 'jednorazowo';
    if (days.length === 7) return 'codziennie';
    var s = days.slice().sort().join(',');
    if (s === '1,2,3,4,5') return 'pn–pt';
    if (s === '0,6') return 'weekend';
    var out = [];
    for (var i = 0; i < DAY_ORDER.length; i++) if (days.indexOf(DAY_ORDER[i]) >= 0) out.push(DAY_SHORT[DAY_ORDER[i]]);
    return out.join(' ');
  }
  function soundName(s) {
    if (s && s.indexOf('radio:') === 0) {
      var st = apps().stations[+s.slice(6)];
      return '📻 ' + (st ? st.name : 'radio');
    }
    var l = KalSound.list();
    for (var i = 0; i < l.length; i++) if (l[i].id === s) return l[i].name;
    return s;
  }
  function alarmNextTime(a, from) {
    var p = a.time.split(':'), d = new Date(from.getFullYear(), from.getMonth(), from.getDate(), +p[0], +p[1]);
    for (var i = 0; i < 8; i++) {
      if (d > from && (!a.days.length || a.days.indexOf(d.getDay()) >= 0)) return d;
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, +p[0], +p[1]);
    }
    return null;
  }
  function nextAlarm() {
    var now = new Date(), best = null, list = apps().alarms;
    for (var i = 0; i < list.length; i++) {
      if (!list[i].on) continue;
      var t = alarmNextTime(list[i], now);
      if (t && (!best || t < best.at)) best = { at: t, alarm: list[i] };
    }
    if (snooze && (!best || snooze.at < best.at.getTime())) best = { at: new Date(snooze.at), alarm: snooze.alarm, snoozed: true };
    if (best) {
      var tomorrow = best.at.getDate() !== now.getDate();
      best.label = (best.snoozed ? '💤 ' : '') + hm(best.at) + (tomorrow ? (best.at - now < 864e5 ? '' : ' ' + DAY_SHORT[best.at.getDay()]) : '');
    }
    return best;
  }
  function saveAlarms(list, done) {
    var d = K.data();
    d.apps = d.apps || {};
    d.apps.alarms = list;
    K.save();
    KalAuth.api('POST', '/api/apps/alarms', { alarms: list }, function (st, r) {
      if (st === 200 && r.alarms) { d.apps.alarms = r.alarms; K.save(); }
      if (done) done(st === 200);
    });
  }
  function checkAlarms(now) {
    var key = ymd(now) + ' ' + hm(now), list = apps().alarms, changed = false;
    if (snooze && Date.now() >= snooze.at) {
      var sa = snooze.alarm; snooze = null; store('kal_snooze', null);
      startRing('alarm', sa);
      return;
    }
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (!a.on || a.time !== hm(now) || (a.days.length && a.days.indexOf(now.getDay()) < 0)) continue;
      if (fired[a.id] === key) continue;
      fired[a.id] = key;
      store('kal_alarm_fired', JSON.stringify(fired));
      if (!a.days.length) { a.on = false; changed = true; } // jednorazowy – wyłącz po zadzwonieniu
      startRing('alarm', a);
    }
    if (changed) saveAlarms(list);
  }

  var edit = null; // edytowany budzik w kiosku
  function renderAlarms() {
    var body = frame('⏰ Budzik'), list = apps().alarms;
    if (edit) return renderAlarmEdit(body);
    if (snooze) {
      var sn = el('div', 'ap-note', '💤 Drzemka do ' + hm(new Date(snooze.at)) + ' ');
      sn.appendChild(btn('', 'Anuluj drzemkę', function () { snooze = null; store('kal_snooze', null); renderAlarms(); }));
      body.appendChild(sn);
    }
    if (!list.length) body.appendChild(el('div', 'ap-note', 'Brak budzików. Dodaj pierwszy poniżej albo w ustawieniach.'));
    var ul = el('div', 'ap-list');
    for (var i = 0; i < list.length; i++) (function (a, idx) {
      var row = el('div', 'ap-item' + (a.on ? '' : ' off'));
      var info = el('div', 'ap-item-main');
      info.appendChild(el('div', 'ap-item-big', a.time));
      info.appendChild(el('div', 'ap-item-sub', daysText(a.days) + (a.label ? ' · ' + a.label : '') + ' · ' + soundName(a.sound)));
      info.onclick = function () { edit = JSON.parse(JSON.stringify(a)); edit._idx = idx; renderAlarms(); };
      row.appendChild(info);
      row.appendChild(btn(a.on ? 'ap-on' : '', a.on ? 'WŁ' : 'WYŁ', function () {
        a.on = !a.on; saveAlarms(list); renderAlarms();
      }));
      ul.appendChild(row);
    })(list[i], i);
    body.appendChild(ul);
    var row2 = el('div', 'ap-row');
    row2.appendChild(btn('ap-primary', '+ Dodaj budzik', function () {
      var n = new Date(Date.now() + 3600000);
      edit = { time: pad(n.getHours()) + ':00', days: [], on: true, sound: 'alarm', label: '', snooze: 5, _idx: -1 };
      renderAlarms();
    }));
    body.appendChild(row2);
  }
  function renderAlarmEdit(body) {
    var p = edit.time.split(':'), h = +p[0], m = +p[1];
    function setT(nh, nm) { nh = (nh + 24) % 24; nm = (nm + 60) % 60; edit.time = pad(nh) + ':' + pad(nm); renderAlarms(); }
    var tr = el('div', 'ap-time');
    var col1 = el('div', 'ap-col'), col2 = el('div', 'ap-col');
    col1.appendChild(btn('', '▲', function () { setT(h + 1, m); }));
    col1.appendChild(el('div', 'ap-big', pad(h)));
    col1.appendChild(btn('', '▼', function () { setT(h - 1, m); }));
    col2.appendChild(btn('', '▲', function () { setT(h, m + (m % 5 ? 1 : 5)); }));
    col2.appendChild(el('div', 'ap-big', pad(m)));
    col2.appendChild(btn('', '▼', function () { setT(h, m - (m % 5 ? 1 : 5)); }));
    tr.appendChild(col1); tr.appendChild(el('div', 'ap-big', ':')); tr.appendChild(col2);
    var fine = el('div', 'ap-col');
    fine.appendChild(btn('', '+1 min', function () { setT(h, m + 1); }));
    fine.appendChild(btn('', '−1 min', function () { setT(h, m - 1); }));
    tr.appendChild(fine);
    body.appendChild(tr);

    var dr = el('div', 'ap-row');
    for (var i = 0; i < DAY_ORDER.length; i++) (function (d) {
      var on = edit.days.indexOf(d) >= 0;
      dr.appendChild(btn('ap-day' + (on ? ' ap-on' : ''), DAY_SHORT[d], function () {
        var k = edit.days.indexOf(d);
        if (k >= 0) edit.days.splice(k, 1); else edit.days.push(d);
        renderAlarms();
      }));
    })(DAY_ORDER[i]);
    body.appendChild(dr);
    var pr = el('div', 'ap-row');
    pr.appendChild(btn('', 'jednorazowo', function () { edit.days = []; renderAlarms(); }));
    pr.appendChild(btn('', 'pn–pt', function () { edit.days = [1, 2, 3, 4, 5]; renderAlarms(); }));
    pr.appendChild(btn('', 'codziennie', function () { edit.days = [0, 1, 2, 3, 4, 5, 6]; renderAlarms(); }));
    pr.appendChild(el('span', 'ap-note', daysText(edit.days)));
    body.appendChild(pr);

    var sr = el('div', 'ap-row');
    var opts = ['alarm', 'bell', 'chime', 'beep', 'dingdong'], st = apps().tiles.radio === false ? [] : apps().stations;
    for (var j = 0; j < st.length && j < 6; j++) opts.push('radio:' + j);
    for (var k = 0; k < opts.length; k++) (function (s) {
      sr.appendChild(btn('ap-small' + (edit.sound === s ? ' ap-on' : ''), soundName(s), function () { edit.sound = s; renderAlarms(); }));
    })(opts[k]);
    body.appendChild(sr);

    var ar = el('div', 'ap-row');
    ar.appendChild(btn('ap-primary', '✓ Zapisz', function () {
      var list = apps().alarms.slice(), a = { time: edit.time, days: edit.days, on: true, sound: edit.sound,
        label: edit.label || '', snooze: edit.snooze || 5, id: edit.id };
      if (edit._idx >= 0) list[edit._idx] = a; else list.push(a);
      edit = null;
      saveAlarms(list, function (ok) { if (!ok) flashNote('Nie udało się zapisać na serwerze – budzik działa na tym urządzeniu.'); });
      renderAlarms();
    }));
    if (edit._idx >= 0) ar.appendChild(btn('ap-danger', 'Usuń', function () {
      var list = apps().alarms.slice(); list.splice(edit._idx, 1); edit = null; saveAlarms(list); renderAlarms();
    }));
    ar.appendChild(btn('', 'Anuluj', function () { edit = null; renderAlarms(); }));
    body.appendChild(ar);
  }
  function flashNote(t) {
    var b = root.querySelector('.ap-body');
    if (b) b.insertBefore(el('div', 'ap-note ap-warn', t), b.firstChild);
  }

  // ======================= dzwonienie (budzik / minutnik) =======================
  var ring = { on: false, kind: '', alarm: null, timer: null, stopAt: 0 };
  function startRing(kind, alarm) {
    if (ring.on) stopRing(true);
    ring = { on: true, kind: kind, alarm: alarm, timer: null, stopAt: Date.now() + (kind === 'alarm' ? 10 : 2) * 60000 };
    var box = $('ring');
    box.innerHTML = '';
    box.className = '';
    box.appendChild(el('div', 'rg-ico', kind === 'alarm' ? '⏰' : '⏱'));
    box.appendChild(el('div', 'rg-title', kind === 'alarm' ? (alarm.label || 'Budzik') + ' ' + alarm.time : 'Koniec odliczania'));
    var row = el('div', 'rg-row');
    var useRadio = kind === 'alarm' && alarm.sound && alarm.sound.indexOf('radio:') === 0 && apps().tiles.radio !== false;
    row.appendChild(btn('rg-stop', 'Stop', function () { stopRing(); }));
    // budzik z radiem: wyłącz budzik, ale zostaw radio (dalej gra jak zwykłe radio, z kafelka można je wyłączyć)
    if (useRadio) row.appendChild(btn('rg-play', '📻 Graj dalej', function () {
      radio.byAlarm = false;
      stopRing();
    }));
    if (kind === 'alarm') row.appendChild(btn('rg-snooze', '💤 Drzemka ' + (alarm.snooze || 5) + ' min', function () {
      snooze = { at: Date.now() + (alarm.snooze || 5) * 60000, alarm: alarm };
      store('kal_snooze', JSON.stringify(snooze));
      stopRing();
    }));
    box.appendChild(row);
    K.wake();
    if (useRadio) {
      radioPlay(+alarm.sound.slice(6), true);
      ring.timer = setInterval(function () {
        if (Date.now() > ring.stopAt) return stopRing();
        if (radio.state !== 'playing' && radio.state !== 'connecting') beep();  // radio nie gra (błąd, limit) – zwykły alarm
      }, 3000);
    } else {
      beep();
      ring.timer = setInterval(function () { if (Date.now() > ring.stopAt) stopRing(); else beep(); }, 2600);
    }
    renderMain();
  }
  function beep() {
    var s = ring.kind === 'alarm' ? (ring.alarm.sound && ring.alarm.sound.indexOf('radio:') !== 0 ? ring.alarm.sound : 'alarm') : 'bell';
    KalSound.play(s, 2);
  }
  function stopRing(silent) {
    clearInterval(ring.timer);
    if (ring.kind === 'alarm' && ring.alarm && ring.alarm.sound && ring.alarm.sound.indexOf('radio:') === 0 && radio.byAlarm) radioStop();
    ring = { on: false, kind: '', alarm: null, timer: null, stopAt: 0 };
    $('ring').className = 'hidden';
    if (!silent) renderMain();
  }

  // ======================= radio =======================
  var audio = $('radio-audio');
  var radio = { idx: null, name: '', state: 'stop', msg: '', retries: 0, byAlarm: false, sleepAt: 0 };
  var vol = parseFloat(load('kal_radio_vol'));
  audio.volume = vol >= 0 && vol <= 1 ? vol : 0.7;
  function radioPlay(idx, byAlarm, viaServer) {
    var st = apps().stations[idx];
    if (!st) { radio.state = 'error'; radio.msg = 'Brak stacji.'; updRadio(); return; }
    radio.idx = idx; radio.name = st.name; radio.state = 'connecting'; radio.msg = ''; radio.byAlarm = !!byAlarm;
    updRadio();
    KalAuth.api('POST', '/api/radio/play', { idx: idx, proxy: !!viaServer }, function (s, d) {
      if (radio.idx !== idx) return;
      if (s !== 200 || !d.src) { radio.state = 'error'; radio.msg = d.message || 'Stacja nie odpowiada.'; updRadio(); return; }
      radio.direct = !!d.direct; radio.viaServer = !!viaServer;
      audio.src = d.src;
      var p = audio.play();
      if (p && p['catch']) p['catch'](function () {
        radio.state = 'error'; radio.msg = 'Przeglądarka zablokowała dźwięk – dotknij ▶.'; updRadio();
      });
    });
  }
  function radioStop() {
    radio.idx = null; radio.state = 'stop'; radio.msg = ''; radio.byAlarm = false; radio.sleepAt = 0;
    try { audio.pause(); } catch (e) {}
    audio.removeAttribute('src');
    try { audio.load(); } catch (e) {}
    updRadio();
  }
  audio.addEventListener('playing', function () { radio.state = 'playing'; radio.retries = 0; radio.msg = ''; updRadio(); });
  audio.addEventListener('waiting', function () { if (radio.idx !== null) { radio.state = 'connecting'; updRadio(); } });
  audio.addEventListener('error', function () {
    if (radio.idx === null) return;
    if (radio.direct && !radio.viaServer && radio.state !== 'playing') {  // telefon nie zagrał bezpośrednio – przez serwer
      radioPlay(radio.idx, radio.byAlarm, true);
      return;
    }
    if (radio.retries < 3) {  // zerwany strumień – spróbuj ponownie
      radio.retries++;
      var idx = radio.idx, by = radio.byAlarm;
      radio.state = 'connecting'; updRadio();
      var via = radio.viaServer;
      setTimeout(function () { if (radio.idx === idx) radioPlay(idx, by, via); }, 4000);
    } else { radio.state = 'error'; radio.msg = 'Nie udało się odtworzyć stacji.'; updRadio(); }
  });
  // skala głośności: na dole drobne kroki (ciche słuchanie nocą), wyżej co 10%
  var VOL_STEPS = [0, 1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100];
  function stepVol(dir) {
    var cur = Math.round(audio.volume * 100), i, best = 0;
    for (i = 0; i < VOL_STEPS.length; i++) if (Math.abs(VOL_STEPS[i] - cur) < Math.abs(VOL_STEPS[best] - cur)) best = i;
    i = Math.max(0, Math.min(VOL_STEPS.length - 1, best + dir));
    setVol(VOL_STEPS[i] / 100);
  }
  function setVol(v) {
    audio.volume = Math.max(0, Math.min(1, Math.round(v * 100) / 100));
    store('kal_radio_vol', String(audio.volume));
    updRadio();
  }
  function renderRadio() {
    var body = frame('📻 Radio'), st = apps().stations;
    var now = el('div', 'ap-note'); now.id = 'rd-now'; body.appendChild(now);
    var ctl = el('div', 'ap-row');
    var stop = btn('ap-danger', '■ Stop', function () { radioStop(); renderRadio(); }); stop.id = 'rd-stop';
    ctl.appendChild(stop);
    ctl.appendChild(btn('', '🔉 −', function () { stepVol(-1); }));
    var v = el('span', 'ap-note'); v.id = 'rd-vol'; ctl.appendChild(v);
    ctl.appendChild(btn('', '🔊 +', function () { stepVol(1); }));
    var sl = btn('', '', function () {
      var steps = [0, 15, 30, 60, 90], cur = radio.sleepAt ? Math.round((radio.sleepAt - Date.now()) / 60000) : 0, nxt = 0;
      for (var i = 0; i < steps.length; i++) if (steps[i] > cur + 1) { nxt = steps[i]; break; }
      radio.sleepAt = nxt ? Date.now() + nxt * 60000 : 0;
      updRadio();
    });
    sl.id = 'rd-sleep';
    ctl.appendChild(sl);
    body.appendChild(ctl);
    if (!st.length) body.appendChild(el('div', 'ap-note', 'Brak stacji. Dodaj je w ustawieniach (wyszukiwarka albo link).'));
    var grid = el('div', 'ap-grid');
    for (var i = 0; i < st.length; i++) (function (s, idx) {
      var b = btn('ap-station' + (radio.idx === idx ? ' ap-on' : ''), s.name, function () { radioPlay(idx); renderRadio(); });
      grid.appendChild(b);
    })(st[i], i);
    body.appendChild(grid);
    updRadio();
  }
  function updRadio() {
    var now = $('rd-now');
    if (now) {
      var t = radio.idx === null ? 'Wybierz stację' :
        (radio.state === 'playing' ? '▶ ' : radio.state === 'connecting' ? '⏳ łączę… ' : '⚠ ') + radio.name + (radio.msg ? ' – ' + radio.msg : '');
      now.innerHTML = ''; now.appendChild(document.createTextNode(t));
      $('rd-stop').disabled = radio.idx === null;
      $('rd-vol').innerHTML = Math.round(audio.volume * 100) + '%';
      var left = radio.sleepAt ? Math.max(1, Math.round((radio.sleepAt - Date.now()) / 60000)) : 0;
      $('rd-sleep').innerHTML = left ? '🌙 wył. za ' + left + ' min' : '🌙 wyłącznik czasowy';
    }
    renderMain();
  }

  // ======================= grafik pracy =======================
  function shiftOf(d) { return shiftAt(apps().shift, d); }
  function shiftAt(sh, d) {
    if (!sh || !sh.start || !sh.cycle || !sh.cycle.length) return '';
    var p = sh.start.split('-');
    var diff = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(+p[0], p[1] - 1, +p[2])) / 864e5);
    if (diff < 0) return '';
    var v = sh.cycle[diff % sh.cycle.length] || '';
    return v || 'wolne';
  }
  function shiftColor(label, sh) {
    if (!label || /^wolne$/i.test(label)) return '';
    var colors = ['#2f6fd6', '#2e9e4f', '#b3412e', '#8e44ad', '#c27c0e', '#16a085', '#7f8c8d', '#d35400'];
    var seen = [], cyc = (sh || apps().shift).cycle || [];
    for (var i = 0; i < cyc.length; i++) if (cyc[i] && !/^wolne$/i.test(cyc[i]) && seen.indexOf(cyc[i]) < 0) seen.push(cyc[i]);
    var k = seen.indexOf(label);
    return colors[(k < 0 ? 0 : k) % colors.length];
  }
  var MONTHS = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień',
    'Październik', 'Listopad', 'Grudzień'];
  var shWho = -1;  // kafelek „Grafik”: -1 = wszyscy, inaczej numer osoby
  function renderShift(offset) {
    var body = frame('🗓 Grafik pracy'), all = shPeople();
    if (!all.length) {
      body.appendChild(el('div', 'ap-note', 'Grafik nie jest ustawiony. Wpisz datę startu i cykl w ustawieniach.'));
      return;
    }
    if (shWho >= all.length) shWho = -1;
    var people = shWho < 0 ? all : [all[shWho]], multi = people.length > 1;
    if (all.length > 1) {  // wybór osoby
      var who = el('div', 'ap-row ap-center sh-who');
      who.appendChild(btn(shWho < 0 ? 'on' : '', 'Wszyscy', function () { shWho = -1; renderShift(offset); }));
      for (var w = 0; w < all.length; w++) (function (k) {
        who.appendChild(btn(shWho === k ? 'on' : '', shName(all[k]) || 'Osoba ' + (k + 1), function () { shWho = k; renderShift(offset); }));
      })(w);
      body.appendChild(who);
    }
    var now = new Date(), first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    var nav = el('div', 'ap-row ap-center');
    nav.appendChild(btn('', '◀', function () { renderShift(offset - 1); }));
    nav.appendChild(el('span', 'ap-month', MONTHS[first.getMonth()] + ' ' + first.getFullYear()));
    nav.appendChild(btn('', '▶', function () { renderShift(offset + 1); }));
    if (offset) nav.appendChild(btn('', 'Dziś', function () { renderShift(0); }));
    body.appendChild(nav);
    var grid = el('div', 'sh-grid');
    for (var i = 0; i < 7; i++) grid.appendChild(el('div', 'sh-hd', DAY_SHORT[DAY_ORDER[i]]));
    var lead = (first.getDay() + 6) % 7;
    for (i = 0; i < lead; i++) grid.appendChild(el('div', 'sh-cell sh-empty'));
    var days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), today = ymd(now);
    for (var d = 1; d <= days; d++) {
      var date = new Date(first.getFullYear(), first.getMonth(), d);
      var cell = el('div', 'sh-cell' + (ymd(date) === today ? ' sh-today' : '') + (multi ? ' sh-multi' : ''));
      cell.appendChild(el('div', 'sh-day', d));
      for (var k = 0; k < people.length; k++) {
        var lab = shiftAt(people[k], date), c = shiftColor(lab, people[k]), m = multi ? shMark(people[k]) : '';
        if (!lab) continue;
        var tag = el('div', 'sh-lab' + (c ? '' : ' sh-off'), (m ? m + ' ' : '') + lab);
        if (c) tag.style.background = c;
        cell.appendChild(tag);
      }
      grid.appendChild(cell);
    }
    body.appendChild(grid);
  }

  // ======================= wydarzenia (Google itp.) =======================
  var events = null, eventsAt = 0, eventsAsked = 0;
  try { var se = JSON.parse(load('kal_events')); if (se) { events = se.items; eventsAt = se.at; } } catch (e) {}
  function eventsTick(force) {
    if (!K.loggedIn() || !apps().ics.length) { events = null; return; }
    if (!force && Date.now() - eventsAsked < 15 * 60000) return;
    eventsAsked = Date.now();
    KalAuth.api('GET', '/api/events?_=' + Date.now(), null, function (st, d) {
      if (st === 200) {
        events = d.items || []; eventsAt = Date.now();
        store('kal_events', JSON.stringify({ items: events, at: eventsAt }));
        renderMain();
        if (view === 'events') renderEvents();
      }
    });
  }
  // własne wpisy (serwer: /api/notes) – synchronizowane między urządzeniami konta
  var notes = [], notesAsked = 0, noteDlg = null;
  try { notes = JSON.parse(load('kal_notes')) || []; } catch (e) { notes = []; }
  function notesSave() {
    notes.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id; });
    store('kal_notes', JSON.stringify(notes));
  }
  function notesTick(force) {
    if (!K.loggedIn()) return;
    if (!force && Date.now() - notesAsked < 15 * 60000) return;
    notesAsked = Date.now();
    KalAuth.api('GET', '/api/notes?_=' + Date.now(), null, function (st, d) {
      if (st !== 200) return;
      notes = d.items || []; notesSave();
      renderMain();
      if (view === 'events' && !noteDlg) renderEvents();
    });
  }
  function noteItems(fromDate, toYmd) {
    var out = [], from = ymd(fromDate);
    for (var i = 0; i < notes.length; i++) if (notes[i].date >= from && notes[i].date <= toYmd)
      out.push({ date: notes[i].date, allday: true, title: notes[i].title, note: true, nid: notes[i].id, start: 0 });
    return out;
  }
  function delNote(nid, b) {
    if (b.getAttribute('data-armed') !== '1') {  // pierwsze dotknięcie – „Usuń?”, drugie – usuwa
      b.setAttribute('data-armed', '1'); b.innerHTML = ''; b.appendChild(document.createTextNode('Usuń?'));
      b.className = 'ap-btn ev-del armed';
      setTimeout(function () { if (b.parentNode) { b.setAttribute('data-armed', ''); b.innerHTML = '✕'; b.className = 'ap-btn ev-del'; } }, 4000);
      return;
    }
    b.disabled = true;
    KalAuth.api('POST', '/api/notes/' + nid + '/delete', {}, function (st) {
      if (st === 200 || st === 404) {
        for (var i = notes.length - 1; i >= 0; i--) if (notes[i].id === nid) notes.splice(i, 1);
        notesSave(); renderMain(); renderEvents();
      } else { b.disabled = false; b.innerHTML = ''; b.appendChild(document.createTextNode('✗ błąd')); }
    });
  }
  function openNoteDlg() {
    if (noteDlg) return;
    var now = new Date(), box = el('div', 'ev-dlg'), card = el('div', 'ev-dlg-box');
    // dwie linijki u góry ekranu (klawiatura telefonu zasłania dół): „Nowy wpis [data]” / „[tekst] [OK] [✕]”
    var date = el('input', 'ev-dlg-date');
    date.type = 'date'; date.value = evPick || ymd(now);
    var txt = el('input', 'ev-dlg-text');
    txt.type = 'text'; txt.maxLength = 120; txt.placeholder = 'np. Wizyta u dentysty 16:00';
    txt.setAttribute('autocomplete', 'off');
    var msg = el('div', 'ev-dlg-msg', '');
    var l1 = el('div', 'ev-dlg-l1'), row = el('div', 'ev-dlg-l2');
    function shut() { if (box.parentNode) box.parentNode.removeChild(box); noteDlg = null; touch(); }
    function ok() {
      var t = txt.value.replace(/\s+/g, ' ').replace(/^ | $/g, ''), d = date.value;
      if (!t) { msg.innerHTML = ''; msg.appendChild(document.createTextNode('Wpisz treść.')); txt.focus(); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) { msg.innerHTML = ''; msg.appendChild(document.createTextNode('Wybierz dzień.')); return; }
      okB.disabled = true;
      KalAuth.api('POST', '/api/notes', { date: d, title: t }, function (st, r) {
        okB.disabled = false;
        if (st !== 200) { msg.innerHTML = ''; msg.appendChild(document.createTextNode((r && r.message) || 'Nie udało się zapisać.')); return; }
        notes.push(r.item); notesSave();
        shut();
        if (evMode === 'month') {  // pokaż miesiąc i dzień z nowym wpisem
          var p = r.item.date.split('-');
          evOffset = (+p[0] - now.getFullYear()) * 12 + (+p[1] - 1 - now.getMonth());
          evPick = r.item.date;
        }
        renderEvents(); renderMain();
      });
    }
    var okB = btn('on', 'OK', ok);
    row.appendChild(okB);
    row.appendChild(btn('', '✕', shut));
    txt.onkeydown = function (ev) { touch(); if (ev.keyCode === 13) ok(); else if (ev.keyCode === 27) shut(); };
    txt.oninput = date.onchange = touch;
    box.onclick = function (ev) { ev.stopPropagation(); touch(); if (ev.target === box) shut(); };
    l1.appendChild(el('span', 'ev-dlg-title', 'Nowy wpis')); l1.appendChild(date);
    row.insertBefore(txt, row.firstChild);
    card.appendChild(l1); card.appendChild(row); card.appendChild(msg);
    box.appendChild(card);
    root.appendChild(box);
    noteDlg = box;
    setTimeout(function () { try { txt.focus(); } catch (e) {} }, 50);
  }
  // ======================= notatki (bez daty; serwer: /api/memos) =======================
  var memos = [], memosAsked = 0, memoDlg = null, memoSort = load('kal_memo_sort') === 'tag' ? 'tag' : 'date';
  try { memos = JSON.parse(load('kal_memos')) || []; } catch (e) { memos = []; }
  function memosSave() { store('kal_memos', JSON.stringify(memos)); }
  function memosTick(force) {
    if (!K.loggedIn() || apps().tiles.memo === false) return;
    if (!force && Date.now() - memosAsked < 15 * 60000) return;
    memosAsked = Date.now();
    KalAuth.api('GET', '/api/memos?_=' + Date.now(), null, function (st, d) {
      if (st !== 200) return;
      memos = d.items || []; memosSave();
      renderMain();
      if (view === 'memo' && !memoDlg) renderMemos();
    });
  }
  function memoTag(id) {  // {t: kategoria, i: pozycja na liście z ustawień} albo null (brak / usunięta)
    var t = apps().memo_tags;
    for (var i = 0; id && i < t.length; i++) if (t[i].id === id) return { t: t[i], i: i };
    return null;
  }
  function memoSorted(all) {  // zrobione zawsze na dole; „data dodania” – najnowsze u góry
    var n = apps().memo_tags.length, list = [];
    for (var i = 0; i < memos.length; i++) if (all || !memos[i].done) list.push(memos[i]);
    function rank(m) { var t = memoTag(m.tag); return t ? t.i : n; }
    list.sort(function (a, b) {
      if (!!a.done !== !!b.done) return a.done ? 1 : -1;
      if (memoSort === 'tag' && rank(a) !== rank(b)) return rank(a) - rank(b);
      return (b.created - a.created) || (b.id - a.id);
    });
    return list;
  }
  function memoPut(m) {
    for (var i = 0; i < memos.length; i++) if (memos[i].id === m.id) { memos[i] = m; return; }
    memos.push(m);
  }
  function tagText(t) { return (t.icon ? t.icon + ' ' : '') + t.name; }
  function armed(b, label) {  // pierwsze dotknięcie – „Usuń?”, drugie – wykonuje
    if (b.getAttribute('data-armed') === '1') return true;
    b.setAttribute('data-armed', '1'); b.innerHTML = ''; b.appendChild(document.createTextNode('Usuń?'));
    b.className += ' armed';
    setTimeout(function () {
      if (!b.parentNode) return;
      b.setAttribute('data-armed', ''); b.innerHTML = ''; b.appendChild(document.createTextNode(label));
      b.className = b.className.replace(/ armed/g, '');
    }, 4000);
    return false;
  }
  function memoSet(m, patch, b) {
    if (b) b.disabled = true;
    KalAuth.api('POST', '/api/memos/' + m.id, patch, function (st, r) {
      if (st === 200) { memoPut(r.item); memosSave(); renderMain(); }
      else if (st === 404) { memosTick(true); return; }
      renderMemos();
      if (st !== 200) flashNote((r && r.message) || 'Nie udało się zapisać – sprawdź internet.');
    });
  }
  function delMemo(m, b) {
    if (!armed(b, '✕')) return;
    b.disabled = true;
    KalAuth.api('POST', '/api/memos/' + m.id + '/delete', {}, function (st) {
      if (st === 200 || st === 404) {
        for (var i = memos.length - 1; i >= 0; i--) if (memos[i].id === m.id) memos.splice(i, 1);
        memosSave(); renderMain(); renderMemos();
      } else { b.disabled = false; b.innerHTML = ''; b.appendChild(document.createTextNode('✗ błąd')); }
    });
  }
  function renderMemos() {
    var body = frame('🗒 Notatki');
    var r = el('div', 'ap-row ap-center ev-modes');
    r.appendChild(btn('ev-add', '＋', function () { openMemoDlg(null); }));
    r.appendChild(btn(memoSort === 'date' ? 'on' : '', '🕒 Data dodania', function () { memoSort = 'date'; store('kal_memo_sort', 'date'); renderMemos(); }));
    r.appendChild(btn(memoSort === 'tag' ? 'on' : '', '🏷 Kategoria', function () { memoSort = 'tag'; store('kal_memo_sort', 'tag'); renderMemos(); }));
    (root.querySelector('.ap-head') || body).appendChild(r);
    var list = memoSorted(true), head = null;
    if (!list.length) { body.appendChild(el('div', 'ap-note', 'Brak notatek. Dotknij ＋, aby dodać.')); return; }
    for (var i = 0; i < list.length; i++) (function (m) {
      var t = memoTag(m.tag);
      var h = m.done ? 'Zrobione' : memoSort === 'tag' ? (t ? tagText(t.t) : 'Bez kategorii') : null;
      if (h !== null && h !== head) { head = h; body.appendChild(el('div', 'ev-day mm-head', h)); }
      var row = el('div', 'mm-item' + (m.done ? ' done' : ''));
      row.appendChild(btn('mm-chk' + (m.done ? ' on' : ''), m.done ? '✓' : ' ', function (ev, b) { memoSet(m, { done: !m.done }, b); }));
      var tx = el('span', 'mm-text');
      if (t && memoSort !== 'tag') tx.appendChild(el('span', 'mm-tag', tagText(t.t)));
      tx.appendChild(document.createTextNode(m.text));
      tx.onclick = function () { openMemoDlg(m); };
      row.appendChild(tx);
      row.appendChild(btn('mm-btn', '✎', function () { openMemoDlg(m); }));
      row.appendChild(btn('mm-btn mm-del', '✕', function (ev, b) { delMemo(m, b); }));
      body.appendChild(row);
    })(list[i]);
  }
  function openMemoDlg(m) {
    if (memoDlg) return;
    // jak „Nowy wpis” w kalendarzu: dwie linijki u góry ekranu – „Notatka [kategoria]” / „[tekst] [OK] [✕]”
    var box = el('div', 'ev-dlg'), card = el('div', 'ev-dlg-box'), msg = el('div', 'ev-dlg-msg', '');
    var l1 = el('div', 'ev-dlg-l1'), row = el('div', 'ev-dlg-l2');
    var sel = el('select', 'ev-dlg-date mm-sel'), tags = apps().memo_tags, o = el('option', '', 'bez kategorii');
    o.value = ''; sel.appendChild(o);
    for (var i = 0; i < tags.length; i++) { o = el('option', '', tagText(tags[i])); o.value = tags[i].id; sel.appendChild(o); }
    var last = load('kal_memo_tag');  // nowa notatka – ostatnio wybrana kategoria
    sel.value = m ? (memoTag(m.tag) ? m.tag : '') : (memoTag(last) ? last : '');
    var txt = el('input', 'ev-dlg-text');
    txt.type = 'text'; txt.maxLength = 300; txt.placeholder = 'np. Kupić mleko'; txt.value = m ? m.text : '';
    txt.setAttribute('autocomplete', 'off');
    function say(t) { msg.innerHTML = ''; msg.appendChild(document.createTextNode(t)); }
    function shut() { if (box.parentNode) box.parentNode.removeChild(box); memoDlg = null; touch(); }
    function ok() {
      var t = txt.value.replace(/\s+/g, ' ').replace(/^ | $/g, '');
      if (!t) { say('Wpisz treść.'); txt.focus(); return; }
      okB.disabled = true;
      KalAuth.api('POST', m ? '/api/memos/' + m.id : '/api/memos', { text: t, tag: sel.value }, function (st, r) {
        okB.disabled = false;
        if (st !== 200) { say((r && r.message) || 'Nie udało się zapisać.'); return; }
        if (!m) store('kal_memo_tag', sel.value);
        memoPut(r.item); memosSave();
        shut(); renderMemos(); renderMain();
      });
    }
    var okB = btn('on', 'OK', ok);
    row.appendChild(txt); row.appendChild(okB); row.appendChild(btn('', '✕', shut));
    txt.onkeydown = function (ev) { touch(); if (ev.keyCode === 13) ok(); else if (ev.keyCode === 27) shut(); };
    txt.oninput = sel.onchange = touch;
    box.onclick = function (ev) { ev.stopPropagation(); touch(); if (ev.target === box) shut(); };
    l1.appendChild(el('span', 'ev-dlg-title', m ? 'Edycja notatki' : 'Nowa notatka')); l1.appendChild(sel);
    card.appendChild(l1); card.appendChild(row); card.appendChild(msg);
    box.appendChild(card);
    root.appendChild(box);
    memoDlg = box;
    setTimeout(function () { try { txt.focus(); } catch (e) {} }, 50);
  }
  function dayLabel(dateStr, now) {
    var t = ymd(now), tm = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
    if (dateStr === t) return 'Dziś';
    if (dateStr === tm) return 'Jutro';
    var p = dateStr.split('-'), d = new Date(+p[0], p[1] - 1, +p[2]);
    return DAY_SHORT[d.getDay()] + ' ' + d.getDate() + '.' + pad(d.getMonth() + 1) +
      (d.getFullYear() !== now.getFullYear() ? '.' + d.getFullYear() : '');
  }
  function upcoming(now, days) {
    var out = [], limit = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days)), t = now.getTime() / 1000;
    for (var i = 0; events && i < events.length; i++) {
      var e = events[i];
      if (e.date > limit) continue;
      if (e.allday ? e.date < ymd(now) : e.end < t) continue;
      out.push(e);
    }
    return out;
  }
  // wydarzenia + (opcjonalnie) wbudowane polskie święta, posortowane
  function holidayItems(fromDate, toYmd, list) {
    var out = [];
    if (!apps().events_holidays || !K.holidayOf) return out;
    var seen = {};
    for (var i = 0; i < list.length; i++) if (list[i].allday) seen[list[i].date + '|' + String(list[i].title).toLowerCase()] = 1;
    for (var d = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate()); ymd(d) <= toYmd;
         d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      var h = K.holidayOf(d);
      if (h && !seen[ymd(d) + '|' + h.name.toLowerCase()])
        out.push({ date: ymd(d), allday: true, title: h.name, hol: true, free: h.free, start: 0 });
    }
    return out;
  }
  function shiftItems(fromDate, toYmd) {  // grafik pracy jako pozycja dnia (bez dni wolnych)
    var out = [], a = apps(), people = shPeople(a);
    if (!a.events_shift || !people.length) return out;
    for (var d = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate()); ymd(d) <= toYmd;
         d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      for (var k = 0; k < people.length; k++) {
        var lab = shiftAt(people[k], d), m = people.length > 1 || shMark(people[k]) ? shMark(people[k]) : '';
        if (lab && !/^wolne$/i.test(lab)) out.push({ date: ymd(d), allday: true, title: (m ? m + ' ' : '') + lab, shift: true,
          color: shiftColor(lab, people[k]), start: 0 });
      }
    }
    return out;
  }
  function garbageItems(fromDate, toYmd) {
    var out = [], g = garbageList(), from = ymd(fromDate);
    if (!apps().events_garbage) return out;
    for (var i = 0; i < g.length; i++) if (g[i].date >= from && g[i].date <= toYmd)
      out.push({ date: g[i].date, allday: true, title: g[i].label || g[i].type, gar: true, gtype: g[i].type, start: 0 });
    return out;
  }
  var GAR_COLORS = { zmieszane: '#6b6b6b', plastik: '#f2c200', papier: '#2f6fd6', szklo: '#2e9e4f',
    bio: '#8b5a2b', gabaryty: '#a050c0', popiol: '#9a9a9a', elektro: '#e05a2b', platnosc: '#e8e8e8', inne: '#777' };
  function rank(e) { return e.hol ? 0 : e.shift ? 1 : e.gar ? 2 : e.note ? 3 : e.allday ? 3 : 4; }
  function withHolidays(list, fromDate, toYmd) {
    var all = holidayItems(fromDate, toYmd, list).concat(shiftItems(fromDate, toYmd), garbageItems(fromDate, toYmd),
      noteItems(fromDate, toYmd), list);
    all.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (rank(a) !== rank(b)) return rank(a) - rank(b);     // święto, grafik, odpady, cały dzień, godziny
      if (a.allday !== b.allday) return a.allday ? -1 : 1;
      return (a.start || 0) - (b.start || 0);
    });
    return all;
  }
  function rangeText(days) {
    return days === 7 ? '7 dniach' : days === 14 ? '2 tygodniach' : days === 31 ? '31 dniach' :
      days === 92 ? '3 miesiącach' : days === 183 ? '6 miesiącach' : '12 miesiącach';
  }
  var evMode = load('kal_ev_mode') === 'month' ? 'month' : 'list', evOffset = 0, evPick = null;
  function evRow(e, now) {
    var row = el('div', 'ev-item' + (e.hol ? ' ev-hol' + (e.free ? ' ev-free' : '') : '') + (e.shift ? ' ev-shift' : '') + (e.gar ? ' ev-gar' : '') +
      (e.note ? ' ev-note' : ''));
    if (e.note) (function (nid) {  // własny wpis – ✕ usuwa (po potwierdzeniu)
      row.appendChild(btn('ev-del', '✕', function (ev, b) { delNote(nid, b); }));
    })(e.nid);
    row.appendChild(el('span', 'ev-time', e.hol ? (e.free ? 'dzień wolny' : 'święto') : e.shift ? 'grafik' : e.gar ? 'odpady' : e.note ? 'wpis' :
      e.allday ? 'cały dzień' : hm(new Date(e.start * 1000))));
    var tt = el('span', 'ev-title');
    if (e.shift || e.gar) {
      var dot = el('span', 'ev-dot');
      dot.style.background = e.shift ? e.color || '#2f6fd6' : GAR_COLORS[e.gtype] || GAR_COLORS.inne;
      tt.appendChild(dot);
    }
    tt.appendChild(document.createTextNode(e.title));
    row.appendChild(tt);
    if (!e.hol && !e.shift && !e.gar && !e.note && (apps().ics.length > 1 || e.where))
      row.appendChild(el('span', 'ev-cal', (e.where ? e.where + ' · ' : '') + (apps().ics.length > 1 ? e.cal : '')));
    return row;
  }
  function modeBtn(body) {
    var r = el('div', 'ap-row ap-center ev-modes');
    r.appendChild(btn('ev-add', '＋', function () { openNoteDlg(); }));  // nowy wpis (na wybrany dzień albo dziś)
    r.appendChild(btn(evMode === 'list' ? 'on' : '', '☰ Lista', function () { evMode = 'list'; store('kal_ev_mode', 'list'); renderEvents(); }));
    r.appendChild(btn(evMode === 'month' ? 'on' : '', '📅 Miesiąc', function () { evMode = 'month'; store('kal_ev_mode', 'month'); evOffset = 0; evPick = null; renderEvents(); }));
    var head = root.querySelector('.ap-head');
    (head || body).appendChild(r);  // w poziomie po prawej obok „Wstecz”, w pionie (CSS) pod spodem
  }
  function renderEvents() {
    var body = frame('📅 Kalendarz'), now = new Date();
    if (!events && apps().ics.length && !eventsAsked) { body.appendChild(el('div', 'ap-note', 'Pobieram…')); eventsTick(true); return; }
    modeBtn(body);
    if (evMode === 'month') { renderEvMonth(body, now); return; }
    var days = apps().events_days || 14;
    var list = withHolidays(upcoming(now, days), now, ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days))), last = '';
    if (!list.length) body.appendChild(el('div', 'ap-note', 'Brak wydarzeń w najbliższych ' + rangeText(days) + '.'));
    var ul = el('div', 'ap-list');
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.date !== last) { last = e.date; ul.appendChild(el('div', 'ev-day', dayLabel(e.date, now))); }
      ul.appendChild(evRow(e, now));
    }
    body.appendChild(ul);
  }
  function renderEvMonth(body, now) {  // siatka miesiąca – jak grafik
    var first = new Date(now.getFullYear(), now.getMonth() + evOffset, 1);
    var lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    var nav = el('div', 'ap-row ap-center');
    nav.appendChild(btn('', '◀', function () { evOffset--; evPick = null; renderEvents(); }));
    nav.appendChild(el('span', 'ap-month', MONTHS[first.getMonth()] + ' ' + first.getFullYear()));
    nav.appendChild(btn('', '▶', function () { evOffset++; evPick = null; renderEvents(); }));
    if (evOffset) nav.appendChild(btn('', 'Dziś', function () { evOffset = 0; evPick = null; renderEvents(); }));
    body.appendChild(nav);
    var mine = [], i, f = ymd(first), l = ymd(lastDay), t = now.getTime() / 1000;
    for (i = 0; events && i < events.length; i++)
      if (events[i].date >= f && events[i].date <= l && (events[i].allday || events[i].end >= t || events[i].date >= ymd(now))) mine.push(events[i]);
    var all = withHolidays(mine, first, l), byDay = {};
    for (i = 0; i < all.length; i++) (byDay[all[i].date] = byDay[all[i].date] || []).push(all[i]);
    var grid = el('div', 'sh-grid ec-grid');
    for (i = 0; i < 7; i++) grid.appendChild(el('div', 'sh-hd', DAY_SHORT[DAY_ORDER[i]]));
    var lead = (first.getDay() + 6) % 7, today = ymd(now);
    for (i = 0; i < lead; i++) grid.appendChild(el('div', 'sh-cell sh-empty'));
    for (var d = 1; d <= lastDay.getDate(); d++) (function (date) {
      var key = ymd(date), list = byDay[key] || [], k, hd = K.holidayOf ? K.holidayOf(date) : null, free = !!(hd && hd.free);
      var cell = btn('sh-cell ec-cell' + (key === today ? ' sh-today' : '') + (evPick === key ? ' ec-pick' : '') +
        (free || date.getDay() === 0 ? ' ec-red' : ''), '', function () { evPick = evPick === key ? null : key; renderEvents(); });
      cell.appendChild(el('div', 'sh-day', date.getDate()));
      var rest = [];
      for (k = 0; k < list.length; k++) {
        if (list[k].shift) {  // grafik – kolorowa etykieta jak w kafelku „Grafik”
          var tag = el('div', 'sh-lab ec-sh', list[k].title);
          tag.style.background = list[k].color;
          cell.appendChild(tag);
        } else rest.push(list[k]);
      }
      for (k = 0; k < rest.length && k < 2; k++) {
        var ev = el('div', 'ec-ev' + (rest[k].hol ? ' ec-hol' : '') + (rest[k].gar ? ' ec-gar' : '') + (rest[k].note ? ' ec-note' : ''));
        if (rest[k].gar) { var gd = el('span', 'ev-dot'); gd.style.background = GAR_COLORS[rest[k].gtype] || GAR_COLORS.inne; ev.appendChild(gd); }
        ev.appendChild(document.createTextNode(rest[k].title));
        cell.appendChild(ev);
      }
      if (rest.length > 2) cell.appendChild(el('div', 'ec-more', '+' + (rest.length - 2)));
      grid.appendChild(cell);
    })(new Date(first.getFullYear(), first.getMonth(), d));
    body.appendChild(grid);
    var days = apps().events_days || 14, horizon = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
    if (evPick) {
      var ul = el('div', 'ap-list'), pl = byDay[evPick] || [];
      ul.appendChild(el('div', 'ev-day', dayLabel(evPick, now)));
      if (!pl.length) ul.appendChild(el('div', 'ap-note', 'Brak wydarzeń.'));
      for (i = 0; i < pl.length; i++) ul.appendChild(evRow(pl[i], now));
      body.appendChild(ul);
      try { ul.scrollIntoView(false); } catch (e) {}  // w poziomie lista dnia jest pod siatką
    } else if (apps().ics.length && l > horizon) {
      body.appendChild(el('div', 'ap-note', 'Wydarzenia z kalendarzy – do ' + dayLabel(horizon, now) + ' (zakres w ustawieniach). Dotknij dnia, aby zobaczyć szczegóły.'));
    } else {
      body.appendChild(el('div', 'ap-note', 'Dotknij dnia, aby zobaczyć szczegóły.'));
    }
  }

  // ======================= kamera (podgląd z linku użytkownika) =======================
  // Obraz pobiera telefon bezpośrednio z adresu użytkownika (https) – serwer kalendarza go nie widzi.
  function camUrl(c) {
    if (c.type !== 'image') return c.url;
    return c.url + (c.url.indexOf('?') >= 0 ? '&' : '?') + '_kal=' + Date.now();
  }
  function camMedia(c) {
    var m;
    if (c.type === 'page') {
      m = document.createElement('iframe');
      m.setAttribute('allow', 'autoplay; fullscreen');
      m.setAttribute('referrerpolicy', 'no-referrer');
    } else if (c.type === 'hls') {
      m = document.createElement('video');
      m.muted = true; m.autoplay = true; m.setAttribute('playsinline', ''); m.setAttribute('muted', '');
    } else {
      m = document.createElement('img');
      m.alt = c.name;
      m.setAttribute('referrerpolicy', 'no-referrer');
    }
    m.className = 'cam-media';
    m.src = camUrl(c);
    if (c.type === 'hls') { try { var p = m.play(); if (p && p['catch']) p['catch'](function () {}); } catch (e) {} }
    m.onerror = function () { m.className = 'cam-media cam-err'; };
    return m;
  }
  var camSlots = {};  // id kontenera -> {key, media, cam, last}
  function camShow(box, c) {
    var key = c ? c.type + '|' + c.url : '', slot = camSlots[box.id];
    if (slot && slot.key === key) return;
    box.innerHTML = '';
    camSlots[box.id] = null;
    if (!c) return;
    var m = camMedia(c);
    box.appendChild(m);
    camSlots[box.id] = { key: key, media: m, cam: c, last: Date.now() };
  }
  function camVisible(box) { return !!(box && box.offsetParent !== null && !document.hidden); }
  function camTick() {
    var main = $('cam-main');
    for (var id in camSlots) {
      var s = camSlots[id], box = $(id);
      if (!s) continue;
      if (!camVisible(box)) {  // niewidoczny (noc, zamknięty kafelek) – nie pobieraj obrazu w tle
        if (s.cam.type !== 'image') { box.innerHTML = ''; camSlots[id] = null; }
        continue;
      }
      if (s.cam.type === 'image' && Date.now() - s.last >= s.cam.refresh * 1000) {
        s.last = Date.now();
        var next = new Image();
        next.onload = (function (slot, src) { return function () { slot.media.src = src; slot.media.className = 'cam-media'; }; })(s, camUrl(s.cam));
        next.onerror = (function (slot) { return function () { slot.media.className = 'cam-media cam-err'; }; })(s);
        next.src = camUrl(s.cam);
      }
    }
    if (main && !camSlots['cam-main']) renderCamCard();  // wróciła widoczność – zbuduj od nowa
  }
  setInterval(camTick, 1000);
  function renderCamCard() {
    var a = apps(), card = $('card-camera'), box = $('cam-main');
    if (!card || !box) return;
    var c = K.loggedIn() && a.camera_main && a.tiles.camera !== false ? a.cameras[0] : null;
    card.className = 'card' + (c ? '' : ' hidden');
    $('cam-title').innerHTML = '';
    $('cam-title').appendChild(document.createTextNode(c ? c.name : 'Kamera'));
    if (c && !camVisible(box) && c.type !== 'image') return;
    camShow(box, c);
  }
  function renderCamera(idx) {
    var cams = apps().cameras, c = cams[idx] || cams[0];
    var body = frame('📷 ' + (c ? c.name : 'Kamera'));
    if (!c) { body.appendChild(el('div', 'ap-note', 'Dodaj kamerę w ustawieniach → Zaawansowane.')); return; }
    if (cams.length > 1) {
      var r = el('div', 'ap-row ap-center');
      for (var i = 0; i < cams.length; i++) (function (k) {
        r.appendChild(btn(k === idx ? 'on' : '', cams[k].name, function () { renderCamera(k); }));
      })(i);
      body.appendChild(r);
    }
    var box = el('div', 'cam-box cam-big'); box.id = 'cam-app';
    body.appendChild(box);
    camSlots['cam-app'] = null;
    camShow(box, c);
  }

  // ======================= pogoda godzinowa =======================
  var WX_DAYS = ['niedz.', 'pon.', 'wt.', 'śr.', 'czw.', 'pt.', 'sob.'];
  function renderWx(di) {
    var w = K.weather(), body = frame('🌡 Pogoda');
    var h = w && w.hourly;
    if (!h || !h.time || !h.time.length) {
      body.appendChild(el('div', 'ap-note', 'Wczytuję prognozę godzinową… spróbuj za chwilę.'));
      return;
    }
    var now = new Date(), nowKey = ymd(now) + 'T' + pad(now.getHours()) + ':00', today = ymd(now);
    var days = [], seen = {}, i;
    for (i = 0; i < h.time.length; i++) {
      var dk = h.time[i].slice(0, 10);
      if (h.time[i] >= nowKey && !seen[dk]) { seen[dk] = 1; days.push(dk); }
    }
    if (!days.length) { body.appendChild(el('div', 'ap-note', 'Brak aktualnej prognozy – odśwież później.')); return; }
    if (di >= days.length) di = days.length - 1;
    var r = el('div', 'ap-row ap-center wx-days');
    for (i = 0; i < days.length; i++) (function (k) {
      var p = days[k].split('-'), dt = new Date(+p[0], +p[1] - 1, +p[2]);
      var label = days[k] === today ? 'dziś' : k === 1 && days[0] === today ? 'jutro' : WX_DAYS[dt.getDay()] + ' ' + (+p[2]);
      r.appendChild(btn(k === di ? 'on' : '', label, function () { renderWx(k); }));
    })(i);
    body.appendChild(r);
    var sel = days[di];
    for (i = 0; i < (w.days || []).length; i++) if (w.days[i].date === sel) {
      var d = w.days[i], c = K.wmo(d.code);
      body.appendChild(el('div', 'wx-sum', c[1] + ' ' + c[3] + ' · ' + K.deg(d.max) + ' / ' + K.deg(d.min) +
        (d.rain ? ' · ☂ ' + d.rain + '%' : '') + (d.mm ? ' · ' + String(d.mm).replace('.', ',') + ' mm' : '')));
    }
    // „dziś” = najbliższe 24 godziny (wieczorem widać też noc i poranek), inne dni – całą dobę
    var ul = el('ul', 'wx-list'), next24 = sel === today, n = 0, lastDay = sel;
    for (i = 0; i < h.time.length; i++) {
      var t = h.time[i];
      if (t < nowKey || (next24 ? n >= 24 : t.slice(0, 10) !== sel)) continue;
      n++;
      if (t.slice(0, 10) !== lastDay) { lastDay = t.slice(0, 10); ul.appendChild(el('li', 'wx-sep', 'jutro')); }
      var k2 = K.wmo(h.code[i]), li = el('li', t === nowKey ? 'wx-now' : '');
      li.title = k2[3];
      li.appendChild(el('span', 'wx-h', t.slice(11, 16)));
      li.appendChild(el('span', 'wx-i', h.day[i] === 0 ? k2[2] : k2[1]));
      li.appendChild(el('b', 'wx-t', K.deg(h.temp[i])));
      li.appendChild(el('span', 'wx-f', h.feels[i] !== null && h.feels[i] !== h.temp[i] ? 'odcz. ' + K.deg(h.feels[i]) : ''));
      li.appendChild(el('span', 'wx-r', h.rain[i] ? '☂' + h.rain[i] + '%' + (h.mm[i] ? ' ' + String(h.mm[i]).replace('.', ',') + ' mm' : '') : ''));
      li.appendChild(el('span', 'wx-w', h.wind[i] !== null ? '💨' + h.wind[i] + ' km/h' : ''));
      ul.appendChild(li);
    }
    body.appendChild(ul);
  }

  // ======================= Smart Home =======================
  function renderHome() {
    var body = frame('🏠 Dom'), list = apps().home, grid = el('div', 'ap-grid');
    for (var i = 0; i < list.length; i++) (function (b, idx) {
      var armed = 0, bt = btn('ap-home', '', function () {
        if (b.confirm && Date.now() - armed > 4000) {
          armed = Date.now(); bt.lastChild.innerHTML = 'Dotknij ponownie, aby potwierdzić'; return;
        }
        armed = 0;
        bt.disabled = true; bt.className = 'ap-btn ap-home ap-busy';
        KalAuth.api('POST', '/api/home/' + idx, {}, function (st, d) {
          bt.disabled = false;
          bt.className = 'ap-btn ap-home ' + (st === 200 ? 'ap-ok' : 'ap-bad');
          bt.lastChild.innerHTML = '';
          bt.lastChild.appendChild(document.createTextNode(st === 200 ? '✓ wykonano' : '✗ ' + (d.message || 'błąd')));
          setTimeout(function () { bt.className = 'ap-btn ap-home'; bt.lastChild.innerHTML = ''; }, 4000);
        });
      });
      bt.appendChild(el('span', 'ap-ico', b.icon || '🔘'));
      bt.appendChild(el('span', 'ap-name', b.label));
      bt.appendChild(el('span', 'ap-sub', ''));
      grid.appendChild(bt);
    })(list[i], i);
    body.appendChild(grid);
  }

  // ======================= ekran główny: linie i „chipy” =======================
  function setLine(id, text) {
    var e = $(id);
    if (!e) return;
    e.className = text ? '' : 'hidden';
    e.innerHTML = '';
    if (text) e.appendChild(document.createTextNode(text));
  }
  var cardsTop = null;
  var SH_DAYS = ['nie.', 'pon.', 'wto.', 'śro.', 'czw.', 'pią.', 'sob.'];  // jak w karcie prognozy
  function renderMain() {
    renderMainLines();
    // linijki grafiku/wydarzeń przesuwają karty – dopasuj je jeszcze raz (tylko gdy coś się przesunęło)
    var c = $('cards'), tp = c ? c.getBoundingClientRect().top : 0;
    if (tp !== cardsTop && K.fit) { cardsTop = tp; K.fit(); }
  }
  // karta „Kalendarz” na ekranie głównym (zamiast „Odbiór śmieci”) – najbliższe pozycje, ile się zmieści;
  // dotknięcie otwiera kafelek „Kalendarz”
  var evCardOn = null;
  function evCardVisible() {
    var a = apps();
    return K.loggedIn() && a.events_card && a.tiles.events !== false;
  }
  function renderEvCard(now) {
    var card = $('card-events'), ul = $('evcard');
    if (!card || !ul) return;
    var on = evCardVisible();
    var cards = $('cards');  // klasa na #cards (body.className nadpisuje app.js)
    cards.className = cards.className.replace(/(^| )ev-card/g, '') + (on ? ' ev-card' : '');
    card.className = 'card' + (on ? '' : ' hidden');
    if (on) {
      var days = apps().events_days || 14, today = ymd(now), tm = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
      var list = withHolidays(upcoming(now, days), now, ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days)));
      var html = '';
      for (var i = 0; i < list.length && i < 15; i++) {
        var e = list[i], p = e.date.split('-'), d = new Date(+p[0], p[1] - 1, +p[2]);
        var when = e.date === today ? 'dziś' : e.date === tm ? 'jutro' : DAY_SHORT[d.getDay()] + ' ' + d.getDate() + '.' + pad(d.getMonth() + 1);
        if (!e.allday) when += ' ' + hm(new Date(e.start * 1000));
        var dot = e.shift ? e.color || '#2f6fd6' : e.gar ? GAR_COLORS[e.gtype] || GAR_COLORS.inne : e.hol ? '#d9534f' : '#7fb0ff';
        html += '<li' + (e.date === today || e.date === tm ? ' class="soon"' : '') + '><span class="when">' + when +
          '</span><span class="dot" style="background:' + dot + '"></span><span class="gl">' + esc(e.title) + '</span></li>';
      }
      if (!html) html = '<li class="none">Brak wydarzeń w najbliższych ' + rangeText(days) + '.</li>';
      ul.innerHTML = html;
      ul.setAttribute('data-full', html);
    }
    if (on !== evCardOn) { evCardOn = on; if (K.fit) K.fit(); }  // karta doszła/znikła – układ kart się zmienia
    else fitEvCard();
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  var memoCardOn = null;
  function memoCardVisible() { var a = apps(); return K.loggedIn() && a.memo_main && a.tiles.memo !== false; }
  function renderMemoCard() {  // niezrobione notatki (kolejność jak w kafelku), ile się zmieści; dotknięcie – kafelek
    var card = $('card-memo'), ul = $('memocard');
    if (!card || !ul) return;
    var on = memoCardVisible();
    card.className = 'card' + (on ? '' : ' hidden');
    if (on) {
      var a = apps(), list = memoSorted(false), html = '', shown = 0;
      for (var i = 0; i < list.length && shown < 20; i++) {
        var t = memoTag(list[i].tag);
        // „tylko wybrane kategorie” (ustawienia); „none” = notatki bez kategorii
        if (!a.memo_main_all && a.memo_main_tags.indexOf(t ? list[i].tag : 'none') < 0) continue;
        shown++;
        html += '<li><span class="mi">' + esc(t && t.t.icon ? t.t.icon : '•') + '</span><span class="gl">' + esc(list[i].text) + '</span></li>';
      }
      if (!html) html = '<li class="none">Brak notatek – dotknij, aby dodać.</li>';
      ul.innerHTML = html;
      ul.setAttribute('data-full', html);
    }
    if (on !== memoCardOn) { memoCardOn = on; if (K.fit) K.fit(); }
    else fitList('card-memo', 'memocard');
  }
  (function () {
    var card = $('card-memo');
    if (card) card.onclick = function () { if (memoCardVisible()) openApp('memo'); };
  })();
  function fitEvCard() { fitList('card-events', 'evcard'); fitList('card-memo', 'memocard'); }
  function fitList(cardId, ulId) {  // pozycje, które nie mieszczą się na ekranie – chowamy (pierwsza zostaje zawsze)
    var card = $(cardId), ul = $(ulId), box = $('cards');
    if (!card || !ul || card.offsetWidth === 0) return;
    if (ul.getAttribute('data-full')) ul.innerHTML = ul.getAttribute('data-full');
    var items = ul.getElementsByTagName('li'), pad = parseFloat(getComputedStyle(card).paddingBottom) || 0;
    var lim = Math.min(box.getBoundingClientRect().bottom, window.innerHeight || 9999) + 1;
    if (card.getBoundingClientRect().top > lim - 40) return;
    while (items.length > 1 && (items[items.length - 1].getBoundingClientRect().bottom + pad > lim ||
                                card.scrollHeight > card.clientHeight + 1)) ul.removeChild(items[items.length - 1]);
  }
  (function () {
    var card = $('card-events');
    if (card) card.onclick = function () { if (evCardVisible()) openApp('events'); };
  })();
  function renderMainLines() {
    var now = new Date(), a = apps(), on = K.loggedIn();
    renderCamCard();
    renderEvCard(now);
    renderMemoCard();
    // grafik
    var ppl = on && a.shift.main !== false && a.tiles.shift !== false ? shPeople(a) : [];
    var s1 = shDay(now, ppl);
    var shParts = [], shDays = s1 ? Math.max(1, Math.min(7, +a.shift.days || 2)) : 0;
    for (var sd = 0; sd < shDays; sd++) {  // dziś, jutro, nie., pon. … (kilka osób: „dziś 👨 1zm, 👩 2zm”)
      var sdt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + sd);
      shParts.push((sd === 0 ? 'dziś' : sd === 1 ? 'jutro' : SH_DAYS[sdt.getDay()]) + ' ' + (shDay(sdt, ppl) || '–'));
    }
    setLine('shift-line', s1 ? '🗓 Grafik: ' + shParts.join(' · ') : '');
    // wydarzenia: dziś (pozostałe), a wieczorem – jutro
    var ev = '';
    if (on && a.events_main && a.tiles.events !== false && ((a.ics.length && events) || notes.length)) {
      // wydarzenia z kalendarzy + własne wpisy (dziś i jutro)
      var list = upcoming(now, 1).concat(noteItems(now, ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))));
      list.sort(function (x, y) {
        if (x.date !== y.date) return x.date < y.date ? -1 : 1;
        if (x.allday !== y.allday) return x.allday ? -1 : 1;
        return (x.start || 0) - (y.start || 0);
      });
      var today = ymd(now), parts = [], day = '';
      if (a.events_tomorrow) {  // zawsze: dziś (co zostało) i jutro
        var byDay = { d: [], j: [] };
        for (var i = 0; i < list.length; i++) {
          var lab = (list[i].allday ? '' : hm(new Date(list[i].start * 1000)) + ' ') + list[i].title;
          var arr = list[i].date === today ? byDay.d : byDay.j;
          if (arr.length < 3) arr.push(lab);
        }
        if (byDay.d.length) parts.push('📅 dziś: ' + byDay.d.join(' · '));
        if (byDay.j.length) parts.push('📅 jutro: ' + byDay.j.join(' · '));
        ev = parts.join('   ');
      } else {
        for (i = 0; i < list.length && parts.length < 3; i++) {
          if (!day) day = list[i].date;
          if (list[i].date !== day) break;
          parts.push((list[i].allday ? '' : hm(new Date(list[i].start * 1000)) + ' ') + list[i].title);
        }
        if (parts.length) ev = '📅 ' + (day === today ? 'dziś' : 'jutro') + ': ' + parts.join(' · ');
      }
    }
    setLine('events-line', ev);
    // chipy: minutnik, budzik, radio
    var chips = [];
    if (timer.end) chips.push('⏱ ' + fmtDur(timer.end - Date.now()));
    else if (timer.left && timer.left < timer.total) chips.push('⏸ ' + fmtDur(timer.left));
    var na = on && a.tiles.alarm !== false ? nextAlarm() : null;
    if (na && na.at - now < 24 * 3600000) chips.push('⏰ ' + na.label);
    if (radio.idx !== null) chips.push((radio.state === 'playing' ? '📻 ' : '⏳ ') + radio.name);
    setLine('chips', chips.join('   '));
  }

  // ======================= zegar aplikacji =======================
  var lastMin = '';
  function tick() {
    var now = new Date();
    if (timer.end && Date.now() >= timer.end) { timer = { end: 0, left: 0, total: 0 }; saveTimer(); startRing('timer'); }
    if (radio.sleepAt && Date.now() >= radio.sleepAt) radioStop();
    if (view === 'timer') updTimer();
    var mk = hm(now);
    if (mk !== lastMin) {
      lastMin = mk;
      if (K.loggedIn()) { checkAlarms(now); eventsTick(false); notesTick(false); memosTick(false); }
      if (view === 'radio') updRadio();
    }
    if (timer.end || now.getSeconds() === 0) renderMain();
    setTimeout(tick, 1000 - now.getMilliseconds() + 10);
  }

  var evKey = null, notesVer = null;
  function update() {  // nowe dane z serwera
    renderMain();
    var a = apps(), k = (a.events_days || 14) + '|' + a.ics.length;  // zmiana w ustawieniach – pobierz od razu
    eventsTick(evKey !== null && k !== evKey);
    evKey = k;
    var v = (K.data() || {}).v;  // zmiana na koncie (np. wpis dodany na innym urządzeniu) – pobierz wpisy od razu
    var vch = notesVer !== null && v !== notesVer;
    notesTick(vch); memosTick(vch);  // notatki też (np. odhaczone na innym urządzeniu)
    notesVer = v;
    if (view === 'memo') { if (!memoDlg) renderMemos(); }
    else if (view && view !== 'tiles' && !edit && !noteDlg) openApp(view);
  }

  renderMain();
  tick();
  return { update: update, close: close, open: openTiles, fitEvents: fitEvCard };
})();
