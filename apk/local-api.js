/* Kalendarz – wersja APK: „serwer w telefonie”.
   Zastępuje KalAuth.api (auth.js), więc app.js / apps.js / ustawienia*.js działają bez zmian,
   ale zamiast kalendarz.d4g.pl wszystko liczy i zapisuje telefon (localStorage).
   Zewnętrzne usługi (Open-Meteo, Radio Browser, linki .ics, Smart Home, powiadomienia) telefon
   pyta sam – w aplikacji fetch idzie natywnie (CapacitorHttp), więc nie ma problemu z CORS.
   Logika przeniesiona 1:1 z app.py serwera (clean_display, clean_apps, parse_ics, parse_events…). ES5. */
(function () {
  'use strict';

  var LS_KEY = 'kal_local';
  var UA = 'kalendarz-d4g-apk/1.0';
  var POLL_CHOICES = [3, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
  var SOUNDS = ['dingdong', 'chime', 'beep', 'bell', 'alarm'];
  var TILES = ['timer', 'alarm', 'radio', 'shift', 'home', 'events', 'memo', 'camera', 'weather'];
  // kategorie notatek (kafelek „Notatki”) – użytkownik może je zmieniać i dodawać własne
  var MEMO_TAGS = [{ id: 'todo', icon: '📝', name: 'Do zrobienia' }, { id: 'imp', icon: '❗', name: 'Ważne' },
    { id: 'shop', icon: '🛒', name: 'Zakupy' }];
  var MEMO_TAG_RX = /^[a-z0-9]{1,12}$/, DATE_RX = /^\d{4}-\d{2}-\d{2}$/;
  var NOTES_MAX = 2000, NOTE_LEN = 120, MEMOS_MAX = 500, MEMO_LEN = 300;
  var CAMERA_TYPES = ['image', 'mjpeg', 'hls', 'page', 'rtsp'];
  var EVENTS_DAYS = [7, 14, 31, 92, 183, 365];
  var HISTORY_KEEP = 300, HISTORY_DAYS = 30;

  var DISPLAY_DEFAULTS = {
    clock_size: 100, date_size: 100, show_seconds: true,
    show_holiday: true, show_names: true, show_sun: true, show_garbage: true, show_notif: true,
    shift: 4, night_dim: false, night_from: 22, night_to: 6, night_level: 50, night_clock_only: false,
    sound: 'dingdong', sound_repeat: 2, clock_weight: 200,
    show_weather: true, show_forecast: true, show_hourly: false, hourly_count: 0, hourly_step: 1,
    names_size: 100, names_under_date: false, cards_size: 100, notif_minutes: 60, warn_meteo: false, warn_hydro: false, warn_sound: true,
    quiet: false, quiet_from: 22, quiet_to: 7
  };

  // Popularne polskie stacje (lista z serwera, 03.12.2026)
  var RADIO_POPULAR = [
    ['Polskie Radio Jedynka', 'https://stream11.polskieradio.pl/pr1/pr1.sdp/playlist.m3u8'],
    ['Polskie Radio Dwójka', 'https://stream12.polskieradio.pl/pr2/pr2.sdp/playlist.m3u8'],
    ['Polskie Radio Trójka', 'https://stream13.polskieradio.pl/pr3/pr3.sdp/playlist.m3u8'],
    ['Polskie Radio Czwórka', 'https://stream14.polskieradio.pl/pr4/pr4.sdp/playlist.m3u8'],
    ['Polskie Radio 24', 'https://stream15.polskieradio.pl/pr24/pr24.sdp/playlist.m3u8'],
    ['Polskie Radio Dzieciom', 'https://stream85.polskieradio.pl/live/radio_dzieciom.sdp/playlist.m3u8'],
    ['RMF FM', 'https://rs202-krk.rmfstream.pl/rmf_fm'],
    ['RMF MAXX', 'https://rs102-krk.rmfstream.pl/MAXXXKRA'],
    ['RMF Classic', 'https://rs203-krk.rmfstream.pl/rmf_classic'],
    ['Radio ZET', 'https://hub.radiostream.pl/stream.pls?radio=8400&type=none&dist=zet&app=none&coding=aac&redirect=true'],
    ['Antyradio', 'https://n-4-4.dcs.redcdn.pl/sc/o2/Eurozet/live/antyradio.livx'],
    ['Meloradio', 'https://r.dcs.redcdn.pl/sc/o2/Eurozet/live/meloradio.livx?audio=5'],
    ['Radio Plus', 'https://pl02.cdn.eurozet.pl/plu-waw.mp3'],
    ['ESKA – Gorąca 20', 'https://waw.ic.smcdn.pl/6130-1.mp3'],
    ['ESKA ROCK', 'https://ic2.smcdn.pl/5380-1.mp3'],
    ['VOX FM', 'https://ic2.smcdn.pl/3990-1.mp3'],
    ['Radio Złote Przeboje', 'https://radiostream.pl/tuba9-1.mp3'],
    ['Radio Pogoda', 'https://radiostream.pl/tuba142-1.mp3'],
    ['TOK FM', 'https://radiostream.pl/tuba10-2.mp3'],
    ['Rock Radio', 'https://radiostream.pl/tuba8-1.aac'],
    ['Radio 357', 'https://n-11-21.dcs.redcdn.pl/sc/o2/radio357/live/radio357_pr.livx?preroll=0'],
    ['Radio Nowy Świat', 'https://go-audio.toya.net.pl/63214'],
    ['Radio Łódź', 'https://stream.radiolodz.pl/RadioLodz-1-HQ.aac'],
    ['Polskie Radio Olsztyn', 'https://rostr1.radioolsztyn.pl:8443/RO'],
    ['Radio Lublin', 'https://streaming.radio.lublin.pl:8843/128k'],
    ['Radio Rzeszów', 'https://streaming.g-news.pl:8040/rzeszow'],
    ['Radio Kampus', 'https://stream.radiokampus.fm/kampus'],
    ['Radio Party', 'https://s2.radioparty.pl:8015/stream'],
    ['Radio Silesia', 'https://s1.slotex.pl/shoutcast/7926/stream?sid=1'],
    ['Radio Bielsko', 'https://stream.rcs.revma.com/062uq3z3kwzuv'],
    ['Radio Muzo FM', 'https://stream.rcs.revma.com/1nnezw8qz7zuv'],
    ['Radio Afera', 'https://radio.afera.com.pl/afera128.mp3'],
    ['Radio Warszawa', 'https://stream2.technologicznie.net/radio_warszawa.mp3']
  ];

  // ───────────────────────── pomocnicze ─────────────────────────

  function now() { return Math.floor(Date.now() / 1000); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function s(v, n) { return String(v === null || v === undefined ? '' : v).replace(/^\s+|\s+$/g, '').slice(0, n); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function inArr(a, v) { for (var i = 0; i < a.length; i++) if (a[i] === v) return true; return false; }
  function toInt(v, def) { var n = parseInt(v, 10); return isNaN(n) ? def : n; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function hex(n) { var out = ''; for (var i = 0; i < n; i++) out += Math.floor(Math.random() * 16).toString(16); return out; }
  function ymdLocal(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  function httpUrl(v, httpsOnly) {
    var url = s(v, 500);
    if (/^webcal:\/\//i.test(url)) url = 'https://' + url.slice(9);
    var ok = url.indexOf('https://') === 0 || (!httpsOnly && url.indexOf('http://') === 0);
    return ok ? url : '';
  }

  // fetch z limitem czasu i rozmiaru; w aplikacji idzie natywnie (CapacitorHttp – bez CORS)
  function get(url, opts) {
    opts = opts || {};
    var headers = { 'User-Agent': UA };
    for (var k in (opts.headers || {})) if (opts.headers.hasOwnProperty(k)) headers[k] = opts.headers[k];
    var init = { method: opts.method || 'GET', headers: headers, cache: 'no-store' };
    if (opts.body !== undefined) init.body = opts.body;
    var req = fetch(url, init).then(function (resp) {
      return resp.text().then(function (text) {
        return { status: resp.status, ok: resp.ok, text: text, headers: resp.headers, url: resp.url || url };
      });
    });
    var timer = new Promise(function (resolve, reject) {
      setTimeout(function () { reject(new Error('timeout')); }, (opts.timeout || 10) * 1000);
    });
    return Promise.race([req, timer]);
  }
  function getJson(url, opts) {
    return get(url, opts).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return JSON.parse(r.text);
    });
  }

  // ───────────────────────── stan (zamiast bazy SQLite) ─────────────────────────

  function appsDefaults() {
    var tiles = {};
    for (var i = 0; i < TILES.length; i++) tiles[TILES[i]] = true;
    // w aplikacji telefon gra też stacje http (bez serwera), więc „radio_proxy” = zawsze wł.
    return { radio_proxy: true, tiles: tiles, alarms: [], stations: [],
      shift: { start: '', cycle: [], main: true }, home: [], ics: [], events_main: true,
      events_days: 14, events_holidays: true, events_tomorrow: false,
      events_shift: false, events_garbage: false, events_card: false, cameras: [], camera_main: false,
      memo_tags: clone(MEMO_TAGS), memo_main: false, memo_main_all: true, memo_main_tags: [] };
  }

  function fresh() {
    return { place: 'Warszawa', lat: 52.2297, lon: 21.0122, theme: 'dark', refresh_minutes: 60,
      notifications_url: '', notif_poll_seconds: 60, notif_sound: true, display: clone(DISPLAY_DEFAULTS),
      garbage: [], garbage_source: '', garbage_updated: 0, garbage_hidden: [],
      notif_hidden: [], notif_history: [], apps: appsDefaults(), v: 1, created: now(),
      notes: [], memos: [], next_id: 1, area: null, tuya: null };
  }

  var DB = null;
  function db() {
    if (DB) return DB;
    try { DB = JSON.parse(localStorage.getItem(LS_KEY)); } catch (e) { DB = null; }
    if (!DB || typeof DB !== 'object') { DB = fresh(); save(); }
    var f = fresh();
    for (var k in f) if (f.hasOwnProperty(k) && DB[k] === undefined) DB[k] = f[k];
    return DB;
  }
  function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(DB)); } catch (e) {} }
  function bump() { db().v = (db().v || 0) + 1; save(); }

  // ───────────────────────── wygląd / kafelki (clean_display, clean_apps) ─────────────────────────

  function cleanDisplay(raw) {
    var d = clone(DISPLAY_DEFAULTS);
    if (!raw || typeof raw !== 'object') return d;
    function num(key, lo, hi) { var n = parseInt(raw[key] !== undefined ? raw[key] : d[key], 10); if (!isNaN(n)) d[key] = clamp(n, lo, hi); }
    num('clock_size', 50, 160); num('date_size', 50, 160); num('shift', 0, 20);
    num('night_from', 0, 23); num('night_to', 0, 23); num('night_level', 10, 90); num('sound_repeat', 1, 10);
    num('clock_weight', 100, 900); num('hourly_count', 0, 12); num('hourly_step', 1, 4); num('names_size', 50, 160);
    num('cards_size', 50, 130); num('notif_minutes', 1, 1440);
    num('quiet_from', 0, 23); num('quiet_to', 0, 23);
    if (inArr(SOUNDS, raw.sound)) d.sound = raw.sound;
    var bools = ['show_seconds', 'show_holiday', 'show_names', 'show_sun', 'show_garbage', 'show_notif',
      'night_dim', 'night_clock_only', 'show_weather', 'show_forecast', 'show_hourly', 'quiet',
      'warn_meteo', 'warn_hydro', 'warn_sound', 'names_under_date'];
    for (var i = 0; i < bools.length; i++) if (raw[bools[i]] !== undefined) d[bools[i]] = !!raw[bools[i]];
    return d;
  }

  function cleanAlarm(a) {
    if (!a || typeof a !== 'object' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s(a.time, 5))) return null;
    var sound = s(a.sound, 20);
    if (!(inArr(SOUNDS, sound) || /^radio:\d{1,2}$/.test(sound))) sound = 'alarm';
    var days = [], seen = {};
    var src = a.days || [];
    for (var i = 0; i < src.length; i++) {
      var dn = parseInt(src[i], 10);
      if (!isNaN(dn) && dn >= 0 && dn <= 6 && !seen[dn]) { seen[dn] = 1; days.push(dn); }
    }
    days.sort();
    return { id: s(a.id, 12) || hex(8), time: s(a.time, 5), days: days, on: a.on === undefined ? true : !!a.on,
      sound: sound, label: s(a.label, 40), snooze: clamp(toInt(a.snooze, 5) || 5, 1, 30) };
  }

  function cleanApps(raw, old) {
    var out = appsDefaults(), k, i;
    old = old || appsDefaults();
    for (k in old) if (old.hasOwnProperty(k) && out.hasOwnProperty(k)) out[k] = clone(old[k]);
    raw = raw && typeof raw === 'object' ? raw : {};
    if (raw.tiles && typeof raw.tiles === 'object') {
      var t = {};
      for (i = 0; i < TILES.length; i++) {
        var key = TILES[i];
        t[key] = raw.tiles[key] !== undefined ? !!raw.tiles[key] : (out.tiles[key] !== undefined ? out.tiles[key] : true);
      }
      out.tiles = t;
    }
    if (Array.isArray(raw.alarms)) {
      out.alarms = [];
      for (i = 0; i < raw.alarms.length && i < 20; i++) { var a = cleanAlarm(raw.alarms[i]); if (a) out.alarms.push(a); }
    }
    if (Array.isArray(raw.stations)) {
      out.stations = [];
      for (i = 0; i < raw.stations.length && i < 50; i++) {
        var st = raw.stations[i];
        if (st && typeof st === 'object' && httpUrl(st.url)) out.stations.push({ name: s(st.name, 60) || 'Radio', url: httpUrl(st.url) });
      }
    }
    if (raw.shift && typeof raw.shift === 'object') {
      var sh = raw.shift, start = s(sh.start, 10), more = [];
      // grafiki innych osób (rodzina): ikonka + imię/inicjały, własny start i cykl
      (Array.isArray(sh.more) ? sh.more.slice(0, 5) : []).forEach(function (p) {
        if (!p || typeof p !== 'object') return;
        var ps = s(p.start, 10), pc = cleanCycle(p.cycle), name = cleanNote(p.name, 20), icon = cleanNote(p.icon, 8);
        var pm = cleanManual(p.manual);
        if (pc.length || name || icon || Object.keys(pm).length)
          more.push({ name: name, icon: icon, start: DATE_RX.test(ps) ? ps : '', cycle: pc, manual: pm });
      });
      out.shift = { start: DATE_RX.test(start) ? start : '', cycle: cleanCycle(sh.cycle),
        main: sh.main === undefined ? true : !!sh.main, days: clamp(toInt(sh.days, 2) || 2, 1, 7),
        name: cleanNote(sh.name, 20), icon: cleanNote(sh.icon, 8), manual: cleanManual(sh.manual), more: more };
    }
    ['events_shift', 'events_garbage', 'events_card', 'memo_main', 'memo_main_all'].forEach(function (key) {
      if (raw[key] !== undefined) out[key] = !!raw[key];
    });
    if (Array.isArray(raw.memo_tags)) out.memo_tags = cleanMemoTags(raw.memo_tags);
    if (Array.isArray(raw.memo_main_tags)) {
      var pick = {};
      raw.memo_main_tags.slice(0, 20).forEach(function (x) { x = s(x, 12); if (x === 'none' || MEMO_TAG_RX.test(x)) pick[x] = 1; });
      out.memo_main_tags = Object.keys(pick).sort();
    }
    var tagIds = { none: 1 };  // bez usuniętych kategorii
    (out.memo_tags || []).forEach(function (x) { tagIds[x.id] = 1; });
    out.memo_main_tags = (out.memo_main_tags || []).filter(function (x) { return tagIds[x]; });
    if (Array.isArray(raw.home)) {
      out.home = [];
      for (i = 0; i < raw.home.length && i < 30; i++) {
        var b = raw.home[i];
        if (!b || typeof b !== 'object' || !httpUrl(b.url)) continue;
        out.home.push({ label: s(b.label, 40) || 'Przycisk', icon: s(b.icon, 8), url: httpUrl(b.url),
          method: b.method === 'POST' ? 'POST' : 'GET', confirm: !!b.confirm });
      }
    }
    if (Array.isArray(raw.ics)) {
      out.ics = [];
      for (i = 0; i < raw.ics.length && i < 5; i++) {
        var c = raw.ics[i];
        if (c && typeof c === 'object' && httpUrl(c.url, true)) out.ics.push({ name: s(c.name, 40) || 'Kalendarz', url: httpUrl(c.url, true) });
      }
    }
    if (raw.events_main !== undefined) out.events_main = !!raw.events_main;
    if (raw.events_tomorrow !== undefined) out.events_tomorrow = !!raw.events_tomorrow;
    if (Array.isArray(raw.cameras)) {
      out.cameras = [];
      for (i = 0; i < raw.cameras.length && i < 4; i++) {
        var cam = raw.cameras[i];
        if (!cam || typeof cam !== 'object') continue;
        // w aplikacji także http (kamery w sieci domowej) i rtsp:// (natywny odtwarzacz)
        var rtsp = cam.type === 'rtsp' || /^rtsps?:\/\//i.test(s(cam.url, 500));
        var curl = rtsp ? (/^rtsps?:\/\/./i.test(s(cam.url, 500)) ? s(cam.url, 500) : '') : httpUrl(cam.url);
        if (!curl) continue;
        out.cameras.push({ name: s(cam.name, 40) || 'Kamera', url: curl,
          type: rtsp ? 'rtsp' : inArr(CAMERA_TYPES, cam.type) ? cam.type : 'image', refresh: clamp(toInt(cam.refresh, 10) || 10, 2, 300) });
      }
    }
    if (raw.camera_main !== undefined) out.camera_main = !!raw.camera_main;
    if (raw.events_holidays !== undefined) out.events_holidays = !!raw.events_holidays;
    if (raw.events_days !== undefined && inArr(EVENTS_DAYS, toInt(raw.events_days, 0))) out.events_days = toInt(raw.events_days, 14);
    out.radio_proxy = true;
    return out;
  }

  // zwykły tekst: bez znaków sterujących i < > (jak clean_note na serwerze)
  function cleanNote(text, limit) {
    var x = String(text === null || text === undefined ? '' : text)
      .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g, ' ')
      .replace(/[<>]/g, '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    return x.slice(0, limit || NOTE_LEN);
  }
  // ręcznie zmienione dni grafiku {"RRRR-MM-DD": "zmiana"} – jak clean_manual na serwerze (60 dni wstecz … ~2 lata naprzód)
  function cleanManual(v) {
    var out = {};
    if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
    var t = new Date(), iso = function (d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
    var lo = iso(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 60)), hi = iso(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 800));
    var keys = Object.keys(v).sort().slice(0, 3000), n = 0;
    for (var i = 0; i < keys.length && n < 900; i++) {
      var k = keys[i], lab = cleanNote(v[k], 30), p = k.split('-');
      if (!lab || !DATE_RX.test(k) || k < lo || k > hi) continue;
      var d = new Date(+p[0], p[1] - 1, +p[2]);
      if (d.getMonth() !== p[1] - 1 || d.getDate() !== +p[2]) continue;
      out[k] = lab; n++;
    }
    return out;
  }
  function cleanCycle(v) {
    var cycle = Array.isArray(v) ? v.slice(0, 62).map(function (c) { return cleanNote(c, 30); }) : [];
    while (cycle.length && !cycle[cycle.length - 1]) cycle.pop();
    return cycle;
  }
  function cleanMemoTags(items) {
    var out = [], seen = {};
    items.slice(0, 12).forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      var icon = cleanNote(x.icon, 8), name = cleanNote(x.name, 20);
      if (!icon && !name) return;
      var id = s(x.id, 12).toLowerCase();
      if (!MEMO_TAG_RX.test(id) || seen[id]) id = hex(8);
      seen[id] = 1;
      out.push({ id: id, icon: icon, name: name });
    });
    return out;
  }

  function userApps() { return cleanApps(db().apps, appsDefaults()); }

  function kioskApps(apps) {
    var out = clone(apps), i;
    out.home = []; out.ics = [];
    for (i = 0; i < apps.home.length; i++) out.home.push({ label: apps.home[i].label, icon: apps.home[i].icon, confirm: apps.home[i].confirm });
    tuyaPicked().forEach(function (sc) { out.home.push({ label: sc.name, icon: '✨', confirm: false, tuya: true }); });
    out.tuya = tyCount();  // Smart Life (nowy sposób) – ile przycisków w kafelku „Dom”
    for (i = 0; i < apps.ics.length; i++) out.ics.push({ name: apps.ics[i].name });
    return out;
  }

  // ───────────────────────── /api/data, /api/me, /api/settings ─────────────────────────

  function userData(allGarbage) {
    var u = db(), garbage = u.garbage || [];
    if (!allGarbage) {
      var hidden = {}, i, out = [];
      for (i = 0; i < u.garbage_hidden.length; i++) hidden[String(u.garbage_hidden[i]).toLowerCase()] = 1;
      for (i = 0; i < garbage.length; i++) if (!hidden[garbage[i].label.toLowerCase()]) out.push(garbage[i]);
      garbage = out;
    }
    return {
      logged_in: true, local: true, email: 'ten telefon',
      place: u.place, lat: u.lat, lon: u.lon, theme: u.theme, refresh_minutes: u.refresh_minutes,
      garbage: garbage, notifications_url: null, notifications_enabled: !!u.notifications_url,
      notif_poll_seconds: Math.max(u.notif_poll_seconds || 60, 3), notif_sound: !!u.notif_sound,
      display: cleanDisplay(u.display), apps: kioskApps(userApps()), v: u.v || 0,
      reminder_sent_at: 0, expires_at: 0, server_time: now()
    };
  }

  function me() {
    var u = db(), out = userData(true);
    out.email = 'ten telefon (dane zapisane tylko w aplikacji)';
    out.garbage_hidden = u.garbage_hidden;
    out.valid_until = 0;
    out.notifications_url = u.notifications_url || '';
    out.apps = userApps();
    out.poll_choices = POLL_CHOICES;
    out.poll_min = 3;
    out.garbage_source = u.garbage_source || '';
    out.garbage_updated = u.garbage_updated || 0;
    out.devices = [];
    out.is_admin = false;
    return out;
  }

  function saveSettings(data) {
    var u = db();
    var place = s(data.place !== undefined ? data.place : u.place, 60);
    var lat = parseFloat(data.lat !== undefined ? data.lat : u.lat);
    var lon = parseFloat(data.lon !== undefined ? data.lon : u.lon);
    var refresh = parseInt(data.refresh_minutes !== undefined ? data.refresh_minutes : u.refresh_minutes, 10);
    if (isNaN(lat) || isNaN(lon) || isNaN(refresh)) return [400, { error: 'value', message: 'Nieprawidłowe współrzędne.' }];
    if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) return [400, { error: 'value', message: 'Współrzędne poza zakresem.' }];
    var notif = s(data.notifications_url !== undefined ? data.notifications_url : u.notifications_url, 500);
    if (notif && notif.indexOf('https://') !== 0 && notif.indexOf('http://') !== 0)
      return [400, { error: 'value', message: 'Link do powiadomień musi zaczynać się od https:// (albo http://).' }];
    var poll = toInt(data.notif_poll_seconds !== undefined ? data.notif_poll_seconds : u.notif_poll_seconds, 60);
    u.place = place; u.lat = lat; u.lon = lon;
    u.theme = data.theme === 'dark' || data.theme === 'light' ? data.theme : u.theme;
    u.refresh_minutes = clamp(refresh, 10, 24 * 60);
    u.notifications_url = notif;
    u.notif_poll_seconds = inArr(POLL_CHOICES, poll) ? poll : 60;
    u.notif_sound = data.notif_sound !== undefined ? !!data.notif_sound : u.notif_sound;
    if (data.display && typeof data.display === 'object') u.display = cleanDisplay(data.display);
    NOTIF_CACHE = null;
    bump();
    return [200, { ok: true }];
  }

  // ───────────────────────── powiadomienia ─────────────────────────

  function parseTime(v) {
    if (typeof v === 'number') return Math.floor(v > 1e11 ? v / 1000 : v);
    var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(v || '').replace(/^\s+/, ''));
    if (!m) return 0;
    return Math.floor(new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime() / 1000);
  }

  function notifKind(it, text) {
    var raw = it.raw_data && typeof it.raw_data === 'object' ? it.raw_data : {};
    var et = it.event_type || it.eventType || it.msgType || raw.msgType || '';
    var kind;
    if (et) {
      var dev = it.device_id || it.deviceId || it.dname || raw.dname || '';
      var act = raw.action || it.action || '';
      kind = [et, dev, act].filter(function (x) { return !!x; }).join('|');
    } else {
      var topic = String(it.topic || '');
      kind = (topic ? topic + ': ' : '') + text.replace(/\d+/g, '#');
    }
    return String(kind).replace(/^\s+|\s+$/g, '').toLowerCase().slice(0, 100);
  }

  function normalizeNotifications(body) {
    var items = null, parsed, keys = ['notifications', 'events', 'items', 'messages', 'data'], i;
    try {
      parsed = JSON.parse(body);
      if (Array.isArray(parsed)) items = parsed;
      else if (parsed && typeof parsed === 'object') {
        for (i = 0; i < keys.length; i++) if (parsed[keys[i]] instanceof Array) { items = parsed[keys[i]]; break; }
        if (items === null && (parsed.message !== undefined || parsed.title !== undefined)) items = [parsed];
      }
    } catch (e) {
      items = [];
      var lines = String(body).split(/\r?\n/);
      for (i = 0; i < lines.length; i++) {
        try {
          var obj = JSON.parse(lines[i]);
          if (obj && typeof obj === 'object' && (obj.event === undefined || obj.event === 'message')) items.push(obj);
        } catch (e2) {}
      }
    }
    var out = [];
    for (i = 0; i < (items || []).length; i++) {
      var it = items[i];
      if (!it || typeof it !== 'object') continue;
      var title = s(it.title, 1000), msg = s(it.message || it.text || it.body || it.msg, 2000);
      var text = title && msg && msg.indexOf(title) < 0 ? title + ': ' + msg : (msg || title);
      if (!text) continue;
      var ts = parseTime(it.timestamp || it.time || it.date || it.created);
      out.push({ id: String(it.id || (ts + ':' + text.slice(0, 20))).slice(0, 64), ts: ts, text: text.slice(0, 140),
        kind: notifKind(it, text) });
    }
    out.sort(function (a, b) { return b.ts - a.ts; });
    return out.slice(0, 10);
  }

  function fetchNotifications(url) {
    if (!/^https?:\/\//.test(url)) return Promise.reject(new Error('Link musi zaczynać się od https://'));
    var m = /^https?:\/\/([^\/?#]+)(\/[^?#]*)?/.exec(url);
    var host = m ? m[1] : '', path = (m && m[2] || '').replace(/^\/+|\/+$/g, '');
    if (host.indexOf('ntfy') >= 0 && path && path.indexOf('/') < 0) url = url.replace(/\/+$/, '') + '/json?poll=1&since=24h';
    return get(url, { timeout: 8, headers: { Accept: 'application/json' } }).then(function (r) {
      if (r.status === 401 || r.status === 403) throw new Error('auth');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return normalizeNotifications(r.text);
    });
  }

  var NOTIF_CACHE = null; // {at, url, result}
  function notificationsFor() {
    var u = db(), url = u.notifications_url || '';
    if (!url) return Promise.resolve({ enabled: false, items: [] });
    var poll = Math.max(u.notif_poll_seconds || 60, 3), ttl = poll < 30 ? Math.max(2, poll - 1) : poll - 5;
    if (NOTIF_CACHE && NOTIF_CACHE.url === url && Date.now() / 1000 - NOTIF_CACHE.at < ttl) return Promise.resolve(NOTIF_CACHE.result);
    return fetchNotifications(url).then(function (items) {
      return { enabled: true, items: items };
    }, function (e) {
      var msg = e && e.message === 'auth' ? 'Brak dostępu – sprawdź token w linku.' : 'Nie udało się pobrać powiadomień.';
      return { enabled: true, items: [], error: msg };
    }).then(function (result) {
      NOTIF_CACHE = { at: Date.now() / 1000, url: url, result: result };
      if (result.items.length) saveHistory(result.items);
      return result;
    });
  }

  function saveHistory(items) {
    var u = db(), have = {}, i, t = now();
    for (i = 0; i < u.notif_history.length; i++) have[u.notif_history[i].nid] = 1;
    for (i = 0; i < items.length; i++) {
      if (have[items[i].id]) continue;
      u.notif_history.push({ nid: items[i].id, ts: items[i].ts || t, text: items[i].text, kind: items[i].kind || '' });
    }
    u.notif_history.sort(function (a, b) { return b.ts - a.ts; });
    u.notif_history = u.notif_history.filter(function (h) { return h.ts >= t - HISTORY_DAYS * 86400; }).slice(0, HISTORY_KEEP);
    save();
  }

  function apiNotifications() {
    return notificationsFor().then(function (res) {
      var out = clone(res), hidden = db().notif_hidden;
      if (hidden.length) out.items = out.items.filter(function (it) { return !inArr(hidden, it.kind); });
      out.v = db().v || 0;
      return [200, out];
    });
  }

  function apiHistory() {
    var u = db();
    return (u.notifications_url ? notificationsFor() : Promise.resolve()).then(function () {
      var hidden = u.notif_hidden, kinds = {}, order = [], i;
      var rows = u.notif_history.slice().sort(function (a, b) { return b.ts - a.ts; });
      for (i = 0; i < rows.length; i++) {
        var r = rows[i], k = kinds[r.kind];
        if (!k) { k = kinds[r.kind] = { kind: r.kind, label: r.text, count: 0, last: r.ts, hidden: inArr(hidden, r.kind) }; order.push(k); }
        k.count++;
      }
      for (i = 0; i < hidden.length; i++) if (!kinds[hidden[i]]) order.push({ kind: hidden[i], label: hidden[i], count: 0, last: 0, hidden: true });
      order.sort(function (a, b) { return b.last - a.last; });
      return [200, { items: rows.map(function (r) { var x = clone(r); x.hidden = inArr(hidden, r.kind); return x; }),
        kinds: order, days: HISTORY_DAYS }];
    });
  }

  // ───────────────────────── pogoda i miejscowości (Open-Meteo) ─────────────────────────

  var WEATHER_TTL = 20 * 60;
  function apiWeather() {
    var u = db(), lat = Math.round(u.lat * 100) / 100, lon = Math.round(u.lon * 100) / 100, key = lat + ',' + lon;
    var cached = null;
    try { cached = JSON.parse(localStorage.getItem('kal_local_weather')); } catch (e) {}
    if (cached && cached.key === key && now() - cached.at < WEATHER_TTL) return Promise.resolve([200, cached.result]);
    var q = 'latitude=' + lat + '&longitude=' + lon + '&timezone=auto&forecast_days=7' +
      '&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum' +
      '&hourly=temperature_2m,apparent_temperature,weather_code,precipitation_probability,precipitation,wind_speed_10m,is_day';
    return getJson('https://api.open-meteo.com/v1/forecast?' + q, { timeout: 10 }).then(function (raw) {
      var cur = raw.current || {}, day = raw.daily || {}, hr = raw.hourly || {}, i;
      function r(v) { return v === null || v === undefined ? null : Math.round(parseFloat(v)); }
      function at(arr, i) { return arr && i < arr.length && arr[i] !== undefined ? arr[i] : null; }
      var days = [];
      for (i = 0; i < (day.time || []).length; i++) {
        days.push({ date: day.time[i], code: at(day.weather_code, i), max: r(at(day.temperature_2m_max, i)),
          min: r(at(day.temperature_2m_min, i)), rain: at(day.precipitation_probability_max, i), mm: at(day.precipitation_sum, i) });
      }
      var ht = hr.time || [];
      function col(name, fn) {
        var vals = hr[name] || [], out = [];
        for (var j = 0; j < ht.length; j++) out.push(j < vals.length && vals[j] !== null && vals[j] !== undefined ? (fn ? fn(vals[j]) : vals[j]) : null);
        return out;
      }
      var result = {
        now: { temp: r(cur.temperature_2m), feels: r(cur.apparent_temperature), code: cur.weather_code,
          day: cur.is_day === undefined ? true : !!cur.is_day, wind: r(cur.wind_speed_10m) },
        days: days,
        hourly: { time: ht, temp: col('temperature_2m', r), feels: col('apparent_temperature', r), code: col('weather_code'),
          rain: col('precipitation_probability'), mm: col('precipitation', function (v) { return Math.round(parseFloat(v) * 10) / 10; }),
          wind: col('wind_speed_10m', r), day: col('is_day') },
        fetched: now()
      };
      try { localStorage.setItem('kal_local_weather', JSON.stringify({ key: key, at: now(), result: result })); } catch (e) {}
      return [200, result];
    }, function () {
      if (cached && cached.key === key) return [200, cached.result];
      return [200, { error: 'Pogoda chwilowo niedostępna.' }];
    });
  }

  function apiGeocode(q) {
    q = s(String(q || '').replace(/\s+/g, ' '), 60);
    if (q.length < 2) return Promise.resolve([200, { results: [] }]);
    return getJson('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(q) + '&count=10&language=pl&format=json',
      { timeout: 8 }).then(function (d) {
      var raw = d.results || [];
      raw.sort(function (a, b) {
        var pa = a.country_code !== 'PL' ? 1 : 0, pb = b.country_code !== 'PL' ? 1 : 0;
        return pa - pb || (b.population || 0) - (a.population || 0);
      });
      var out = [];
      for (var i = 0; i < raw.length && i < 8; i++) {
        var r = raw[i], woj = (r.admin1 || '').replace('Województwo ', 'woj. ');
        var extra = [r.admin2 !== r.name ? r.admin2 : '', woj, r.country_code !== 'PL' ? r.country : ''].filter(function (x) { return !!x; });
        out.push({ name: r.name, info: extra.join(', '), lat: Math.round(r.latitude * 1e4) / 1e4, lon: Math.round(r.longitude * 1e4) / 1e4 });
      }
      return [200, { results: out }];
    }, function () {
      return [502, { error: 'fetch', message: 'Wyszukiwarka miejscowości chwilowo nie działa.' }];
    });
  }

  // ───────────────────────── iCalendar: wydarzenia + RRULE (parse_events z serwera) ─────────────────────────

  var WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
  // dzień jako liczba dni od 1970-01-01 (bez stref – do arytmetyki dat)
  function dayNum(y, m, d) { return Math.round(Date.UTC(y, m - 1, d) / 864e5); }
  function fromDayNum(n) { var d = new Date(n * 864e5); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; }
  function weekday(n) { return (new Date(n * 864e5).getUTCDay() + 6) % 7; } // pon = 0
  function monthLen(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function localDayNum(date) { return dayNum(date.getFullYear(), date.getMonth() + 1, date.getDate()); }

  // -> { ts (ms), allday, utc, wall: {h, mi, se}, day }
  function icsDt(value, params) {
    value = String(value).replace(/\s+/g, '');
    params = String(params || '');
    var m;
    if (/^\d{8}$/.test(value)) {
      var y = +value.slice(0, 4), mo = +value.slice(4, 6), d = +value.slice(6, 8);
      return { ts: new Date(y, mo - 1, d).getTime(), allday: true, utc: false, wall: { h: 0, mi: 0, se: 0 }, day: dayNum(y, mo, d) };
    }
    m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value);
    if (!m) throw new Error('data: ' + value);
    var utc = !!m[7], p = [];
    for (var i = 1; i <= 6; i++) p.push(+m[i]);
    // TZID inny niż strefa telefonu – traktowany jak czas lokalny (dla Polski wystarcza)
    var ts = utc ? Date.UTC(p[0], p[1] - 1, p[2], p[3], p[4], p[5]) : new Date(p[0], p[1] - 1, p[2], p[3], p[4], p[5]).getTime();
    return { ts: ts, allday: false, utc: utc, wall: { h: p[3], mi: p[4], se: p[5] }, day: dayNum(p[0], p[1], p[2]) };
  }

  function rruleInstances(start, rule, winStart, winEnd, exdates) {
    var r = {}, parts = rule.split(';'), i;
    for (i = 0; i < parts.length; i++) { var kv = parts[i].split('='); if (kv.length >= 2) r[kv[0].toUpperCase()] = kv.slice(1).join('='); }
    var freq = r.FREQ || '', interval = Math.max(1, toInt(r.INTERVAL, 1) || 1);
    var count = /^\d+$/.test(r.COUNT || '') ? +r.COUNT : null;
    var until = null;
    if (r.UNTIL) { try { until = icsDt(r.UNTIL, '').ts; } catch (e) {} }
    var byday = (r.BYDAY || '').split(',').filter(function (x) { return !!x; });
    var bymonthday = (r.BYMONTHDAY || '').split(',').filter(function (x) { return /^-?\d+$/.test(x); }).map(Number);
    var d0 = start.day, wall = start.wall;

    function mk(n) { // ta sama godzina „na zegarze”
      var c = fromDayNum(n);
      return start.utc ? Date.UTC(c.y, c.m - 1, c.d, wall.h, wall.mi, wall.se) : new Date(c.y, c.m - 1, c.d, wall.h, wall.mi, wall.se).getTime();
    }
    function monthDays(y, mo) {
      var last = monthLen(y, mo), days = [], j;
      if (bymonthday.length) {
        for (j = 0; j < bymonthday.length; j++) days.push(bymonthday[j] > 0 ? bymonthday[j] : last + 1 + bymonthday[j]);
      } else if (byday.length) {
        for (j = 0; j < byday.length; j++) {
          var mm = /^([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)$/.exec(byday[j]);
          if (!mm) continue;
          var wd = WEEKDAYS.indexOf(mm[2]), cands = [];
          for (var dd = 1; dd <= last; dd++) if (weekday(dayNum(y, mo, dd)) === wd) cands.push(dd);
          if (mm[1]) {
            var nn = +mm[1];
            if (nn !== 0 && -cands.length <= nn && nn <= cands.length) days.push(nn > 0 ? cands[nn - 1] : cands[cands.length + nn]);
          } else days = days.concat(cands);
        }
      } else days = [fromDayNum(d0).d];
      var uniq = {}, out = [];
      for (j = 0; j < days.length; j++) if (days[j] >= 1 && days[j] <= last && !uniq[days[j]]) { uniq[days[j]] = 1; out.push(days[j]); }
      return out.sort(function (a, b) { return a - b; });
    }

    var out = [], n = 0, guard = 0, x, stop = false;
    var winStartDay = localDayNum(new Date(winStart));
    if (freq === 'DAILY') {
      var step = 0;
      if (count === null && winStartDay > d0) step = Math.max(0, Math.floor((winStartDay - d0) / interval) - 1);
      while (guard++ < 2000) {
        x = mk(d0 + step * interval); step++;
        if ((until !== null && x > until) || x > winEnd) break;
        n++;
        if (count && n > count) break;
        out.push(x);
      }
    } else if (freq === 'WEEKLY') {
      var wdays = byday.map(function (b) { return WEEKDAYS.indexOf(b.slice(-2)); }).filter(function (w) { return w >= 0; });
      if (!wdays.length) wdays = [weekday(d0)];
      wdays.sort(function (a, b) { return a - b; });
      var week0 = d0 - weekday(d0), k = 0;
      if (count === null && winStartDay > d0) k = Math.max(0, Math.floor((winStartDay - week0) / 7 / interval) - 1);
      while (guard++ < 2000 && !stop) {
        var wk = week0 + k * interval * 7; k++;
        for (i = 0; i < wdays.length; i++) {
          var dn = wk + wdays[i];
          if (dn < d0) continue;
          x = mk(dn);
          if ((until !== null && x > until) || x > winEnd) { stop = true; break; }
          n++;
          if (count && n > count) { stop = true; break; }
          out.push(x);
        }
      }
    } else if (freq === 'MONTHLY' || freq === 'YEARLY') {
      var c0 = fromDayNum(d0), y = c0.y, mo = c0.m, stepm = interval * (freq === 'YEARLY' ? 12 : 1);
      var ws = new Date(winStart);
      if (count === null && winStartDay > d0) {
        var months = (ws.getFullYear() - y) * 12 + ws.getMonth() + 1 - mo;
        var jump = Math.max(0, Math.floor(months / stepm) - 1) * stepm;
        y = y + Math.floor((mo - 1 + jump) / 12); mo = (mo - 1 + jump) % 12 + 1;
      }
      while (guard++ < 2000 && !stop) {
        var days = freq === 'MONTHLY' ? monthDays(y, mo) : (c0.d <= monthLen(y, mo) ? [c0.d] : []);
        for (i = 0; i < days.length; i++) {
          var dn2 = dayNum(y, mo, days[i]);
          if (dn2 < d0) continue;
          x = mk(dn2);
          if ((until !== null && x > until) || x > winEnd) { stop = true; break; }
          n++;
          if (count && n > count) { stop = true; break; }
          out.push(x);
        }
        mo += stepm;
        y = y + Math.floor((mo - 1) / 12); mo = (mo - 1) % 12 + 1;
      }
    } else out = [start.ts];
    return out.filter(function (t) { return !exdates[t]; });
  }

  function unfold(text) {
    var lines = [], raw = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    for (var i = 0; i < raw.length; i++) {
      var c = raw[i].charAt(0);
      if ((c === ' ' || c === '\t') && lines.length) lines[lines.length - 1] += raw[i].slice(1);
      else lines.push(raw[i]);
    }
    return lines;
  }
  function unescapeIcs(v) {
    return String(v).replace(/\\[nN]/g, ' ').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').replace(/^\s+|\s+$/g, '');
  }

  function parseEvents(text, calName, winStart, winEnd) {
    var lines = unfold(text), vevents = [], cur = null, depth = 0, i;
    var KEYS = ['DTSTART', 'DTEND', 'SUMMARY', 'RRULE', 'UID', 'RECURRENCE-ID', 'STATUS', 'LOCATION', 'DURATION'];
    for (i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (line === 'BEGIN:VEVENT') { cur = { exdate: [] }; depth = 0; }
      else if (line === 'END:VEVENT') { if (cur) vevents.push(cur); cur = null; }
      else if (cur) {
        if (line.indexOf('BEGIN:') === 0) depth++;
        else if (line.indexOf('END:') === 0) depth--;
        else if (depth === 0 && line.indexOf(':') >= 0) {
          var ci = line.indexOf(':'), name = line.slice(0, ci), value = line.slice(ci + 1);
          var si = name.indexOf(';'), key = (si >= 0 ? name.slice(0, si) : name).toUpperCase(), params = si >= 0 ? name.slice(si + 1) : '';
          if (key === 'EXDATE') { var vs = value.split(','); for (var j = 0; j < vs.length; j++) cur.exdate.push([vs[j], params]); }
          else if (inArr(KEYS, key)) cur[key] = [value, params];
        }
      }
    }
    var overrides = {};
    for (i = 0; i < vevents.length; i++) {
      var ev = vevents[i];
      if (ev['RECURRENCE-ID'] && ev.UID) { try { overrides[ev.UID[0] + '|' + icsDt(ev['RECURRENCE-ID'][0], ev['RECURRENCE-ID'][1]).ts] = 1; } catch (e) {} }
    }
    var out = [];
    for (i = 0; i < vevents.length; i++) {
      var e = vevents[i];
      if (!e.DTSTART || (e.STATUS && e.STATUS[0].toUpperCase() === 'CANCELLED')) continue;
      var start, end;
      try {
        start = icsDt(e.DTSTART[0], e.DTSTART[1]);
        end = e.DTEND ? icsDt(e.DTEND[0], e.DTEND[1]).ts : start.ts + (start.allday ? 864e5 : 0);
      } catch (err) { continue; }
      var length = end - start.ts, exd = {};
      for (var k = 0; k < e.exdate.length; k++) { try { exd[icsDt(e.exdate[k][0], e.exdate[k][1]).ts] = 1; } catch (err2) {} }
      var starts;
      if (e.RRULE && !e['RECURRENCE-ID']) {
        var uid = e.UID ? e.UID[0] : '';
        starts = rruleInstances(start, e.RRULE[0], winStart, winEnd, exd).filter(function (t) { return !overrides[uid + '|' + t]; });
      } else starts = [start.ts];
      var title = unescapeIcs(e.SUMMARY ? e.SUMMARY[0] : '') || '(bez tytułu)';
      for (k = 0; k < starts.length; k++) {
        var st = starts[k], en = st + length;
        if (en <= winStart || st > winEnd) continue;
        out.push({ start: Math.floor(st / 1000), end: Math.floor(en / 1000), allday: start.allday,
          date: ymdLocal(new Date(st)), title: title.slice(0, 80), cal: calName,
          where: unescapeIcs(e.LOCATION ? e.LOCATION[0] : '').slice(0, 60) });
      }
    }
    return out;
  }

  var EVENTS_CACHE = null, EVENTS_TTL = 15 * 60;
  function apiEvents() {
    var apps = userApps(), cals = apps.ics;
    if (!cals.length) return Promise.resolve([200, { items: [], enabled: false }]);
    if (EVENTS_CACHE && now() - EVENTS_CACHE.at < EVENTS_TTL) return Promise.resolve([200, EVENTS_CACHE.result]);
    var t = new Date(), winStart = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
    var winEnd = new Date(t.getFullYear(), t.getMonth(), t.getDate() + (apps.events_days || 14) + 1).getTime();
    var items = [], errors = [];
    return Promise.all(cals.map(function (c) {
      return get(c.url, { timeout: 15, headers: { Accept: 'text/calendar' } }).then(function (r) {
        if (!r.ok || r.text.indexOf('BEGIN:VCALENDAR') < 0) throw new Error('To nie jest plik kalendarza.');
        items = items.concat(parseEvents(r.text, c.name, winStart, winEnd));
      })['catch'](function () { errors.push(c.name); });
    })).then(function () {
      items.sort(function (a, b) { return cmp(a.date, b.date) || ((a.allday ? 0 : 1) - (b.allday ? 0 : 1)) || a.start - b.start; });
      var result = { items: items.slice(0, 600), enabled: true, errors: errors };
      EVENTS_CACHE = { at: now(), result: result };
      return [200, result];
    });
  }

  // ───────────────────────── harmonogram śmieci ─────────────────────────

  var GARBAGE_TYPES = [
    ['platnosc', ['płatno', 'platno', 'opłat', 'oplat']],
    ['gabaryty', ['gabaryt', 'meble']],
    ['elektro', ['elektro', 'zużyty sprzęt', 'rtv', 'agd']],
    ['popiol', ['popiół', 'popiol', 'żużel']],
    ['bio', ['bio', 'zielon', 'kuchenn']],
    ['szklo', ['szkło', 'szklo']],
    ['papier', ['papier', 'makulatur']],
    ['plastik', ['metal', 'tworzyw', 'plastik', 'opakowania wielo']],
    ['zmieszane', ['zmieszan', 'resztkow', 'niesegreg']]
  ];
  function garbageType(label) {
    var low = label.toLowerCase();
    for (var i = 0; i < GARBAGE_TYPES.length; i++)
      for (var j = 0; j < GARBAGE_TYPES[i][1].length; j++) if (low.indexOf(GARBAGE_TYPES[i][1][j]) >= 0) return GARBAGE_TYPES[i][0];
    return 'inne';
  }
  function cap1(x) { return x.charAt(0).toUpperCase() + x.slice(1); }
  function garbageSort(a, b) { return cmp(a.date, b.date) || cmp(a.label, b.label); }

  function parseIcs(text) {
    var lines = unfold(text), events = [], cur = null, source = '', i;
    for (i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (line === 'BEGIN:VEVENT') cur = {};
      else if (line === 'END:VEVENT') { if (cur && cur.date && cur.summary) events.push(cur); cur = null; }
      else if (cur && line.indexOf(':') >= 0) {
        var ci = line.indexOf(':'), key = line.slice(0, ci).split(';')[0].toUpperCase(), value = line.slice(ci + 1);
        if (key === 'DTSTART') { var m = /^(\d{4})(\d{2})(\d{2})/.exec(value.replace(/^\s+/, '')); if (m) cur.date = m[1] + '-' + m[2] + '-' + m[3]; }
        else if (key === 'SUMMARY') cur.summary = unescapeIcs(value);
        else if ((key === 'DESCRIPTION' || key === 'LOCATION') && !source)
          source = unescapeIcs(value).replace(/^(Lokalizacja|Location)\s*:\s*/i, '').slice(0, 80);
      }
    }
    if (/^RRULE[:;]/m.test(text)) {
      var t = new Date();
      var ws = new Date(t.getFullYear(), t.getMonth(), t.getDate() - 60).getTime(), we = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 400).getTime();
      events = parseEvents(text, '', ws, we).map(function (e) { return { date: e.date, summary: e.title }; });
    }
    var out = [], seen = {};
    for (i = 0; i < events.length; i++) {
      var label = events[i].summary.replace(/^(Odbiór|Odbior|Wywóz|Wywoz)\s+(odpadów|odpadow|śmieci|smieci)\s*[:\-–]\s*/i, '').replace(/^\s+|\s+$/g, '') || events[i].summary;
      label = cap1(label);
      var item = { date: events[i].date, type: garbageType(label), label: label.slice(0, 60) };
      var k = item.date + '|' + item.label.toLowerCase();
      if (!seen[k]) { seen[k] = 1; out.push(item); }
    }
    out.sort(garbageSort);
    return { items: out, source: source };
  }

  function parseGarbageList(text) {
    var out = [], seen = {}, lines = String(text).split(/\r?\n/).slice(0, 3000);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/^\s+|\s+$/g, '').replace(/^[-*•]+/, '').replace(/^\s+/, '');
      var m = /^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})\b\s*[-–:,;]?\s*(.*)$/.exec(line), y, mo, d, rest;
      if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; rest = m[4]; }
      else {
        m = /^(\d{4})-(\d{1,2})-(\d{1,2})\b\s*[-–:,;]?\s*(.*)$/.exec(line);
        if (!m) continue;
        y = +m[1]; mo = +m[2]; d = +m[3]; rest = m[4];
      }
      if (mo < 1 || mo > 12 || d < 1 || d > monthLen(y, mo)) continue;
      var date = y + '-' + pad(mo) + '-' + pad(d);
      var label = rest.replace(/\*/g, '').replace(/\s+/g, ' ').replace(/^[\s\-–:,;.]+|[\s\-–:,;.]+$/g, '') || 'Odbiór';
      label = cap1(label);
      var k = date + '|' + label.toLowerCase();
      if (!seen[k]) { seen[k] = 1; out.push({ date: date, type: garbageType(label), label: label.slice(0, 60) }); }
    }
    out.sort(garbageSort);
    return out;
  }

  function garbageImport(data) {
    var text = String(data.ics || ''), items, source = '';
    if (text.length > 500000) return [400, { error: 'size', message: 'Plik jest za duży.' }];
    if (text.indexOf('BEGIN:VCALENDAR') >= 0) { var p = parseIcs(text); items = p.items; source = p.source; }
    else {
      items = parseGarbageList(text);
      if (!items.length) return [400, { error: 'format', message: 'Nie znaleziono terminów. Każdy wiersz: data i rodzaj, ' +
        'np. „04.12.2026 Zmieszane” – albo treść pliku .ics.' }];
    }
    if (!items.length) return [400, { error: 'empty', message: 'W pliku nie ma żadnych terminów.' }];
    var u = db(), first = items[0].date, last = items[items.length - 1].date;
    var cutoff = ymdLocal(new Date(Date.now() - 60 * 864e5));
    var kept = (u.garbage || []).filter(function (g) { return !(first <= g.date && g.date <= last) && g.date >= cutoff; });
    u.garbage = kept.concat(items).sort(garbageSort);
    u.garbage_source = source || u.garbage_source || '';
    u.garbage_updated = now();
    bump();
    return [200, { ok: true, imported: items.length, first: first, last: last, total: u.garbage.length, source: source }];
  }

  // ───────────────────────── radio ─────────────────────────

  function fold(x) {
    var from = 'ąćęłńóśźżĄĆĘŁŃÓŚŹŻ', to = 'acelnoszzACELNOSZZ', out = '';
    x = String(x);
    for (var i = 0; i < x.length; i++) { var j = from.indexOf(x.charAt(i)); out += j >= 0 ? to.charAt(j) : x.charAt(i); }
    return out.toLowerCase().replace(/[–-]/g, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
  }

  function apiRadioSearch(q, country) {
    q = s(q, 60); country = s(country, 2).toUpperCase();
    if (q.length < 2) return Promise.resolve([400, { error: 'q', message: 'Wpisz co najmniej 2 znaki.' }]);
    var params = 'name=' + encodeURIComponent(q) + '&hidebroken=true&order=clickcount&reverse=true&limit=40' +
      (country ? '&countrycode=' + encodeURIComponent(country) : '');
    var servers = ['https://all.api.radio-browser.info', 'https://de1.api.radio-browser.info', 'https://nl1.api.radio-browser.info'];
    function tryServer(i) {
      if (i >= servers.length) return Promise.reject(new Error('brak'));
      return getJson(servers[i] + '/json/stations/search?' + params, { timeout: 6 })['catch'](function () { return tryServer(i + 1); });
    }
    return tryServer(0).then(function (found) {
      var fq = fold(q), pop = [], urls = {}, out = [], i;
      for (i = 0; i < RADIO_POPULAR.length; i++) if (fold(RADIO_POPULAR[i][0]).indexOf(fq) >= 0) {
        pop.push({ name: RADIO_POPULAR[i][0], url: RADIO_POPULAR[i][1], codec: '', bitrate: 0, country: 'PL', tags: '', direct: true, popular: true });
        urls[RADIO_POPULAR[i][1]] = 1;
      }
      for (i = 0; i < (found || []).length; i++) {
        var st = found[i], url = st.url_resolved || st.url || '';
        if (!/^https?:\/\//.test(url) || urls[url]) continue;
        // w aplikacji telefon gra sam także stacje http – wszystkie „bezpośrednio”
        out.push({ name: s(st.name, 60), url: url.slice(0, 500), codec: s(st.codec, 10), bitrate: st.bitrate || 0,
          country: s(st.countrycode, 2), tags: s(st.tags, 60), direct: true });
      }
      return [200, { items: pop.concat(out) }];
    }, function () {
      return [502, { error: 'fetch', message: 'Wyszukiwarka stacji nie odpowiada. Spróbuj później.' }];
    });
  }

  // Lista .m3u/.pls -> pierwszy adres strumienia (pobierane tylko pliki list, nigdy sam strumień)
  function looksLikeList(url) { return /\.(m3u|pls|xspf)$/i.test(url.split('?')[0]) && !/redirect=true/i.test(url); }
  function resolvePlaylist(url, depth) {
    return get(url, { timeout: 8 }).then(function (r) {
      var body = r.text.slice(0, 65536);
      if (body.indexOf('#EXT-X-') >= 0) return url; // HLS – gra WebView
      var urls = [], lines = body.split(/\r?\n/);
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].replace(/^\s+|\s+$/g, '');
        if (/^file/i.test(line) && line.indexOf('=') >= 0) line = line.split('=').slice(1).join('=').replace(/^\s+/, '');
        var loc = /<location>([^<]+)<\/location>/i.exec(line);
        if (loc) line = loc[1];
        if (/^https?:\/\//i.test(line)) urls.push(line);
      }
      if (!urls.length || depth >= 3) throw new Error('Nie znaleziono strumienia pod tym linkiem.');
      return looksLikeList(urls[0]) ? resolvePlaylist(urls[0], depth + 1) : urls[0];
    });
  }

  function apiRadioPlay(data) {
    var apps = userApps();
    if (!apps.tiles.radio) return Promise.resolve([403, { error: 'off', message: 'Radio jest wyłączone – włącz kafelek „Radio” w ustawieniach.' }]);
    var url = '';
    if (data.url) url = httpUrl(data.url);
    else { var st = apps.stations[toInt(data.idx, -1)]; url = st ? st.url : ''; }
    if (!url) return Promise.resolve([400, { error: 'url', message: 'Brak takiej stacji.' }]);
    if (!looksLikeList(url)) return Promise.resolve([200, { ok: true, src: url, direct: true }]);
    return resolvePlaylist(url, 0).then(function (src) {
      return [200, { ok: true, src: src, direct: true }];
    }, function (e) {
      return [400, { error: 'url', message: e && e.message && e.message.indexOf('Nie znaleziono') === 0 ? e.message : 'Stacja nie odpowiada.' }];
    });
  }

  // ───────────────────────── Smart Home ─────────────────────────

  function apiHome(idx) {
    var home = userApps().home, b = home[idx];
    if (!b && idx >= home.length) {
      var sc = tuyaPicked()[idx - home.length];
      if (!sc) return Promise.resolve([404, { error: 'not found', message: 'Brak przycisku.' }]);
      return tuyaRun(sc.id);
    }
    if (!b) return Promise.resolve([404, { error: 'not found', message: 'Brak przycisku.' }]);
    return get(b.url, { method: b.method, timeout: 10, body: b.method === 'POST' ? '' : undefined }).then(function (r) {
      if (r.status >= 400) return [502, { error: 'fetch', message: 'Nie zadziałało (' + r.status + ').' }];
      return [200, { ok: true, status: r.status }];
    }, function () {
      return [502, { error: 'fetch', message: 'Nie zadziałało (brak odpowiedzi).' }];
    });
  }

  // ───────────────────────── własne wpisy w kalendarzu i notatki ─────────────────────────

  function newId() { var u = db(); u.next_id = (u.next_id || 1) + 1; return u.next_id - 1; }
  function noteDate(v) {
    v = String(v || '');
    if (!DATE_RX.test(v)) return null;
    var p = v.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return d.getUTCFullYear() === +p[0] && d.getUTCMonth() === +p[1] - 1 && +p[0] >= 2000 && +p[0] <= 2100 ? v : null;
  }
  function memoTag(v) { v = s(v, 12); return MEMO_TAG_RX.test(v) ? v : ''; }
  function memoOut(m) { return { id: m.id, text: m.text, tag: m.tag, done: !!m.done, created: m.created }; }
  function findMemo(id) { var l = db().memos; for (var i = 0; i < l.length; i++) if (l[i].id === id) return i; return -1; }

  // ───────────────────────── ostrzeżenia IMGW (danepubliczne.imgw.pl, bez klucza) ─────────────────────────
  // Telefon sam ustala powiat (GUGiK ULDK, z ustawionych współrzędnych) i pobiera listy IMGW najwyżej co 10 minut.

  var IMGW = { at: 0, meteo: [], hydro: [] }, IMGW_TTL = 10 * 60000, TERYT_FAIL = {};
  var IMGW_URLS = { meteo: 'https://danepubliczne.imgw.pl/api/data/warningsmeteo',
    hydro: 'https://danepubliczne.imgw.pl/api/data/warningshydro' };
  function imgwData() {
    if (Date.now() - IMGW.at < IMGW_TTL) return Promise.resolve(IMGW);
    IMGW.at = Date.now();  // także przy błędzie – nie pytamy IMGW przy każdym odświeżeniu
    return Promise.all(['meteo', 'hydro'].map(function (k) {
      return getJson(IMGW_URLS[k], { timeout: 15 }).then(function (d) { if (Array.isArray(d)) IMGW[k] = d; }, function () {});
    })).then(function () { return IMGW; });
  }
  function imgwTs(text) {  // '2026-12-05 11:00:00' (czas polski) -> sekundy; brak / 9999 -> null
    var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(String(text || ''));
    if (!m || +m[1] >= 9000) return null;
    return Math.floor(new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() / 1000);
  }
  function userArea() {
    var u = db(), lat = parseFloat(u.lat), lon = parseFloat(u.lon);
    if (isNaN(lat) || isNaN(lon)) return Promise.resolve(null);
    var key = lat.toFixed(3) + ',' + lon.toFixed(3);
    if (u.area && u.area.key === key) return Promise.resolve(u.area.teryt ? u.area : null);
    if (Date.now() - (TERYT_FAIL[key] || 0) < 3600000) return Promise.resolve(null);
    var url = 'https://uldk.gugik.gov.pl/?request=GetCountyByXY&xy=' + lon.toFixed(5) + ',' + lat.toFixed(5) +
      ',4326&result=teryt,county,voivodeship';
    return get(url, { timeout: 8 }).then(function (r) {
      var lines = String(r.text || '').replace(/^\s+|\s+$/g, '').split(/\r?\n/);
      var parts = lines.length > 1 && lines[0].replace(/\s/g, '') === '0' ? lines[1].split('|') : [];
      var teryt = parts.length && /^\d{4}$/.test(parts[0].trim()) ? parts[0].trim() : '';
      u.area = { key: key, teryt: teryt, county: teryt && parts[1] ? parts[1].trim().slice(0, 60) : '',
        woj: teryt && parts[2] ? parts[2].trim().toLowerCase().slice(0, 40) : '' };
      save();
      return teryt ? u.area : null;
    }, function () { TERYT_FAIL[key] = Date.now(); return null; });
  }
  function apiWarnings() {
    var d = cleanDisplay(db().display), meteo = d.warn_meteo, hydro = d.warn_hydro;
    if (!(meteo || hydro)) return [200, { items: [], area: null, enabled: false }];
    return userArea().then(function (area) {
      if (!area) return [200, { items: [], area: null, enabled: true,
        message: 'Nie udało się ustalić powiatu dla ustawionej miejscowości (ostrzeżenia IMGW są tylko dla Polski).' }];
      return imgwData().then(function (data) {
        var nowS = now(), out = [];
        if (meteo) data.meteo.forEach(function (w) {
          if (!w || typeof w !== 'object' || (w.teryt || []).indexOf(area.teryt) < 0) return;
          var to = imgwTs(w.obowiazuje_do);
          if (to && to < nowS) return;
          out.push({ id: 'm' + String(w.id).slice(0, 40), kind: 'meteo', level: toInt(w.stopien, 0) || 0,
            title: String(w.nazwa_zdarzenia || 'Ostrzeżenie').slice(0, 80), text: String(w.tresc || '').slice(0, 600),
            prob: String(w.prawdopodobienstwo || '').slice(0, 4), from: imgwTs(w.obowiazuje_od), to: to });
        });
        if (hydro) data.hydro.forEach(function (w) {
          if (!w || typeof w !== 'object') return;
          var lvl = toInt(w['stopień'] !== undefined ? w['stopień'] : w.stopien, 0) || 0;
          var areas = (w.obszary || []).filter(function (o) { return o && typeof o === 'object' && String(o.wojewodztwo || '').toLowerCase() === area.woj; });
          if (lvl < 1 || !areas.length) return;  // -1 = susza hydrologiczna (stała) – pomijamy
          var to = imgwTs(w.data_do);
          if (to && to < nowS) return;
          var where = areas.map(function (o) { var x = String(o.opis || ''), i = x.indexOf(', '); return i >= 0 ? x.slice(i + 2) : x; }).join('; ').slice(0, 200);
          out.push({ id: 'h' + String(w.numer) + String(w.opublikowano).slice(0, 19), kind: 'hydro', level: lvl,
            title: String(w.zdarzenie || 'Ostrzeżenie hydrologiczne').slice(0, 80),
            text: (where ? where + ': ' : '') + String(w.przebieg || '').slice(0, 500),
            prob: String(w.prawdopodobienstwo || '').slice(0, 4), from: imgwTs(w.data_od), to: to });
        });
        out.sort(function (a, b) { return b.level - a.level || (a.from || 0) - (b.from || 0); });
        return [200, { items: out.slice(0, 10), enabled: true, area: area.county + (area.woj ? ', woj. ' + area.woj : '') }];
      });
    });
  }

  // ───────────────────────── sceny Tuya / Smart Life ─────────────────────────
  // To samo API co tuya-imou-v3 (px1.tuyaus.com/homeassistant): logowanie e-mailem i hasłem z aplikacji Smart Life /
  // Tuya Smart, lista scen („Discovery”) i uruchomienie sceny („turnOnOff”). Telefon łączy się z chmurą Tuya sam –
  // bez serwera kalendarza. Hasło nie jest zapisywane: zostają klucze od Tuya (ważne 10 dni, odnawiane same).
  // Limity Tuya: logowanie raz na 3 minuty, lista scen – rzadko („FrequentlyInvoke”).

  var TUYA = 'https://px1.tuyaus.com/homeassistant/';
  function tuya() { return db().tuya; }
  function tuyaPicked() {
    var t = tuya();
    if (!t || !t.token) return [];
    var byId = {};
    (t.scenes || []).forEach(function (sc) { byId[sc.id] = sc; });
    return (t.picked || []).filter(function (id) { return byId[id]; }).map(function (id) { return byId[id]; });
  }
  function tuyaState() {
    var t = tuya();
    if (!t || !t.token) return { connected: false, biz: (t && t.biz) || 'smart_life', user: (t && t.user) || '' };
    var picked = {};
    (t.picked || []).forEach(function (id) { picked[id] = 1; });
    return { connected: true, user: t.user, biz: t.biz, exp: t.exp, at: t.at, picked: t.picked || [],
      scenes: (t.scenes || []).map(function (sc) { return { id: sc.id, name: sc.name, picked: !!picked[sc.id] }; }) };
  }
  function tuyaMsg(text) {
    text = String(text || '');
    if (/180 seconds|once in/i.test(text)) return 'Tuya pozwala logować się raz na 3 minuty – spróbuj za chwilę.';
    if (/NoSuchTarget/i.test(text)) return 'Tej sceny nie ma już w Tuya – odśwież listę scen w ustawieniach.';
    if (/FrequentlyInvoke/i.test(text)) return 'Tuya pozwala odświeżać listę scen tylko co kilka minut – spróbuj za chwilę.';
    if (/login|password|account|user/i.test(text)) return 'Tuya nie przyjęła logowania – sprawdź e-mail, hasło i rodzaj aplikacji (Smart Life / Tuya Smart).';
    return 'Tuya: ' + text.slice(0, 120);
  }
  function form(obj) {
    return Object.keys(obj).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(obj[k]); }).join('&');
  }
  function tuyaSkill(name, namespace, payload) {
    return get(TUYA + 'skill', { method: 'POST', timeout: 15, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ header: { name: name, namespace: namespace, payloadVersion: 1 }, payload: payload }) })
      .then(function (r) { return JSON.parse(r.text); });
  }
  function tuyaSaveTokens(a) {
    var t = tuya();
    t.token = a.access_token; t.refresh = a.refresh_token || t.refresh;
    t.exp = now() + (toInt(a.expires_in, 864000) || 864000);
    save();
  }
  // ważny klucz (odnawia go dzień przed końcem, a na żądanie – od razu)
  function tuyaToken(force) {
    var t = tuya();
    if (!t || !t.token) return Promise.reject(new Error('Połącz konto Tuya w ustawieniach (Smart Home).'));
    if (!force && t.exp - now() > 86400) return Promise.resolve(t.token);
    return getJson(TUYA + 'access.do?grant_type=refresh_token&refresh_token=' + encodeURIComponent(t.refresh || ''), { timeout: 15 })
      .then(function (a) {
        if (!a || !a.access_token) throw new Error(a && a.errorMsg || 'refresh');
        tuyaSaveTokens(a);
        return t.token;
      }, function (e) { throw e; })
      ['catch'](function () {
        if (t.exp > now() + 60 && !force) return t.token;  // stary klucz jeszcze ważny
        t.token = ''; save();
        throw new Error('Logowanie do Tuya wygasło – połącz konto ponownie w ustawieniach.');
      });
  }
  function tuyaDiscover() {
    return tuyaToken(false).then(function (token) {
      return tuyaSkill('Discovery', 'discovery', { accessToken: token });
    }).then(function (d) {
      var code = d && d.header && d.header.code;
      if (code && code !== 'SUCCESS') throw new Error(tuyaMsg(code + ' ' + (d.header.msg || '')));
      var list = (d && d.payload && d.payload.devices) || [], scenes = [];
      list.forEach(function (x) {
        if (x && x.dev_type === 'scene' && x.id) scenes.push({ id: s(x.id, 64), name: cleanNote(x.name, 40) || 'Scena' });
      });
      scenes.sort(function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; });
      var t = tuya();
      t.scenes = scenes; t.at = now();
      bump();
      return [200, tuyaState()];
    });
  }
  function tuyaRun(id, retried) {
    return tuyaToken(false).then(function (token) {
      return tuyaSkill('turnOnOff', 'control', { accessToken: token, devId: id, value: '1' });
    }).then(function (d) {
      var code = d && d.header && d.header.code;
      if (code === 'SUCCESS') return [200, { ok: true }];
      if (!retried && /token/i.test(String(code))) return tuyaToken(true).then(function () { return tuyaRun(id, true); });
      return [502, { error: 'tuya', message: tuyaMsg((code || '') + ' ' + ((d && d.header && d.header.msg) || '')) }];
    })['catch'](function (e) { return [502, { error: 'tuya', message: (e && e.message) || 'Tuya nie odpowiada.' }]; });
  }
  function apiTuya(method, p, body) {
    if (method === 'GET') return [200, tuyaState()];
    if (p === '/api/tuya/login') {
      var user = s(body.email, 100), pass = String(body.password || '').slice(0, 100);
      var biz = body.biz === 'tuya' ? 'tuya' : 'smart_life';
      if (!user || !pass) return [400, { message: 'Podaj e-mail i hasło z aplikacji.' }];
      return get(TUYA + 'auth.do', { method: 'POST', timeout: 15, headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form({ userName: user, password: pass, countryCode: s(body.country, 4) || '1', bizType: biz, from: 'tuya' }) })
        .then(function (r) {
          var a = {};
          try { a = JSON.parse(r.text); } catch (e) {}
          if (!a.access_token) return [400, { message: tuyaMsg(a.errorMsg || ('HTTP ' + r.status)) }];
          var old = tuya() || {};
          db().tuya = { user: user, biz: biz, token: '', refresh: '', exp: 0, scenes: old.user === user ? old.scenes || [] : [],
            picked: old.user === user ? old.picked || [] : [], at: 0 };
          tuyaSaveTokens(a);
          return tuyaDiscover()['catch'](function (e) { return [200, Object.assign(tuyaState(), { message: e.message })]; });
        }, function () { return [502, { message: 'Brak połączenia z Tuya.' }]; });
    }
    if (p === '/api/tuya/scenes') return tuyaDiscover()['catch'](function (e) { return [400, { message: e.message }]; });
    if (p === '/api/tuya/pick') {
      var t = tuya();
      if (!t) return [400, { message: 'Najpierw połącz konto Tuya.' }];
      var known = {};
      (t.scenes || []).forEach(function (sc) { known[sc.id] = 1; });
      t.picked = (Array.isArray(body.ids) ? body.ids : []).map(String).filter(function (id, i, a) { return known[id] && a.indexOf(id) === i; }).slice(0, 30);
      bump();
      return [200, tuyaState()];
    }
    if (p === '/api/tuya/run') return tuyaRun(s(body.id, 64));
    if (p === '/api/tuya/logout') { var keep = tuya() || {}; db().tuya = { user: keep.user || '', biz: keep.biz || 'smart_life', token: '' }; bump(); return [200, tuyaState()]; }
    return [404, { message: 'Nieznane polecenie Tuya.' }];
  }

  // ───────────────────────── Smart Life / Tuya – nowy sposób (kod użytkownika + QR) ─────────────────────────
  // Ten sam mechanizm co strona kalendarza (biblioteka tuya-device-sharing-sdk, czyli integracja Home Assistant),
  // przepisany na JS: telefon sam rozmawia z chmurą Tuya, klucze zostają w telefonie. Zapytania są szyfrowane
  // (AES-GCM) i podpisywane (HMAC-SHA256) jak w customerapi.py. API dla stron jak na serwerze: /api/tuya/status,
  // qr, poll, devices, choose, toggle/<id>, timer/<id>, scene, unlink. Bez linków dla gości (potrzebują serwera).

  var TY_CLIENT = 'HA_3y9q4ak7g4ephrvke', TY_SCHEMA = 'haauthorize', TY_LOGIN = 'https://apigw.iotbing.com';
  var TY_SWITCH = ['switch_1', 'switch', 'switch_led', 'switch_on'];
  var TY_ID_RX = /^[A-Za-z0-9]{6,64}$/, TY_SCENE_RX = /^\d{1,20}:[A-Za-z0-9]{4,64}$/, TY_CODE_RX = /^[A-Za-z0-9]{4,32}$/;
  var TY_MAX_DEV = 24, TY_MAX_SC = 24, TY_MAX_SEP = 20, TY_NAME_MAX = 40, TY_SIZES = ['xs', 's', 'm', 'l'];
  var tyPending = null, tyCache = null, tyRefreshing = null;

  function ty() { return db().tuya2 || null; }

  // MD5 (WebCrypto go nie ma) – hex z tekstu UTF-8
  function md5hex(str) {
    var b = utf8(str), n = b.length, words = [], i;
    var len = ((n + 8) >> 6) + 1 << 4;
    for (i = 0; i < len; i++) words[i] = 0;
    for (i = 0; i < n; i++) words[i >> 2] |= b[i] << ((i % 4) * 8);
    words[n >> 2] |= 0x80 << ((n % 4) * 8);
    words[len - 2] = n * 8;
    var K = [], S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    for (i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
    var a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
    for (var off = 0; off < len; off += 16) {
      var A = a0, B = b0, C = c0, D = d0;
      for (i = 0; i < 64; i++) {
        var F, g, r = i >> 4;
        if (r === 0) { F = (B & C) | (~B & D); g = i; }
        else if (r === 1) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (r === 2) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        var tmp = D; D = C; C = B;
        var x = (A + F + K[i] + words[off + g]) | 0, sft = S[r * 4 + (i % 4)];
        B = (B + ((x << sft) | (x >>> (32 - sft)))) | 0;
        A = tmp;
      }
      a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
    }
    var out = '';
    [a0, b0, c0, d0].forEach(function (w) { for (var j = 0; j < 4; j++) out += ('0' + ((w >>> (j * 8)) & 255).toString(16)).slice(-2); });
    return out;
  }
  function utf8(s0) { return Array.prototype.slice.call(new TextEncoder().encode(s0)); }
  function hex(buf) { var a = new Uint8Array(buf), o = ''; for (var i = 0; i < a.length; i++) o += ('0' + a[i].toString(16)).slice(-2); return o; }
  function b64(bytes) { var s1 = ''; for (var i = 0; i < bytes.length; i++) s1 += String.fromCharCode(bytes[i]); return btoa(s1); }
  function unb64(str) { var s1 = atob(str), a = new Uint8Array(s1.length); for (var i = 0; i < s1.length; i++) a[i] = s1.charCodeAt(i); return a; }
  function hmacHex(key, msg) {
    var subtle = window.crypto.subtle;
    return subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
      .then(function (k) { return subtle.sign('HMAC', k, new TextEncoder().encode(msg)); }).then(hex);
  }
  function aesKey(secret) {
    return window.crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }
  function tyNonce() {
    var abc = 'ABCDEFGHJKMNPQRSTWXYZabcdefhijkmnprstwxyz2345678', r = new Uint8Array(12), o = '';
    window.crypto.getRandomValues(r);
    for (var i = 0; i < 12; i++) o += abc.charAt(r[i] % abc.length);
    return o;
  }
  function tyEncrypt(text, secret) {  // base64(nonce) + base64(szyfr+tag) – jak _aes_gcm_encrypt
    var nonce = new TextEncoder().encode(tyNonce());
    return aesKey(secret).then(function (k) {
      return window.crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, k, new TextEncoder().encode(text));
    }).then(function (ct) { return b64(nonce) + b64(new Uint8Array(ct)); });
  }
  function tyDecrypt(data, secret) {
    var raw = unb64(data);
    return aesKey(secret).then(function (k) {
      return window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12) }, k, raw.subarray(12));
    }).then(function (pt) { return new TextDecoder().decode(pt); });
  }
  function uuid4() {
    if (window.crypto.randomUUID) return window.crypto.randomUUID();
    var r = new Uint8Array(16); window.crypto.getRandomValues(r);
    r[6] = (r[6] & 15) | 64; r[8] = (r[8] & 63) | 128;
    var h = hex(r);
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  // jedno zapytanie do chmury Tuya (bez odświeżania klucza) – CustomerApi.__request
  function tyRaw(method, path, params, body) {
    var T = ty(), tok = T.token || {}, rid = uuid4(), hashKey = md5hex(rid + (tok.refresh_token || ''));
    var secret, q = '', b = '';
    return hmacHex(rid, hashKey).then(function (h) {
      secret = h.slice(0, 16);
      return params && Object.keys(params).length ? tyEncrypt(JSON.stringify(params), secret) : '';
    }).then(function (qe) {
      q = qe;
      return body && Object.keys(body).length ? tyEncrypt(JSON.stringify(body), secret) : '';
    }).then(function (be) {
      b = be;
      var headers = { 'X-appKey': TY_CLIENT, 'X-requestId': rid, 'X-sid': '', 'X-time': String(Date.now()) };
      if (tok.access_token) headers['X-token'] = tok.access_token;
      var signStr = ['X-appKey', 'X-requestId', 'X-sid', 'X-time', 'X-token'].filter(function (k) { return headers[k]; })
        .map(function (k) { return k + '=' + headers[k]; }).join('||') + q + b;
      return hmacHex(hashKey, signStr).then(function (sign) {
        headers['X-sign'] = sign;
        var opts = { method: method, timeout: 15, headers: headers };
        if (b) { opts.body = JSON.stringify({ encdata: b }); headers['Content-Type'] = 'application/json'; }
        return get(T.endpoint + path + (q ? '?encdata=' + encodeURIComponent(q) : ''), opts);
      });
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      var ret = JSON.parse(r.text);
      if (!ret.success) { var e = new Error('Tuya: ' + (ret.msg || ret.code || 'błąd')); e.code = ret.code; throw e; }
      if (!ret.result) return ret;
      return tyDecrypt(ret.result, secret).then(function (txt) {
        try { ret.result = JSON.parse(txt); } catch (e2) { ret.result = txt; }
        return ret;
      });
    });
  }
  // klucz odnawiany minutę przed końcem (refresh_access_token_if_need); błąd odnawiania nie przerywa zapytania
  function tyRefresh() {
    var T = ty(), tok = T.token || {};
    if ((tok.t || 0) + (tok.expire_time || 0) * 1000 - 60000 > Date.now()) return Promise.resolve();
    if (tyRefreshing) return tyRefreshing;
    tyRefreshing = tyRaw('GET', '/v1.0/m/token/' + tok.refresh_token, null, null).then(function (ret) {
      var r = ret.result || {};
      if (r.accessToken) {
        T.token = { t: ret.t, expire_time: r.expireTime, uid: r.uid, access_token: r.accessToken, refresh_token: r.refreshToken };
        save();
      }
    })['catch'](function () {}).then(function () { tyRefreshing = null; });
    return tyRefreshing;
  }
  function tyApi(method, path, params, body) {
    return tyRefresh().then(function () { return tyRaw(method, path, params, body); });
  }

  function tySwitch(st) {
    for (var i = 0; i < TY_SWITCH.length; i++) if (typeof st[TY_SWITCH[i]] === 'boolean') return TY_SWITCH[i];
    return null;
  }
  // skala mocy (cur_power) z opisu urządzenia – pobierana raz na urządzenie i zapamiętana
  function tyScale(id) {
    var T = ty();
    T.scale = T.scale || {};
    if (T.scale[id] !== undefined) return Promise.resolve(T.scale[id]);
    return tyApi('GET', '/v1.1/m/life/' + id + '/specifications', null, null).then(function (ret) {
      var sc = 0;
      ((ret.result || {}).status || []).forEach(function (x) {
        if (x && x.code === 'cur_power') { try { sc = toInt(JSON.parse(x.values).scale, 0) || 0; } catch (e) { sc = 0; } }
      });
      T.scale[id] = Math.max(0, Math.min(sc, 3)); save();
      return T.scale[id];
    }, function () { return 0; });
  }
  // urządzenia [{id, name, online, code, on, timer, left, power}] i sceny [{id, name}] – jak tuya_fetch (pamięć 20 s)
  function tyFetch(fresh) {
    if (tyCache && !fresh && Date.now() - tyCache.at < 20000) return Promise.resolve(tyCache.data);
    var devs = [], scenes = [];
    return tyApi('GET', '/v1.0/m/life/users/homes', null, null).then(function (ret) {
      var homes = (ret.result || []).map(function (h) { return String(h.ownerId); });
      return Promise.all(homes.map(function (hid) {
        var pd = tyApi('GET', '/v1.0/m/life/ha/home/devices', { homeId: hid }, null).then(function (r) {
          return Promise.all((r.result || []).map(function (d) {
            var st = {};
            (d.status || []).forEach(function (x) { if (x && x.code !== undefined) st[x.code] = x.value; });
            var code = tySwitch(st), tcode = code && code.indexOf('switch') === 0 ? 'countdown' + code.slice(6) : null;
            if (!tcode || typeof st[tcode] !== 'number') tcode = null;
            var dev = { id: String(d.id), name: cleanNote(d.name || d.id, 60), online: !!d.online, code: code,
              on: code ? st[code] : null, timer: tcode, left: tcode ? toInt(st[tcode], 0) : 0, power: null };
            devs.push(dev);
            if (typeof st.cur_power !== 'number') return null;
            return tyScale(dev.id).then(function (sc) { dev.power = Math.round(st.cur_power / Math.pow(10, sc) * 10) / 10; });
          }));
        });
        var ps = tyApi('GET', '/v1.0/m/scene/ha/home/scenes', { homeId: hid }, null).then(function (r) {
          (r.result || []).forEach(function (sc) {
            if (!sc || sc.enabled === false) return;
            var sid = hid + ':' + (sc.scene_id || sc.sceneId || sc.id || '');
            if (TY_SCENE_RX.test(sid)) scenes.push({ id: sid, name: cleanNote(sc.name || 'Scena', 60) });
          });
        }, function () {});
        return Promise.all([pd, ps]);
      }));
    }).then(function () {
      function byName(a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0; }
      devs.sort(byName); scenes.sort(byName);
      tyCache = { at: Date.now(), data: { devices: devs, scenes: scenes } };
      return tyCache.data;
    });
  }
  function tyLayout(T) {  // jak tuya_layout na serwerze
    var chosen = T.devices || [], sc = T.scenes || [], out = [], seen = {}, seps = 0;
    (T.layout || []).forEach(function (item) {
      var i = item.indexOf(':'), kind = i < 0 ? item : item.slice(0, i), val = i < 0 ? '' : item.slice(i + 1);
      if (kind === '-' && seps < TY_MAX_SEP) { out.push('-:' + val.replace(/^\s+|\s+$/g, '').slice(0, 40)); seps++; }
      else if ((kind === 's' && sc.indexOf(val) >= 0) || (kind === 'd' && chosen.indexOf(val) >= 0) || (item === 'x:timer' && chosen.length)) {
        if (!seen[item]) { out.push(item); seen[item] = 1; }
      }
    });
    sc.forEach(function (id) { if (!seen['s:' + id]) out.push('s:' + id); });
    chosen.forEach(function (id) { if (!seen['d:' + id]) out.push('d:' + id); });
    if (chosen.length && !seen['x:timer']) out.push('x:timer');
    return out;
  }
  function tyNames(T) {  // własne nazwy scen i urządzeń: {"s:<id>"|"d:<id>": nazwa} – jak tuya_names na serwerze
    var raw = T.names, out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (k) { if (typeof raw[k] === 'string' && raw[k]) out[k] = raw[k]; });
    return out;
  }
  function tyRenamed(items, names, kind) {  // kopie z własną nazwą (pamięć podręczna bez zmian)
    return items.map(function (x) {
      var n = names[kind + ':' + x.id];
      if (!n) return x;
      var c = {}; Object.keys(x).forEach(function (k) { c[k] = x[k]; }); c.name = n; return c;
    });
  }
  function tySize(T) { return TY_SIZES.indexOf(T.size) >= 0 ? T.size : 'm'; }
  function tyCount() { var T = ty(); return T ? (T.devices || []).length + (T.scenes || []).length : 0; }
  function tyFail(e, text) {
    return [502, { error: 'fetch', message: text || 'Smart Life nie odpowiada. Jeśli to się powtarza – połącz konto ponownie.',
      detail: (e && e.message) || '' }];
  }
  function tyQrSvg(text) {
    return new Promise(function (resolve) {
      function go() { window.QRCodeLib.toString(text, { type: 'svg', margin: 2, errorCorrectionLevel: 'Q' }).then(resolve, function () { resolve(''); }); }
      if (window.QRCodeLib) { go(); return; }
      var sc = document.createElement('script');
      sc.src = 'qrcode.js'; sc.onload = go; sc.onerror = function () { resolve(''); };
      document.head.appendChild(sc);
    });
  }
  function tyCommand(id, cmds) {
    return tyApi('POST', '/v1.1/m/thing/' + id + '/commands', null, { commands: cmds });
  }
  function uniq(list) { return list.filter(function (x, i) { return list.indexOf(x) === i; }); }

  function apiTuya2(method, p, body, q0) {
    var T = ty(), m;
    if (p === '/api/tuya/status') {
      return [200, { enabled: true, linked: !!T, name: (T && T.name) || '', chosen: T ? T.devices || [] : [],
        chosen_scenes: T ? T.scenes || [] : [] }];
    }
    if (p === '/api/tuya/qr') {
      var code = s(body.user_code, 40);
      if (!TY_CODE_RX.test(code)) return [400, { error: 'code', message: 'To nie wygląda na kod użytkownika ze Smart Life.' }];
      return getJson(TY_LOGIN + '/v1.0/m/life/home-assistant/qrcode/tokens?clientid=' + TY_CLIENT + '&usercode=' +
        encodeURIComponent(code) + '&schema=' + TY_SCHEMA, { method: 'POST', timeout: 15 }).then(function (res) {
        if (!res.success) return [400, { error: 'code', message: 'Tuya nie przyjęła kodu: ' + s(res.msg, 120) }];
        var qr = res.result.qrcode;
        tyPending = { qr: qr, code: code, exp: Date.now() + 600000 };
        return tyQrSvg('tuyaSmart--qrLogin?token=' + qr).then(function (svg) { return [200, { ok: true, svg: svg }]; });
      }, function () { return [502, { error: 'fetch', message: 'Tuya nie odpowiada – sprawdź internet i spróbuj za chwilę.' }]; });
    }
    if (p === '/api/tuya/poll') {
      if (!tyPending || tyPending.exp < Date.now()) return [400, { error: 'expired', message: 'Kod QR wygasł – wygeneruj nowy.' }];
      var pend = tyPending;
      return getJson(TY_LOGIN + '/v1.0/m/life/home-assistant/qrcode/tokens/' + encodeURIComponent(pend.qr) + '?clientid=' +
        TY_CLIENT + '&usercode=' + encodeURIComponent(pend.code), { timeout: 15 }).then(function (res) {
        if (!res.success) return [200, { ok: false, waiting: true }];
        var r = res.result || {}, old = ty() || {};
        db().tuya2 = { user_code: pend.code, terminal_id: r.terminal_id, endpoint: r.endpoint, name: s(r.username, 80),
          token: { t: res.t, uid: r.uid, expire_time: r.expire_time, access_token: r.access_token, refresh_token: r.refresh_token },
          devices: old.devices || [], scenes: old.scenes || [], layout: old.layout || [], scale: old.scale || {},
          names: old.names || {}, size: old.size || 'm' };
        tyPending = null; tyCache = null;
        bump();
        return [200, { ok: true }];
      }, function () { return [200, { ok: false, waiting: true }]; });
    }
    if (p === '/api/tuya/unlink') {
      if (T) {
        tyCache = null;
        var tok = T.token || {};
        return tyApi('POST', '/v1.0/m/token/terminal/expire', null, { accessToken: tok.access_token, terminalId: T.terminal_id })
          ['catch'](function () {}).then(function () { delete db().tuya2; bump(); return [200, { ok: true }]; });
      }
      return [200, { ok: true }];
    }
    if (/^\/api\/tuya\/guests/.test(p)) return [404, { error: 'apk', message: 'Linki dla gości działają tylko na stronie kalendarz.d4g.pl.' }];
    if (!T) return p === '/api/tuya/devices' ? [200, { linked: false, devices: [] }] : [404, { error: 'not linked' }];

    if (p === '/api/tuya/devices') {
      return tyFetch(q0.fresh === '1').then(function (res) {
        var devs = res.devices, scenes = res.scenes, chosen = T.devices || [], chSc = T.scenes || [];
        if (q0.kiosk === '1') {
          var byId = {}, scId = {};
          devs.forEach(function (d) { byId[d.id] = d; });
          scenes.forEach(function (x) { scId[x.id] = x; });
          devs = chosen.filter(function (i) { return byId[i]; }).map(function (i) { return byId[i]; });
          scenes = chSc.filter(function (i) { return scId[i]; }).map(function (i) { return scId[i]; });
          var nm = tyNames(T);
          devs = tyRenamed(devs, nm, 'd'); scenes = tyRenamed(scenes, nm, 's');
        }
        return [200, { linked: true, devices: devs, chosen: chosen, scenes: scenes, chosen_scenes: chSc, layout: tyLayout(T),
          size: tySize(T), names: tyNames(T) }];
      }, function (e) { return tyFail(e); });
    }
    if (p === '/api/tuya/choose') {
      if (Array.isArray(body.devices)) T.devices = uniq(body.devices.filter(function (i) { return typeof i === 'string' && TY_ID_RX.test(i); })).slice(0, TY_MAX_DEV);
      if (Array.isArray(body.scenes)) T.scenes = uniq(body.scenes.filter(function (i) { return typeof i === 'string' && TY_SCENE_RX.test(i); })).slice(0, TY_MAX_SC);
      if (Array.isArray(body.layout)) T.layout = body.layout.slice(0, TY_MAX_DEV + TY_MAX_SC + TY_MAX_SEP)
        .filter(function (i) { return typeof i === 'string'; }).map(function (i) { return i.slice(0, 60); });
      if (body.names && typeof body.names === 'object' && !Array.isArray(body.names)) {  // zmiana części nazw; pusta = nazwa ze Smart Life
        var names = tyNames(T);
        Object.keys(body.names).slice(0, TY_MAX_DEV + TY_MAX_SC).forEach(function (k) {
          var kind = k.slice(0, 2), id = k.slice(2);
          if (!((kind === 's:' && TY_SCENE_RX.test(id)) || (kind === 'd:' && TY_ID_RX.test(id)))) return;
          var v = s(body.names[k], TY_NAME_MAX * 2).split(/\s+/).join(' ').slice(0, TY_NAME_MAX);
          if (v && (names[k] || Object.keys(names).length < 200)) names[k] = v;
          else if (!v) delete names[k];
        });
        T.names = names;
      }
      if (TY_SIZES.indexOf(body.size) >= 0) T.size = body.size;
      bump();
      return [200, { ok: true, chosen: T.devices || [], chosen_scenes: T.scenes || [], layout: tyLayout(T),
        size: tySize(T), names: tyNames(T) }];
    }
    function oneDevice(id, need) {
      if ((T.devices || []).indexOf(id) < 0) return Promise.resolve([404, { error: 'not found' }]);
      return tyFetch(true).then(function (res) {
        var dev = res.devices.filter(function (d) { return d.id === id; })[0];
        if (!dev || !dev[need]) return [400, { error: 'device', message: need === 'timer' ? 'To urządzenie nie ma licznika czasu.' : 'Tego urządzenia nie da się przełączyć.' }];
        if (!dev.online) return [502, { error: 'offline', message: 'Urządzenie jest offline.' }];
        return dev;
      });
    }
    if ((m = /^\/api\/tuya\/toggle\/([A-Za-z0-9]{6,64})$/.exec(p))) {
      return oneDevice(m[1], 'code').then(function (dev) {
        if (Array.isArray(dev)) return dev;
        var nw = !dev.on;
        return tyCommand(dev.id, [{ code: dev.code, value: nw }]).then(function () { tyCache = null; return [200, { ok: true, on: nw }]; });
      })['catch'](function (e) { return tyFail(e, 'Smart Life nie odpowiada.'); });
    }
    if ((m = /^\/api\/tuya\/timer\/([A-Za-z0-9]{6,64})$/.exec(p))) {
      var minutes = parseInt(body.minutes, 10);
      if (isNaN(minutes) || minutes < 0 || minutes > 1440) return [400, { error: 'data', message: 'Czas od 1 minuty do 24 godzin.' }];
      return oneDevice(m[1], 'timer').then(function (dev) {
        if (Array.isArray(dev)) return dev;
        var cmds = [{ code: dev.timer, value: minutes * 60 }];
        if (minutes && !dev.on) cmds.unshift({ code: dev.code, value: true });
        return tyCommand(dev.id, cmds).then(function () {
          tyCache = null;
          return [200, { ok: true, on: minutes ? true : dev.on, left: minutes * 60 }];
        });
      })['catch'](function (e) { return tyFail(e, 'Smart Life nie odpowiada.'); });
    }
    if (p === '/api/tuya/scene') {
      var sid = s(body.id, 90);
      if ((T.scenes || []).indexOf(sid) < 0) return [404, { error: 'not found' }];
      var parts = sid.split(':');
      return tyApi('POST', '/v1.0/m/scene/ha/trigger', null, { homeId: parts[0], sceneId: parts[1] })
        .then(function () { tyCache = null; return [200, { ok: true }]; }, function (e) { return tyFail(e, 'Smart Life nie odpowiada.'); });
    }
    return [404, { error: 'not found' }];
  }

  // ───────────────────────── router ─────────────────────────

  function query(path) {
    var out = {}, q = path.split('?')[1] || '';
    q.split('&').forEach(function (p) { if (!p) return; var kv = p.split('='); out[decodeURIComponent(kv[0])] = decodeURIComponent((kv[1] || '').replace(/\+/g, ' ')); });
    return out;
  }

  function route(method, path, body) {
    var p = path.split('?')[0], q = query(path), m;
    body = body || {};
    if (p.indexOf('/api/frame') === 0 && window.KalFrameApi) return KalFrameApi(method, p, body);  // ramka.js
    // Tuya: stary sposób (e-mail i hasło, apk/tuya.js) i nowy (kod użytkownika + QR, ustawienia-tuya.js ze strony)
    if (/^\/api\/tuya(\/(login|scenes|pick|run|logout))?$/.test(p)) return apiTuya(method, p, body);
    if (p.indexOf('/api/tuya/') === 0) return apiTuya2(method, p, body, q);
    if (method === 'GET') {
      if (p === '/api/data') return [200, userData(false)];
      if (p === '/api/me') return [200, me()];
      if (p === '/api/notifications') return apiNotifications();
      if (p === '/api/notifications/history') return apiHistory();
      if (p === '/api/weather') return apiWeather();
      if (p === '/api/geocode') return apiGeocode(q.q);
      if (p === '/api/events') return apiEvents();
      if (p === '/api/warnings') return apiWarnings();
      if (p === '/api/notes') {
        var nl = db().notes.slice().sort(function (a, b) { return cmp(a.date, b.date) || a.id - b.id; });
        return [200, { items: nl.map(function (n) { return { id: n.id, date: n.date, title: n.title }; }) }];
      }
      if (p === '/api/memos') return [200, { items: db().memos.map(memoOut) }];
      if (p === '/api/radio/search') return apiRadioSearch(q.q, q.country);
      if (p === '/api/radio/popular') return [200, { items: RADIO_POPULAR.map(function (r) { return { name: r[0], url: r[1], direct: true, popular: true }; }) }];
    } else {
      if (p === '/api/settings') return saveSettings(body);
      if (p === '/api/apps') {
        db().apps = cleanApps(body, userApps()); EVENTS_CACHE = null; bump();
        return [200, { ok: true, apps: db().apps }];
      }
      if (p === '/api/apps/alarms') {
        if (!(Array.isArray(body.alarms))) return [400, { error: 'value' }];
        db().apps = cleanApps({ alarms: body.alarms }, userApps()); bump();
        return [200, { ok: true, alarms: db().apps.alarms }];
      }
      if (p === '/api/garbage/import') return garbageImport(body);
      if (p === '/api/garbage/clear') { var u = db(); u.garbage = []; u.garbage_source = ''; u.garbage_updated = 0; bump(); return [200, { ok: true }]; }
      if (p === '/api/garbage/hidden' || p === '/api/notifications/hidden') {
        if (!(Array.isArray(body.hidden))) return [400, { error: 'value' }];
        var n = p.indexOf('garbage') >= 0 ? 60 : 100, seen = {}, list = [];
        body.hidden.forEach(function (x) { x = s(x, 1000).toLowerCase().slice(0, n); if (x && !seen[x]) { seen[x] = 1; list.push(x); } });
        list.sort();
        if (p.indexOf('garbage') >= 0) db().garbage_hidden = list.slice(0, 50); else db().notif_hidden = list.slice(0, 100);
        bump();
        return [200, { ok: true, hidden: list }];
      }
      if (p === '/api/notifications/history/clear') { db().notif_history = []; save(); return [200, { ok: true }]; }
      if (p === '/api/notifications/test') {
        return fetchNotifications(s(body.url, 500)).then(function (items) {
          return [200, { ok: true, count: items.length, items: items.slice(0, 3) }];
        }, function (e) {
          return [400, { error: 'fetch', message: e && e.message === 'auth' ? 'Brak dostępu – sprawdź token w linku.' :
            e && /^Link/.test(e.message) ? e.message : 'Nie udało się pobrać danych z linku.' }];
        });
      }
      if (p === '/api/radio/play') return apiRadioPlay(body);
      if (p === '/api/notes') {
        var nd = noteDate(body.date), nt = cleanNote(body.title, NOTE_LEN);
        if (!nd || !nt) return [400, { error: 'bad', message: 'Wpisz treść i wybierz dzień.' }];
        if (db().notes.length >= NOTES_MAX) return [400, { error: 'full', message: 'Za dużo wpisów – usuń stare.' }];
        var note = { id: newId(), date: nd, title: nt, created: now() };
        db().notes.push(note); bump();
        return [200, { ok: true, item: { id: note.id, date: nd, title: nt } }];
      }
      if ((m = /^\/api\/notes\/(\d+)$/.exec(p))) {  // zmiana treści lub dnia własnego wpisu (✏️ w kafelku „Kalendarz”)
        var ed = noteDate(body.date), et2 = cleanNote(body.title, NOTE_LEN), en = null, eid = +m[1];
        if (!ed || !et2) return [400, { error: 'bad', message: 'Wpisz treść i wybierz dzień.' }];
        db().notes.forEach(function (n) { if (n.id === eid) en = n; });
        if (!en) return [404, { error: 'not found' }];
        en.date = ed; en.title = et2; bump();
        return [200, { ok: true, item: { id: eid, date: ed, title: et2 } }];
      }
      if (p === '/api/shift/day') {  // zmiana jednego dnia grafiku; pusty label = dzień wraca do cyklu
        var sdate = s(body.date, 10), slab = cleanNote(body.label, 30), sp = parseInt(body.person || 0, 10);
        if (!DATE_RX.test(sdate)) return [400, { error: 'bad', message: 'Zły dzień.' }];
        var sa = JSON.parse(JSON.stringify(userApps())), ssh = sa.shift || {}, smore = ssh.more || [];
        var tg = sp === 0 ? ssh : (sp >= 1 && sp <= smore.length ? smore[sp - 1] : null);
        if (!tg) return [400, { error: 'bad', message: 'Nie ma takiej osoby w grafiku.' }];
        var man = {}, mk;
        for (mk in (tg.manual || {})) if (tg.manual.hasOwnProperty(mk)) man[mk] = tg.manual[mk];
        if (slab) man[sdate] = slab; else delete man[sdate];
        tg.manual = man; sa.shift = ssh;
        db().apps = cleanApps(sa, userApps()); bump();
        return [200, { ok: true, shift: db().apps.shift }];
      }
      if ((m = /^\/api\/notes\/(\d+)\/delete$/.exec(p))) {
        var before = db().notes.length, nid = +m[1];
        db().notes = db().notes.filter(function (n) { return n.id !== nid; });
        if (db().notes.length === before) return [404, { error: 'not found' }];
        bump(); return [200, { ok: true }];
      }
      if (p === '/api/memos') {
        var mt = cleanNote(body.text, MEMO_LEN);
        if (!mt) return [400, { error: 'bad', message: 'Wpisz treść notatki.' }];
        if (db().memos.length >= MEMOS_MAX) return [400, { error: 'full', message: 'Za dużo notatek – usuń stare.' }];
        var memo = { id: newId(), text: mt, tag: memoTag(body.tag), done: false, created: now(), updated: now() };
        db().memos.push(memo); bump();
        return [200, { ok: true, item: memoOut(memo) }];
      }
      if ((m = /^\/api\/memos\/(\d+)\/delete$/.exec(p))) {
        var di = findMemo(+m[1]);
        if (di < 0) return [404, { error: 'not found' }];
        db().memos.splice(di, 1); bump();
        return [200, { ok: true }];
      }
      if ((m = /^\/api\/memos\/(\d+)$/.exec(p))) {
        var ei = findMemo(+m[1]);
        if (ei < 0) return [404, { error: 'not found' }];
        var mm = db().memos[ei];
        if (body.text !== undefined) {
          var et = cleanNote(body.text, MEMO_LEN);
          if (!et) return [400, { error: 'bad', message: 'Wpisz treść notatki.' }];
          mm.text = et;
        }
        if (body.tag !== undefined) mm.tag = memoTag(body.tag);
        if (body.done !== undefined) mm.done = !!body.done;
        mm.updated = now(); bump();
        return [200, { ok: true, item: memoOut(mm) }];
      }
      if ((m = /^\/api\/home\/(\d+)$/.exec(p))) return apiHome(+m[1]);
      // logowanie / urządzenia – w aplikacji nie ma kont
      if (/^\/api\/(auth|logout|devices)/.test(p)) return [200, { ok: true, token: 'local', email: '' }];
    }
    return [404, { error: 'not found', message: 'Ta funkcja nie jest dostępna w aplikacji.' }];
  }

  function api(method, path, body, cb) {
    var res;
    try { res = route(method, path, body); } catch (e) { res = [500, { message: 'Błąd: ' + (e && e.message) }]; }
    Promise.resolve(res).then(function (r) {
      setTimeout(function () { cb(r[0], r[1] || {}); }, 0);
    }, function (e) {
      setTimeout(function () { cb(500, { message: 'Błąd: ' + (e && e.message) }); }, 0);
    });
  }

  // ───────────────────────── podpięcie pod KalAuth ─────────────────────────

  try {
    localStorage.setItem('kal_token', 'local');
    // kiosk startuje od razu „zalogowany” (bez mignięcia ekranu logowania)
    localStorage.setItem('kal_data', JSON.stringify(userData(false)));
  } catch (e) {}
  if (window.KalAuth) {
    KalAuth.api = api;
    KalAuth.token = function () { return 'local'; };
    KalAuth.open = function (onDone) { if (onDone) setTimeout(onDone, 0); };
  }
  window.KalLocal = { api: api, db: db, parseEvents: parseEvents, parseIcs: parseIcs, parseGarbageList: parseGarbageList };

  // W aplikacji nie ma kont: chowamy logowanie, urządzenia, admina i „radio przez serwer”.
  function hideAccountUi() {
    var ids = ['sendlink', 'devices', 'admin-box', 'ap-radio-proxy'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      while (el && el.tagName !== 'SECTION' && el.parentNode) el = el.parentNode;
      if (el && el.tagName === 'SECTION') el.style.display = 'none';
    }
    var lo = document.getElementById('logout');
    if (lo) lo.style.display = 'none';
    var acct = document.getElementById('acct');
    if (acct) acct.innerHTML = '⚙ Ustawienia';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hideAccountUi);
  else hideAccountUi();
})();
