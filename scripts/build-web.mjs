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
const SKIP = new Set(['sw.js', 'admin.html', 'admin.js', 'admin.css', 'manifest.webmanifest']);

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

function fixLinks(text) {
  let t = text;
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
function apkTexts(t) {
  const rep = [
    ['Adres http:// (np. 192.168…) nie zadziała na stronie https.',
      'W aplikacji działają też kamery w sieci domowej (http://192.168…), gdy telefon jest w tej samej sieci Wi-Fi.'],
    ['nie przechodzi przez serwer kalendarza.', 'nie przechodzi przez żaden serwer.'],
    ['Link wywołuje serwer kalendarza – telefon go nie zna. Działają tylko adresy publiczne.',
      'Link wywołuje telefon – działają też adresy w sieci domowej (np. http://192.168… Home Assistant).'],
    // podgląd w ustawieniach: http/https, a dla kamer RTSP natywny odtwarzacz (apk/rtsp.js + KalRtspPlugin.java)
    [String.raw`if (!/^https:\/\//.test(c.url || '')) { flash('Adres musi zaczynać się od https://', true); return; }`,
      String.raw`if (!/^(https?|rtsps?):\/\//.test(c.url || '')) { flash('Adres musi zaczynać się od http://, https:// lub rtsp://', true); return; }`],
    [String.raw`if (ty === 'page') m = el('iframe',`,
      String.raw`if (ty === 'rtsp' || /^rtsp/i.test(c.url)) m = window.KalRtspMedia ? KalRtspMedia(c) : el('div', {}, 'RTSP – podgląd tylko w aplikacji');
        else if (ty === 'page') m = el('iframe',`],
    // kafelek / karta kamery na kiosku
    [String.raw`  function camMedia(c) {
    var m;
`, String.raw`  function camMedia(c) {
    var m;
    if (c.type === 'rtsp' && window.KalRtspMedia) return KalRtspMedia(c);
`],
    ["['page', 'Strona z podglądem (go2rtc, Home Assistant…)']];",
      "['page', 'Strona z podglądem (go2rtc, Home Assistant…)'], ['rtsp', 'Kamera RTSP (rtsp://login:hasło@192.168…)']];"],
    ["'Adres podglądu (https)'", "'Adres podglądu (http, https albo rtsp://)'"],
  ];
  for (const [a, b] of rep) t = t.split(a).join(b);
  return t;
}

const APK_JS = new Set(readdirSync(APK).filter((f) => f.endsWith('.js')));
for (const f of readdirSync(OUT)) {
  const p = join(OUT, f);
  if (f.endsWith('.html')) {
    let html = fixLinks(readFileSync(p, 'utf8'));
    html = html.replace(/\s*<link rel="manifest"[^>]*>/, '');
    html = html.replace('</head>', '<link rel="stylesheet" href="apk.css">\n</head>');
    // „serwer w telefonie” zaraz po auth.js (podmienia KalAuth.api); strony bez auth.js – na końcu.
    // Mini serwer WWW podmienia ten znacznik na remote.js, gdy stronę otwiera komputer.
    const local = '<script src="local-api.js"></script>\n<script src="remote-admin.js"></script>\n<script src="rtsp.js"></script>';
    if (/<script src="auth\.js"><\/script>/.test(html)) html = html.replace(/(<script src="auth\.js"><\/script>)/, '$1\n' + local);
    else html = html.replace('</body>', local + '\n</body>');
    // „Wspieraj” = okno z kodem QR + dymek na kiosku raz na 1–2 miesiące
    html = html.replace('</body>', '<script src="support.js"></script>\n</body>');
    html = apkTexts(html);
    writeFileSync(p, html);
  } else if (f.endsWith('.js') && !APK_JS.has(f)) {
    let js = fixLinks(readFileSync(p, 'utf8'));
    js = js.replace(/'serviceWorker' in navigator/g, 'false /* APK: bez service workera */');
    js = apkTexts(js);
    writeFileSync(p, js);
  }
}

// kod QR do strony wsparcia – generowany przy budowaniu, w aplikacji pokazuje się bez internetu
writeFileSync(join(OUT, 'wspieraj-qr.svg'),
  await QRCode.toString(SITE + '/wspieraj', { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }));

// generator QR dla przeglądarki (adres mini serwera zmienia się z IP telefonu – QR liczony w aplikacji)
await build({ entryPoints: [join(ROOT, 'node_modules/qrcode/lib/browser.js')], bundle: true, minify: true,
  format: 'iife', globalName: 'QRCodeLib', platform: 'browser', target: 'es2015', outfile: join(OUT, 'qrcode.js'), logLevel: 'warning' });

if (!existsSync(join(OUT, 'index.html'))) throw new Error('Brak www/index.html');
console.log('www/ gotowe:', readdirSync(OUT).join(', '));
