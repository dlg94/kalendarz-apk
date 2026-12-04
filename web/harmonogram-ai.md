# Harmonogram odbioru śmieci przez AI (ChatGPT, Gemini, Claude)

Instrukcja do kalendarza https://kalendarz.d4g.pl – zamień zdjęcie, PDF albo tekst harmonogramu
z gminy na listę terminów, którą wkleisz w ustawieniach kalendarza.

## Krok po kroku

1. Otwórz ChatGPT, Gemini albo Claude (aplikacja lub strona).
2. Dołącz **zdjęcie** papierowego harmonogramu, **PDF** ze strony gminy albo wklej jego tekst.
3. Wklej polecenie z sekcji „Polecenie” poniżej (popraw adres, jeśli harmonogram ma kilka rejonów).
4. Skopiuj odpowiedź – samą listę dat.
5. W ustawieniach kalendarza → **Odbiór śmieci** → pole **„Wklej harmonogram”** → wklej → **„Wczytaj”**.
6. Przejrzyj listę terminów w ustawieniach – AI czasem źle odczyta datę ze zdjęcia.

## Polecenie

```
Poniżej (lub na załączonym zdjęciu/PDF) jest harmonogram odbioru odpadów.
Mój adres / rejon: [WPISZ ULICĘ LUB REJON, jeśli harmonogram ma kilka].
Wypisz WSZYSTKIE terminy od dziś do końca harmonogramu, po jednym w wierszu,
w formacie: DD.MM.RRRR Rodzaj
Rodzaje nazywaj krótko: Zmieszane, Plastik i metal, Papier, Szkło, Bio,
Gabaryty, Popiół, Elektroodpady. Jeśli jednego dnia są dwa rodzaje – dwa wiersze.
Nie dodawaj żadnych komentarzy, nagłówków ani podsumowania – tylko lista.
Jeśli jakaś data jest nieczytelna, pomiń ją i na końcu napisz „SPRAWDŹ: …”.
```

## Przykładowa odpowiedź

```
04.12.2026 Zmieszane
10.12.2026 Plastik i metal
18.12.2026 Zmieszane
18.12.2026 Bio
```

## Wskazówki

- Kalendarz przyjmie też gotowy plik/tekst **.ics** – jeśli AI poda plik do pobrania, możesz go wgrać przyciskiem „Wgraj plik .ics”.
- Wiersze „SPRAWDŹ: …” i inne bez daty są pomijane.
- Nowa lista podmienia tylko terminy ze swojego zakresu dat – starsze zostają.
- Po zmianie harmonogramu (zwykle co rok) powtórz całość.
