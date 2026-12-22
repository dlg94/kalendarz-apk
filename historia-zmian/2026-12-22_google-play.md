# 2026-12-22 – wersja do Google Play (AAB)

## Dla użytkownika – co zrobiono
- `scripts/build-web.mjs`: tryb `KAL_PLAY=1` – bez `aktualizacje.js` (sprawdzanie nowej wersji na GitHubie i „Pobierz”),
  w Pomocy „instalacja przez Google Play”, w polityce bez punktu o GitHubie, w „Co nowego” bez wpisu „📦 Nowa wersja”.
  Zwykła kompilacja (GitHub) bez zmian.
- Budowanie na Windows: teksty z `\r\n` zamieniane na `\n` (git autocrlf psuł podmiany tekstów – ostrzeżenia UWAGA).
- Plik: `Desktop\Kalendarz Google Play\Kalendarz-1.0.5-play.aab` (versionCode 10005 = 1*10000+0*100+5, podpis kalendarz.jks) + README z opisami do sklepu.

## Jak zbudować ponownie (Windows)
```bash
cd ~/Desktop/kalendarz-apk && KAL_PLAY=1 APP_VERSION_NAME=1.0.5 npm run build && npx cap sync android
cd android && JAVA_HOME="/c/Program Files/Android/Android Studio/jbr" ANDROID_HOME="$LOCALAPPDATA/Android/Sdk" \
  ANDROID_KEYSTORE_FILE=…/kalendarz-apk-klucz/kalendarz.jks ANDROID_KEYSTORE_PASSWORD=… ANDROID_KEY_ALIAS=… ANDROID_KEY_PASSWORD=… \
  APP_VERSION_CODE=10005 APP_VERSION_NAME=1.0.5 ./gradlew bundleRelease   # → app/build/outputs/bundle/release/app-release.aab
```
Każda następna wersja w Play musi mieć większy APP_VERSION_CODE (np. 1.0.6 → 10006).

## Dla agenta AI – jak cofnąć
- `git revert <ten commit>`; wersja z GitHuba tego trybu nie używa, więc nic się nie zmienia dla użytkowników APK.
