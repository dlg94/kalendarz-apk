/* Dostęp tymczasowy dla gości (Smart Life): lista linków i okno tworzenia. Wspólne dla /ustawienia i /m. ES5.
   KalGuests.list(box, scenesFn) – rysuje listę w box; KalGuests.create(scenes, onDone) – okno „Nowy dostęp”. */
var KalGuests = (function () {
  'use strict';
  var CSS = '.kg-modal{position:fixed;left:0;top:0;right:0;bottom:0;background:rgba(0,0,0,.6);z-index:9999;overflow:auto}' +
    '.kg-box{max-width:440px;margin:20px auto;background:#23242a;color:#eee;border-radius:14px;padding:16px;font:15px system-ui,Arial,sans-serif}' +
    '.kg-box h3{margin:0 0 10px}.kg-box label{display:block;margin:8px 0 3px;font-size:13px;opacity:.85}' +
    '.kg-box input,.kg-box select{width:100%;box-sizing:border-box;padding:8px;border-radius:8px;border:1px solid #555;background:#15161a;color:#eee;font:inherit}' +
    '.kg-row{display:flex;gap:8px}.kg-row>div{flex:1}.kg-chk{display:flex!important;align-items:center;gap:8px;font-size:15px!important;opacity:1!important}' +
    '.kg-chk input{width:auto}.kg-btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}' +
    '.kg-btns button{flex:1;padding:10px;border-radius:10px;border:1px solid #555;background:#2f3038;color:#eee;font:inherit;cursor:pointer}' +
    '.kg-btns .kg-pri{background:#3b6fd8;border-color:#3b6fd8;color:#fff}.kg-err{color:#ff7a66;min-height:18px;margin-top:8px}' +
    '.kg-qr svg{width:200px;height:200px;display:block;margin:10px auto}.kg-url{word-break:break-all;font-size:13px;opacity:.85}' +
    '.kg-item{border:1px solid rgba(128,128,128,.35);border-radius:10px;padding:8px 10px;margin:6px 0}' +
    '.kg-item b{display:block}.kg-item small{display:block;opacity:.75}.kg-item .kg-btns button{padding:6px;font-size:13px}' +
    '.kg-off{opacity:.55}';
  var DUR = [[3600, '1 godzina'], [4 * 3600, '4 godziny'], [86400, '1 dzień'], [3 * 86400, '3 dni'], [7 * 86400, '7 dni'], [0, 'Własne daty…']];
  var USES = [[0, 'bez limitu'], [1, '1 raz'], [2, '2 razy'], [5, '5 razy'], [10, '10 razy']];

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.appendChild(document.createTextNode(text));
    return e;
  }
  function button(text, fn, cls) { var b = el('button', cls || '', text); b.type = 'button'; b.onclick = fn; return b; }
  function style() {
    if (document.getElementById('kg-css')) return;
    var s = document.createElement('style'); s.id = 'kg-css'; s.appendChild(document.createTextNode(CSS));
    document.getElementsByTagName('head')[0].appendChild(s);
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function localInput(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function parseLocal(v) {  // „RRRR-MM-DDTGG:MM” jako czas lokalny (stare przeglądarki różnie parsują)
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v || '');
    return m ? Math.floor(new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).getTime() / 1000) : 0;
  }
  function select(opts, val) {
    var s = document.createElement('select');
    for (var i = 0; i < opts.length; i++) { var o = el('option', '', opts[i][1]); o.value = opts[i][0]; s.appendChild(o); }
    s.value = val;
    return s;
  }
  function modal(title) {
    style();
    var ov = el('div', 'kg-modal'), box = el('div', 'kg-box');
    box.appendChild(el('h3', '', title));
    ov.appendChild(box);
    ov.onclick = function (ev) { if (ev.target === ov) close(); };
    function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); }
    document.body.appendChild(ov);
    return { box: box, close: close };
  }

  function share(g) {
    var text = g.name + ' – dostęp: ' + g.url;
    if (navigator.share) { try { navigator.share({ title: g.name, text: g.name + ' – dostęp', url: g.url }); return; } catch (e) {} }
    copy(g.url);
    window.alert('Link skopiowany – wklej go w SMS albo komunikatorze:\n' + text);
  }
  function copy(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t); return; }
    var a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(a);
  }

  function showLink(g, svg) {
    var m = modal('✅ ' + g.name);
    m.box.appendChild(el('div', 'kg-url', g.info));
    var q = el('div', 'kg-qr'); if (svg) q.innerHTML = svg; m.box.appendChild(q);
    m.box.appendChild(el('div', 'kg-url', g.url));
    m.box.appendChild(el('div', 'kg-url', 'Gość otwiera link (albo skanuje QR) i klika przycisk – nie musi się logować.'));
    var b = el('div', 'kg-btns');
    b.appendChild(button('📤 Udostępnij', function () { share(g); }, 'kg-pri'));
    b.appendChild(button('📋 Kopiuj', function () { copy(g.url); this.innerHTML = '✓ Skopiowano'; }));
    b.appendChild(button('Zamknij', m.close));
    m.box.appendChild(b);
  }

  function create(scenes, onDone, g) {  // g = istniejący link → edycja (adres i QR bez zmian)
    var m = modal(g ? '✏️ Edytuj: ' + g.name : '👤 Nowy dostęp dla gościa');
    if (!scenes.length) {
      m.box.appendChild(el('div', '', 'Brak scen. Utwórz w Smart Life scenę „Uruchom jednym dotknięciem” (np. „Otwórz furtkę”) i odśwież listę.'));
      var b0 = el('div', 'kg-btns'); b0.appendChild(button('Zamknij', m.close)); m.box.appendChild(b0);
      return;
    }
    m.box.appendChild(el('label', '', 'Nazwa (widzi ją gość)'));
    var name = document.createElement('input'); name.maxLength = 50; name.placeholder = 'np. Kurier DPD'; m.box.appendChild(name);
    if (g) name.value = g.name;
    m.box.appendChild(el('label', '', g ? 'Ważny (od teraz albo własne daty)' : 'Ważny przez'));
    var dur = select(DUR, g ? 0 : 4 * 3600); m.box.appendChild(dur);
    var custom = el('div', 'kg-row'); custom.style.display = 'none';
    var c1 = el('div'), c2 = el('div'), from = document.createElement('input'), to = document.createElement('input');
    from.type = to.type = 'datetime-local';
    var now = new Date(); from.value = localInput(now); to.value = localInput(new Date(now.getTime() + 86400000));
    if (g) {
      if (g.valid_from) from.value = localInput(new Date(g.valid_from * 1000));
      to.value = localInput(new Date(g.valid_to * 1000));
      custom.style.display = '';
    }
    c1.appendChild(el('label', '', 'Od')); c1.appendChild(from); c2.appendChild(el('label', '', 'Do')); c2.appendChild(to);
    custom.appendChild(c1); custom.appendChild(c2); m.box.appendChild(custom);
    dur.onchange = function () { custom.style.display = dur.value === '0' ? '' : 'none'; };
    var hl = el('label', 'kg-chk'), hcb = document.createElement('input'); hcb.type = 'checkbox';
    hl.appendChild(hcb); hl.appendChild(document.createTextNode('Tylko w godzinach')); m.box.appendChild(hl);
    var hrow = el('div', 'kg-row'); hrow.style.display = 'none';
    var h1 = el('div'), h2 = el('div'), hf = document.createElement('input'), ht = document.createElement('input');
    hf.type = ht.type = 'time'; hf.value = '08:00'; ht.value = '18:00';
    h1.appendChild(hf); h2.appendChild(ht); hrow.appendChild(h1); hrow.appendChild(h2); m.box.appendChild(hrow);
    hcb.onchange = function () { hrow.style.display = hcb.checked ? '' : 'none'; };
    if (g && g.hours_from) { hcb.checked = true; hf.value = g.hours_from; ht.value = g.hours_to; hrow.style.display = ''; }
    m.box.appendChild(el('label', '', 'Ile razy można użyć'));
    var uopts = USES.slice(0);
    if (g && g.max_uses) { var known = false; for (var u = 0; u < uopts.length; u++) if (uopts[u][0] === g.max_uses) known = true;
      if (!known) uopts.push([g.max_uses, g.max_uses + ' razy']); }
    var uses = select(uopts, g ? g.max_uses : 0); m.box.appendChild(uses);
    var nl = el('label', 'kg-chk'), ncb = document.createElement('input'); ncb.type = 'checkbox';
    ncb.checked = !!(g && g.notify);
    nl.appendChild(ncb); nl.appendChild(document.createTextNode('📧 Powiadom mnie e-mailem, gdy gość użyje linku'));
    m.box.appendChild(nl);
    var reset = null;
    if (g && g.uses) {
      var rl = el('label', 'kg-chk'); reset = document.createElement('input'); reset.type = 'checkbox';
      rl.appendChild(reset); rl.appendChild(document.createTextNode('Wyzeruj licznik użyć (teraz: ' + g.uses + ')')); m.box.appendChild(rl);
    }
    m.box.appendChild(el('label', '', 'Sceny dostępne dla gościa'));
    var cbs = [];
    for (var i = 0; i < scenes.length; i++) {
      var l = el('label', 'kg-chk'), cb = document.createElement('input'); cb.type = 'checkbox'; cb.value = scenes[i].id;
      if (g) { for (var k = 0; k < g.scenes.length; k++) if (g.scenes[k] === scenes[i].id) cb.checked = true; }
      else if (scenes.length === 1) cb.checked = true;
      l.appendChild(cb); l.appendChild(document.createTextNode('▶ ' + scenes[i].name)); m.box.appendChild(l); cbs.push(cb);
    }
    var err = el('div', 'kg-err'); m.box.appendChild(err);
    var btns = el('div', 'kg-btns');
    var ok = button(g ? 'Zapisz' : 'Utwórz link', function () {
      var sc = [], vf = 0, vt;
      for (var j = 0; j < cbs.length; j++) if (cbs[j].checked) sc.push(cbs[j].value);
      if (dur.value === '0') { vf = parseLocal(from.value); vt = parseLocal(to.value); }
      else vt = Math.floor(Date.now() / 1000) + (+dur.value);
      var body = { name: name.value, valid_from: vf, valid_to: vt, max_uses: +uses.value, scenes: sc,
        hours_from: hcb.checked ? hf.value : '', hours_to: hcb.checked ? ht.value : '', reset_uses: !!(reset && reset.checked), notify: ncb.checked };
      ok.disabled = true;
      KalAuth.api('POST', '/api/tuya/guests' + (g ? '/' + g.id : ''), body, function (st, d) {
        ok.disabled = false;
        if (st !== 200) { err.innerHTML = ''; err.appendChild(document.createTextNode(d.message || 'Nie udało się.')); return; }
        m.close();
        if (!g) showLink(d.guest, d.guest.svg);
        if (onDone) onDone();
      });
    }, 'kg-pri');
    btns.appendChild(ok); btns.appendChild(button('Anuluj', m.close));
    m.box.appendChild(btns);
  }

  function list(box, scenesFn, onChange) {
    style();
    box.innerHTML = '';
    box.appendChild(el('div', 'kg-url', 'Ładuję…'));
    KalAuth.api('GET', '/api/tuya/guests', null, function (st, d) {
      box.innerHTML = '';
      if (st !== 200) { box.appendChild(el('div', 'kg-err', d.message || 'Nie udało się pobrać linków.')); return; }
      var gs = d.guests || [];
      if (!gs.length) box.appendChild(el('div', 'kg-url', 'Brak linków dla gości.'));
      for (var i = 0; i < gs.length; i++) (function (g) {
        var it = el('div', 'kg-item' + (g.active ? '' : ' kg-off'));
        it.appendChild(el('b', '', (g.active ? '🟢 ' : '⚪ ') + g.name));
        it.appendChild(el('small', '', g.info + (g.notify ? ' · 📧' : '') + (g.active ? '' : ' · ' + g.status)));
        if (g.last_used) it.appendChild(el('small', '', 'Ostatnio użyty: ' + new Date(g.last_used * 1000).toLocaleString('pl-PL') + ' (razem ' + g.uses + ')'));
        var b = el('div', 'kg-btns');
        if (g.active) b.appendChild(button('📤 Udostępnij / QR', function () {
          KalAuth.api('GET', '/api/tuya/guests/' + g.id + '/qr', null, function (s2, r) { if (s2 === 200) showLink(g, r.svg); });
        }));
        b.appendChild(button('✏️ Edytuj', function () {
          create(scenesFn(), function () { list(box, scenesFn, onChange); if (onChange) onChange(); }, g);
        }));
        b.appendChild(button('🗑 Usuń', function () {
          if (!window.confirm('Usunąć link „' + g.name + '”? Gość straci dostęp od razu.')) return;
          KalAuth.api('POST', '/api/tuya/guests/' + g.id + '/delete', {}, function () { list(box, scenesFn, onChange); if (onChange) onChange(); });
        }));
        it.appendChild(b);
        box.appendChild(it);
      })(gs[i]);
      var add = el('div', 'kg-btns');
      add.appendChild(button('➕ Nowy dostęp dla gościa', function () {
        create(scenesFn(), function () { list(box, scenesFn, onChange); if (onChange) onChange(); });
      }, 'kg-pri'));
      box.appendChild(add);
    });
  }

  function manage() {  // okno z listą (dla /m): sceny pobiera samo
    var m = modal('👤 Dostęp dla gości'), box = el('div'), scenes = [];
    m.box.appendChild(box);
    var b = el('div', 'kg-btns'); b.appendChild(button('Zamknij', m.close)); m.box.appendChild(b);
    box.appendChild(el('div', 'kg-url', 'Ładuję…'));
    KalAuth.api('GET', '/api/tuya/devices', null, function (st, d) {
      scenes = st === 200 ? (d.scenes || []) : [];
      list(box, function () { return scenes; });
    });
  }

  return { list: list, create: create, manage: manage };
})();
