# 2026-12-16 – Smart Life / Tuya jak na stronie (kod użytkownika + QR, gniazdka, moc, „Wyłącz za…”)

## Dla użytkownika – co zrobiono
- W ustawieniach aplikacji jest ta sama sekcja **🔌 Smart Life / Tuya** co na kalendarz.d4g.pl: kod użytkownika ze Smart Life,
  kod QR, wybór gniazdek i scen, kolejność i linie podziału, „Odłącz Smart Life”.
- Kafelek **🏠 Dom**: gniazdka (stan, moc w W), sceny ▶, „⏲ Wyłącz za…”, odświeżanie co 30 s – jak na stronie.
- Różnica: telefon łączy się z chmurą Tuya **sam** (bez serwera d4g.pl), klucz jest zapisany tylko w telefonie.
- Nie ma linków dla gości (/g/…) ani maili o gościu – do tego potrzebny jest serwer.
- Stary sposób (e-mail + hasło, tylko sceny) zostaje dla osób, które go już używają – jego sekcja pokazuje się tylko wtedy.
- Sprawdzone w przeglądarce z udawaną chmurą Tuya (podpisy i szyfrowanie zgodne z biblioteką z serwera – porównane
  na tych samych danych). Prawdziwe konto Smart Life trzeba jeszcze sprawdzić na telefonie.

## Dla agenta AI – jak cofnąć
- Cofnięcie: `git revert <commit tej zmiany>` + push (stan sprzed: commit `321ff22`). Po wydaniu tagu – nowy tag z cofnięciem.
- Kod: `apk/local-api.js`, sekcja „Smart Life / Tuya – nowy sposób” (`apiTuya2`, `tyRaw` = CustomerApi.__request z
  tuya-device-sharing-sdk 0.2.15: md5(rid+refresh_token) → HMAC(rid) → 16 znaków = klucz AES-GCM; podpis HMAC-SHA256
  nagłówków + encdata), `tyCount()` w `kioskApps` (apps.tuya). Dane w localStorage: `db().tuya2`.
- Router: stare ścieżki `/api/tuya`, `/login|scenes|pick|run|logout` → `apiTuya` (apk/tuya.js), reszta `/api/tuya/…` → `apiTuya2`.
- `apk/tuya.js`: id sekcji zmienione na `tuya-old-box` (strona ma `tuya-box`), widoczna tylko przy połączonym starym koncie.
- `scripts/build-web.mjs`: `ustawienia-tuya.js` znów w aplikacji, `goscie.js` i blok „Dostęp dla gości” usunięte; teksty.
- Teksty: `apk/zmiany.html`, `apk/polityka.html` (punkt Tuya), `teksty/pomoc/problemy.html`.

## Wydanie
- 2026-12-16 05:45: wydano v1.0.4 (tag) – Kalendarz.apk dla wszystkich. Cofnięcie: nie kasować tagu, wydać v1.0.5 z cofniętym kodem.
