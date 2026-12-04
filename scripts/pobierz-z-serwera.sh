#!/usr/bin/env bash
# Pobiera aktualne pliki strony kalendarza z serwera do web/ (bez panelu admina i service workera).
# Potem: npm run build  (sprawdź, czy kiosk działa)  → git commit → git push  → GitHub zbuduje APK.
set -euo pipefail
cd "$(dirname "$0")/.."
ssh uzytkownik@serwer 'cd ~/kalendarz/static && tar cf - --exclude=admin.* --exclude=sw.js .' | tar xf - -C web
echo "web/ zaktualizowane. Zmiany:"; git status --short web || true
echo "Jeśli serwer dostał nowe /api/... – dopisz je w apk/local-api.js (funkcja route)."
