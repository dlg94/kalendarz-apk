// Składa folder www/ (to, co trafia do APK):
//   web/  – kopia static/ z serwera (bez zmian, odświeżana skryptem pobierz-z-serwera.sh)
//   apk/  – pliki tylko dla aplikacji (local-api.js, apk.css, regulamin/polityka bez kont)
// i przerabia adresy serwera (/static/…, /ustawienia, /pomoc…) na pliki lokalne.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';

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

for (const f of readdirSync(OUT)) {
  const p = join(OUT, f);
  if (f.endsWith('.html')) {
    let html = fixLinks(readFileSync(p, 'utf8'));
    html = html.replace(/\s*<link rel="manifest"[^>]*>/, '');
    html = html.replace('</head>', '<link rel="stylesheet" href="apk.css">\n</head>');
    // „serwer w telefonie” zaraz po auth.js (podmienia KalAuth.api)
    html = html.replace(/(<script src="auth\.js"><\/script>)/, '$1\n<script src="local-api.js"></script>');
    // „Wspieraj” = okno z kodem QR + dymek na kiosku raz na 1–2 miesiące
    html = html.replace('</body>', '<script src="support.js"></script>\n</body>');
    writeFileSync(p, html);
  } else if (f.endsWith('.js') && f !== 'local-api.js' && f !== 'support.js') {
    let js = fixLinks(readFileSync(p, 'utf8'));
    js = js.replace(/'serviceWorker' in navigator/g, 'false /* APK: bez service workera */');
    writeFileSync(p, js);
  }
}

// kod QR do strony wsparcia – generowany przy budowaniu, w aplikacji pokazuje się bez internetu
writeFileSync(join(OUT, 'wspieraj-qr.svg'),
  await QRCode.toString(SITE + '/wspieraj', { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }));

if (!existsSync(join(OUT, 'index.html'))) throw new Error('Brak www/index.html');
console.log('www/ gotowe:', readdirSync(OUT).join(', '));
