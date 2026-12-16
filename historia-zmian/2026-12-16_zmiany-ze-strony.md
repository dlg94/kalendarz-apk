# 2026-12-16 – przeniesienie zmian z kalendarz.d4g.pl (7–15 grudnia)

## Dla użytkownika – co zrobiono
- Pobrano aktualne pliki strony z serwera (`scripts/pobierz-z-serwera.sh` → `web/`).
- W aplikacji doszło: kafelek **🛒 Oferty** (karuzela Allegro, potrzebny internet), „↩ Wstecz” pierwszy na liście,
  **✏️ poprawianie własnych wpisów** w kafelku Kalendarz, **zmiana jednego dnia grafiku** (dotknij dnia w „Grafik”),
  **imieniny pod datą** (ustawienia → Wygląd ekranu). Wpis w „Co nowego” (`apk/zmiany.html`).
- Celowo NIE ma w aplikacji (potrzebują serwera albo konta): wersji /m, kafelka „📱 Na telefon” (logowanie QR),
  Smart Life ze strony (gniazdka, moc, „Wyłącz za…”, linki dla gości, maile), panelu admina.
  Sceny Tuya w aplikacji działają jak dotąd (własne `apk/tuya.js`).
- Sprawdzone w przeglądarce na zbudowanym `www/`: kafelki, Oferty, imiona pod datą, edycja wpisu, zmiana dnia grafiku,
  sekcja scen Tuya w ustawieniach.

## Dla agenta AI – jak cofnąć
- Stan sprzed zmiany: commit `248574c` (main). Cofnięcie: `git revert <commit tej zmiany>` i `git push` – GitHub zbuduje APK.
  Jeśli wydano tag (np. v1.0.4), nie kasuj go – wydaj kolejną wersję (v1.0.5) z cofniętym kodem, żeby telefony dostały aktualizację.
- Zmienione pliki: `web/*` (kopia serwera), `apk/local-api.js` (POST /api/notes/<id>, POST /api/shift/day, `cleanManual`,
  `manual` w grafiku, ustawienie `names_under_date`), `apk/zmiany.html`, `scripts/build-web.mjs`
  (SKIP: m.*, goscie.js, ustawienia-tuya.js, admin-mail.js, ikony PWA; usuwanie sekcji `<section id="tuya-box">` ze strony
  – inaczej `apk/tuya.js` nie dodaje swojej sekcji, bo szuka tego samego id; kafelek `mobile` z `need: false`).

## 2026-12-16 05:35 – bez „📱 Na telefon” w ustawieniach
- Daniel zauważył w ustawieniach (lista kafelków) „Na telefon (kod QR do wersji mobilnej)” – w aplikacji niepotrzebne, usunięte.
- Cofnięcie: w `scripts/build-web.mjs` (REP dla `ustawienia-apps.js`) usuń podmianę z `['mobile', '📱 Na telefon…']`.
