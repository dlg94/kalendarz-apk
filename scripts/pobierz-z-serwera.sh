#!/usr/bin/env bash
# Pobiera aktualne pliki strony kalendarza z serwera do web/ (bez panelu admina i service workera).
# Adres SSH i folder static/ na serwerze są w pliku .serwer (poza repozytorium), np.:
#   uzytkownik@serwer.pl:~/kalendarz/static
# Potem: npm run build  (sprawdź ostrzeżenia UWAGA)  → git commit → git push  → GitHub zbuduje APK.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .serwer ] || { echo "Brak pliku .serwer (uzytkownik@serwer:ścieżka/do/static)"; exit 1; }
TARGET="$(head -n1 .serwer | tr -d '\r')"
HOST="${TARGET%%:*}"; DIR="${TARGET#*:}"
ssh "$HOST" "cd $DIR && tar cf - --exclude=admin.* --exclude=admin-* --exclude=sw.js ." | tar xf - -C web
echo "web/ zaktualizowane. Zmiany:"; git status --short web || true
echo "Jeśli serwer dostał nowe /api/... – dopisz je w apk/local-api.js (funkcja route)."
