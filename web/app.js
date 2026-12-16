/* Kalendarz-kiosk. Celowo ES5 (var, function, XHR) – ma działać na starych Androidach.
   Wszystko liczone lokalnie; z serwera pobierany jest tylko /api/data (rzadko). */
(function () {
  'use strict';

  var DAYS = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
  var MONTHS_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca',
    'sierpnia', 'września', 'października', 'listopada', 'grudnia'];

  var DEFAULT_DATA = { place: 'Warszawa', lat: 52.2297, lon: 21.0122, theme: 'dark',
    refresh_minutes: 60, garbage: [] };

  function $(id) { return document.getElementById(id); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hhmm(d) { return d ? pad(d.getHours()) + ':' + pad(d.getMinutes()) : '--:--'; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  // ---------------- token wyświetlacza ----------------
  var m = /[?&]t=([^&#]+)/.exec(location.search);
  if (m) {
    store('kal_token', decodeURIComponent(m[1]));
    // usuń token z paska adresu (zostaje w pamięci telefonu)
    if (history.replaceState) history.replaceState(null, '', location.pathname);
  }
  var data = DEFAULT_DATA;
  try { var saved = JSON.parse(load('kal_data')); if (saved) data = saved; } catch (e) {}

  // ---------------- święta ----------------
  function easter(y) { // algorytm Meeusa/Jonesa/Butchera
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4,
      f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
      h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
      l = (32 + 2 * e + 2 * i - h - k) % 7, mm = Math.floor((a + 11 * h + 22 * l) / 451),
      month = Math.floor((h + l - 7 * mm + 114) / 31), day = ((h + l - 7 * mm + 114) % 31) + 1;
    return new Date(y, month - 1, day);
  }

  var holidayCache = {};
  function holidays(y) {
    if (holidayCache[y]) return holidayCache[y];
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
    holidayCache[y] = h;
    return h;
  }
  function holidayOf(d) { return holidays(d.getFullYear())[ymd(d)] || null; }

  // ---------------- słońce (uproszczony SunCalc, dokładność ~1 min) ----------------
  var RAD = Math.PI / 180, DAYMS = 864e5, J1970 = 2440588, J2000 = 2451545, E = RAD * 23.4397, J0 = 0.0009;
  function toDays(date) { return date.valueOf() / DAYMS - 0.5 + J1970 - J2000; }
  function fromJulian(j) { return new Date((j + 0.5 - J1970) * DAYMS); }
  function sunTimes(date, lat, lon) {
    var lw = RAD * -lon, phi = RAD * lat, d = toDays(date),
      n = Math.round(d - J0 - lw / (2 * Math.PI)),
      ds = J0 + lw / (2 * Math.PI) + n,
      M = RAD * (357.5291 + 0.98560028 * ds),
      C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)),
      L = M + C + RAD * 102.9372 + Math.PI,
      dec = Math.asin(Math.sin(E) * Math.sin(L)),
      Jnoon = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L),
      cosW = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
    if (cosW > 1 || cosW < -1) return { rise: null, set: null, len: cosW > 1 ? 0 : 1440 };
    var w = Math.acos(cosW),
      a = J0 + (w + lw) / (2 * Math.PI) + n,
      Jset = J2000 + a + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L),
      Jrise = Jnoon - (Jset - Jnoon);
    return { rise: fromJulian(Jrise), set: fromJulian(Jset), len: Math.round((Jset - Jrise) * 1440) };
  }

  function weekNumber(d) { // ISO 8601
    var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    var day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    var y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t - y0) / DAYMS + 1) / 7);
  }
  function dayOfYear(d) {
    return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(d.getFullYear(), 0, 0)) / DAYMS);
  }
  function names(d) { var x = IMIENINY[d.getMonth()]; return (x && x[d.getDate()]) || ''; }

  // ---------------- śmieci ----------------
  // klucze typów nadaje serwer przy imporcie ICS
  var GARBAGE_COLORS = { zmieszane: '#6b6b6b', plastik: '#f2c200', papier: '#2f6fd6', szklo: '#2e9e4f',
    bio: '#8b5a2b', gabaryty: '#a050c0', popiol: '#9a9a9a', elektro: '#e05a2b', platnosc: '#e8e8e8', inne: '#777' };
  function garbageColor(type) { return GARBAGE_COLORS[type] || GARBAGE_COLORS.inne; }

  function renderGarbageAlert(now) {
    var list = data.garbage || [], el = $('garbage-alert');
    var afternoon = now.getHours() >= 14;
    var day = ymd(afternoon ? addDays(now, 1) : now), labels = [];
    for (var i = 0; i < list.length; i++) if (list[i].date === day) labels.push(list[i].label);
    if (!labels.length) { el.className = 'hidden'; return; }
    el.className = '';
    el.innerHTML = (afternoon ? 'Jutro: ' : 'Dziś: ') + escapeHtml(labels.join(', '));
  }

  function renderGarbage(today) {
    var list = data.garbage || [], todayStr = ymd(today), items = [];
    for (var i = 0; i < list.length; i++) if (list[i].date >= todayStr) items.push(list[i]);
    items.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    items = items.slice(0, 12);  // tyle, ile się zmieści (fitGarbage chowa dalsze)
    $('card-garbage').className = list.length ? 'card' : 'card hidden';
    var last = list.length ? list[list.length - 1].date : '';
    var ending = list.length && last < ymd(addDays(today, 7));
    $('garbage-end').className = ending ? 'small warn' : 'hidden';
    if (ending) {
      var lp = last.split('-');
      $('garbage-end').innerHTML = (items.length ? 'Harmonogram kończy się ' + (+lp[2]) + '.' + lp[1] : 'Harmonogram się skończył') +
        ' – wgraj nowy plik w ustawieniach.';
    }
    var html = '', tomorrowStr = ymd(addDays(today, 1));
    for (var j = 0; j < items.length; j++) {
      var it = items[j], p = it.date.split('-'), dd = new Date(+p[0], p[1] - 1, +p[2]);
      var when = it.date === todayStr ? 'dziś' : it.date === tomorrowStr ? 'jutro' :
        DAYS[dd.getDay()].slice(0, 3) + ' ' + dd.getDate() + '.' + pad(dd.getMonth() + 1);
      var soon = it.date === todayStr || it.date === tomorrowStr;
      html += '<li' + (soon ? ' class="soon"' : '') + '><span class="when">' + when +
        '</span><span class="dot" style="background:' + garbageColor(it.type) + '"></span>' +
        '<span class="gl">' + escapeHtml(it.label || it.type) + '</span></li>';
    }
    $('garbage').innerHTML = html;
    $('garbage').setAttribute('data-full', html);
    fitGarbage();
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Imiona pod „N. dzień roku” (ustawienie) – zawsze w jednej linii: czcionka zmniejszana do szerokości kolumny z datą
  function renderDayNames(today) {
    var box = $('dayinfo-names'), n = disp('names_under_date') ? names(today) : '';
    box.className = n ? '' : 'hidden';
    $('dayinfo-names-t').innerHTML = escapeHtml(n);
    fitDayNames();
  }
  function fitDayNames() {
    var box = $('dayinfo-names'), t = $('dayinfo-names-t');
    if (!box || box.className === 'hidden') return;
    var W = window.innerWidth, H = window.innerHeight;  // jak #dayinfo: vmin × wielkość daty, tylko trochę większe
    var fs = (H > W ? 5 : 4) * disp('date_size') / 100 * Math.min(W, H) / 100;
    box.style.fontSize = fs + 'px';
    var w = box.clientWidth, need = t.offsetWidth;
    if (!w || !need || need <= w) return;
    box.style.fontSize = Math.max(6, fs * (w - 1) / need) + 'px';
    for (var i = 0; i < 5 && t.offsetWidth > box.clientWidth && fs > 6; i++) {  // zaokrąglenia czcionki – dociśnij
      fs = parseFloat(box.style.fontSize) * 0.97; box.style.fontSize = fs + 'px';
    }
  }

  // ---------------- rysowanie dnia ----------------
  var lastDay = '';
  function renderDay(now) {
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var hol = holidayOf(today);
    var free = today.getDay() === 0 || (hol && hol.free);
    bodyBase = (data.theme === 'light' ? 'light ' : '') + (free ? 'free' : '');
    applyBody();

    $('weekday').innerHTML = DAYS[today.getDay()];
    $('date').innerHTML = today.getDate() + ' ' + MONTHS_GEN[today.getMonth()] + ' ' + today.getFullYear();
    $('dayinfo').innerHTML = dayOfYear(today) + '. dzień roku · tydzień ' + weekNumber(today);

    var tomorrowHol = holidayOf(addDays(today, 1));
    if (hol) {
      $('holiday').className = hol.free ? 'free' : '';
      $('holiday').innerHTML = escapeHtml(hol.name) + (hol.free ? ' · dzień wolny' : '');
    } else if (tomorrowHol && tomorrowHol.free) {
      $('holiday').className = '';
      $('holiday').innerHTML = 'Jutro: ' + escapeHtml(tomorrowHol.name) + ' · dzień wolny';
    } else {
      $('holiday').className = 'hidden';
    }

    $('names-today').innerHTML = names(today);
    $('names-tomorrow').innerHTML = names(addDays(today, 1));
    renderDayNames(today);
    fitNames();

    var noon = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
    var s = sunTimes(noon, data.lat, data.lon);
    var y = sunTimes(addDays(noon, -1), data.lat, data.lon);
    $('place').innerHTML = escapeHtml(data.place || '');
    $('sunrise').innerHTML = hhmm(s.rise);
    $('sunset').innerHTML = hhmm(s.set);
    var diff = s.len - y.len;
    $('daylen').innerHTML = 'dzień trwa ' + Math.floor(s.len / 60) + ' h ' + pad(s.len % 60) + ' min' +
      (diff ? ' (' + (diff > 0 ? '+' : '−') + Math.abs(diff) + ' min)' : '');

    renderGarbage(today);
    renderGarbageAlert(now);
    renderConfirmNotice(now);
    fitNames();  // paski nad kartami (śmieci dziś, potwierdzenie) przesuwają karty – dopasuj na końcu
  }

  // ---------------- zegar ----------------
  var lastMinute = -1;
  function tick() {
    var now = new Date();
    $('hm').innerHTML = $('mini-hm').innerHTML = pad(now.getHours()) + ':' + pad(now.getMinutes());
    $('sec').innerHTML = pad(now.getSeconds());
    var day = ymd(now);
    if (day !== lastDay) { lastDay = day; renderDay(now); }
    if (now.getMinutes() !== lastMinute) { lastMinute = now.getMinutes(); everyMinute(now); }
    setTimeout(tick, 1000 - now.getMilliseconds() + 5);
  }

  var lastFetch = 0, reloadedOn = load('kal_reloaded') || '', pendingReload = false, swReg = null;
  // każde urządzenie sprawdza aktualizację o swojej, losowej minucie między 3:30 a 3:59 –
  // przy wielu użytkownikach serwer nie dostaje wszystkich zapytań naraz
  var updMin = parseInt(load('kal_upd_min'), 10);
  if (!(updMin >= 0 && updMin < 30)) { updMin = Math.floor(Math.random() * 30); store('kal_upd_min', String(updMin)); }
  function everyMinute(now) {
    // ochrona przed wypaleniem ekranu: przesunięcie o kilka pikseli
    var amp = disp('shift');
    var dx = Math.round(Math.random() * 2 * amp - amp), dy = Math.round(Math.random() * 2 * amp - amp);
    applyDisplay();
    var tr = 'translate(' + dx + 'px,' + dy + 'px)';
    var sc = $('screen').style; sc.webkitTransform = tr; sc.transform = tr;
    var lc = $('loginscreen').style; lc.webkitTransform = tr; lc.transform = tr;

    renderGarbageAlert(now);
    renderConfirmNotice(now);
    renderNotif(now);
    renderWarn(now);
    renderSoundHint();
    weatherTick();
    if (Date.now() - lastFetch > (data.refresh_minutes || 60) * 60000) fetchData();

    // raz na dobę (ok. 3:30) sprawdź, czy jest nowa wersja – przeładowanie tylko gdy faktycznie jest
    // (każde przeładowanie wyłącza pełny ekran przeglądarki)
    if (now.getHours() === 3 && now.getMinutes() >= 30 + updMin && reloadedOn !== ymd(now) && navigator.onLine !== false) {
      store('kal_reloaded', ymd(now));
      reloadedOn = ymd(now);
      if (pendingReload) reloadNow();
      else if (swReg) swReg.update()['catch'](function () {});
      else reloadNow();  // przeglądarka bez service workera – jak dawniej
    }
  }

  // ---------------- dane z serwera ----------------
  function setStatus() {
    var ts = +load('kal_synced') || 0;
    var online = navigator.onLine !== false;
    $('net').className = online ? '' : 'off';
    $('net').innerHTML = online ? '' : '● brak sieci – dane z pamięci telefonu';
    $('sync').innerHTML = ts ? 'aktualizacja: ' + hhmm(new Date(ts)) + ' ' + new Date(ts).getDate() + '.' + pad(new Date(ts).getMonth() + 1) : '';
  }

  function fetchData() {
    lastFetch = Date.now();
    if (!KalAuth.token()) { setLoggedIn(false); return; }
    KalAuth.api('GET', '/api/data?_=' + Date.now(), null, function (st, d) {
      if (st === 200) {
        data = d;
        store('kal_data', JSON.stringify(d));
        store('kal_synced', String(Date.now()));
        lastDay = ''; // przerysuj
        applyDisplay();
        setLoggedIn(!!d.logged_in);
        var nk = (d.notifications_enabled ? 1 : 0) + ':' + d.notif_poll_seconds;
        if (nk !== notifKey) { notifKey = nk; pollNotif(); } // ustawienia powiadomień się zmieniły
        var wk = (warnOn() ? 1 : 0) + ':' + (disp('warn_meteo') ? 1 : 0) + (disp('warn_hydro') ? 1 : 0);
        if (wk !== warnCfg) { warnCfg = wk; pollWarn(); }  // ostrzeżenia włączone/wyłączone – od razu
        weatherTick();
        if (window.KalApps) KalApps.update();
      } else if (st === 401 || st === 403) {
        // urządzenie wylogowane (np. usunięte w panelu) – kalendarz działa dalej na zapisanych danych
        KalAuth.store('kal_token', null);
        setLoggedIn(false);
        return;
      }
      setStatus();
    });
  }

  var loggedIn = !!(data && data.logged_in);
  // Niezalogowany: tylko mała godzina i przycisk „Zaloguj” (klasa body.out), dane z pamięci kasowane.
  var bodyBase = '';
  function applyBody() {
    var keep = / apps-(tiles|app)/.exec(document.body.className);  // stan kafelków (apps.js)
    document.body.className = bodyBase + (loggedIn ? '' : ' out') + displayClasses(new Date()) + (keep ? keep[0] : '');
  }

  // ---------------- wygląd ekranu (ustawienia) ----------------
  var DISPLAY_DEFAULTS = { clock_size: 100, date_size: 100, show_seconds: true, show_holiday: true, show_names: true,
    show_sun: true, show_garbage: true, show_notif: true, shift: 4, night_dim: false, night_from: 22, night_to: 6,
    night_level: 50, night_clock_only: false, sound: 'dingdong', sound_repeat: 2,
    clock_weight: 200, show_weather: true, show_forecast: true, show_hourly: false, hourly_count: 0, hourly_step: 1, names_size: 100, names_under_date: false, cards_size: 100, notif_minutes: 60, warn_meteo: false, warn_hydro: false, warn_sound: true, quiet: false, quiet_from: 22, quiet_to: 7 };
  function disp(key) {
    var d = data.display || {};
    return d[key] !== undefined ? d[key] : DISPLAY_DEFAULTS[key];
  }
  function isNight(now) {
    var h = now.getHours(), f = disp('night_from'), t = disp('night_to');
    if (f === t) return false;
    return f > t ? (h >= f || h < t) : (h >= f && h < t);
  }
  function isQuiet(now) {  // godziny ciszy: powiadomienia bez dźwięku
    var h = now.getHours(), f = disp('quiet_from'), t = disp('quiet_to');
    if (!disp('quiet') || f === t) return false;
    return f > t ? (h >= f || h < t) : (h >= f && h < t);
  }
  function displayClasses(now) {
    var c = '';
    if (!disp('show_holiday')) c += ' no-holiday';
    if (!disp('show_names')) c += ' no-names';
    if (!disp('show_sun')) c += ' no-sun';
    if (!disp('show_garbage')) c += ' no-garbage';
    if (!disp('show_notif')) c += ' no-notif';
    if (!disp('show_seconds')) c += ' no-sec';
    if (!disp('show_weather')) c += ' no-weather';
    if (disp('night_clock_only') && isNight(now) && !peeking()) c += ' nightmin';
    return c;
  }
  // Godzina zawsze mieści się w szerokości ekranu: przy dużym rozmiarze z ustawień, grubych cyfrach
  // albo szerokiej czcionce telefonu zmniejszamy ją tyle, ile trzeba (liczone co minutę – cyfry mają różną szerokość).
  function fitClock(portrait) {
    if (document.body.className.indexOf('nightmin') >= 0) return;  // nocą zegar pływa – ma własny rozmiar
    var top = $('top'), hm = $('hm'), sec = $('sec');
    var avail = top.clientWidth * (portrait ? 1 : 0.62) - 4;
    var secW = sec.offsetWidth ? sec.offsetWidth + (parseFloat(getComputedStyle(sec).marginLeft) || 0) : 0;
    var need = hm.offsetWidth + secW;
    if (!need || !avail || need <= avail) return;
    var k = avail / need;
    hm.style.fontSize = (parseFloat(getComputedStyle(hm).fontSize) * k) + 'px';
    if (secW) sec.style.fontSize = (parseFloat(getComputedStyle(sec).fontSize) * k) + 'px';
  }
  // Imieniny: rozmiar z ustawień, a gdy imię nie mieści się w karcie (np. po przejściu na pełny ekran) –
  // zmniejszamy, aż się zmieści (najwyżej do 45% rozmiaru).
  // Karty, które nie mieszczą się w pierwszym rzędzie, spadały do drugiego – często już poza ekranem
  // (duży zegar + słońce + pogoda + godziny + odpady). Wtedy układamy wszystkie w jednym, węższym rzędzie.
  var rowsBusy = false;
  function fitRows() {
    var box = $('cards');
    if (!box) return false;
    var was = /(^| )one-row( |$)/.test(box.className);
    box.className = box.className.replace(/(^| )one-row/g, '');
    var cards = [], all = box.children, i;
    for (i = 0; i < all.length; i++) if (all[i].offsetWidth > 0 && / ?card( |$)/.test(all[i].className)) cards.push(all[i]);
    var lim = Math.min(box.getBoundingClientRect().bottom, window.innerHeight || 9999), need = false;
    var portrait = (window.innerHeight || 0) > (window.innerWidth || 0);
    if (cards.length > 1 && (!portrait || cards.length <= 3)) {  // w pionie 4 karty w rzędzie byłyby za wąskie
      var top0 = cards[0].getBoundingClientRect().top;
      for (i = 1; i < cards.length; i++) {
        var t = cards[i].getBoundingClientRect().top;
        if (t > top0 + 5 && t > lim - 60) need = true;  // spadła do rzędu, którego (prawie) nie widać
      }
    }
    if (need) box.className += ' one-row';
    return need !== was;
  }
  function fitNames() {
    fitDayNames();  // szerokość kolumny z datą zależy też od temperatury obok – dopasuj przy każdym przeliczeniu
    if (fitRows() && !rowsBusy) {  // układ się zmienił – listy (prognoza, godziny) trzeba ułożyć od nowa
      rowsBusy = true;
      try { renderWeather(); } finally { rowsBusy = false; }
      return;
    }
    fitGarbage();  // najpierw śmieci – wysoka karta rozciąga cały rząd
    if (window.KalApps && KalApps.fitEvents) KalApps.fitEvents();  // karta „Kalendarz” (zamiast śmieci)
    fitCard('card-names', disp('names_size') / 100);
    fitCard('card-sun', 1);  // godziny wschodu/zachodu też nie mogą wystawać z wąskiej karty
  }
  // Odbiór śmieci: najpierw zmniejsz napisy (do 65%), a gdy dalej się nie mieści – schowaj dalsze terminy
  function fitGarbage() {
    var card = $('card-garbage'), list = $('garbage'), box = $('cards');
    if (!card || card.offsetWidth === 0) return;
    if (list.getAttribute('data-full')) list.innerHTML = list.getAttribute('data-full');  // przywróć wszystkie terminy
    var els = card.querySelectorAll('li, .small'), base = [], i, f = 1;
    for (i = 0; i < els.length; i++) els[i].style.fontSize = '';
    for (i = 0; i < els.length; i++) base.push(parseFloat(getComputedStyle(els[i]).fontSize));
    function set() { for (var j = 0; j < els.length; j++) els[j].style.fontSize = (base[j] * f) + 'px'; }
    function lim() { return Math.min(box.getBoundingClientRect().bottom, window.innerHeight || 9999) + 1; }
    // dół własnej treści – karta bywa rozciągnięta przez wyższą sąsiednią (np. „Najbliższe godziny” do krawędzi ekranu)
    function bottom() {
      var last = card.lastElementChild;
      while (last && last.offsetHeight === 0) last = last.previousElementSibling;  // ukryty dopisek „harmonogram się kończy”
      return last ? last.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(card).paddingBottom) || 0) : 0;
    }
    function over() {
      for (var j = 0; j < els.length; j++) if (els[j].scrollWidth > els[j].clientWidth + 1) return true;
      return card.scrollHeight > card.clientHeight + 1 || bottom() > lim();
    }
    if (card.getBoundingClientRect().top > lim() - 40) return;  // karta całkiem poza ekranem – nie ma czego dopasować
    var items = list.getElementsByTagName('li');
    function vOver() { return card.scrollHeight > card.clientHeight + 1 || bottom() > lim(); }
    // 1. dalsze terminy (ponad 4) – chowamy, zamiast zmniejszać napisy
    var keep = /one-row/.test(box.className) ? 2 : 4;  // w jednym rzędzie karta jest wąska – lepiej mniej terminów niż drobne napisy
    while (items.length > keep && vOver()) list.removeChild(items[items.length - 1]);
    // 2. nie mieszczą się nawet 4 – zmniejsz napisy (do 65%), 3. a potem chowaj dalej (najbliższy zostaje zawsze)
    for (i = 0; i < 12 && f > 0.65 && over(); i++) { f *= 0.93; set(); }
    while (items.length > 1 && vOver()) list.removeChild(items[items.length - 1]);
  }
  function fitCard(id, k) {
    var card = $(id), box = $('cards');
    if (!card) return;
    var els = card.querySelectorAll('.big, .small, .label'), base = [], i;
    for (i = 0; i < els.length; i++) els[i].style.fontSize = '';
    if (card.offsetWidth === 0) return;  // karta ukryta
    for (i = 0; i < els.length; i++) base.push(parseFloat(getComputedStyle(els[i]).fontSize));
    var f = k;
    function set() {
      for (var j = 0; j < els.length; j++)  // małe napisy zmniejszamy wolniej – mają zostać czytelne
        els[j].style.fontSize = (base[j] * (els[j].className.indexOf('big') >= 0 ? f : Math.max(f, 0.75 * k))) + 'px';
    }
    function over() {
      for (var j = 0; j < els.length; j++) if (els[j].scrollWidth > els[j].clientWidth + 1) return true;
      // dół własnej treści (karta bywa rozciągnięta przez sąsiednie karty w rzędzie)
      var lim = Math.min(box.getBoundingClientRect().bottom, window.innerHeight || 9999), last = card.lastElementChild;
      var bottom = last ? last.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(card).paddingBottom) || 0) : 0;
      return card.scrollWidth > card.clientWidth + 1 || card.scrollHeight > card.clientHeight + 1 || bottom > lim + 1;
    }
    if (k !== 1) set();
    for (i = 0; i < 20 && f > k * 0.45 && over(); i++) { f *= 0.92; set(); }
  }
  function applyDisplay() {
    var now = new Date(), portrait = window.innerHeight > window.innerWidth;
    var cs = disp('clock_size') / 100, ds = disp('date_size') / 100;
    var shortP = portrait && window.innerWidth / window.innerHeight > 10 / 18;  // niski ekran w pionie (16:9)
    $('hm').style.fontSize = ((portrait ? (shortP ? 27 : 30) : 26) * cs) + 'vmin';
    $('hm').style.fontWeight = $('mini-hm').style.fontWeight = disp('clock_weight');
    $('sec').style.fontSize = (7 * cs) + 'vmin';
    $('weekday').style.fontSize = ((portrait ? 9 : 7) * ds) + 'vmin';      // w pionie szerokość = vmin,
    $('date').style.fontSize = ((portrait ? 8 : 6) * ds) + 'vmin';         // więc tekst może być większy
    $('dayinfo').style.fontSize = ((portrait ? 4 : 3.2) * ds) + 'vmin';
    // wielkość tekstu w kartach (CSS: font-size × --ks); zmiana – listy (prognoza, godziny) ułóż od nowa
    var ks = String((disp('cards_size') || 100) / 100), cardsEl = $('cards');
    if (cardsEl && cardsEl.style.setProperty && cardsEl.getAttribute('data-ks') !== ks) {
      cardsEl.style.setProperty('--ks', ks);
      cardsEl.setAttribute('data-ks', ks);
      setTimeout(function () { renderWeather(); }, 0);
    }
    var dim = $('dim');
    dim.style.opacity = disp('night_dim') && isNight(now) && !peeking() ? disp('night_level') / 100 : 0;
    applyBody();
    fitClock(portrait);
    fitNames();
    var want = loggedIn && document.body.className.indexOf('nightmin') >= 0;
    if (want && !dvd.on) dvdStart(); else if (!want && dvd.on) dvdStop();
  }

  // ---------------- nocą: godzina pływa po ekranie jak logo DVD ----------------
  // Ruch liczony od ściany do ściany i oddany przejściu CSS (jedna zmiana na odbicie) – lekkie dla starego telefonu.
  var DVD_SPEED = 25; // px na sekundę
  var DVD_COLORS = ['#e8e8e8', '#7fb0ff', '#ffb35c', '#8be28b', '#ff8a8a', '#d59bff', '#5ce1e6'];
  var dvd = { on: false, x: 0, y: 0, vx: 1, vy: 1, timer: null, color: 0 };
  function dvdMove(dur) {
    var s = $('top').style, tr = 'translate(' + Math.round(dvd.x) + 'px,' + Math.round(dvd.y) + 'px)';
    s.webkitTransition = dur ? '-webkit-transform ' + dur + 's linear' : 'none';
    s.transition = dur ? 'transform ' + dur + 's linear' : 'none';
    s.webkitTransform = tr; s.transform = tr;
  }
  function dvdStep() {
    if (!dvd.on) return;
    var top = $('top'), scr = $('screen');
    var W = Math.max(0, scr.clientWidth - top.offsetWidth), H = Math.max(0, scr.clientHeight - top.offsetHeight);
    dvd.x = Math.min(dvd.x, W); dvd.y = Math.min(dvd.y, H);
    if ((dvd.vx > 0 && dvd.x >= W) || (dvd.vx < 0 && dvd.x <= 0)) dvd.vx = -dvd.vx;
    if ((dvd.vy > 0 && dvd.y >= H) || (dvd.vy < 0 && dvd.y <= 0)) dvd.vy = -dvd.vy;
    var dx = W > 0 ? (dvd.vx > 0 ? W - dvd.x : dvd.x) : Infinity;
    var dy = H > 0 ? (dvd.vy > 0 ? H - dvd.y : dvd.y) : Infinity;
    var d = Math.min(dx, dy);
    if (d === Infinity) { dvd.timer = setTimeout(dvdStep, 5000); return; } // zegar większy niż ekran
    if (W > 0) dvd.x += dvd.vx * d;
    if (H > 0) dvd.y += dvd.vy * d;
    var dur = Math.max(0.1, d / DVD_SPEED);
    dvdMove(dur);
    dvd.timer = setTimeout(function () {
      // odbicie od ściany – nowy kolor, jak w starym wygaszaczu DVD
      dvd.color = (dvd.color + 1) % DVD_COLORS.length;
      $('hm').style.color = DVD_COLORS[dvd.color];
      dvdStep();
    }, dur * 1000);
  }
  function dvdStart() {
    dvd.on = true;
    var top = $('top'), scr = $('screen');
    dvd.x = Math.random() * Math.max(0, scr.clientWidth - top.offsetWidth);
    dvd.y = Math.random() * Math.max(0, scr.clientHeight - top.offsetHeight);
    dvd.vx = Math.random() < 0.5 ? 1 : -1; dvd.vy = Math.random() < 0.5 ? 1 : -1;
    dvdMove(0);
    dvd.timer = setTimeout(dvdStep, 50);
  }
  function dvdStop() {
    dvd.on = false;
    clearTimeout(dvd.timer);
    var s = $('top').style;
    s.webkitTransition = s.transition = s.webkitTransform = s.transform = '';
    $('hm').style.color = '';
  }
  window.addEventListener('resize', function () { if (dvd.on) { clearTimeout(dvd.timer); dvdMove(0); dvd.timer = setTimeout(dvdStep, 300); } });
  window.addEventListener('resize', applyDisplay);
  window.addEventListener('resize', function () { renderWeather(); setTimeout(renderWeather, 600); });  // po animacji paska adresu
  function setLoggedIn(v) {
    loggedIn = v;
    $('acct').innerHTML = v ? '⚙ Ustawienia' : 'Zaloguj';
    if (!v) {
      KalAuth.store('kal_data', null);
      KalAuth.store('kal_weather', null);
      data.garbage = []; weather = null;
    }
    applyBody();
    if (v) setStatus();
  }

  // ---------------- pogoda ----------------
  // Telefon pyta /api/weather co 30 min (serwer i tak trzyma kopię dla całej okolicy). Ostatnia pogoda
  // zostaje w pamięci telefonu, więc bez sieci prognoza nadal jest widoczna.
  var WEATHER_EVERY = 30 * 60000, weather = null, weatherAsked = 0;
  try { weather = JSON.parse(load('kal_weather')); } catch (e) {}
  var WMO = [ // [kody, ikona dzień, ikona noc, opis]
    [[0], '☀', '☾', 'bezchmurnie'], [[1], '🌤', '☾', 'pogodnie'], [[2], '⛅', '☁', 'małe zachmurzenie'],
    [[3], '☁', '☁', 'pochmurno'], [[45, 48], '🌫', '🌫', 'mgła'], [[51, 53, 55], '🌦', '🌧', 'mżawka'],
    [[56, 57], '🌧', '🌧', 'marznąca mżawka'], [[61, 63, 65], '🌧', '🌧', 'deszcz'],
    [[66, 67], '🌧', '🌧', 'marznący deszcz'], [[71, 73, 75, 77], '❄', '❄', 'śnieg'],
    [[80, 81, 82], '🌦', '🌧', 'przelotny deszcz'], [[85, 86], '🌨', '🌨', 'przelotny śnieg'],
    [[95], '⛈', '⛈', 'burza'], [[96, 99], '⛈', '⛈', 'burza z gradem']];
  function wmo(code) {
    for (var i = 0; i < WMO.length; i++) for (var j = 0; j < WMO[i][0].length; j++) if (WMO[i][0][j] === code) return WMO[i];
    return [[], '', '', ''];
  }
  function deg(t) { return t === null || t === undefined ? '–' : (t < 0 ? '−' : '') + Math.abs(t) + '°'; }
  function wantWeather() { return loggedIn && (disp('show_weather') || disp('show_forecast') || disp('show_hourly')); }
  function weatherTick() {
    var here = data.lat + ',' + data.lon;
    var stale = !weather || !weather.hourly || weather.at !== here || Date.now() - (weather.got || 0) > WEATHER_EVERY;
    if (!wantWeather() || !stale || Date.now() - weatherAsked < 60000) { renderWeather(); return; }
    weatherAsked = Date.now();
    KalAuth.api('GET', '/api/weather?_=' + Date.now(), null, function (st, d) {
      if (st === 200 && d && d.days) {
        d.at = here; d.got = Date.now();
        weather = d; store('kal_weather', JSON.stringify(d));
      }
      renderWeather();
    });
  }
  function renderWeather() {
    var now = new Date(), today = ymd(now), w = weather, el = $('weather-now');
    var ok = loggedIn && w && w.days && w.at === data.lat + ',' + data.lon;
    // temperatura „teraz” starsza niż 3 h nie jest już aktualna – wtedy tylko prognoza
    if (ok && disp('show_weather') && w.now && w.now.temp !== null && Date.now() - (w.got || 0) < 3 * 3600000) {
      var c = wmo(w.now.code);
      el.className = '';
      el.title = c[3];
      el.innerHTML = '<span class="wi">' + (w.now.day ? c[1] : c[2]) + '</span>' + deg(w.now.temp) +
        (w.now.feels !== null && w.now.feels !== w.now.temp ? '<div class="feels">odczuwalna ' + deg(w.now.feels) + '</div>' : '');
    } else el.className = 'hidden';
    var rows = [], names = ['dziś', 'jutro'];
    if (ok) for (var i = 0; i < w.days.length && rows.length < 6; i++) {  // do 6 dni – tyle, ile się zmieści
      var d = w.days[i];
      if (d.date < today) continue;
      var p = d.date.split('-'), dt = new Date(+p[0], +p[1] - 1, +p[2]), k = wmo(d.code);
      var label = d.date === today ? 'dziś' : d.date === ymd(addDays(now, 1)) ? 'jutro' : DAYS[dt.getDay()].slice(0, 3) + '.';
      rows.push('<li title="' + k[3] + '"><span class="when">' + label + '</span><span class="wi">' + k[1] + '</span>' +
        '<b>' + deg(d.max) + '</b> <span class="lo">' + deg(d.min) + '</span>' +
        (d.rain ? ' <span class="rain">☂' + d.rain + '%</span>' : '') + '</li>');
    }
    $('forecast').innerHTML = rows.join('');
    $('card-weather').className = 'card' + (rows.length && disp('show_forecast') ? '' : ' hidden');
    // najbliższe godziny (opcja „pogoda godzinowa”) – od bieżącej godziny co 1–4 h, ile pozycji ustawiono
    // (auto = tyle, ile się zmieści). Przy kroku 2–4 h pozycja to przedział: temperatura na jego początku,
    // szansa opadów i wiatr – najwyższe w przedziale, ilość opadów – suma, ikona – najgorsza pogoda.
    var hrs = [], h = ok && w.hourly, nowKey = today + 'T' + pad(now.getHours()) + ':00';
    var step = disp('hourly_step') || 1, maxN = disp('hourly_count') || 12, j0 = -1, j, q;
    if (h && h.time && disp('show_hourly')) for (j = 0; j < h.time.length; j++) if (h.time[j] >= nowKey) { j0 = j; break; }
    if (j0 >= 0) for (j = j0; j + step <= h.time.length && hrs.length < maxN; j += step) {
      var code = h.code[j], rain = h.rain[j] || 0, mm = 0, wind = h.wind[j];
      for (q = j; q < j + step; q++) {
        if (h.code[q] > code) code = h.code[q];
        if ((h.rain[q] || 0) > rain) rain = h.rain[q];
        mm += h.mm[q] || 0;
        if (h.wind[q] !== null && (wind === null || wind === undefined || h.wind[q] > wind)) wind = h.wind[q];
      }
      mm = Math.round(mm * 10) / 10;
      var hk = wmo(code), hh = +h.time[j].slice(11, 13);
      var when = step === 1 ? h.time[j].slice(11, 16) : pad(hh) + '–' + pad((hh + step) % 24);
      hrs.push('<li title="' + hk[3] + '"><span class="when">' + when + '</span><span class="wi">' +
        (h.day[j] === 0 ? hk[2] : hk[1]) + '</span><b>' + deg(h.temp[j]) + '</b>' +
        '<span class="det"><span class="rain' + (rain ? '' : ' dry') + '">☂' + rain + '%' +
        (mm ? ' ' + String(mm).replace('.', ',') + ' mm' : '') + '</span>' +
        (wind !== null && wind !== undefined ? '<span class="wind">💨' + wind + ' km/h</span>' : '') +
        '</span></li>');
    }
    $('hourly').innerHTML = hrs.join('');
    $('card-hourly').className = 'card' + (hrs.length ? '' : ' hidden');
    fitForecast();
    fitList('hourly', 'card-hourly');
    fitNames();  // karta godzinowa zwęża sąsiednie karty
  }
  function fitList(listId, cardId) {  // to samo dla dowolnej listy w karcie
    var list = $(listId), box = $('cards'), card = $(cardId);
    if (!list || !box || card.className.indexOf('hidden') >= 0 || !list.offsetHeight) return;
    var items = list.getElementsByTagName('li'), pad2 = parseFloat(getComputedStyle(card).paddingBottom) || 0;
    var limit = Math.min(box.getBoundingClientRect().bottom, card.getBoundingClientRect().bottom - pad2,
      (window.innerHeight || document.documentElement.clientHeight) - pad2) + 1;
    while (items.length > 3 && items[items.length - 1].getBoundingClientRect().bottom > limit) list.removeChild(items[items.length - 1]);
  }
  function fitForecast() {  // usuń dni prognozy, które nie mieszczą się w pasie kart (min. 3)
    var list = $('forecast'), box = $('cards'), card = $('card-weather');
    if (!list || !box || card.className.indexOf('hidden') >= 0 || !list.offsetHeight) return;
    var items = list.getElementsByTagName('li'), pad = parseFloat(getComputedStyle(card).paddingBottom) || 0;
    var limit = Math.min(box.getBoundingClientRect().bottom, card.getBoundingClientRect().bottom - pad) + 1;
    while (items.length > 3 && items[items.length - 1].getBoundingClientRect().bottom > limit) list.removeChild(items[items.length - 1]);
  }

  // ---------------- powiadomienia (etap 3) ----------------
  // Telefon pyta tylko serwer kalendarza (/api/notifications) co notif_poll_seconds – serwer pobiera
  // link użytkownika (np. tuya) i ujednolica format. Najnowsze zdarzenie: linia pod datą, 10 min wyróżnione.
  var notif = { items: [] }, notifTimer = null, notifKey = '';
  function pollNotif() {
    clearTimeout(notifTimer);
    if (!loggedIn) { notifTimer = setTimeout(pollNotif, 60000); return; }
    if (!data.notifications_enabled) {
      // powiadomienia wyłączone – bez zapytań; zmiany ustawień przyjdą z pełnym odświeżeniem (refresh_minutes)
      notif = { items: [] };
      renderNotif(new Date());
      notifTimer = setTimeout(pollNotif, 60000);
      return;
    }
    KalAuth.api('GET', '/api/notifications?_=' + Date.now(), null, function (st, d) {
      if (st === 200) { notif = d; checkNew(d.items || []); checkVer(d.v); }
      renderNotif(new Date());
      notifTimer = setTimeout(pollNotif, Math.max(3, data.notif_poll_seconds || 60) * 1000);
    });
  }

  // ---------------- ostrzeżenia IMGW ----------------
  // Serwer wybiera ostrzeżenia dla powiatu (meteo) i województwa (hydro); telefon pyta co 10 minut.
  // Linijka pod datą, kolor wg stopnia; gdy tekst się nie mieści – przewija się.
  var warn = { items: [] }, warnCfg = '', warnTimer = null, warnSeen = null, warnKey = '', warnShown = false;
  function warnOn() { return loggedIn && (disp('warn_meteo') || disp('warn_hydro')); }
  function pollWarn() {
    clearTimeout(warnTimer);
    if (!warnOn()) {  // wyłączone – bez zapytań; włączenie przyjdzie z /api/data (fetchData woła pollWarn)
      warn = { items: [] }; warnSeen = null;
      renderWarn(new Date());
      return;
    }
    KalAuth.api('GET', '/api/warnings?_=' + Date.now(), null, function (st, d) {
      if (st === 200) { warn = d; warnNew(d.items || []); }
      renderWarn(new Date());
      warnTimer = setTimeout(pollWarn, (st === 200 ? 10 : 2) * 60000);
    });
  }
  function warnNew(items) {  // dźwięk tylko dla nowych (pierwsze pobranie po starcie – bez dźwięku)
    var fresh = false, next = {};
    for (var i = 0; i < items.length; i++) { next[items[i].id] = 1; if (warnSeen && !warnSeen[items[i].id]) fresh = true; }
    warnSeen = next;
    if (fresh && disp('warn_sound') && !isQuiet(new Date())) KalSound.play(disp('sound'), disp('sound_repeat'));
  }
  function warnWhen(ts, now) {
    var d = new Date(ts * 1000), t = pad(d.getHours()) + ':' + pad(d.getMinutes()), k = ymd(d);
    if (k === ymd(now)) return t;
    if (k === ymd(addDays(now, 1))) return 'jutro ' + t;
    return DAYS[d.getDay()].slice(0, 3) + '. ' + d.getDate() + '.' + pad(d.getMonth() + 1) + ' ' + t;
  }
  function renderWarn(now) {
    var el = $('warn-line'), nowS = now.getTime() / 1000, list = [], i, top = 0;
    var items = warnOn() ? warn.items || [] : [];
    for (i = 0; i < items.length; i++) {
      var w = items[i];
      if (w.to && w.to < nowS) continue;
      if (w.kind === 'meteo' ? !disp('warn_meteo') : !disp('warn_hydro')) continue;
      if (w.level > top) top = w.level;
      var when = (w.from && w.from > nowS ? ' od ' + warnWhen(w.from, now) : '') + (w.to ? ' do ' + warnWhen(w.to, now) : '');
      list.push('<b>⚠ ' + escapeHtml(w.title) + (w.level > 0 ? ' (st. ' + w.level + ')' : '') + '</b>' +
        '<span class="t">' + escapeHtml(when) + '</span>' + (w.text ? ' – ' + escapeHtml(w.text) : ''));
    }
    var html = list.join('<span class="sep">•</span>'), cls = 'lv' + Math.min(3, Math.max(1, top));
    var key = html + cls;
    if (key === warnKey) return;
    warnKey = key;
    if (!html) el.className = 'hidden';
    else {
      el.className = cls;
      el.innerHTML = '<span class="mq"><span class="mq-t">' + html + '</span></span>';
      var mq = el.firstChild, w1 = mq.firstChild.offsetWidth;
      if (w1 > el.clientWidth + 2) {  // nie mieści się – przewijaj (dwie kopie = płynna pętla)
        mq.innerHTML = '<span class="mq-t">' + html + '</span><span class="mq-t">' + html + '</span>';
        var dur = Math.max(8, (mq.firstChild.offsetWidth) / 60);  // ok. 60 px na sekundę
        mq.style.webkitAnimationDuration = mq.style.animationDuration = dur + 's';
        mq.className = 'mq run';
      }
    }
    if (!!html !== warnShown) { warnShown = !!html; renderWeather(); }  // linijka przesuwa karty
  }

  // zmiana ustawień na serwerze (numer wersji) -> od razu pobierz /api/data
  function checkVer(v) {
    if (typeof v === 'number' && v !== (data.v || 0)) fetchData();
  }

  // Dźwięk tylko dla zdarzeń, których jeszcze nie widzieliśmy (pierwsze pobranie po starcie – bez dźwięku)
  var seen = null;
  function checkNew(items) {
    var fresh = false, nowS = Date.now() / 1000, next = {};
    for (var i = 0; i < items.length; i++) {
      next[items[i].id] = 1;
      if (seen && !seen[items[i].id] && (!items[i].ts || nowS - items[i].ts < 600)) fresh = true;
    }
    seen = next;
    if (fresh && data.notif_sound && !isQuiet(new Date())) KalSound.play(disp('sound'), disp('sound_repeat'));
  }
  function renderSoundHint() {
    var need = loggedIn && data.notifications_enabled && data.notif_sound && !KalSound.ready() && !isQuiet(new Date());
    var fs = typeof wantFs === 'function' && wantFs();
    $('snd').innerHTML = fs ? '⛶ dotknij ekranu, aby wrócić do pełnego ekranu' + (need ? ' i włączyć dźwięk' : '')
      : need ? '🔇 dotknij ekranu, aby włączyć dźwięk powiadomień' : '';
  }
  document.addEventListener('click', function () { KalSound.unlock(); setTimeout(renderSoundHint, 300); peek(); }, true);

  // Nocą dotknięcie ekranu pokazuje na chwilę normalny widok (bez przyciemnienia i trybu „tylko godzina”).
  var PEEK_MS = 20000, peekUntil = 0, peekTimer = null;
  function peeking() { return Date.now() < peekUntil; }
  function peek() {
    var now = new Date();
    if (!loggedIn || !isNight(now) || !(disp('night_clock_only') || disp('night_dim'))) return;
    peekUntil = Date.now() + PEEK_MS;   // każde kolejne dotknięcie przedłuża
    applyDisplay();
    clearTimeout(peekTimer);
    peekTimer = setTimeout(applyDisplay, PEEK_MS + 50);
  }
  document.addEventListener('touchend', function () { KalSound.unlock(); }, true);
  function notifTime(ts, now) {
    var d = new Date(ts * 1000);
    var t = pad(d.getHours()) + ':' + pad(d.getMinutes());
    return ymd(d) === ymd(now) ? t : d.getDate() + '.' + pad(d.getMonth() + 1) + ' ' + t;
  }
  function renderNotif(now) {
    var el = $('notif-line'), items = notif.items || [], nowS = now.getTime() / 1000;
    if (!loggedIn || !data.notifications_enabled) { el.className = 'hidden'; return; }
    if (notif.error) { el.className = 'err'; el.innerHTML = 'Powiadomienia: ' + escapeHtml(notif.error); return; }
    var recent = [], keep = (disp('notif_minutes') || 60) * 60;  // jak długo zdarzenie jest na ekranie (ustawienia)
    for (var i = 0; i < items.length; i++) if (!items[i].ts || nowS - items[i].ts < keep) recent.push(items[i]);
    if (!recent.length) { el.className = 'hidden'; return; }
    var top = recent[0], hour = 0;
    for (i = 0; i < recent.length; i++) if (recent[i].ts && nowS - recent[i].ts < 3600) hour++;
    el.className = top.ts && nowS - top.ts < 600 ? 'fresh' : '';
    el.innerHTML = (top.ts ? '<span class="t">' + notifTime(top.ts, now) + '</span>' : '') + escapeHtml(top.text) +
      (hour > 1 ? ' <span class="t">(+' + (hour - 1) + ' w ciągu godziny)</span>' : '');
  }


  // Pasek „potwierdź w mailu” – 3 dni po wysłaniu przypomnienia, znika po kliknięciu w link
  function renderConfirmNotice(now) {
    var el = $('confirm-notice'), sent = data.reminder_sent_at || 0, exp = data.expires_at || 0;
    if (!loggedIn || !sent || now.getTime() / 1000 < sent + 3 * 86400) { el.className = 'hidden'; return; }
    var d = new Date(exp * 1000);
    el.className = '';
    el.innerHTML = 'Potwierdź w mailu „Czy nadal korzystasz?”, że używasz kalendarza – inaczej konto wygaśnie ' +
      d.getDate() + '.' + pad(d.getMonth() + 1) + '.';
  }
  window.addEventListener('online', function () { setStatus(); fetchData(); });
  window.addEventListener('offline', setStatus);

  // ---------------- pełny ekran + blokada wygaszania ----------------
  var fsBtn = $('fs'), btns = $('buttons'), fadeTimer;
  function isFs() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  function showBtn() {
    btns.className = '';
    fsBtn.innerHTML = isFs() ? '✕ Zamknij pełny ekran' : '⛶ Pełny ekran';
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(function () { if (!document.querySelector('.kal-modal')) btns.className = 'faded'; }, 5000);
  }
  $('login-big').addEventListener('click', function (ev) {
    ev.stopPropagation();
    KalAuth.open(function () { fetchData(); });
  });
  $('acct').addEventListener('click', function (ev) {
    ev.stopPropagation();
    if (loggedIn) { location.href = '/ustawienia'; return; }
    clearTimeout(fadeTimer);
    KalAuth.open(function () { fetchData(); showBtn(); });
  });
  fsBtn.addEventListener('click', function (ev) {
    ev.stopPropagation();
    var el = document.documentElement;
    if (isFs()) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } else {
      var req = el.requestFullscreen || el.webkitRequestFullscreen || el.webkitRequestFullScreen;
      if (req) req.call(el);
      else alert('Ta przeglądarka nie obsługuje pełnego ekranu. Użyj „Dodaj do ekranu głównego”.');
    }
    keepAwake();
  });
  document.addEventListener('click', showBtn);
  document.addEventListener('fullscreenchange', showBtn);
  document.addEventListener('webkitfullscreenchange', showBtn);

  // Pełny ekran po przeładowaniu: przeglądarka go wyłącza i nie pozwala włączyć bez dotknięcia.
  // Zapamiętujemy, że był włączony – pierwsze dotknięcie ekranu przywraca go samo.
  function installedApp() {
    return !!(window.matchMedia && (matchMedia('(display-mode: fullscreen)').matches ||
      matchMedia('(display-mode: standalone)').matches));
  }
  function wantFs() { return load('kal_fs') === '1' && !isFs() && !installedApp(); }
  function onFsChange() { if (isFs()) store('kal_fs', '1'); renderSoundHint(); setTimeout(renderWeather, 400); }  // pasek adresu znika – więcej miejsca na prognozę
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);
  fsBtn.addEventListener('click', function () { if (isFs()) store('kal_fs', '0'); }, true);  // świadome wyjście
  document.addEventListener('click', function (ev) {
    if (!wantFs() || ev.target === fsBtn || document.querySelector('.kal-modal')) return;
    var el = document.documentElement;
    var req = el.requestFullscreen || el.webkitRequestFullscreen || el.webkitRequestFullScreen;
    if (req) { try { var p = req.call(el); if (p && p['catch']) p['catch'](function () {}); } catch (e) {} }
  }, true);

  var wakeLock = null;
  function keepAwake() {
    if (!navigator.wakeLock || wakeLock) return;
    navigator.wakeLock.request('screen').then(function (l) {
      wakeLock = l;
      l.addEventListener('release', function () { wakeLock = null; });
    })['catch'](function () {});
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { keepAwake(); lastDay = ''; }
  });

  // ---------------- offline: service worker ----------------
  function reloadNow() { location.reload(); }
  if ('serviceWorker' in navigator) {
    var hadController = !!navigator.serviceWorker.controller;
    // Nowa wersja przejęła stronę -> przeładuj, żeby działał nowy kod. W pełnym ekranie (kiosk) czekamy
    // do nocnego okna 3:30–3:59, żeby nie wyrzucać z pełnego ekranu w ciągu dnia.
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController) return;
      var n = new Date();
      if (isFs() && !(n.getHours() === 3 && n.getMinutes() >= 30)) pendingReload = true;  // okno 3:30–3:59
      else reloadNow();
    });
    navigator.serviceWorker.register('/sw.js').then(function (r) { swReg = r; })['catch'](function () {});
  }

  // interfejs dla kafelków (apps.js)
  window.KalKiosk = {
    data: function () { return data; },
    loggedIn: function () { return loggedIn; },
    holidayOf: holidayOf,
    weather: function () {  // aktualna pogoda dla kafelka (null, gdy brak lub z innej miejscowości)
      return loggedIn && weather && weather.days && weather.at === data.lat + ',' + data.lon ? weather : null;
    },
    wmo: wmo,
    deg: deg,
    fit: function () { renderWeather(); },  // ponowne dopasowanie kart (prognoza, godziny, imieniny, śmieci)
    save: function () { store('kal_data', JSON.stringify(data)); },
    wake: function () {  // budzik/minutnik: normalny, jasny ekran na 10 minut
      peekUntil = Date.now() + 10 * 60000;
      applyDisplay();
      clearTimeout(peekTimer);
      peekTimer = setTimeout(applyDisplay, 10 * 60000 + 50);
      keepAwake();
    }
  };

  // start (tick() przy pierwszej minucie sam wywoła fetchData)
  setLoggedIn(loggedIn);
  applyDisplay();
  tick();
  setStatus();
  showBtn();
  keepAwake();
})();
