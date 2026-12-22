// Składa folder www/ (to, co trafia do APK):
//   web/  – kopia static/ z serwera (bez zmian, odświeżana skryptem pobierz-z-serwera.sh)
//   apk/  – pliki tylko dla aplikacji (local-api.js, apk.css, regulamin/polityka bez kont)
// i przerabia adresy serwera (/static/…, /ustawienia, /pomoc…) na pliki lokalne.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { build } from 'esbuild';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = join(ROOT, 'web');
const APK = join(ROOT, 'apk');
const OUT = join(ROOT, 'www');
const SKIP = new Set(['sw.js', 'admin.html', 'admin.js', 'admin.css', 'admin-mail.js', 'manifest.webmanifest',
  // wersja na telefon (/m) i linki dla gości – w aplikacji ich nie ma (potrzebują serwera). Smart Life ze strony
  // (ustawienia-tuya.js) zostaje – odpowiada mu local-api.js (telefon sam łączy się z Tuya)
  'm.html', 'm.js', 'm.css', 'm.webmanifest', 'goscie.js',
  'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(WEB)) if (!SKIP.has(f)) cpSync(join(WEB, f), join(OUT, f), { recursive: true });
for (const f of readdirSync(APK)) cpSync(join(APK, f), join(OUT, f), { recursive: true });

// adresy stron na serwerze -> pliki w aplikacji
const PAGES = {
  '/ustawienia': 'ustawienia.html',
  '/pomoc': 'pomoc.html',
  '/zmiany': 'zmiany.html',
  '/regulamin': 'regulamin.html',
  '/polityka-prywatnosci': 'polityka.html',
};
const SITE = 'https://kalendarz.d4g.pl';
// KAL_PLAY=1 – wersja do Google Play: bez sprawdzania nowej wersji na GitHubie i bez instrukcji instalowania pliku APK
// (Google Play nie pozwala aplikacji aktualizować się inaczej niż przez sklep). Zwykła kompilacja: bez zmian.
const PLAY = process.env.KAL_PLAY === '1';
const PLAY_REP = {
  'pomoc.html': [
    [`      <li><b>Instalacja:</b> pobierz plik <b>Kalendarz-…apk</b> i otwórz go na telefonie. Android zapyta o zgodę na
        instalację z tego źródła (np. z przeglądarki albo menedżera plików) – zezwól i zainstaluj.</li>
      <li><b>Aktualizacja:</b> zainstaluj nowszy plik APK „na” starą wersję – ustawienia, budziki i stacje zostają.</li>`,
      `      <li><b>Instalacja i aktualizacje</b> – przez Google Play. Aktualizacja nie zmienia ustawień, budzików ani stacji.</li>`],
  ],
  'polityka.html': [
    [/\s*<li><b>GitHub<\/b> \(api\.github\.com\)[\s\S]*?<\/li>/, ''],
  ],
  'zmiany.html': [
    [/\s*<li><b>📦 Nowa wersja<\/b>[\s\S]*?<\/li>/, ''],
  ],
};
function playTexts(f, t) {
  for (const [a, b] of PLAY_REP[f] || []) {
    if (typeof a === 'string' ? !t.includes(a) : !a.test(t)) console.warn(`UWAGA (Play): ${f} – nie znaleziono: ${String(a).slice(0, 70)}…`);
    t = t.replace(a, b);
  }
  return t;
}

function fixLinks(text) {
  let t = text.replace(/\r\n/g, '\n');  // Windows (git autocrlf): podmiany tekstów są pisane z \n
  t = t.replace(/(["'])\/static\//g, '$1');                       // /static/x.js -> x.js
  for (const [path, file] of Object.entries(PAGES)) {
    // href="/pomoc#ai", location.href = '/ustawienia'
    t = t.replace(new RegExp(`(["'])${path}(?=[#"'?])`, 'g'), `$1${file}`);
  }
  t = t.replace(/(["'])\/(?=["'#])/g, '$1index.html');              // href="/" -> index.html
  t = t.replace(/(["'])\/(wspieraj|admin)(?=["'])/g, `$1${SITE}/$2`); // strony tylko na serwerze -> przeglądarka
  return t;
}

// Teksty i sprawdzanie adresów, które w aplikacji działają inaczej niż na serwerze
// (telefon sam łączy się z kamerami i Smart Home – także po http w sieci domowej).
// Każda podmiana jest przypisana do pliku – gdy po aktualizacji z serwera tekst się zmieni i podmiana
// przestanie pasować, budowanie wypisze ostrzeżenie (żeby nie wróciły opisy z wersji webowej).
const REP = {
  'ustawienia.html': [
    // Smart Life w aplikacji: bez linków dla gości, połączenie z Tuya robi telefon
    [`        <h3 class="sub">👤 Dostęp dla gości</h3>
        <p class="hint">Link (albo QR) dla kuriera czy gościa: bez logowania, tylko wybrane sceny (np. „Otwórz furtkę”),
          ograniczony czasem, godzinami i liczbą użyć. Usunięty link przestaje działać od razu.</p>
        <div id="tuya-guests"></div>
`, ''],
    ['w kafelku „Dom” – jeden klik włącza lub wyłącza.</p>',
      'w kafelku „Dom” – jeden klik włącza lub wyłącza. Telefon łączy się z Tuya sam – klucze zostają w tym telefonie.</p>'],
    ['Tak ułożone będą przyciski w kafelku „Dom” (na ekranie i w telefonie).', 'Tak ułożone będą przyciski w kafelku „Dom”.'],
    ['Widać je na wszystkich Twoich urządzeniach.', 'Są zapisane w tym telefonie (z komputera – przez „Zarządzanie z komputera”).'],
    // w aplikacji zmiany działają od razu – bez „pobierania ustawień co …” (pole zostaje ukryte dla ustawienia.js)
    ['<label>Telefon pobiera zmiany ustawień co', '<label class="hidden">Telefon pobiera zmiany ustawień co'],
    [`<p class="hint">Zmiany zapisane tutaj pojawią się na telefonie najpóźniej po tym czasie (albo od razu po odświeżeniu strony na telefonie).
        Przy włączonych powiadomieniach docierają szybciej – razem z nimi.</p>`,
      '<p class="hint">Zapisane zmiany kalendarz pokazuje od razu po powrocie do ekranu kalendarza, a zmiany z komputera – po kilku sekundach.</p>'],
    ['Adres http:// (np. 192.168…) nie zadziała na stronie https.',
      'W aplikacji działają też kamery w sieci domowej (http://192.168…), gdy telefon jest w tej samej sieci Wi-Fi.'],
    ['nie przechodzi przez serwer kalendarza.', 'nie przechodzi przez żaden serwer.'],
    ['Link wywołuje serwer kalendarza – telefon go nie zna. Działają tylko adresy publiczne.',
      'Link wywołuje telefon – działają też adresy w sieci domowej (np. http://192.168… Home Assistant).'],
    // radio: w aplikacji telefon gra każdą stację sam (także http) – bez „⚡ bezpośrednio”
    [`Telefon łączy się ze stacją sam (<b>⚡ bezpośrednio</b>) –
        dlatego wyszukiwarka pokazuje stacje nadające przez https.`,
      'Telefon łączy się ze stacją sam – grają stacje nadające przez http i https.'],
    [`Dzwoni telefon z kalendarzem (strona musi być otwarta). Najpewniej działa po
        „Dodaj do ekranu głównego” – wtedy przeglądarka nie blokuje dźwięku.`,
      'Dzwoni telefon z kalendarzem, gdy aplikacja jest otwarta na ekranie – bez dotykania ekranu.'],
    ['Funkcje w fazie testów: powiadomienia z kamer/ntfy, radio przez serwer, podgląd kamery i przyciski Smart Home.',
      'Funkcje w fazie testów: powiadomienia z kamer/ntfy, podgląd kamery (także RTSP) i przyciski Smart Home.'],
    ['Na telefonie dźwięk włącza się po pierwszym dotknięciu ekranu kalendarza (wymóg przeglądarki).',
      'W aplikacji dźwięk powiadomień gra od razu, bez dotykania ekranu.'],
  ],
  'ustawienia-tuya.js': [
    ["$('tuya-qr').innerHTML = d.svg;  // SVG z serwera (segno)", "$('tuya-qr').innerHTML = d.svg;  // SVG z telefonu (qrcode.js)"],
  ],
  'ustawienia-apps.js': [
    // kafelek „Na telefon” (logowanie QR na konto) – w aplikacji go nie ma, więc i przełącznika w ustawieniach
    [", ['mobile', '📱 Na telefon (kod QR do wersji mobilnej)']];", "];"],
    ['  function directBadge(url) {',
      "  function directBadge(url) { return document.createTextNode('');  // APK: telefon gra każdą stację sam\n"],
    // podgląd w ustawieniach: http/https, a dla kamer RTSP natywny odtwarzacz (apk/rtsp.js + KalRtspPlugin.java)
    [String.raw`if (!/^https:\/\//.test(c.url || '')) { flash('Adres musi zaczynać się od https://', true); return; }`,
      String.raw`if (!/^(https?|rtsps?):\/\//.test(c.url || '')) { flash('Adres musi zaczynać się od http://, https:// lub rtsp://', true); return; }`],
    [String.raw`if (ty === 'page') m = el('iframe',`,
      String.raw`if (ty === 'rtsp' || /^rtsp/i.test(c.url)) m = window.KalRtspMedia ? KalRtspMedia(c) : el('div', {}, 'RTSP – podgląd tylko w aplikacji');
        else if (ty === 'page') m = el('iframe',`],
    ["['page', 'Strona z podglądem (go2rtc, Home Assistant…)']];",
      "['page', 'Strona z podglądem (go2rtc, Home Assistant…)'], ['rtsp', 'Kamera RTSP (rtsp://login:hasło@192.168…)']];"],
    ["'Adres podglądu (https)'", "'Adres podglądu (http, https albo rtsp://)'"],
  ],
  'apps.js': [
    // kafelek „📱 Na telefon” loguje telefon na konto na serwerze – w aplikacji nie ma kont
    ["{ id: 'mobile', icon: '📱', name: 'Na telefon' },", "{ id: 'mobile', icon: '📱', name: 'Na telefon', need: function () { return false; } },"],
    // kafelek / karta kamery na kiosku
    [String.raw`  function camMedia(c) {
    var m;
`, String.raw`  function camMedia(c) {
    var m;
    if (c.type === 'rtsp' && window.KalRtspMedia) return KalRtspMedia(c);
`],
  ],
  'pomoc.html': [
    // ramka: w aplikacji zdjęcia z telefonu albo z komputera przez Wi-Fi (bez wysyłania przez serwer)
    ["      <li><b>🖼 Ramka na zdjęcia</b> – w ustawieniach („Ramka na zdjęcia”) dodaj zdjęcia <b>na telefonie, na którym działa\n        kalendarz</b> – zostają tylko w nim (w przeglądarce), nie trafiają na serwer. Ustaw godziny, w których kalendarz ma się\n        zamieniać w ramkę (np. wieczorem albo w weekend). Dotknięcie zdjęcia pokazuje na chwilę kalendarz. Ramkę włączysz też\n        kafelkiem „Ramka”, a małą ramkę możesz mieć w pasie kart. Wyczyszczenie danych strony w przeglądarce usuwa zdjęcia.\n        Zdjęcia możesz też <b>wysłać z komputera na wybrane urządzenie</b> (np. kalendarz u rodziców) – są szyfrowane\n        i znikają z serwera po odebraniu, najpóźniej po 2 dniach.</li>",
      "      <li><b>🖼 Ramka na zdjęcia</b> – w ustawieniach („Ramka na zdjęcia”) dodaj zdjęcia z telefonu albo z komputera\n        przez Wi-Fi (przez „Zarządzanie z komputera” – wystarczy je przeciągnąć). Ustaw godzinami, kiedy kalendarz ma się\n        zamieniać w ramkę (np. wieczorem albo w weekend). Dotknięcie zdjęcia pokazuje na chwilę kalendarz. Ramkę włączysz też\n        ręcznie kafelkiem „Ramka”, a małą ramkę możesz mieć w pasie kart na ekranie głównym.</li>"],
    [`<li><b>Budzik</b> działa, gdy strona kalendarza jest otwarta. Dźwięk wymaga jednego dotknięcia ekranu po
        uruchomieniu (tak działają przeglądarki) – najlepiej uruchamiać kalendarz z ikony.</li>`,
      '<li><b>Budzik</b> działa, gdy kalendarz jest otwarty na ekranie – dzwoni bez dotykania ekranu. Nie zastępuje budzika systemowego.</li>'],
    [`<li><b>Radio</b> (sekcja „Zaawansowane”) – wybieraj stacje z oznaczeniem <b>⚡ bezpośrednio</b>, działają najpewniej.
        Stację możesz ustawić jako dźwięk budzika.</li>`,
      '<li><b>Radio</b> – wyszukaj stację albo wybierz z „⭐ Popularne”; grają stacje http i https. Stację możesz ustawić jako dźwięk budzika.</li>'],
  ],
};
// Całe sekcje Pomocy zastąpione wersją dla aplikacji (teksty/pomoc/<id>.html)
const POMOC_DIR = join(ROOT, 'teksty', 'pomoc');

function apkTexts(f, t) {
  for (const [a, b] of REP[f] || []) {
    if (!t.includes(a)) console.warn(`UWAGA: ${f} – nie znaleziono tekstu do podmiany: ${a.slice(0, 70).replace(/\s+/g, ' ')}…`);
    t = t.split(a).join(b);
  }
  if (f === 'pomoc.html') {
    for (const file of readdirSync(POMOC_DIR)) {
      const id = file.replace(/\.html$/, '');
      const rx = new RegExp(`\\s*<section id="${id}">[\\s\\S]*?</section>`);
      if (!rx.test(t)) console.warn(`UWAGA: pomoc.html – brak sekcji #${id}`);
      t = t.replace(rx, '\n' + readFileSync(join(POMOC_DIR, file), 'utf8').trimEnd());
    }
  }
  return t;
}

const APK_JS = new Set(readdirSync(APK).filter((f) => f.endsWith('.js')));
for (const f of readdirSync(OUT)) {
  const p = join(OUT, f);
  if (f.endsWith('.html')) {
    let html = fixLinks(readFileSync(p, 'utf8'));
    html = html.replace(/\s*<script src="ramka\.js"><\/script>/g, '');
    // linki dla gości (Smart Life) potrzebują serwera – w aplikacji ich nie ma
    html = html.replace(/\s*<script src="goscie\.js"><\/script>/g, '');  // ramka z wersji web – w APK własna (apk/ramka.js, wstawiana niżej)
    html = html.replace(/\s*<link rel="manifest"[^>]*>/, '');
    html = html.replace('</head>', '<link rel="stylesheet" href="apk.css">\n</head>');
    // „serwer w telefonie” zaraz po auth.js (podmienia KalAuth.api); strony bez auth.js – na końcu.
    // Mini serwer WWW podmienia ten znacznik na remote.js, gdy stronę otwiera komputer.
    const local = '<script src="local-api.js"></script>\n<script src="remote-admin.js"></script>\n<script src="rtsp.js"></script>\n<script src="ramka.js"></script>\n<script src="tuya.js"></script>';
    if (/<script src="auth\.js"><\/script>/.test(html)) html = html.replace(/(<script src="auth\.js"><\/script>)/, '$1\n' + local);
    else html = html.replace('</body>', local + '\n</body>');
    // „Wspieraj” = okno z kodem QR + dymek na kiosku raz na 1–2 miesiące
    html = html.replace('</body>', '<script src="support.js"></script>\n</body>');
    // numer wersji i powiadomienie o nowej wersji na GitHubie
    html = html.replace('</body>', '<script src="wersja.js"></script>\n' + (PLAY ? '' : '<script src="aktualizacje.js"></script>\n') + '</body>');
    html = apkTexts(f, html);
    if (PLAY) html = playTexts(f, html);
    writeFileSync(p, html);
  } else if (f.endsWith('.js') && !APK_JS.has(f)) {
    let js = fixLinks(readFileSync(p, 'utf8'));
    js = js.replace(/'serviceWorker' in navigator/g, 'false /* APK: bez service workera */');
    js = apkTexts(f, js);
    writeFileSync(p, js);
  }
}

// numer wersji aplikacji (GitHub Actions: APP_VERSION_NAME; wydanie = tag v…, inaczej kompilacja testowa)
const VERSION = process.env.APP_VERSION_NAME || 'lokalna';
const RELEASE = (process.env.GITHUB_REF || '').startsWith('refs/tags/v');
writeFileSync(join(OUT, 'wersja.js'), 'window.KAL_APP = ' + JSON.stringify({ version: VERSION, dev: !RELEASE && !PLAY, play: PLAY }) + ';\n');
if (PLAY) rmSync(join(OUT, 'aktualizacje.js'), { force: true });

// kod QR do strony wsparcia – generowany przy budowaniu, w aplikacji pokazuje się bez internetu
writeFileSync(join(OUT, 'wspieraj-qr.svg'),
  await QRCode.toString(SITE + '/wspieraj', { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }));

// generator QR dla przeglądarki (adres mini serwera zmienia się z IP telefonu – QR liczony w aplikacji)
await build({ entryPoints: [join(ROOT, 'node_modules/qrcode/lib/browser.js')], bundle: true, minify: true,
  format: 'iife', globalName: 'QRCodeLib', platform: 'browser', target: 'es2015', outfile: join(OUT, 'qrcode.js'), logLevel: 'warning' });

if (!existsSync(join(OUT, 'index.html'))) throw new Error('Brak www/index.html');
console.log('www/ gotowe:', readdirSync(OUT).join(', '));
