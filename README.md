# Czytam 0.3

Polskojęzyczna aplikacja PWA do prowadzenia osobistej biblioteki. Działa w przeglądarce bez konta i serwera aplikacji. Książki i dane serii są zapisywane lokalnie w IndexedDB.

## Uruchomienie lokalne

W katalogu z plikiem `index.html` uruchom:

```sh
python3 -m http.server 3000
```

Otwórz `http://localhost:3000/`. Lokalne uruchomienie przez HTTP na adresie `localhost` pozwala testować service workera. Otwarcie pliku `index.html` bezpośrednio z dysku pomija ten tryb.

## Publikacja na GitHub Pages

1. Wgraj zawartość katalogu aplikacji do głównego katalogu repozytorium, łącznie z plikiem `.nojekyll`.
2. W repozytorium przejdź do **Settings → Pages** i wybierz **Deploy from a branch**.
3. Wybierz gałąź `main` oraz katalog `/ (root)`, zapisz ustawienia i zaczekaj na publikację.
4. Otwórz opublikowany adres HTTPS. Aplikacja używa względnych ścieżek do własnych zasobów, więc działa także pod adresem ze ścieżką repozytorium.

Po zmianie plików aplikacji przed kolejną publikacją zmień wartość `APP_CACHE` w `sw.js`. Aby nowa wersja przejęła obsługę, zamknij wszystkie karty i okna tej aplikacji, a następnie otwórz ją ponownie.

## Aktualizacja istniejącej instalacji

Opublikuj pliki pod tym samym adresem GitHub Pages. Wersja 0.3 zachowuje bazę `czytam`, identyfikatory książek, dane serii i ustawienia wyglądu. Eksport i import nadal używają formatu JSON w wersji 1. Przy aktualizacji bezpośrednio z wersji 0.1 aplikacja dołoży magazyn ustawień wyglądu z wersji 0.2.

Po wdrożeniu zamknij wszystkie karty i okna PWA tego adresu, w tym aplikację uruchomioną z ekranu początkowego. Otwórz ją online, aby przeglądarka mogła pobrać nową wersję. Jeżeli nadal widzisz poprzedni interfejs, zamknij aplikację i otwórz ją ponownie po pobraniu aktualizacji.

## Widoki i personalizacja

W bibliotece kafelki w nagłówku filtrują książki według statusu. Obok wyszukiwarki można przełączać listę i siatkę okładek. Sortowanie obejmuje tytuł, autora, serię z numerem tomu oraz datę przeczytania. Dotknij tytułu lub okładki, aby otworzyć szczegóły i zmienić status, albo użyj menu karty do edycji.

Wybierz **Ustawienia → Wygląd aplikacji**, aby wczytać zdjęcie z galerii, ustawić miejsce wyświetlania, wybrać przyciemnienie i rozmycie, a następnie zapisać ustawienia. Zdjęcie i parametry są zapisywane lokalnie w IndexedDB. Kopia JSON obejmuje bibliotekę i dane serii. **Przywróć domyślny wygląd** usuwa własne zdjęcie i ustawienia tła.

## Instalacja na iPhonie i tryb offline

Otwórz opublikowaną stronę w Safari. Z menu **Udostępnij** wybierz **Dodaj do ekranu początkowego**. Jeśli Safari pokazuje opcję **Otwórz jako aplikację internetową**, pozostaw ją włączoną. Uruchom zainstalowaną aplikację po raz pierwszy przy dostępie do sieci, aby zapisała pliki potrzebne offline.

Dane są przypisane do przeglądarki, urządzenia i adresu strony. Eksportuj JSON przed zmianą adresu lub urządzenia, a potem zaimportuj go w aplikacji docelowej. Na iPhonie użyj kopii również przy przenoszeniu danych z Safari do zainstalowanej PWA, jeśli biblioteka nie jest tam widoczna.

Biblioteka, serie, statystyki oraz import i eksport działają bez sieci po pierwszym uruchomieniu online. Wyszukiwanie w katalogach zewnętrznych wymaga internetu. Aplikacja próbuje zapisać obrazy okładek w pamięci podręcznej. Jeśli obraz jest niedostępny, karta pokaże ikonę książki.

## Książki, serie i statystyki

- Biblioteka rozpoznaje duplikaty według tytułu i autora z pominięciem wielkości liter i różnic w odstępach.
- Katalogi można przeszukiwać po tytule, autorze, samym nazwisku lub ISBN. W trybie **Tytuł** można dodatkowo wpisać autora, np. **Watra** i **Brudnik**. Wyszukiwanie pokazuje wydania drukowane, elektroniczne i dźwiękowe udostępniane przez BN. Po dodaniu książki biblioteka zachowuje dotychczasowe pola i sprawdza duplikaty po tytule i autorze.
- W formularzu książki wpisz nazwę serii i numer tomu, jeśli są znane. Tomy bez numeru pojawiają się po numerowanych. Przycisk **Dodaj tom** uzupełnia nazwę serii w formularzu.
- Wprowadź **Pełną liczbę tomów**, jeśli znasz skład serii. Bez tej liczby pasek pokazuje postęp wśród tomów zapisanych w bibliotece. Statystyki zaliczają serię jako ukończoną, gdy liczba zapisanych tomów zgadza się z podaną liczbą, numery zapisanych tomów się nie powtarzają i wszystkie książki mają status **Przeczytane**.
- Statystyki miesięczne i roczne obejmują książki o statusie **Przeczytane** z zapisaną datą. Dla statystyki autorów wpisuj współautorów po przecinku.

## Biblioteka Narodowa na GitHub Pages

Open Library działa bez klucza i osobnej konfiguracji. Oba API Biblioteki Narodowej nie zezwalają na bezpośredni odczyt z przeglądarki na obcej domenie (CORS). Podgląd deweloperski ma skonfigurowany pośrednik. Własne wdrożenie GitHub Pages można połączyć z własnym Cloudflare Workerem:

1. Utwórz Workera w Cloudflare i wklej kod z `deployment/bn-worker.mjs`.
2. Dodaj tekstową zmienną `ALLOWED_ORIGINS` o wartości np. `https://twoj-login.github.io`. W przypadku kilku adresów wpisz listę po przecinku. Do zmiennej wpisuje się sam schemat i domenę, bez ścieżki repozytorium i bez ukośnika na końcu.
3. Wdróż Workera i wpisz jego adres HTTPS w `bnRelayUrl` w pliku `catalog-config.js`, a następnie opublikuj aplikację. Przy kolejnej zmianie konfiguracji podnieś również wersję `APP_CACHE` w `sw.js`.
4. Na opublikowanym adresie wyszukaj **Grzegorz Brudnik** w trybie **Autor lub nazwisko**, otwórz **Diagnostykę źródeł** i użyj **Pokaż więcej wyników**. Powtórz sprawdzenie w Safari na iPhonie. W trybie **ISBN** wpisz `978-83-62329-93-9` i potwierdź, że wynik BN brzmi **Prędkość ucieczki**.

Pośrednik obsługuje wyłącznie dwa udokumentowane zasoby BN. Otrzymuje kryteria wyszukiwania i kursor strony. Biblioteka użytkownika, zdjęcia personalizacji i pliki importu pozostają na urządzeniu. Pusta konfiguracja zostawia aplikację statyczną z Open Library i komunikatami diagnostycznymi BN. Szczegóły pomiarów i analiza źródeł są w [DIAGNOSTYKA.md](./DIAGNOSTYKA.md).

## Import wielu książek

W **Ustawieniach → Dodaj wiele książek** wybierz plik CSV lub TXT albo wklej listę. Tekst może mieć w każdym wierszu postać `Tytuł — Autor`. CSV w UTF-8 może mieć nagłówek `Tytuł,Autor` lub `Autor;Tytuł`; z nagłówkiem dodatkowe kolumny są pomijane. Bez nagłówka podaj po kolei tytuł i autora. Obsługiwane są też tabulator i pionowa kreska.

Przycisk **Sprawdź listę** pokazuje liczbę nowych książek, duplikaty i numery nieprawidłowych wierszy. **Dodaj te książki** zapisuje wyłącznie nowe, poprawne pozycje jako **Do przeczytania**. Import nie potrzebuje internetu i nie wysyła zapytań do katalogów. Kopię zawierającą statusy, notatki i serie można przenieść dotychczasowym importem JSON.

## Kopie zapasowe

W **Ustawieniach** możesz wyeksportować kopię JSON zawierającą książki i pełne liczby tomów serii. Plik przechowuje adresy okładek. Po walidacji i potwierdzeniu import zastępuje całą obecną bibliotekę w jednej transakcji. Plik CSV zawiera listę książek do otwarcia w arkuszu kalkulacyjnym.

## Ręczna weryfikacja wydania

Sprawdź dodanie książki, blokadę duplikatu, edycję, zmianę statusu, wyszukiwanie i usuwanie z potwierdzeniem. Dodaj tomy z różnymi numerami, sprawdź ich kolejność, wpisz pełną liczbę tomów i porównaj statystyki z datami przeczytania. Wyeksportuj oba formaty, anuluj jeden import, odrzuć uszkodzony JSON i przywróć poprawną kopię. Zamknij i ponownie otwórz aplikację, po czym powtórz odczyt i zapis z wyłączoną siecią. Na iPhonie sprawdź też instalację i pobieranie kopii.
