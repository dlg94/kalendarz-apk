# Kalendarz – aplikacja Android (APK)

Kiosk-kalendarz z [kalendarz.d4g.pl](https://kalendarz.d4g.pl) jako **samodzielna aplikacja** –
bez konta, bez logowania i **bez serwera d4g.pl**. Wszystkie ustawienia są w telefonie.

## ⬇ Pobierz

**[Kalendarz.apk – najnowsza wersja](https://github.com/dlg94/kalendarz-apk/releases/latest/download/Kalendarz.apk)**
· [wszystkie wersje](https://github.com/dlg94/kalendarz-apk/releases)

1. Otwórz link na telefonie z Androidem (8.0 lub nowszy) i pobierz plik.
2. Otwórz pobrany plik – Android zapyta o zgodę na instalację z przeglądarki/menedżera plików: zezwól.
3. Aktualizacja: pobierz nowszy plik z tego samego linku i zainstaluj „na” starą wersję – ustawienia zostają.

Aplikacja jest darmowa, bez reklam i bez konta. Wersja w przeglądarce (iPhone, iPad, komputer):
[kalendarz.d4g.pl](https://kalendarz.d4g.pl).

## Jak to działa

| Folder | Co zawiera |
|---|---|
| `web/` | kopia `static/` z serwera (kiosk, ustawienia, pomoc) – **bez zmian** |
| `apk/` | pliki tylko dla aplikacji: `local-api.js` („serwer w telefonie”), `apk.css`, regulamin i polityka bez kont |
| `scripts/build-web.mjs` | składa `web/` + `apk/` → `www/` i zamienia adresy serwera (`/static/…`, `/ustawienia`) na pliki lokalne |
| `android/` | projekt Capacitor (pełny ekran, ekran nie gaśnie, dźwięk bez dotknięcia, lokalizacja) |
| `.github/workflows/android.yml` | GitHub buduje APK przy każdym pushu |

`local-api.js` podmienia `KalAuth.api` – kod kiosku wywołuje te same `/api/...` co na serwerze,
ale odpowiada telefon (logika przeniesiona z `app.py`: ustawienia, wygląd, kafelki, budziki, harmonogram
śmieci z .ics / listy, kalendarze .ics z RRULE, pogoda i miejscowości z Open-Meteo, Radio Browser,
Smart Home, powiadomienia z linku). Zapytania do internetu idą natywnie (CapacitorHttp) – bez CORS.
W aplikacji radio gra też stacje `http://` bez serwera.

Nie ma w aplikacji: logowania e-mailem, listy urządzeń, panelu admina, maili „nadal używasz?”.
„Wspieraj” pokazuje kod QR do kalendarz.d4g.pl/wspieraj (`apk/support.js`, QR generowany przy budowaniu),
a na kiosku raz na 30–60 dni (losowo, 9–21) pojawia się dymek z przyciskiem „Pokaż kod QR”. To jedyny link do serwera
i nie jest potrzebny do działania.

## Zarządzanie z komputera (mini serwer WWW)

Na telefonie: **Ustawienia → 💻 Zarządzanie z komputera → Włącz mini serwer**. Telefon pokazuje adres
(np. `http://192.168.1.50:8080`), 6-cyfrowy PIN i kod QR. Na komputerze w tej samej sieci Wi-Fi otwierasz adres,
wpisujesz PIN i edytujesz te same ustawienia co na telefonie – zmiany trafiają od razu do kalendarza
(kiosk przeładowuje się sam po kilku sekundach, chyba że gra radio albo dzwoni budzik).

- `android/.../KalServerPlugin.java` – serwer HTTP: pliki z aplikacji (zamiast `local-api.js` podaje `remote.js`),
  `/api/…` przekazuje do WebView na telefonie; PIN w nagłówku `X-Device-Token`, po 10 błędnych PIN-ach blokada na 10 min.
- `apk/remote-admin.js` – na telefonie: odbiera zapytania z serwera i sekcja w ustawieniach (wł./wył., adres, PIN, QR).
- `apk/remote.js` – na komputerze: okno PIN-u zamiast logowania e-mailem.
- Domyślnie wyłączony; stan zapamiętany (wstaje razem z aplikacją). Połączenie po http – tylko w domowej sieci.

## Kamery

W aplikacji kamera może mieć adres `http://` (sieć domowa), `https://` albo **`rtsp://`**.
RTSP odtwarza natywnie Media3 ExoPlayer (`KalRtspPlugin.java`) – widok leży nad WebView w miejscu kafelka,
położenie i widoczność ustawia `apk/rtsp.js` (chowa obraz, gdy kafelek znika albo zasłania go okno/budzik).
Login i hasło w adresie: `rtsp://login:hasło@192.168.1.21:554/…` (Basic i Digest). Połączenie przez TCP,
po zerwaniu ponowna próba co 5 s, bez dźwięku. H.265 zależy od telefonu – na starszym lepiej strumień H.264 (często „substream”).

## Wydania

- Każdy push do `main` → APK testowe w **Actions** → *Artifacts* (tylko dla zalogowanych na GitHubie).
- **Wydanie dla wszystkich**: `git tag v1.0.1 && git push --tags` → **Releases** z plikami `Kalendarz.apk`
  (stały link „najnowsza wersja” powyżej) i `Kalendarz-1.0.1.apk`. Przed wydaniem dopisz wpis w `apk/zmiany.html`.

## Podpis APK

Wydania są podpisane kluczem autora – dzięki temu nowa wersja instaluje się „na” poprzednią.
Klucz nie jest częścią repozytorium; GitHub Actions dostaje go z sekretów repozytorium
(`KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`).

W forku bez tych sekretów GitHub zbuduje APK debug. Żeby budować własne podpisane wydania, utwórz własny klucz
(`keytool -genkeypair …`) i dodaj go jako te same sekrety (plik .jks zakodowany base64).

## Teksty w aplikacji

- `apk/zmiany.html` – **„Co nowego” aplikacji** (osobna lista, nie ta z serwera). Po każdej zmianie widocznej
  dla użytkownika dopisz wpis na górze, językiem użytkownika.
- `teksty/pomoc/<id>.html` – sekcje Pomocy podmieniane w całości (instalacja, telefon, problemy).
- `REP` w `scripts/build-web.mjs` – pojedyncze zdania z serwera zmienione dla aplikacji (radio bez „⚡ bezpośrednio”,
  budzik/dźwięk bez „dotknij ekranu”, kamery i Smart Home w sieci domowej). Gdy po aktualizacji z serwera
  tekst przestanie pasować, `npm run build` wypisze `UWAGA: …` – popraw wtedy podmianę.

## Aktualizacja z serwera

```bash
scripts/pobierz-z-serwera.sh   # web/ ← static/ z serwera (adres SSH w pliku .serwer, poza repo)
npm run build                  # www/
git commit -am "Aktualizacja z serwera" && git push
```

Jeśli na serwerze doszedł nowy endpoint `/api/...`, dopisz go w `apk/local-api.js` (funkcja `route`).

## Kompilacja na komputerze (opcjonalnie)

```bash
npm ci
npm run sync                         # www/ + kopiowanie do android/
cd android && gradlew assembleDebug  # wymaga Android SDK i Javy 21 (np. z Android Studio)
```

## Ograniczenia

- Budzik, minutnik i radio działają, gdy aplikacja jest otwarta na ekranie (tryb kiosku) –
  to nie jest budzik systemowy.
- Strefa czasowa wydarzeń z .ics: czas z `TZID` jest liczony jako czas telefonu (dla Polski bez różnicy).

## Licencja

MIT – zob. [LICENSE](LICENSE). Biblioteki: Capacitor (MIT), qrcode (MIT).
