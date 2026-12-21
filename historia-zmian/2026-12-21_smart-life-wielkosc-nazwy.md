# 2026-12-21 – Smart Life: wielkość przycisków i własne nazwy (jak na stronie)

## Dla użytkownika – co zrobiono
- W ustawieniach, sekcja „Smart Life / Tuya”, można wybrać **wielkość przycisków** w kafelku „🏠 Dom”
  (bardzo małe / małe / normalne / duże).
- W „Kolejność i grupy” przy każdej scenie i urządzeniu jest pole na **własną nazwę** (np. „Lampka w salonie”).
  Puste pole = nazwa ze Smart Life. Nazwy i wielkość zapisują się w telefonie.
- Te funkcje są na stronie kalendarz.d4g.pl od 17.12.2026 – teraz także w aplikacji.
- W tym samym wydaniu (v1.0.5) jest poprawka pogody godzinowej z `2026-12-21_pogoda-opady.md`.
- Wpis w „Co nowego w aplikacji” (`apk/zmiany.html`).

## Dla agenta AI – co zmieniono i jak cofnąć
- `web/`: zsynchronizowane z serwerem (`scripts/pobierz-z-serwera.sh`): `apps.js`, `m.js`, `m.css`, `style.css`,
  `ustawienia-tuya.js`, `ustawienia.html`, `ustawienia.css`, `zmiany.html` – zmiany strony z 17.12 (Smart Life: `size`, `names`).
- `apk/local-api.js` (lokalne API Tuya, `db().tuya2`): nowe pola `size` ('xs'|'s'|'m'|'l', domyślnie 'm') i `names`
  ({"s:<scena>"|"d:<urządzenie>": nazwa, max 40 znaków}); funkcje `tyNames`, `tyRenamed`, `tySize`;
  `/api/tuya/devices` zwraca `size` i `names`, a przy `kiosk=1` podmienia nazwy; `/api/tuya/choose` przyjmuje `size` i `names`
  (jak `api_tuya_choose` w app.py na serwerze); ponowne połączenie konta zachowuje `size` i `names`.
- Cofnięcie: `git revert` commita „Smart Life w APK: wielkość przycisków i własne nazwy…”, push do `main`,
  potem nowe wydanie (tag `v1.0.6`). Nie kasować tagu v1.0.5 – telefony sprawdzają wersję z GitHuba.
  Uwaga: `pobierz-z-serwera.sh` przywróci `web/` ze strony – przy cofaniu tylko w APK trzeba zostawić `web/` jak w v1.0.4
  albo zostawić `web/` i cofnąć tylko `local-api.js` (wtedy w ustawieniach pola będą, ale nic nie zapiszą – nie polecam).

## Wydanie
- 2026-12-21 10:05: wydano v1.0.5 (tag) – Kalendarz.apk dla wszystkich (razem z poprawką pogody). Cofnięcie: nie kasować tagu, wydać v1.0.6 z cofniętym kodem.
