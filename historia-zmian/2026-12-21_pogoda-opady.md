# 2026-12-21 – Pogoda godzinowa: opady nie nachodzą na wiatr

## Dla użytkownika – co zrobiono
- W kafelku **„🌡 Pogoda”** na liście godzinowej tekst opadów (np. „☂30% 0,3 mm”) wchodził na ikonę i prędkość wiatru,
  szczególnie na telefonie ułożonym poziomo. Teraz kolumna opadów rozszerza się do długości tekstu, a wiatr jest przy prawej krawędzi.
- Ta sama poprawka jest na stronie kalendarz.d4g.pl (wdrożona 21.12.2026).
- Wpis w „Co nowego w aplikacji” (`apk/zmiany.html`).
- Zmiana wejdzie do aplikacji z następnym wydaniem (tag `v*`). Sam push buduje tylko APK testowe w zakładce Actions.

## Dla agenta AI – jak cofnąć
Zmienione pliki: `web/style.css` (5 linijek pod regułą `.wx-list li.wx-sep`), `apk/zmiany.html`, ten plik i `historia-zmian/README.md`.
Cofnięcie: `git revert <commit „Pogoda: opady nie nachodzą na wiatr”>` i push do `main`.
Albo ręcznie: usuń z `web/style.css` blok zaczynający się komentarzem `/* opady nie mogą nachodzić na wiatr (2026-12-21)` (5 linijek).
Uwaga: `scripts/pobierz-z-serwera.sh` nadpisuje `web/` plikami z serwera – na serwerze poprawka też jest, więc cofnij ją w obu miejscach
(instrukcja dla serwera: `~/Desktop/kalendarz/historia-zmian/2026-12-21_pogoda-opady.md`).

## Wydanie
- Weszło do wydania v1.0.5 (2026-12-21) – opis w `2026-12-21_smart-life-wielkosc-nazwy.md`.
