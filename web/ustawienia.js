/* Panel ustawień. ES5. Logowanie: token urządzenia (telefon) albo sesja z linku z maila (komputer). */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(ts) {
    if (!ts) return '–';
    var d = new Date(ts * 1000);
    return d.getDate() + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function flash(text, bad) {
    var f = $('flash');
    f.className = bad ? 'bad' : '';
    f.innerHTML = '';
    f.appendChild(document.createTextNode(text));
    clearTimeout(flash.t);
    if (!bad) flash.t = setTimeout(function () { f.className = 'hidden'; }, 4000);
  }

  window.KalFlash = flash;

  // Komunikat o zużytym linku – tylko gdy rzeczywiście trzeba się zalogować; parametr znika z adresu,
  // żeby odświeżenie / zakładka nie pokazywały go ponownie.
  var linkError = /[?&]blad=link/.test(location.search);
  if (linkError && history.replaceState) history.replaceState(null, '', location.pathname);

  function load() {
    KalAuth.api('GET', '/api/me', null, function (st, d) {
      if (st === 401) {
        if (linkError) { flash('Link wygasł lub był już użyty – zaloguj się ponownie.', true); linkError = false; }
        KalAuth.store('kal_token', null);
        $('content').className = 'hidden';
        $('who').innerHTML = '';
        KalAuth.open(load, { noCancel: true });
        return;
      }
      if (st !== 200) { flash(d.message || 'Błąd połączenia (' + st + ')', true); return; }
      $('content').className = '';
      // link z wersji mobilnej (/ustawienia#grafik, #frame-box) – przewiń do sekcji, gdy już się zbudowała
      if (/^#[a-z\-]+$/.test(location.hash)) setTimeout(function () {
        var t = document.getElementById(location.hash.slice(1));
        if (t && t.scrollIntoView) t.scrollIntoView();
      }, 700);
      $('who').innerHTML = '';
      $('who').appendChild(document.createTextNode('Zalogowano: ' + d.email +
        (d.valid_until ? ' · konto aktywne do ' + fmt(d.valid_until).split(' ')[0] + ' (przedłuża się po kliknięciu w mailu „Czy nadal korzystasz?”)' : '')));
      $('place').value = d.place || '';
      $('lat').value = d.lat;
      $('lon').value = d.lon;
      $('theme').value = d.theme || 'dark';
      $('refresh').value = String(d.refresh_minutes);
      if ($('refresh').value !== String(d.refresh_minutes)) $('refresh').value = '60';
      $('notif').value = d.notifications_url || '';
      var pollSel = $('notif-poll'), minPoll = d.poll_min || 3;
      for (var pi = pollSel.options.length - 1; pi >= 0; pi--)  // krótsze niż limit – tylko dla administratora
        if (+pollSel.options[pi].value < minPoll) pollSel.remove(pi);
      pollSel.value = String(d.notif_poll_seconds || 60);
      $('notif-sound').checked = d.notif_sound !== false;
      fillDisplay(d.display || {});
      warnArea();
      renderDevices(d.devices || []);
      $('admin-box').className = d.is_admin ? '' : 'hidden';
      renderGarbage(d);
      loadHistory();
      if (window.KalSetApps) KalSetApps.fill(d);
    });
  }

  // ---------- ostrzeżenia IMGW: jaki obszar i ile ostrzeżeń teraz ----------
  function warnArea() {
    var box = $('warn-area');
    if (!box) return;
    KalAuth.api('GET', '/api/warnings?_=' + Date.now(), null, function (st, d) {
      box.innerHTML = '';
      if (st !== 200 || !d.enabled) return;
      var n = (d.items || []).length;
      box.appendChild(document.createTextNode(d.area ? 'Obszar: ' + d.area + ' · ' +
        (n ? 'teraz ' + n + (n === 1 ? ' ostrzeżenie' : n < 5 ? ' ostrzeżenia' : ' ostrzeżeń') : 'teraz brak ostrzeżeń') : d.message || ''));
    });
  }

  // przycisk w „Ostrzeżenia IMGW” -> rozwiń Zaawansowane i pokaż wybór dźwięku i godziny ciszy
  if ($('warn-snd')) $('warn-snd').onclick = function () {
    var adv = $('adv-box'), t = $('snd-box');
    if (adv) adv.open = true;
    if (!t) return;
    try { t.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { t.scrollIntoView(); }
    t.className = 'row flash';
    setTimeout(function () { t.className = 'row'; }, 2500);
  };

  // ---------- wygląd ekranu ----------
  var D_NUM = ['clock_size', 'date_size', 'shift', 'night_from', 'night_to', 'night_level', 'sound_repeat', 'clock_weight',
    'quiet_from', 'quiet_to', 'hourly_count', 'hourly_step', 'names_size', 'cards_size', 'notif_minutes'];
  var D_BOOL = ['show_seconds', 'show_holiday', 'show_names', 'show_sun', 'show_garbage', 'show_notif', 'show_weather', 'show_forecast', 'show_hourly',
    'night_dim', 'night_clock_only', 'quiet', 'warn_meteo', 'warn_hydro', 'warn_sound', 'names_under_date'];
  (function buildSelects() {
    var pcts = [60, 70, 80, 90, 100, 110, 120, 130, 140, 150], sels = document.querySelectorAll('select.pct'), i, j;
    for (i = 0; i < sels.length; i++) for (j = 0; j < pcts.length; j++) {
      var o = document.createElement('option'); o.value = pcts[j]; o.text = pcts[j] + '%' + (pcts[j] === 100 ? ' (domyślnie)' : '');
      sels[i].appendChild(o);
    }
    var snd = KalSound.list();
    for (i = 0; i < snd.length; i++) {
      var os = document.createElement('option'); os.value = snd[i].id; os.text = snd[i].name; $('d-sound').appendChild(os);
    }
    var hs = document.querySelectorAll('select.hours');
    for (i = 0; i < hs.length; i++) for (j = 0; j < 24; j++) {
      var oh = document.createElement('option'); oh.value = j; oh.text = pad(j) + ':00';
      hs[i].appendChild(oh);
    }
  })();
  function fillDisplay(d) {
    var i;
    for (i = 0; i < D_NUM.length; i++) if (d[D_NUM[i]] !== undefined) $('d-' + D_NUM[i]).value = String(d[D_NUM[i]]);
    for (i = 0; i < D_BOOL.length; i++) $('d-' + D_BOOL[i]).checked = !!d[D_BOOL[i]];
    if (d.sound) $('d-sound').value = d.sound;
  }
  function readDisplay() {
    var out = {}, i;
    for (i = 0; i < D_NUM.length; i++) out[D_NUM[i]] = parseInt($('d-' + D_NUM[i]).value, 10);
    for (i = 0; i < D_BOOL.length; i++) out[D_BOOL[i]] = $('d-' + D_BOOL[i]).checked;
    out.sound = $('d-sound').value;
    return out;
  }

  // ---------- śmieci ----------
  var DAYS = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dmy(s) { var p = s.split('-'); var d = new Date(+p[0], p[1] - 1, +p[2]); return DAYS[d.getDay()] + ' ' + (+p[2]) + '.' + p[1] + '.' + p[0]; }

  var COLORS = { zmieszane: '#6b6b6b', plastik: '#f2c200', papier: '#2f6fd6', szklo: '#2e9e4f', bio: '#8b5a2b',
    gabaryty: '#a050c0', popiol: '#9a9a9a', elektro: '#e05a2b', platnosc: '#e8e8e8', inne: '#777' };
  var gData = null, gExpanded = false, hidden = [];
  function isHidden(label) { return hidden.indexOf(label.toLowerCase()) >= 0; }
  function dot(type) {
    var s = document.createElement('span');
    s.className = 'gdot';
    s.style.background = COLORS[type] || COLORS.inne;
    return s;
  }

  function renderGarbage(d) {
    gData = d;
    hidden = d.garbage_hidden || [];
    var list = d.garbage || [], t = today(), info = $('g-info');
    info.innerHTML = '';
    $('g-types').innerHTML = '';
    $('g-clear').className = list.length ? 'kal-btn' : 'kal-btn hidden';
    if (!list.length) {
      info.appendChild(document.createTextNode('Brak harmonogramu.'));
      $('g-list').innerHTML = ''; $('g-more').className = 'hidden';
      return;
    }
    var future = [], i;
    for (i = 0; i < list.length; i++) if (list[i].date >= t) future.push(list[i]);
    info.appendChild(document.createTextNode(
      (d.garbage_source ? d.garbage_source + ' · ' : '') + 'nadchodzących terminów: ' + future.length +
      ' · harmonogram do ' + dmy(list[list.length - 1].date)));

    // rodzaje odpadów – odznaczone nie pokazują się w kalendarzu
    var types = [], seen = {};
    for (i = 0; i < list.length; i++) {
      var k = list[i].label.toLowerCase();
      if (!seen[k]) { seen[k] = 1; types.push(list[i]); }
    }
    var head = document.createElement('div');
    head.className = 'hint';
    head.appendChild(document.createTextNode('Pokazuj w kalendarzu:'));
    $('g-types').appendChild(head);
    for (i = 0; i < types.length; i++) (function (it) {
      var lab = document.createElement('label'), cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !isHidden(it.label);
      cb.onchange = function () { toggleType(it.label, cb.checked); };
      lab.appendChild(cb);
      lab.appendChild(dot(it.type));
      lab.appendChild(document.createTextNode(it.label));
      $('g-types').appendChild(lab);
    })(types[i]);
    renderList(future);
  }

  function renderList(future) {
    var ul = $('g-list'), more = $('g-more'), LIMIT = 6;
    ul.innerHTML = '';
    var show = gExpanded ? future : future.slice(0, LIMIT);
    for (var i = 0; i < show.length; i++) {
      var li = document.createElement('li'), w = document.createElement('span');
      if (isHidden(show[i].label)) li.className = 'off';
      w.className = 'when';
      w.appendChild(document.createTextNode(dmy(show[i].date)));
      li.appendChild(w);
      li.appendChild(dot(show[i].type));
      li.appendChild(document.createTextNode(show[i].label));
      ul.appendChild(li);
    }
    if (future.length > LIMIT) {
      more.className = 'kal-btn kal-link';
      more.innerHTML = gExpanded ? '▲ Zwiń listę' : '▼ Pokaż wszystkie terminy (' + future.length + ')';
    } else more.className = 'hidden';
  }

  $('g-more').onclick = function () { gExpanded = !gExpanded; renderGarbage(gData); };

  function toggleType(label, visible) {
    var l = label.toLowerCase(), next = [];
    for (var i = 0; i < hidden.length; i++) if (hidden[i] !== l) next.push(hidden[i]);
    if (!visible) next.push(l);
    KalAuth.api('POST', '/api/garbage/hidden', { hidden: next }, function (st, d) {
      if (st === 200) {
        gData.garbage_hidden = d.hidden;
        renderGarbage(gData);
        flash(visible ? '„' + label + '” będzie widoczne w kalendarzu.' : '„' + label + '” ukryte w kalendarzu.');
        try { localStorage.removeItem('kal_synced'); } catch (e) {}
      } else flash('Nie udało się zapisać (' + st + ')', true);
    });
  }

  $('g-file').onchange = function () {
    var f = this.files && this.files[0], input = this;
    if (!f) return;
    if (!window.FileReader) { flash('Ta przeglądarka nie potrafi wczytać pliku – użyj komputera.', true); return; }
    var r = new FileReader();
    r.onload = function () { garbageImport(r.result, function () { input.value = ''; }); };
    r.onerror = function () { flash('Nie udało się odczytać pliku.', true); };
    r.readAsText(f, 'UTF-8');
  };

  function garbageImport(text, done) {
    flash('Wgrywam…');
    KalAuth.api('POST', '/api/garbage/import', { ics: text }, function (st, d) {
      if (done) done(st === 200);
      if (st === 200) {
        flash('Wgrano ' + d.imported + ' terminów (' + dmy(d.first) + ' – ' + dmy(d.last) + '). Kalendarz pokaże je po odświeżeniu.');
        try { localStorage.removeItem('kal_synced'); } catch (e) {}
        load();
      } else flash(d.message || 'Błąd wgrywania (' + st + ')', true);
    });
  }
  $('g-paste-go').onclick = function () {
    var t = $('g-paste').value.replace(/^\s+|\s+$/g, '');
    if (!t) { flash('Wklej listę terminów.', true); return; }
    garbageImport(t, function (ok) { if (ok) $('g-paste').value = ''; });
  };

  $('g-clear').onclick = function () {
    if (!confirm('Usunąć cały harmonogram odbioru śmieci?')) return;
    KalAuth.api('POST', '/api/garbage/clear', {}, function (st) {
      if (st === 200) { flash('Harmonogram usunięty.'); load(); } else flash('Błąd (' + st + ')', true);
    });
  };

  function renderDevices(list) {
    var ul = $('devices');
    ul.innerHTML = '';
    if (!list.length) { ul.innerHTML = '<li class="dd">Brak – ta przeglądarka jest zalogowana linkiem z e-maila.</li>'; return; }
    for (var i = 0; i < list.length; i++) (function (dev) {
      var li = document.createElement('li');
      var info = document.createElement('div');
      info.className = 'dn';
      info.appendChild(document.createTextNode(dev.name || 'Urządzenie'));
      if (dev.current) { var me = document.createElement('span'); me.className = 'me'; me.appendChild(document.createTextNode('  (to urządzenie)')); info.appendChild(me); }
      var dd = document.createElement('div');
      dd.className = 'dd';
      dd.appendChild(document.createTextNode('ostatnio: ' + fmt(dev.last_seen) + ' · dodane: ' + fmt(dev.created)));
      info.appendChild(dd);
      var b = document.createElement('button');
      b.className = 'kal-btn';
      b.type = 'button';
      b.appendChild(document.createTextNode('Wyloguj'));
      b.onclick = function () {
        if (!confirm('Wylogować „' + (dev.name || 'urządzenie') + '”? Kalendarz na nim pokaże prośbę o zalogowanie.')) return;
        KalAuth.api('POST', '/api/devices/' + dev.id + '/delete', {}, function (st) {
          if (dev.current) { KalAuth.store('kal_token', null); }
          if (st === 200) { flash('Urządzenie wylogowane.'); load(); } else flash('Nie udało się (' + st + ')', true);
        });
      };
      li.appendChild(info);
      li.appendChild(b);
      ul.appendChild(li);
    })(list[i]);
  }

  $('save').onclick = function () {
    var body = {
      place: $('place').value,
      lat: $('lat').value.replace(',', '.'),
      lon: $('lon').value.replace(',', '.'),
      theme: $('theme').value,
      refresh_minutes: $('refresh').value,
      notifications_url: $('notif').value,
      notif_poll_seconds: $('notif-poll').value,
      notif_sound: $('notif-sound').checked,
      display: readDisplay()
    };
    var info = $('save-info'), btn = $('save');
    function say(text, bad) {
      info.innerHTML = '';
      info.appendChild(document.createTextNode(text));
      info.className = bad ? 'bad' : '';
      clearTimeout(say.t);
      if (!bad) say.t = setTimeout(function () { info.className = 'gone'; }, 5000);
    }
    btn.disabled = true;
    say('Zapisuję…');
    KalAuth.api('POST', '/api/settings', body, function (st, d) {
      btn.disabled = false;
      if (st === 200) {
        say('✓ Zapisano');
        try { localStorage.removeItem('kal_synced'); } catch (e) {}
        if (window.KalSetApps) KalSetApps.save(function (ok) { if (ok) say('✓ Zapisano'); else say('✗ Kafelki nie zostały zapisane', true); });
      } else say('✗ ' + (d.message || 'Błąd zapisu (' + st + ')'), true);
    });
  };

  // wyszukiwanie miejscowości po nazwie – wygodne przy ustawianiu z komputera
  function findCity() {
    var q = $('city-q').value.replace(/^\s+|\s+$/g, ''), list = $('city-list');
    if (q.length < 2) { list.innerHTML = ''; return; }
    list.innerHTML = '<li class="none">Szukam…</li>';
    KalAuth.api('GET', '/api/geocode?q=' + encodeURIComponent(q), null, function (st, d) {
      list.innerHTML = '';
      if (st !== 200) { list.innerHTML = '<li class="none"></li>'; list.firstChild.appendChild(document.createTextNode('✗ ' + (d.message || 'Błąd (' + st + ')'))); return; }
      if (!d.results.length) { list.innerHTML = '<li class="none">Nic nie znaleziono – sprawdź pisownię.</li>'; return; }
      for (var i = 0; i < d.results.length; i++) (function (r) {
        var li = document.createElement('li'), sm = document.createElement('small');
        li.appendChild(document.createTextNode(r.name));
        sm.appendChild(document.createTextNode(r.info)); li.appendChild(sm);
        li.onclick = function () {
          $('place').value = r.name; $('lat').value = r.lat; $('lon').value = r.lon;
          list.innerHTML = ''; $('city-q').value = '';
          flash('Wybrano: ' + r.name + ' – kliknij Zapisz na dole strony.');
        };
        list.appendChild(li);
      })(d.results[i]);
    });
  }
  $('city-find').onclick = findCity;
  $('city-q').onkeydown = function (e) { if ((e.keyCode || e.which) === 13) { e.preventDefault(); findCity(); } };

  $('geo').onclick = function () {
    if (!navigator.geolocation) { flash('To urządzenie nie udostępnia lokalizacji.', true); return; }
    flash('Pobieram lokalizację…');
    navigator.geolocation.getCurrentPosition(function (p) {
      $('lat').value = p.coords.latitude.toFixed(4);
      $('lon').value = p.coords.longitude.toFixed(4);
      flash('Lokalizacja wpisana – wpisz nazwę miejscowości i kliknij Zapisz.');
    }, function () { flash('Nie udało się pobrać lokalizacji (brak zgody?).', true); }, { timeout: 15000 });
  };

  $('notif-test').onclick = function () {
    var out = $('notif-result'), b = this;
    out.innerHTML = 'Sprawdzam…';
    b.disabled = true;
    KalAuth.api('POST', '/api/notifications/test', { url: $('notif').value }, function (st, d) {
      b.disabled = false;
      out.innerHTML = '';
      if (st !== 200) { out.appendChild(document.createTextNode('✗ ' + (d.message || 'Błąd (' + st + ')'))); return; }
      var txt = '✓ Link działa – zdarzeń: ' + d.count + '.';
      if (d.items && d.items.length) txt += ' Najnowsze: ' + (d.items[0].ts ? fmt(d.items[0].ts) + ' – ' : '') + d.items[0].text;
      out.appendChild(document.createTextNode(txt + ' Kliknij „Zapisz”, żeby włączyć.'));
    });
  };

  // ---------- historia i filtr powiadomień ----------
  var nh = { items: [], kinds: [] }, nhExpanded = false;
  function txt(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.appendChild(document.createTextNode(text));
    return e;
  }
  function loadHistory() {
    KalAuth.api('GET', '/api/notifications/history?_=' + Date.now(), null, function (st, d) {
      if (st === 200) { nh = d; renderHistory(); }
    });
  }
  function renderHistory() {
    var box = $('nh-kinds'), ul = $('nh-list'), more = $('nh-more'), i, LIMIT = 15;
    box.innerHTML = ''; ul.innerHTML = '';
    if (!nh.kinds.length) {
      box.appendChild(txt('div', 'hint', 'Brak komunikatów w historii. Pojawią się, gdy kalendarz zacznie pobierać powiadomienia z linku.'));
      more.className = 'hidden';
      return;
    }
    box.appendChild(txt('div', 'hint', 'Pokazuj na kalendarzu:'));
    for (i = 0; i < nh.kinds.length; i++) (function (k) {
      var lab = txt('label', 'nh-kind' + (k.hidden ? ' off' : ''));
      var cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = !k.hidden;
      cb.onchange = function () { toggleKind(k.kind, cb.checked); };
      lab.appendChild(cb);
      lab.appendChild(txt('span', '', k.label));
      lab.appendChild(txt('span', 'nh-meta', ' · ' + k.count + '×' + (k.last ? ', ostatnio ' + fmt(k.last) : '')));
      box.appendChild(lab);
    })(nh.kinds[i]);
    var n = nhExpanded ? nh.items.length : Math.min(LIMIT, nh.items.length);
    for (i = 0; i < n; i++) {
      var it = nh.items[i], li = txt('li', it.hidden ? 'off' : '');
      li.appendChild(txt('span', 'when', fmt(it.ts)));
      li.appendChild(txt('span', '', it.text));
      if (it.hidden) li.appendChild(txt('span', 'nh-meta', ' (ukryte)'));
      ul.appendChild(li);
    }
    more.className = nh.items.length > LIMIT ? 'kal-btn kal-link' : 'hidden';
    more.innerHTML = nhExpanded ? 'Pokaż mniej' : 'Pokaż wszystkie (' + nh.items.length + ')';
  }
  function toggleKind(kind, visible) {
    var next = [], i;
    for (i = 0; i < nh.kinds.length; i++) {
      var k = nh.kinds[i];
      if (k.kind === kind ? !visible : k.hidden) next.push(k.kind);
    }
    KalAuth.api('POST', '/api/notifications/hidden', { hidden: next }, function (st) {
      if (st === 200) { flash(visible ? 'Ten rodzaj będzie widoczny.' : 'Ten rodzaj jest ukryty na kalendarzu.'); loadHistory(); }
      else flash('Nie udało się zapisać filtra.', true);
    });
  }
  $('nh-more').onclick = function () { nhExpanded = !nhExpanded; renderHistory(); };
  $('nh-refresh').onclick = loadHistory;
  $('nh-clear').onclick = function () {
    if (!confirm('Usunąć historię powiadomień? Filtr zostanie zachowany.')) return;
    KalAuth.api('POST', '/api/notifications/history/clear', {}, function (st) {
      if (st === 200) { flash('Historia wyczyszczona.'); loadHistory(); } else flash('Błąd.', true);
    });
  };

  $('sound-test').onclick = function () {
    KalSound.unlock();
    if (!KalSound.play($('d-sound').value, parseInt($('d-sound_repeat').value, 10))) flash('Ta przeglądarka nie obsługuje dźwięku.', true);
  };

  $('sendlink').onclick = function () {
    var b = this;
    b.disabled = true;
    flash('Wysyłam…');
    KalAuth.api('POST', '/api/auth/send-link', {}, function (st, d) {
      b.disabled = false;
      if (st === 200) flash('Link wysłany na ' + d.email + ' (ważny 30 minut). Sprawdź też spam.');
      else flash(d.message || 'Błąd wysyłki (' + st + ')', true);
    });
  };

  $('logout').onclick = function () {
    KalAuth.api('POST', '/api/logout', {}, function () {
      KalAuth.store('kal_token', null);
      location.href = '/';
    });
  };

  load();
})();
