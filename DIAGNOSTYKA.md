# Diagnostyka wyszukiwarki Czytam 0.3

Pomiary wykonano 3 grudnia 2026 r. na żywych publicznych API. Liczebność katalogów i kolejność zwracania rekordów mogą się zmienić.

## Przyczyna słabych wyników

Sprawdzony kod 0.2 odpytywał wyłącznie Open Library. Używał ogólnego parametru `q` i pobierał pierwsze 20 rekordów. Integracja BN nie występowała w tej wersji. Open Library działała, lecz na zapytanie o Grzegorza Brudnika zwróciła zero rekordów zarówno w ogólnym wyszukiwaniu, jak i we właściwym polu autora.

Oba zasoby BN odpowiedziały HTTP 200 na zapytania testowe. Żaden nie odesłał nagłówka `Access-Control-Allow-Origin` dla testowego pochodzenia GitHub Pages. W Chromium z dokumentem na symulowanej domenie `github.io` oba bezpośrednie wywołania BN zakończyły się błędem CORS (`TypeError` JavaScript); bezpośrednie wywołanie Open Library otrzymało HTTP 200 oraz `Access-Control-Allow-Origin: *`. Test z pośrednikiem zwrócił obie odpowiedzi BN także pomiędzy różnymi pochodzeniami. Adres użytej domeny należał do testu przeglądarkowego, a test nie obejmował wdrożonej strony GitHub Pages.

Rozbicie rekordów na pola opiera się na MARC, m.in. 245 (tytuł), 100 (autor), 490/830 (seria) oraz 520 (opis). Pole indeksowe `title` z API potrafi zawierać tytuły alternatywne i nazwy serii. Dla tytułu `Watra` oba zasoby zwróciły m.in. książki z serii zawierającej nazwę wydawnictwa Watra. W aplikacji dokładny tytuł jest promowany w obrębie pobranych stron, a zestawienie tytułu z nazwiskiem **Brudnik** pozwoliło odnaleźć właściwą pozycję. [Dokumentacja i licencja CC0 BN](https://data.bn.org.pl/docs/bibs).

## Wyniki dla siedmiu autorów

W każdym źródle użyto jawnego pola `author`. Dla Open Library tabela pokazuje łączną liczbę zgłoszoną przez API. Obie kolumny BN pokazują liczbę pozycji zakwalifikowanych przez Czytam jako książki lub wydania na pierwszej stronie z 20 rekordami. API BN nie podaje łącznej sumy. W zasobach mogą występować te same rekordy. Dwa liczniki BN nie są więc liczbą różnych tytułów po zsumowaniu.

| Autor | Open Library, suma API | BN, wydania / rekordy | Połączone katalogi BN, wydania / rekordy |
|---|---:|---:|---:|
| Max Czornyj | 23 | 10 / 20 | 10 / 20 |
| Remigiusz Mróz | 73 | 17 / 20 | 17 / 20 |
| Grzegorz Brudnik | 0 | 20 / 20 | 19 / 20 |
| Katarzyna Bonda | 38 | 14 / 20 | 14 / 20 |
| Robert Małecki | 12 | 7 / 20 | 7 / 20 |
| Marcel Moss | 7 | 20 / 20 | 20 / 20 |
| Wojciech Chmielarz | 18 | 8 / 20 | 8 / 20 |

Pierwsze 20 rekordów BN dla Grzegorza Brudnika obejmowało 14 książek i 6 audiobooków. Dla Maxa Czornyja były też e-booki. Rekordy bez przypisanej kategorii mogą zostać uwzględnione, jeśli typ monografii wynika z MARC. Zwykłe wydanie lub inne medium pozostaje osobnym wynikiem bibliograficznym, a biblioteka użytkownika nadal deduplikuje zapis po tytule i autorze.

## Pozostałe próby

| Próba | Open Library | Biblioteka Narodowa | Połączone katalogi BN |
|---|---|---|---|
| Nazwisko `Czornyj` | 26 zgłoszonych wyników | 20 rekordów na stronie | 20 rekordów na stronie |
| Tytuł `Watra` | 4 zgłoszone wyniki | 20 rekordów na stronie, również luźne dopasowania | 20 rekordów na stronie, również luźne dopasowania |
| ISBN `9788362329939` | 1 wynik, *Prędkość ucieczki* | 1 rekord, *Prędkość ucieczki* | 1 rekord, *Prędkość ucieczki* |
| Druga strona `Remigiusz Mróz` | 20 rekordów, zero powtórzonych ID z pierwszej strony (suma 73) | 20 rekordów, zero powtórzonych ID z pierwszej strony | 20 rekordów, zero powtórzonych ID z pierwszej strony |

- Zapytanie o Brudnika w Chromium z pośrednikiem dało 28 rekordów wydań po połączeniu źródeł, a po pobraniu kolejnej strony 37. Identyczny identyfikator BN pokazuje się raz, z oboma nazwami źródeł, jeśli rekord trafił z obu.
- W Chromium wyszukiwanie `978-83-62329-93-9` pozwoliło zapisać książkę z autorem i serią, mimo pustej okładki. Brak okładki, ISBN, serii lub opisu nie filtruje wyników.
- Próbka Open Library z kluczem `OL46125W` zwróciła opis dzieła (1127 znaków); przykładowa okładka `14612610-M.jpg` zwróciła HTTP 200 jako JPEG. [Search API](https://openlibrary.org/dev/docs/api/search), [rekord dzieła](https://openlibrary.org/works/OL46125W.json).
- Test przeglądarkowy obejmował błąd sieci i ponawianie źródeł, import tekstu i CSV offline, cudzysłowy w CSV, walidację, pomijanie duplikatów i zachowanie danych po ponownym otwarciu strony. Test aktualizacji z 0.2 pod tą samą ścieżką potwierdził zachowanie tytułów, identyfikatorów, danych serii i zgodność formatu kopii JSON.
- WebKit 26.5 na Linuksie z profilem iPhone’a 13 potwierdził wyniki obu katalogów BN przez pośrednik, działanie Open Library, stronicowanie, wyszukiwanie tytułu z autorem i ISBN. Ponowne otwarcie PWA oraz import CSV przeszły także po zatrzymaniu lokalnego serwera HTTP. Przełącznik offline w narzędziu Playwright blokował w tym silniku również odczyt pliku przez File i FileReader, dlatego ten scenariusz sprawdzono przy zatrzymanym serwerze bez zmiany trybu narzędzia.
- Do potwierdzenia pozostaje rzeczywisty adres GitHub Pages i Safari na fizycznym iPhonie. Kroki weryfikacji po publikacji są w README.

## Katalogi wydawców i księgarni

| Źródło | Ocena możliwości |
|---|---|
| [e-ISBN Biblioteki Narodowej](https://www.bn.org.pl/projekty/omnis/e-isbn/) i [instrukcja ONIX](https://e-isbn.pl/IsbnWeb/start/instrukcja.pdf#page=37) | Najbardziej obiecujący kierunek. Instrukcja opisuje eksport ONIX 3.0 pod adresem konkretnego wydawcy. Integracja jest możliwa po uzyskaniu adresów wybranych wydawców i sprawdzeniu warunków ponownego użycia konkretnych metadanych. Dokumentacja nie potwierdza jednego, otwartego API wyszukiwania całego rynku. |
| [EmpikPlace Developer Portal](https://www.pomoc.empikplace.com/portal/pl/kb/articles/developer-portal-18-9-2025) i [klucz API](https://www.pomoc.empikplace.com/portal/pl/kb/articles/jak-wygenerowa%C4%87-klucz-api) | Oficjalne API dla sprzedawców, z kluczem generowanym w panelu. Ewentualna integracja wymagałaby uzgodnionego dostępu i sprawdzenia zakresu możliwego użycia katalogu. |
| [Platon, integracja hurtowni](https://platon.com.pl/wspolpraca/pomoc.html) | Oficjalne zasilanie CSV/XML dla stałych klientów. Możliwe po uzyskaniu dostępu B2B i prawa użycia danych. |
| [Lubimyczytać, informacje prawne](https://lubimyczytac.pl/informacje-prawne) | W udokumentowanym zakresie nie potwierdzono publicznego API do ponownego użycia katalogu. Źródło nie zostało włączone. |

Aplikacja pobiera dane tylko z udokumentowanych API Open Library i BN. Nie stosuje automatycznego odczytu stron produktowych ani katalogów księgarni.
