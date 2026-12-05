/* Ramka na zdjęcia (pokaz slajdów) – wersja w przeglądarce, przeniesiona z aplikacji APK (apk/ramka.js).
   - Zdjęcia leżą TYLKO w tej przeglądarce na tym urządzeniu (IndexedDB „kal_frame”), ustawienia ramki
     w localStorage „kal_frame_cfg”. Na serwer kalendarza nic nie trafia.
   - Dodawanie: wybór plików (albo przeciągnięcie) w /ustawienia – przeglądarka zmniejsza zdjęcie do 1920 px (JPEG).
   - Na kalendarzu: pełny ekran ze zdjęciami w wybranych godzinach (kilka zakresów), dotknięcie wraca
     na chwilę do kalendarza; kafelek „Ramka” (ręcznie) i mała ramka w pasie kart (jak odbiór śmieci).
   Ustawienia i kalendarz to osobne strony – zmiany docierają przez zdarzenie „storage” (kal_frame_ver). ES5 + Promise. */
(function () {
  'use strict';

  var CFG_KEY = 'kal_frame_cfg', VER_KEY = 'kal_frame_ver', MAX_PHOTOS = 500;
  var INTERVALS = [5, 10, 15, 20, 30, 60, 120, 300, 600];
  var BACKS = [15, 30, 60, 120, 300, 600, 1800];
  var CORNERS = ['none', 'br', 'bl', 'tr', 'tl'];
  var DAY_SHORT = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'], DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
  var DAYS = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
  var MONTHS_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca',
    'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
  var DEFAULTS = { schedule: false, ranges: [{ from: '20:00', to: '23:00', days: [0, 1, 2, 3, 4, 5, 6] }],
    interval: 15, order: 'random', fit: 'blur', clock: 'br', clock_date: true, back: 60,
    tile: true, mini: false, mini_interval: 30 };

  var PHONE = true;  // w przeglądarce zdjęcia zawsze trafiają na urządzenie, na którym otwarto ustawienia

  function $(id) { return document.getElementById(id); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function inArr(a, v) { for (var i = 0; i < a.length; i++) if (a[i] === v) return true; return false; }
  function mins(t) { var p = String(t).split(':'); return (+p[0]) * 60 + (+p[1]); }
  function hhmm(t) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : ''; }
  function mb(n) { return n > 1048576 ? (Math.round(n / 104857.6) / 10).toString().replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB'; }
  function plural(n, a, b, c) { return n === 1 ? a : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)) ? b : c; }

  // ───────────────────────── ustawienia ─────────────────────────

  function clean(raw) {
    var c = JSON.parse(JSON.stringify(DEFAULTS)), i;
    if (!raw || typeof raw !== 'object') return c;
    var bools = ['schedule', 'clock_date', 'tile', 'mini'];
    for (i = 0; i < bools.length; i++) if (raw[bools[i]] !== undefined) c[bools[i]] = !!raw[bools[i]];
    if (inArr(INTERVALS, +raw.interval)) c.interval = +raw.interval;
    if (inArr(INTERVALS, +raw.mini_interval)) c.mini_interval = +raw.mini_interval;
    if (inArr(BACKS, +raw.back)) c.back = +raw.back;
    if (raw.order === 'random' || raw.order === 'seq') c.order = raw.order;
    if (raw.fit === 'cover' || raw.fit === 'contain' || raw.fit === 'blur') c.fit = raw.fit;
    if (inArr(CORNERS, raw.clock)) c.clock = raw.clock;
    if (Array.isArray(raw.ranges)) {
      c.ranges = [];
      for (i = 0; i < raw.ranges.length && c.ranges.length < 8; i++) {
        var r = raw.ranges[i] || {}, f = hhmm(r.from), t = hhmm(r.to), days = [], seen = {};
        if (!f || !t) continue;
        (Array.isArray(r.days) ? r.days : []).forEach(function (d) { d = +d; if (d >= 0 && d <= 6 && !seen[d]) { seen[d] = 1; days.push(d); } });
        days.sort();
        c.ranges.push({ from: f, to: t, days: days });
      }
    }
    return c;
  }
  function loadCfg() { try { return clean(JSON.parse(localStorage.getItem(CFG_KEY))); } catch (e) { return clean(null); } }
  function saveCfg(c) { try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) {} bump(); }
  function bump() { try { localStorage.setItem(VER_KEY, String(Date.now())); } catch (e) {} }  // kalendarz w innej karcie odświeży ramkę

  // czy teraz jest godzina ramki; zakres przez północ (np. 22:00–6:00) należy do dnia, w którym się zaczyna
  function inRange(d, r) {
    var m = d.getHours() * 60 + d.getMinutes(), f = mins(r.from), t = mins(r.to), day = d.getDay();
    if (f === t) return inArr(r.days, day);  // ta sama godzina = cała doba
    if (f < t) return inArr(r.days, day) && m >= f && m < t;
    return (inArr(r.days, day) && m >= f) || (inArr(r.days, (day + 6) % 7) && m < t);
  }
  function scheduled(c, d) {
    if (!c.schedule) return false;
    for (var i = 0; i < c.ranges.length; i++) if (inRange(d, c.ranges[i])) return true;
    return false;
  }

  // ───────────────────────── zdjęcia w telefonie (IndexedDB) ─────────────────────────

  var idbP = null;
  function idb() {
    if (idbP) return idbP;
    idbP = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('Brak IndexedDB.')); return; }
      var r = indexedDB.open('kal_frame', 3);
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('keys')) d.createObjectStore('keys', { keyPath: 'id' });  // para kluczy do odbioru
        if (!d.objectStoreNames.contains('sent')) d.createObjectStore('sent', { keyPath: 'id' });  // wysłane stąd (dev:rid)
      };
      r.onsuccess = function () { resolve(r.result); };
      r.onerror = function () { idbP = null; reject(r.error || new Error('IndexedDB')); };
    });
    return idbP;
  }
  function tx(stores, mode, fn) {
    return idb().then(function (d) {
      return new Promise(function (resolve, reject) {
        var t = d.transaction(stores, mode), out = { value: undefined };
        fn(t, out);
        t.oncomplete = function () { resolve(out.value); };
        t.onerror = t.onabort = function () {
          var e = t.error, quota = e && /quota/i.test(e.name + ' ' + e.message);
          reject(new Error(quota ? 'Brak miejsca w pamięci przeglądarki – usuń część zdjęć.' : 'Zapis zdjęcia nie powiódł się (brak miejsca?).'));
        };
      });
    });
  }
  function allMeta() {
    return tx(['meta'], 'readonly', function (t, out) {
      var list = [], st = t.objectStore('meta');
      if (st.getAll) { var q = st.getAll(); q.onsuccess = function () { out.value = q.result || []; }; return; }
      st.openCursor().onsuccess = function (ev) {
        var cur = ev.target.result;
        if (cur) { list.push(cur.value); cur['continue'](); } else out.value = list;
      };
    }).then(function (list) {
      list = list || [];
      list.sort(function (a, b) { return a.added - b.added || (a.id < b.id ? -1 : 1); });
      return list;
    });
  }
  function getBlob(id) {
    return tx(['blobs'], 'readonly', function (t, out) {
      var q = t.objectStore('blobs').get(id);
      q.onsuccess = function () { out.value = q.result ? q.result.blob : null; };
    });
  }
  function dataToBlob(data) {
    var m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(data || '');
    if (!m) return null;
    var bin = atob(m[2]), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: m[1] });
  }

  // ───────────────────────── szyfrowanie (zdjęcia wysyłane na inne urządzenie) ─────────────────────────
  // Odbiorca: para kluczy RSA-OAEP 2048 w IndexedDB tego urządzenia, publiczny idzie na serwer.
  // Nadawca: zdjęcie (JSON z JPEG-iem i miniaturą) szyfruje AES-GCM 256, klucz AES – kluczem publicznym odbiorcy.
  var subtle = window.crypto && window.crypto.subtle;
  var RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };
  function cryptoOk() { return !!(subtle && window.crypto.getRandomValues && window.Promise); }
  function b64(buf) {
    var b = new Uint8Array(buf), s = '', i;
    for (i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unb64(s) {
    var bin = atob(s), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return a;
  }
  function utf8(s) {
    if (window.TextEncoder) return new TextEncoder().encode(s);
    var bin = unescape(encodeURIComponent(s)), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return a;
  }
  function fromUtf8(buf) {
    if (window.TextDecoder) return new TextDecoder().decode(buf);
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return decodeURIComponent(escape(s));
  }
  var keyP = null;
  function myKeys() {  // { pub: JWK, priv: CryptoKey } – tworzona raz, zostaje w tym urządzeniu
    if (keyP) return keyP;
    keyP = tx(['keys'], 'readonly', function (t, out) {
      var q = t.objectStore('keys').get('rsa');
      q.onsuccess = function () { out.value = q.result || null; };
    }).then(function (rec) {
      if (rec && rec.pub && rec.priv) return rec;
      var pair;
      return subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
        true, ['encrypt', 'decrypt']).then(function (p) {
        pair = p;
        return Promise.all([subtle.exportKey('jwk', p.publicKey), subtle.exportKey('jwk', p.privateKey)]);
      }).then(function (j) {
        rec = { id: 'rsa', pub: j[0], priv: j[1], created: Date.now() };
        return tx(['keys'], 'readwrite', function (t) { t.objectStore('keys').put(rec); });
      }).then(function () { return rec; });
    }).then(function (rec) {
      return subtle.importKey('jwk', rec.priv, RSA, false, ['decrypt']).then(function (priv) {
        return { pub: { kty: 'RSA', n: rec.pub.n, e: rec.pub.e }, priv: priv };
      });
    });
    keyP['catch'](function () { keyP = null; });
    return keyP;
  }
  function seal(pubJwk, obj) {  // -> { key, iv, data } (base64)
    var iv = window.crypto.getRandomValues(new Uint8Array(12)), aes;
    return subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']).then(function (k) {
      aes = k;
      return subtle.encrypt({ name: 'AES-GCM', iv: iv }, aes, utf8(JSON.stringify(obj)));
    }).then(function (ct) {
      return Promise.all([ct, subtle.exportKey('raw', aes),
        subtle.importKey('jwk', { kty: 'RSA', n: pubJwk.n, e: pubJwk.e, alg: 'RSA-OAEP-256', ext: true }, RSA, false, ['encrypt'])]);
    }).then(function (r) {
      return Promise.all([r[0], subtle.encrypt({ name: 'RSA-OAEP' }, r[2], r[1])]);
    }).then(function (r) { return { key: b64(r[1]), iv: b64(iv), data: b64(r[0]) }; });
  }
  function unseal(priv, pkg) {
    return subtle.decrypt({ name: 'RSA-OAEP' }, priv, unb64(pkg.key)).then(function (raw) {
      return subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['decrypt']);
    }).then(function (aes) {
      return subtle.decrypt({ name: 'AES-GCM', iv: unb64(pkg.iv) }, aes, unb64(pkg.data));
    }).then(function (plain) { return JSON.parse(fromUtf8(plain)); });
  }
  function sentAll() {
    return tx(['sent'], 'readonly', function (t, out) {
      var list = [], st = t.objectStore('sent');
      st.openCursor().onsuccess = function (ev) {
        var cur = ev.target.result;
        if (cur) { list.push(cur.value); cur['continue'](); } else out.value = list;
      };
    }).then(function (l) { return (l || []).sort(function (a, b) { return b.at - a.at; }); });
  }
  function sentPut(rec) { return tx(['sent'], 'readwrite', function (t) { t.objectStore('sent').put(rec); }); }
  function sentDel(ids) { return tx(['sent'], 'readwrite', function (t) { for (var i = 0; i < ids.length; i++) t.objectStore('sent')['delete'](ids[i]); }); }
  function rid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  function srv(method, path, body) {  // serwer kalendarza (token urządzenia albo sesja)
    return new Promise(function (resolve) {
      if (!window.KalAuth) { resolve([0, {}]); return; }
      KalAuth.api(method, path, body === undefined ? null : body, function (st, d) { resolve([st, d || {}]); });
    });
  }

  // ───────────────────────── API (liczy telefon) ─────────────────────────

  function stats(list) {
    var bytes = 0;
    for (var i = 0; i < list.length; i++) bytes += list[i].size || 0;
    return { count: list.length, bytes: bytes };
  }
  function frameApi(method, p, body) {
    body = body || {};
    if (p === '/api/frame' && method === 'GET') {
      return allMeta().then(function (list) {
        var st = stats(list);
        return [200, { config: loadCfg(), count: st.count, bytes: st.bytes, shown: false }];
      });
    }
    if (p === '/api/frame' && method === 'POST') {
      var c = clean(body.config || body);
      saveCfg(c);
      if (view) view.applyCfg();
      return [200, { ok: true, config: c }];
    }
    if (p === '/api/frame/photos' && method === 'GET') {
      return allMeta().then(function (list) {
        var items = [];
        for (var i = list.length - 1; i >= 0; i--) {
          var x = list[i];
          items.push({ id: x.id, name: x.name, added: x.added, w: x.w, h: x.h, size: x.size, thumb: x.thumb });
        }
        var st = stats(list);
        return [200, { items: items, count: st.count, bytes: st.bytes }];
      });
    }
    if (p === '/api/frame/photos' && method === 'POST') {
      var blob = dataToBlob(body.data);
      if (!blob) return [400, { message: 'To nie jest zdjęcie JPEG/PNG/WebP.' }];
      if (blob.size > 4 * 1048576) return [413, { message: 'Zdjęcie za duże.' }];
      var thumb = /^data:image\/(jpeg|png|webp);base64,/.test(body.thumb || '') && body.thumb.length < 200000 ? body.thumb : '';
      return allMeta().then(function (list) {
        if (list.length >= MAX_PHOTOS) return [400, { message: 'W ramce jest już ' + MAX_PHOTOS + ' zdjęć – usuń część.' }];
        var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        var meta = { id: id, name: String(body.name || 'zdjęcie').slice(0, 80), added: Date.now(),
          w: +body.w || 0, h: +body.h || 0, size: blob.size, thumb: thumb };
        if (typeof body.rid === 'string' && /^[a-z0-9]{8,40}$/.test(body.rid)) meta.rid = body.rid;
        return tx(['meta', 'blobs'], 'readwrite', function (t) {
          t.objectStore('meta').put(meta);
          t.objectStore('blobs').put({ id: id, blob: blob });
        }).then(function () {
          bump();
          return [200, { ok: true, id: id, count: list.length + 1 }];
        }, function (e) { return [507, { message: e.message }]; });
      });
    }
    if (p === '/api/frame/photos/delete' && method === 'POST') {
      var ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
      return tx(['meta', 'blobs'], 'readwrite', function (t) {
        if (body.all) { t.objectStore('meta').clear(); t.objectStore('blobs').clear(); return; }
        for (var i = 0; i < ids.length && i < MAX_PHOTOS; i++) { t.objectStore('meta')['delete'](ids[i]); t.objectStore('blobs')['delete'](ids[i]); }
      }).then(function () {
        bump();
        return [200, { ok: true }];
      });
    }
    return [404, { message: 'Nieznane polecenie ramki.' }];
  }

  // ───────────────────────── pokaz na kalendarzu (telefon) ─────────────────────────

  var view = null;

  // Warstwa ze zdjęciem: (rozmyte tło) + obraz. Dwie warstwy przenikają się przy zmianie.
  function Layer(parent, fit) {
    var d = document.createElement('div');
    d.className = 'fr-layer';
    d.innerHTML = '<div class="fr-bg"></div><img class="fr-img" alt="">';
    parent.appendChild(d);
    this.el = d; this.bg = d.firstChild; this.img = d.lastChild; this.url = '';
    this.setFit(fit);
  }
  Layer.prototype.setFit = function (fit) {
    this.el.className = 'fr-layer fit-' + fit + (this.el.className.indexOf(' on') >= 0 ? ' on' : '');
  };
  Layer.prototype.load = function (url, cb) {
    var self = this, old = this.url;
    this.img.onload = function () { if (old && old !== url) URL.revokeObjectURL(old); cb(true); };
    this.img.onerror = function () { cb(false); };
    this.url = url;
    this.bg.style.backgroundImage = 'url("' + url + '")';
    this.img.src = url;
  };
  Layer.prototype.on = function (v) { this.el.className = this.el.className.replace(/ on\b/g, '') + (v ? ' on' : ''); };
  Layer.prototype.clear = function () {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = ''; this.img.removeAttribute('src'); this.bg.style.backgroundImage = ''; this.on(false);
  };

  // Pokaz slajdów w danym pudełku (pełny ekran albo karta)
  function Show(box, fitFn, everyFn) {
    this.box = box; this.fitFn = fitFn; this.everyFn = everyFn;
    this.a = new Layer(box, fitFn()); this.b = new Layer(box, fitFn());
    this.cur = null; this.timer = null; this.running = false; this.queue = []; this.lastId = '';
  }
  Show.prototype.start = function () {
    if (this.running) return;
    this.running = true;
    this.next();
  };
  Show.prototype.stop = function () {
    this.running = false;
    clearTimeout(this.timer);
    this.a.clear(); this.b.clear(); this.cur = null;
  };
  Show.prototype.refit = function () { this.a.setFit(this.fitFn()); this.b.setFit(this.fitFn()); };
  Show.prototype.pick = function () {
    var ids = photos.map(function (p) { return p.id; });
    if (!ids.length) return null;
    if (!this.queue.length) {
      this.queue = ids.slice();
      if (cfg.order === 'random') {
        for (var i = this.queue.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = this.queue[i]; this.queue[i] = this.queue[j]; this.queue[j] = t; }
        if (this.queue.length > 1 && this.queue[0] === this.lastId) this.queue.push(this.queue.shift());
      }
    }
    var id = this.queue.shift();
    while (id && !inArr(ids, id) && this.queue.length) id = this.queue.shift();  // usunięte w międzyczasie
    return inArr(ids, id) ? id : ids[0];
  };
  Show.prototype.next = function () {
    var self = this;
    clearTimeout(this.timer);
    if (!this.running) return;
    var id = this.pick();
    if (!id) { this.a.clear(); this.b.clear(); return; }
    getBlob(id).then(function (blob) {
      if (!self.running) return;
      if (!blob) { self.timer = setTimeout(function () { self.next(); }, 1000); return; }
      var layer = self.cur === self.a ? self.b : self.a;
      layer.load(URL.createObjectURL(blob), function (ok) {
        if (!self.running) return;
        if (ok) {
          layer.on(true);
          if (self.cur) self.cur.on(false);
          self.cur = layer;
          self.lastId = id;
        }
        self.timer = setTimeout(function () { self.next(); }, ok ? self.everyFn() * 1000 : 1000);
      });
    })['catch'](function () { self.timer = setTimeout(function () { self.next(); }, 5000); });
  };

  var cfg = loadCfg(), photos = [];

  function startKiosk() {
    var screen = $('screen');
    if (!screen) return;

    // pełny ekran ze zdjęciami
    var ov = document.createElement('div');
    ov.id = 'frame';
    ov.className = 'hidden';
    ov.innerHTML = '<div id="fr-stage"></div><div id="fr-clock" class="hidden"><div id="fr-hm"></div><div id="fr-date"></div></div>' +
      '<div id="fr-empty" class="hidden">🖼 Brak zdjęć w ramce.<br><small>Dodaj je w Ustawieniach → „Ramka na zdjęcia”.</small></div>';
    document.body.appendChild(ov);
    var big = new Show($('fr-stage'), function () { return cfg.fit; }, function () { return cfg.interval; });

    // mała ramka w pasie kart
    var card = document.createElement('section');
    card.className = 'card hidden';
    card.id = 'card-frame';
    card.innerHTML = '<div class="fr-mini"></div>';
    var cards = $('cards');
    if (cards) cards.appendChild(card);
    var mini = new Show(card.firstChild, function () { return 'cover'; }, function () { return cfg.mini_interval; });

    var shown = false, manual = false, backUntil = Date.now() + cfg.back * 1000;  // po starcie najpierw kalendarz

    function busy() {  // kafelki, okna – użytkownik coś robi
      var apps = $('apps');
      return (apps && apps.className.indexOf('hidden') < 0) || !!document.querySelector('.kal-modal, .sup-modal');
    }
    function ringing() { var r = $('ring'); return !!(r && r.className.indexOf('hidden') < 0); }

    function show() {
      if (shown) return;
      shown = true;
      ov.className = '';
      document.documentElement.className += ' frame-on';
      $('fr-empty').className = photos.length ? 'hidden' : '';
      big.start();
      mini.stop();
      tickClock();
    }
    function hide() {
      manual = false;
      if (!shown) return;
      shown = false;
      ov.className = 'hidden';
      document.documentElement.className = document.documentElement.className.replace(/\s*frame-on/g, '');
      big.stop();
      updMini();
    }
    function showManual() {
      if (window.KalApps && KalApps.close) KalApps.close();
      manual = true;
      show();
    }
    function updMini() {
      var want = cfg.mini && photos.length > 0 && !shown;
      card.className = cfg.mini && photos.length ? 'card' : 'card hidden';
      if (want) mini.start(); else mini.stop();
    }
    function check() {
      var now = new Date();
      if (ringing()) {  // budzik / minutnik – po nim kalendarz
        backUntil = Math.max(backUntil, Date.now() + cfg.back * 1000);
        hide();
        return;
      }
      if (manual) return;
      var logged = !window.KalKiosk || KalKiosk.loggedIn();
      var want = logged && scheduled(cfg, now) && photos.length > 0 && Date.now() > backUntil && !busy() && !document.hidden;
      if (want) show(); else if (shown) hide();
    }

    // zegar w rogu (przesuwany co minutę o kilka pikseli – ochrona ekranu)
    var lastMin = -1;
    function tickClock() {
      var box = $('fr-clock');
      if (!shown || cfg.clock === 'none') { box.className = 'hidden'; return; }
      var d = new Date();
      box.className = 'c-' + cfg.clock;
      $('fr-hm').innerHTML = pad(d.getHours()) + ':' + pad(d.getMinutes());
      $('fr-date').innerHTML = cfg.clock_date ? DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS_GEN[d.getMonth()] : '';
      if (d.getMinutes() !== lastMin) {
        lastMin = d.getMinutes();
        var tr = 'translate(' + Math.round(Math.random() * 16 - 8) + 'px,' + Math.round(Math.random() * 16 - 8) + 'px)';
        box.style.webkitTransform = box.style.transform = tr;
      }
    }

    // dotknięcie ramki -> kalendarz na chwilę (kolejne dotknięcia kalendarza przedłużają)
    ov.addEventListener('click', function (ev) {
      ev.stopPropagation();
      ev.preventDefault();
      backUntil = Date.now() + cfg.back * 1000;
      hide();
    });
    document.addEventListener('click', function () {
      if (!shown && Date.now() < backUntil + 1000) backUntil = Math.max(backUntil, Date.now() + cfg.back * 1000);
    }, true);
    // mała ramka: dotknięcie -> pełny ekran
    card.addEventListener('click', function (ev) { ev.stopPropagation(); showManual(); });

    // kafelek „Ramka” wśród kafelków (apps.js buduje je przy każdym otwarciu)
    var apps = $('apps');
    if (apps && window.MutationObserver) new MutationObserver(function () {
      var grid = apps.querySelector('.ap-tiles');
      if (!grid || grid.querySelector('.ap-tile-frame') || !cfg.tile || !photos.length) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ap-btn ap-tile ap-tile-frame';
      b.innerHTML = '<span class="ap-ico">🖼</span><span class="ap-name">Ramka</span><span class="ap-sub">' +
        photos.length + ' ' + plural(photos.length, 'zdjęcie', 'zdjęcia', 'zdjęć') + '</span>';
      b.onclick = function (ev) { ev.stopPropagation(); showManual(); };
      grid.insertBefore(b, grid.querySelector('.ap-tile-set'));
    }).observe(apps, { childList: true });

    function reload() {
      return allMeta().then(function (list) {
        photos = list;
        if (shown) $('fr-empty').className = photos.length ? 'hidden' : '';
        if (shown && !photos.length) { big.stop(); }
        else if (shown && !big.running) big.start();
        updMini();
        check();
      })['catch'](function () {});
    }
    view = {
      shown: false,
      reload: reload,
      showManual: showManual,
      hide: hide,
      applyCfg: function () { cfg = loadCfg(); big.refit(); tickClock(); updMini(); check(); }
    };
    Object.defineProperty(view, 'shown', { get: function () { return shown; } });

    setInterval(function () { check(); tickClock(); }, 1000);

    // zdjęcia wysłane z innego urządzenia: klucz publiczny na serwer, co 10 min sprawdź skrzynkę
    var keySent = false, inboxBusy = false, sentCount = -1;
    function toast(t) {
      var d = document.createElement('div');
      d.className = 'fr-toast';
      d.innerHTML = t;
      document.body.appendChild(d);
      setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 12000);
    }
    function inbox() {
      if (inboxBusy || !cryptoOk() || !window.KalKiosk || !KalKiosk.loggedIn()) return;
      inboxBusy = true;
      var got = 0, removed = 0, keys;
      myKeys().then(function (k) {
        keys = k;
        if (keySent && sentCount === photos.length) return [200];
        // klucz publiczny + sama liczba zdjęć w ramce (do statystyk) – tylko gdy się zmieniła
        return srv('POST', '/api/frame/key', { pub: k.pub, photos: photos.length });
      }).then(function (r) {
        if (r[0] === 200 && !(keySent && sentCount === photos.length)) { keySent = true; sentCount = photos.length; }
        return srv('GET', '/api/frame/inbox?_=' + Date.now());
      }).then(function (r) {
        var items = r[0] === 200 ? r[1].items || [] : [], i = 0;
        function one() {
          if (i >= items.length) return null;
          var id = items[i++].id;
          return srv('GET', '/api/frame/inbox/' + id).then(function (p) {
            if (p[0] !== 200) return null;
            return unseal(keys.priv, p[1]).then(function (ph) {
              if (ph && ph.cmd === 'delete') {  // zdalne usuwanie (też zaszyfrowane – serwer nie wie, co to jest)
                return allMeta().then(function (list) {
                  var want = {}, ids = [];
                  (ph.rids || []).forEach(function (r) { want[r] = 1; });
                  list.forEach(function (m) { if (ph.all || (m.rid && want[m.rid])) ids.push(m.id); });
                  removed += ids.length;
                  return ids.length ? frameApi('POST', '/api/frame/photos/delete', ph.all ? { all: true } : { ids: ids }) : [200];
                }).then(function () { return [204]; });
              }
              return frameApi('POST', '/api/frame/photos', ph);
            }).then(function (res) {
              if (res[0] === 200) got++;
              else if (res[0] === 507) { i = items.length; return 'stop'; }  // brak miejsca – zostaw na serwerze
              return null;
            }, function () { return null; });  // nie da się odszyfrować (np. stary klucz) – i tak usuń
          }).then(function (st) {
            if (st === 'stop') return null;
            return srv('POST', '/api/frame/inbox/' + id + '/delete', {});
          }).then(one);
        }
        return one();
      }).then(function () {
        inboxBusy = false;
        if (got || removed) {
          reload();
          toast(got ? '🖼 Nowe zdjęcia w ramce: <b>' + got + '</b>' : '🗑 Usunięto zdjęcia z ramki: <b>' + removed + '</b>');
        }
      }, function () { inboxBusy = false; });
    }
    setTimeout(inbox, 8000);
    setInterval(inbox, 10 * 60000);
    // zmiany z ustawień (inna karta / powrót z ustawień) – nowe zdjęcia i ustawienia ramki
    window.addEventListener('storage', function (ev) {
      if (ev.key === VER_KEY || ev.key === CFG_KEY) { view.applyCfg(); reload(); }
    });
    document.addEventListener('visibilitychange', check);
    reload().then(function () {
      if (/#ramka$/.test(location.hash)) {  // „Podgląd” z ustawień
        if (history.replaceState) history.replaceState(null, '', location.pathname);
        showManual();
      }
    });
  }

  // ───────────────────────── sekcja w ustawieniach (telefon i komputer) ─────────────────────────

  function api(method, path, body) {  // ten sam kształt co w APK, ale liczy przeglądarka (bez serwera)
    return Promise.resolve().then(function () { return frameApi(method, path, body || {}); })
      .then(function (r) { return r; }, function (e) { return [500, { message: (e && e.message) || 'Błąd ramki.' }]; });
  }

  // zdjęcie -> JPEG (max 1920 px) + miniatura; liczone w przeglądarce, która wybrała plik
  function decode(file) {
    function viaImg() {
      return new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(file), img = new Image();
        img.onload = function () { resolve({ src: img, w: img.naturalWidth, h: img.naturalHeight, done: function () { URL.revokeObjectURL(url); } }); };
        img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('format')); };
        img.src = url;
      });
    }
    if (!window.createImageBitmap) return viaImg();
    return createImageBitmap(file, { imageOrientation: 'from-image' }).then(function (bm) {
      return { src: bm, w: bm.width, h: bm.height, done: function () { if (bm.close) bm.close(); } };
    }, viaImg);
  }
  function jpeg(im, max, q) {
    var k = Math.min(1, max / Math.max(im.w, im.h)), w = Math.max(1, Math.round(im.w * k)), h = Math.max(1, Math.round(im.h * k));
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(im.src, 0, 0, w, h);
    return { data: c.toDataURL('image/jpeg', q), w: w, h: h };
  }
  function prepare(file) {
    return decode(file).then(function (im) {
      try {
        var big = jpeg(im, 1920, 0.85);
        if (big.data.length > 1700000) big = jpeg(im, 1920, 0.7);   // limit mini serwera: 2 MB na zapytanie
        if (big.data.length > 1700000) big = jpeg(im, 1440, 0.7);
        var th = jpeg(im, 240, 0.7);
        return { name: file.name, data: big.data, thumb: th.data, w: big.w, h: big.h };
      } finally { im.done(); }
    });
  }

  function addSection() {
    var content = $('content'), tilesBox = $('ap-tiles');
    if (!content || $('frame-box')) return;
    var sec = document.createElement('section');
    sec.id = 'frame-box';
    var opt = function (vals, labels) { return vals.map(function (v, i) { return '<option value="' + v + '">' + labels[i] + '</option>'; }).join(''); };
    var sec2 = function (s) { return s < 60 ? s + ' s' : s < 3600 ? (s / 60) + ' min' : (s / 3600) + ' h'; };
    sec.innerHTML =
      '<h2>🖼 Ramka na zdjęcia</h2>' +
      '<p class="hint">Kalendarz może w wybranych godzinach pokazywać Twoje zdjęcia na całym ekranie. ' +
      'Dotknięcie ekranu wraca na chwilę do kalendarza.</p>' +
      '<p class="hint fr-local">📱 <b>Zdjęcia i ustawienia ramki są zapisane tylko w tej przeglądarce na tym urządzeniu</b> ' +
      '– nie wysyłamy ich na serwer. Dodaj je więc <b>na telefonie, na którym działa kalendarz</b> (otwórz tam ustawienia). ' +
      'Zdjęcia dodane na komputerze zostaną na komputerze.</p>' +
      '<div id="fr-count" class="hint"></div>' +
      '<div class="fr-add">' +
      '<label class="kal-btn kal-primary filebtn">📂 Dodaj zdjęcia' +
      '<input type="file" id="fr-file" accept="image/*" multiple></label> ' +
      '<button type="button" class="kal-btn" id="fr-show">▶ Podgląd</button>' +
      '</div>' +
      '<div id="fr-drop">…albo przeciągnij zdjęcia tutaj</div>' +
      '<div id="fr-prog" class="hint"></div>' +
      '<div id="fr-send-box" class="hidden">' +
      '<h3 class="sub">📤 Wyślij zdjęcia na inne urządzenie</h3>' +
      '<p class="hint">Np. z komputera albo swojego telefonu – na kalendarz u rodziców. Zdjęcia są <b>szyfrowane w tej przeglądarce</b> ' +
      'kluczem wybranego urządzenia: serwer przechowuje tylko zaszyfrowaną paczkę, której nie umie otworzyć, i usuwa ją zaraz po odebraniu ' +
      '(najpóźniej po 2 dniach). Urządzenie pobiera je, gdy kalendarz jest włączony – zwykle w ciągu 10 minut.</p>' +
      '<div id="fr-devs"></div>' +
      '<label class="kal-btn kal-primary filebtn" id="fr-send-btn">📤 Wybierz zdjęcia do wysłania' +
      '<input type="file" id="fr-send-file" accept="image/*" multiple></label>' +
      '<div id="fr-send-prog" class="hint"></div>' +
      '</div>' +
      '<div id="fr-thumbs"></div>' +
      '<button type="button" class="kal-btn kal-link hidden" id="fr-more"></button>' +
      '<div class="fr-sel-row"><button type="button" class="kal-btn hidden" id="fr-sel">☑ Zaznacz</button>' +
      '<button type="button" class="kal-btn hidden" id="fr-sel-del"></button>' +
      '<button type="button" class="kal-btn hidden" id="fr-clear">Usuń wszystkie zdjęcia</button></div>' +
      '<h3 class="sub">Kiedy pokazywać</h3>' +
      '<label class="check"><input type="checkbox" id="fr-schedule"> Włączaj ramkę sama w godzinach:</label>' +
      '<div id="fr-ranges"></div>' +
      '<button type="button" class="kal-btn" id="fr-range-add">+ Dodaj godziny</button>' +
      '<p class="hint">Zakres przez północ (np. 22:00–6:00) też działa. Poza tymi godzinami ramkę włączysz kafelkiem „Ramka”.</p>' +
      '<label>Po dotknięciu ekranu kalendarz widać przez<select id="fr-back">' + opt(BACKS, BACKS.map(sec2)) + '</select></label>' +
      '<h3 class="sub">Wygląd</h3>' +
      '<div class="row"><label>Zmiana zdjęcia co<select id="fr-interval">' + opt(INTERVALS, INTERVALS.map(sec2)) + '</select></label>' +
      '<label>Kolejność<select id="fr-order">' + opt(['random', 'seq'], ['losowo', 'po kolei (od najstarszego)']) + '</select></label></div>' +
      '<label>Dopasowanie<select id="fr-fit">' + opt(['blur', 'contain', 'cover'],
        ['całe zdjęcie na rozmytym tle', 'całe zdjęcie na czarnym tle', 'wypełnij ekran (przytnij brzegi)']) + '</select></label>' +
      '<label>Godzina na zdjęciach<select id="fr-clock">' + opt(CORNERS,
        ['nie pokazuj', 'prawy dolny róg', 'lewy dolny róg', 'prawy górny róg', 'lewy górny róg']) + '</select></label>' +
      '<label class="check"><input type="checkbox" id="fr-clock-date"> …razem z dniem tygodnia i datą</label>' +
      '<h3 class="sub">Na kalendarzu</h3>' +
      '<label class="check"><input type="checkbox" id="fr-tile"> Kafelek „Ramka” – włącza zdjęcia ręcznie</label>' +
      '<label class="check"><input type="checkbox" id="fr-mini"> Mała ramka na ekranie głównym (karta jak „Odbiór śmieci”)</label>' +
      '<label>Mała ramka – zmiana zdjęcia co<select id="fr-mini-interval">' + opt(INTERVALS, INTERVALS.map(sec2)) + '</select></label>' +
      '<span id="fr-saved" class="hint"></span>';
    var anchor = tilesBox;
    while (anchor && anchor.tagName !== 'SECTION') anchor = anchor.parentNode;
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(sec, anchor);
    else content.appendChild(sec);

    var C = clean(null), items = [], showAll = false, loaded = false;

    function flash(t, bad) { if (window.KalFlash) KalFlash(t, bad); }
    function renderRanges() {
      var box = $('fr-ranges');
      box.innerHTML = '';
      C.ranges.forEach(function (r, i) {
        var row = document.createElement('div');
        row.className = 'fr-range';
        row.innerHTML = '<div class="row"><label>od<input type="time" value="' + r.from + '"></label>' +
          '<label>do<input type="time" value="' + r.to + '"></label>' +
          '<button type="button" class="kal-btn fr-x" title="Usuń">✕</button></div><div class="fr-days"></div>';
        var ins = row.querySelectorAll('input');
        ins[0].onchange = function () { if (hhmm(this.value)) { r.from = this.value; changed(); } };
        ins[1].onchange = function () { if (hhmm(this.value)) { r.to = this.value; changed(); } };
        row.querySelector('.fr-x').onclick = function () { C.ranges.splice(i, 1); renderRanges(); changed(); };
        var days = row.querySelector('.fr-days');
        DAY_ORDER.forEach(function (d) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'fr-day' + (inArr(r.days, d) ? ' on' : '');
          b.innerHTML = DAY_SHORT[d];
          b.onclick = function () {
            if (inArr(r.days, d)) r.days = r.days.filter(function (x) { return x !== d; });
            else { r.days.push(d); r.days.sort(); }
            b.className = 'fr-day' + (inArr(r.days, d) ? ' on' : '');
            changed();
          };
          days.appendChild(b);
        });
        box.appendChild(row);
      });
      $('fr-range-add').style.display = C.ranges.length >= 8 ? 'none' : '';
    }
    function fill() {
      $('fr-schedule').checked = C.schedule;
      $('fr-back').value = String(C.back);
      $('fr-interval').value = String(C.interval);
      $('fr-order').value = C.order;
      $('fr-fit').value = C.fit;
      $('fr-clock').value = C.clock;
      $('fr-clock-date').checked = C.clock_date;
      $('fr-tile').checked = C.tile;
      $('fr-mini').checked = C.mini;
      $('fr-mini-interval').value = String(C.mini_interval);
      renderRanges();
    }
    var saveTimer = null;
    function changed() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function () {
        api('POST', '/api/frame', { config: C }).then(function (r) {
          if (r[0] !== 200) { flash(r[1].message || 'Nie udało się zapisać ramki.', true); return; }
          $('fr-saved').innerHTML = '✓ Zapisano';
          setTimeout(function () { $('fr-saved').innerHTML = ''; }, 2000);
        });
      }, 400);
    }
    function bind(id, key, num) {
      $(id).onchange = function () { C[key] = this.type === 'checkbox' ? this.checked : num ? +this.value : this.value; changed(); };
    }
    bind('fr-schedule', 'schedule'); bind('fr-back', 'back', 1); bind('fr-interval', 'interval', 1);
    bind('fr-order', 'order'); bind('fr-fit', 'fit'); bind('fr-clock', 'clock'); bind('fr-clock-date', 'clock_date');
    bind('fr-tile', 'tile'); bind('fr-mini', 'mini'); bind('fr-mini-interval', 'mini_interval', 1);
    $('fr-range-add').onclick = function () {
      C.ranges.push({ from: '20:00', to: '23:00', days: [0, 1, 2, 3, 4, 5, 6] });
      renderRanges(); changed();
    };

    function renderThumbs(total, bytes) {
      $('fr-count').innerHTML = total ? 'W ramce na tym urządzeniu: <b>' + total + '</b> ' + plural(total, 'zdjęcie', 'zdjęcia', 'zdjęć') + ' (' + mb(bytes) + ').' : 'Ramka na tym urządzeniu jest pusta – dodaj zdjęcia.';
      if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(function (e) {
        if (e && e.quota && e.usage !== undefined) $('fr-count').innerHTML += ' <span class="fr-free">Wolne miejsce dla kalendarza w przeglądarce: ~' + mb(Math.max(0, e.quota - e.usage)) + '.</span>';
      }, function () {});
      var box = $('fr-thumbs'), list = showAll ? items : items.slice(0, 24);
      box.innerHTML = '';
      list.forEach(function (it) {
        var d = document.createElement('div');
        d.className = 'fr-th';
        d.title = it.name;
        d.className = 'fr-th' + (selMode ? ' sel' : '') + (sel[it.id] ? ' on' : '');
        d.innerHTML = (it.thumb ? '<img src="' + it.thumb + '" alt="">' : '<span>🖼</span>') + '<button type="button" title="Usuń">✕</button>';
        if (selMode) d.onclick = function () { sel[it.id] = !sel[it.id]; renderThumbs(items.length, bytesOf()); };
        d.querySelector('button').onclick = function (ev) {
          ev.stopPropagation();
          api('POST', '/api/frame/photos/delete', { ids: [it.id] }).then(function (r) {
            if (r[0] === 200) loadPhotos(); else flash(r[1].message || 'Nie udało się usunąć.', true);
          });
        };
        box.appendChild(d);
      });
      var more = $('fr-more');
      more.className = items.length > 24 && !showAll ? 'kal-btn kal-link' : 'kal-btn kal-link hidden';
      more.innerHTML = 'Pokaż wszystkie (' + items.length + ')';
      $('fr-clear').className = items.length ? 'kal-btn' : 'kal-btn hidden';
      var n = Object.keys(sel).filter(function (k) { return sel[k]; }).length;
      $('fr-sel').className = items.length ? 'kal-btn' : 'kal-btn hidden';
      $('fr-sel').innerHTML = selMode ? 'Anuluj zaznaczanie' : '☑ Zaznacz';
      $('fr-sel-del').className = selMode ? 'kal-btn kal-danger' : 'kal-btn hidden';
      $('fr-sel-del').innerHTML = 'Usuń zaznaczone (' + n + ')';
      $('fr-sel-del').disabled = !n;
    }
    var selMode = false, sel = {};
    function bytesOf() { return items.reduce(function (a, b) { return a + (b.size || 0); }, 0); }
    $('fr-sel').onclick = function () { selMode = !selMode; sel = {}; if (selMode) showAll = true; renderThumbs(items.length, bytesOf()); };
    $('fr-sel-del').onclick = function () {
      var ids = Object.keys(sel).filter(function (k) { return sel[k]; });
      if (!ids.length || !confirm('Usunąć zaznaczone zdjęcia (' + ids.length + ') z ramki na tym urządzeniu?')) return;
      api('POST', '/api/frame/photos/delete', { ids: ids }).then(function () { selMode = false; sel = {}; loadPhotos(); });
    };
    $('fr-more').onclick = function () { showAll = true; renderThumbs(items.length, items.reduce(function (a, b) { return a + (b.size || 0); }, 0)); };
    $('fr-clear').onclick = function () {
      if (!confirm('Usunąć wszystkie zdjęcia z ramki na tym urządzeniu?')) return;
      api('POST', '/api/frame/photos/delete', { all: true }).then(function () { loadPhotos(); });
    };
    function loadPhotos() {
      return api('GET', '/api/frame/photos').then(function (r) {
        if (r[0] !== 200) return;
        items = r[1].items || [];
        renderThumbs(r[1].count || 0, r[1].bytes || 0);
      });
    }

    var busyUp = false;
    function upload(files) {
      files = [].slice.call(files || []).filter(function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|heic)$/i.test(f.name); });
      if (!files.length || busyUp) return;
      busyUp = true;
      // poproś przeglądarkę, żeby nie usuwała zdjęć przy braku miejsca (Chrome/Safari – bez pytania użytkownika lub z jednym pytaniem)
      try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
      var ok = 0, bad = [], i = 0, prog = $('fr-prog');
      function step() {
        if (i >= files.length) {
          busyUp = false;
          prog.innerHTML = '✓ Dodano ' + ok + ' ' + plural(ok, 'zdjęcie', 'zdjęcia', 'zdjęć') +
            (bad.length ? '. Nie udało się: ' + esc(bad.slice(0, 5).join(', ')) + (bad.length > 5 ? '…' : '') +
              (bad.some(function (n) { return /\.heic$/i.test(n); }) ? ' (HEIC z iPhone’a – zapisz je jako JPG)' : '') : '') + '.';
          loadPhotos();
          return;
        }
        var f = files[i++];
        prog.innerHTML = '⏳ Dodawanie ' + i + ' z ' + files.length + '…';
        prepare(f).then(function (ph) {
          return api('POST', '/api/frame/photos', ph);
        }).then(function (r) {
          if (r[0] === 200) ok++;
          else {
            bad.push(f.name);
            if ((r[0] === 400 && /już/.test(r[1].message || '')) || r[0] === 507) { i = files.length; flash(r[1].message, true); }
          }
        }, function () { bad.push(f.name); }).then(function () {
          if (i % 10 === 0) loadPhotos();
          setTimeout(step, 30);
        });
      }
      step();
    }
    $('fr-file').onchange = function () { upload(this.files); this.value = ''; };
    var drop = $('fr-drop');
    if (drop) {
      ['dragenter', 'dragover'].forEach(function (n) { sec.addEventListener(n, function (ev) { ev.preventDefault(); drop.className = 'over'; }); });
      sec.addEventListener('dragleave', function (ev) { if (ev.target === sec || ev.target === drop) drop.className = ''; });
      sec.addEventListener('drop', function (ev) { ev.preventDefault(); drop.className = ''; upload(ev.dataTransfer && ev.dataTransfer.files); });
    }
    $('fr-show').onclick = function () { location.href = '/#ramka'; };

    // ---- wysyłanie na inne urządzenie ----
    var devs = [], pick = {}, open = {}, rsel = {};
    // panel zdalnego usuwania: miniatury zdjęć wysłanych z TEJ przeglądarki na urządzenie d
    function sendCmd(d, cmd) {
      return seal(d.pub, cmd).then(function (pkg) {
        pkg.device_id = d.id;
        return srv('POST', '/api/frame/send', pkg);
      });
    }
    function renderRemote(d, panel) {
      if (!open[d.id]) { panel.className = 'fr-remote hidden'; return; }
      panel.className = 'fr-remote';
      sentAll().then(function (all) {
        var mine = all.filter(function (s) { return s.dev === d.id; }), selN = 0;
        rsel[d.id] = rsel[d.id] || {};
        var S = rsel[d.id];
        panel.innerHTML = '<p class="hint">Zdjęcia wysłane <b>z tej przeglądarki</b> na „' + esc(d.name) + '” (' + mine.length + '). ' +
          'Dotknij, aby zaznaczyć. Usunięcie dotrze na urządzenie tak jak zdjęcia – zaszyfrowane, zwykle do 10 minut.</p>' +
          '<div class="fr-rthumbs"></div><div class="fr-sel-row">' +
          '<button type="button" class="kal-btn kal-danger fr-rdel"></button>' +
          '<button type="button" class="kal-btn fr-rall">Usuń wszystkie zdjęcia z ramki tego urządzenia</button>' +
          (d.pending ? '<button type="button" class="kal-btn fr-rcancel">Anuluj nieodebrane (' + d.pending + ')</button>' : '') + '</div>';
        var grid = panel.querySelector('.fr-rthumbs');
        mine.forEach(function (s) {
          if (S[s.id]) selN++;
          var t = document.createElement('div');
          t.className = 'fr-th sel' + (S[s.id] ? ' on' : '');
          t.title = s.name + ' · wysłane ' + new Date(s.at).toLocaleDateString('pl-PL');
          t.innerHTML = s.thumb ? '<img src="' + s.thumb + '" alt="">' : '<span>🖼</span>';
          t.onclick = function () { S[s.id] = !S[s.id]; renderRemote(d, panel); };
          grid.appendChild(t);
        });
        if (!mine.length) grid.innerHTML = '<p class="hint">Z tej przeglądarki nic jeszcze nie wysłano na to urządzenie.</p>';
        var del = panel.querySelector('.fr-rdel');
        del.innerHTML = 'Usuń zaznaczone z urządzenia (' + selN + ')';
        del.disabled = !selN;
        del.onclick = function () {
          var pickd = mine.filter(function (s) { return S[s.id]; });
          if (!confirm('Usunąć ' + pickd.length + ' ' + plural(pickd.length, 'zdjęcie', 'zdjęcia', 'zdjęć') + ' z ramki na „' + d.name + '”?')) return;
          sendCmd(d, { cmd: 'delete', rids: pickd.map(function (s) { return s.rid; }) }).then(function (r) {
            if (r[0] !== 200) { flash(r[1].message || 'Nie udało się.', true); return; }
            rsel[d.id] = {};
            sentDel(pickd.map(function (s) { return s.id; })).then(function () { renderRemote(d, panel); });
            flash('Polecenie usunięcia wysłane – urządzenie usunie zdjęcia, gdy je odbierze (zwykle do 10 minut).');
          });
        };
        panel.querySelector('.fr-rall').onclick = function () {
          if (!confirm('Usunąć WSZYSTKIE zdjęcia z ramki na „' + d.name + '” – także te dodane na nim samym?')) return;
          sendCmd(d, { cmd: 'delete', all: true }).then(function (r) {
            if (r[0] !== 200) { flash(r[1].message || 'Nie udało się.', true); return; }
            sentDel(mine.map(function (s) { return s.id; })).then(function () { renderRemote(d, panel); });
            flash('Polecenie wysłane – urządzenie wyczyści ramkę, gdy je odbierze (zwykle do 10 minut).');
          });
        };
        var cancel = panel.querySelector('.fr-rcancel');
        if (cancel) cancel.onclick = function () {
          srv('POST', '/api/frame/pending/' + d.id + '/delete', {}).then(function (r) {
            if (r[0] !== 200) { flash(r[1].message || 'Nie udało się.', true); return; }
            flash('Anulowano ' + (r[1].deleted || 0) + ' – usunięte z serwera, zanim urządzenie je pobrało.');
            loadDevs();
          });
        };
      });
    }
    function ago(ts) {
      if (!ts) return 'nigdy';
      var m = Math.round((Date.now() / 1000 - ts) / 60);
      return m < 2 ? 'teraz' : m < 60 ? m + ' min temu' : m < 1440 ? Math.round(m / 60) + ' godz. temu' : Math.round(m / 1440) + ' dni temu';
    }
    function renderDevs() {
      var box = $('fr-devs');
      box.innerHTML = '';
      var others = devs.filter(function (d) { return !d.current; });
      if (!others.length) {
        box.innerHTML = '<p class="hint">Brak innych zalogowanych urządzeń. Zaloguj kalendarz na urządzeniu, na które chcesz wysyłać zdjęcia.</p>';
        $('fr-send-btn').className = 'kal-btn kal-primary filebtn hidden';
        return;
      }
      others.forEach(function (d) {
        var row = document.createElement('div');
        row.className = 'fr-dev' + (d.pub ? '' : ' off');
        row.innerHTML = '<label class="check"><input type="checkbox"' + (d.pub ? '' : ' disabled') + (pick[d.id] ? ' checked' : '') + '> ' +
          '<b>' + esc(d.name) + '</b> <span class="hint">· aktywne ' + ago(d.last_seen) +
          (d.pending ? ' · czeka ' + d.pending + ' ' + plural(d.pending, 'zdjęcie', 'zdjęcia', 'zdjęć') : '') +
          (d.pub ? '' : ' · nie odbiera jeszcze zdjęć – ma starszą wersję kalendarza. Zaktualizuje się sam w nocy (3:30–4:00) ' +
            'albo od razu: na tym urządzeniu ⚙ Ustawienia → „↻ Odśwież aplikację”') + '</span></label>' +
          '<button type="button" class="kal-btn kal-link fr-ren" title="Zmień nazwę, żeby łatwiej rozpoznać urządzenie">✎ nazwa</button>' +
          (d.pub ? '<button type="button" class="kal-btn kal-link fr-man">🖼 Wysłane stąd / usuń</button>' : '') +
          '<div class="fr-remote hidden"></div>';
        row.querySelector('input').onchange = function () { pick[d.id] = this.checked; };
        var man = row.querySelector('.fr-man'), panel = row.querySelector('.fr-remote');
        if (man) man.onclick = function () {
          open[d.id] = !open[d.id];
          renderRemote(d, panel);
        };
        if (open[d.id]) renderRemote(d, panel);
        row.querySelector('.fr-ren').onclick = function () {
          var n = prompt('Nazwa urządzenia (np. „Kalendarz u mamy”):', d.name);
          if (!n) return;
          srv('POST', '/api/devices/' + d.id + '/rename', { name: n }).then(function (r) {
            if (r[0] === 200) { d.name = r[1].name; renderDevs(); } else flash(r[1].message || 'Nie udało się.', true);
          });
        };
        box.appendChild(row);
      });
      $('fr-send-btn').className = 'kal-btn kal-primary filebtn';
    }
    function loadDevs() {
      if (!cryptoOk()) return;
      srv('GET', '/api/frame/devices?_=' + Date.now()).then(function (r) {
        if (r[0] !== 200) return;
        devs = r[1].items || [];
        $('fr-send-box').className = '';
        renderDevs();
      });
    }
    var sending = false;
    $('fr-send-file').onchange = function () {
      var files = [].slice.call(this.files || []).filter(function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|heic)$/i.test(f.name); });
      this.value = '';
      var targets = devs.filter(function (d) { return pick[d.id] && d.pub && !d.current; });
      if (!targets.length) { flash('Zaznacz urządzenie, na które wysłać zdjęcia.', true); return; }
      if (!files.length || sending) return;
      if (files.length > 50) { flash('Naraz najwyżej 50 zdjęć – wysłano pierwsze 50.', true); files = files.slice(0, 50); }
      sending = true;
      var i = 0, ok = 0, bad = [], prog = $('fr-send-prog'), stop = '';
      function step() {
        if (i >= files.length || stop) {
          sending = false;
          prog.innerHTML = (ok ? '✓ Wysłano ' + ok + ' ' + plural(ok, 'zdjęcie', 'zdjęcia', 'zdjęć') + ' na ' +
            targets.map(function (d) { return esc(d.name); }).join(', ') + '. Pojawią się w ramce, gdy urządzenie je pobierze (zwykle do 10 minut).' : '') +
            (bad.length ? ' Nie udało się: ' + esc(bad.slice(0, 5).join(', ')) + (bad.length > 5 ? '…' : '') + '.' : '') +
            (stop ? ' ' + esc(stop) : '');
          loadDevs();
          return;
        }
        var f = files[i++];
        prog.innerHTML = '🔒 Szyfrowanie i wysyłanie ' + i + ' z ' + files.length + '…';
        prepare(f).then(function (ph) {
          var j = 0, sent = 0;
          ph.rid = rid();
          function to() {
            if (j >= targets.length) return sent;
            var d = targets[j++];
            return seal(d.pub, ph).then(function (pkg) {
              pkg.device_id = d.id;
              return srv('POST', '/api/frame/send', pkg);
            }).then(function (r) {
              if (r[0] === 200) {
                sent++;
                return sentPut({ id: d.id + ':' + ph.rid, dev: d.id, rid: ph.rid, name: ph.name, thumb: ph.thumb, at: Date.now() })
                  .then(function () { return r; }, function () { return r; });
              }
              return r;
            }).then(function (r) {
              if (r[0] === 200) { /* zapisane wyżej */ }
              else if (r[0] === 429 || r[0] === 507) stop = r[1].message || 'Limit wysyłania.';
              return stop ? sent : to();
            });
          }
          return to();
        }).then(function (sent) { if (sent) ok++; else bad.push(f.name); }, function () { bad.push(f.name); })
          .then(function () { setTimeout(step, 30); });
      }
      step();
    };

    // ładowanie, gdy ustawienia są już widoczne (na komputerze najpierw PIN)
    function tryLoad() {
      if (loaded) return;
      if (content.className.indexOf('hidden') >= 0) { setTimeout(tryLoad, 700); return; }
      api('GET', '/api/frame').then(function (r) {
        if (r[0] !== 200) { setTimeout(tryLoad, 2000); return; }
        loaded = true;
        C = clean(r[1].config);
        fill();
        loadPhotos();
        loadDevs();
      });
    }
    fill();
    tryLoad();
  }

  function init() { startKiosk(); addSection(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
