import type { RunType } from '../types'

export interface Term {
  id: string
  term: string
  aka?: string
  text: string
  how?: string
  type?: RunType
}

/** Słownik biegacza – prosto, po polsku */
export const GLOSSARY: Term[] = [
  { id: 'bc1', term: 'BC1 – bieg ciągły w 1. zakresie', aka: 'rozbieganie, easy run, OWB1, „luźne”', type: 'easy', text: 'Spokojny bieg ciągły, na którym da się swobodnie rozmawiać. Podstawa treningu – buduje serce, naczynia, mitochondria i odporność ścięgien. Większość tygodniowego biegania to właśnie BC1.', how: '30–70 min w strefie Z2. Jeśli nie możesz mówić pełnymi zdaniami – zwolnij. Tempo zwykle 60–100 s/km wolniejsze niż na 5 km.' },
  { id: 'owb', term: 'OWB – ogólna wytrzymałość biegowa', aka: 'OWB1, OWB2', type: 'easy', text: 'Określenie z polskich planów (szkoła Skarżyńskiego). OWB1 to bardzo spokojne bieganie w 1. zakresie (jak BC1), OWB2 – trochę żwawsze, nadal tlenowe.', how: 'OWB1: Z1–Z2, rozmowa bez zadyszki. OWB2: górna część Z2.' },
  { id: 'wb', term: 'WB1 / WB2 / WB3 – wytrzymałość biegowa', aka: 'BC1 / BC2 / BC3', text: 'W wielu planach to samo co biegi ciągłe w zakresach 1–3: WB1 spokojnie, WB2 umiarkowanie (tempo), WB3 szybko (próg). Liczba mówi o intensywności.' },
  { id: 'bc2', term: 'BC2 – bieg ciągły w 2. zakresie', aka: 'tempo run, drugi zakres, tempo maratońskie', type: 'tempo', text: 'Bieg w umiarkowanie ciężkim, równym tempie – mniej więcej tempo maratonu. Uczy utrzymywać prędkość przez długi czas.', how: 'Po rozgrzewce 20–40 min w strefie Z3, potem schłodzenie. Krótkie zdania są jeszcze możliwe.' },
  { id: 'bc3', term: 'BC3 – bieg ciągły w 3. zakresie', aka: 'próg, threshold, tempo progowe', type: 'threshold', text: 'Bieg „komfortowo ciężki”, blisko progu mleczanowego – tempo, które da się utrzymać ok. godziny w zawodach. Podnosi próg, czyli prędkość, przy której zaczynasz się „zakwaszać”.', how: 'Rozgrzewka 15 min, potem 20–30 min ciągiem albo 3–4 × 8–10 min z 1–2 min truchtu (strefa Z4), schłodzenie 10 min.' },
  { id: 'prog', term: 'Próg mleczanowy', aka: 'LT, próg beztlenowy, threshold', text: 'Intensywność, powyżej której mleczan we krwi szybko rośnie i zmęczenie narasta lawinowo. Im wyżej próg (szybsze tempo), tym szybciej pobiegniesz 10 km–maraton.' },
  { id: 'intervals', term: 'Interwały', aka: 'odcinki, „interwałki”, WT – wytrzymałość tempowa', type: 'intervals', text: 'Powtarzane szybkie odcinki z przerwami w truchcie. Pozwalają spędzić więcej czasu blisko VO2max niż jeden ciągły bieg.', how: 'Np. 5 × 1000 m albo 5 × 3 min w tempie na 5 km (Z5) z 2–3 min truchtu. Zawsze rozgrzewka 15 min i schłodzenie. 1 raz w tygodniu wystarczy.' },
  { id: 'vo2max', term: 'VO2max', aka: 'pułap tlenowy', text: 'Maksymalna ilość tlenu, którą organizm potrafi zużyć na minutę. Wyznacza „sufit” wydolności. Trenuje się go interwałami 2–5 min w tempie ok. 5 km.' },
  { id: 'fartlek', term: 'Fartlek', aka: 'zabawa biegowa, ZB', type: 'fartlek', text: 'Szwedzkie „zabawa prędkością”: przyspieszenia różnej długości wplecione w spokojny bieg, bez sztywnego planu – np. do latarni, do zakrętu.', how: '30–50 min, w tym 6–10 przyspieszeń od 20 s do 3 min, przerwy w luźnym truchcie. Dobry wstęp do interwałów.' },
  { id: 'hills', term: 'Podbiegi', aka: 'siła biegowa, SB, hills', type: 'hills', text: 'Szybkie wbieganie pod górkę i spokojne zbieganie. Wzmacnia łydki, uda i pośladki, poprawia technikę i moc kroku przy mniejszym obciążeniu stawów niż sprint po płaskim.', how: '6–10 × 30–60 s pod górę (nachylenie 4–8%) mocno, powrót truchtem w dół. Wcześniej 15 min rozgrzewki.' },
  { id: 'long', term: 'Długie wybieganie', aka: 'long run, „długi”, wybieganie', type: 'long', text: 'Najdłuższy bieg tygodnia w spokojnym tempie. Uczy organizm oszczędzać glikogen i spalać tłuszcze, wzmacnia nogi i głowę na dłuższe dystanse.', how: 'Raz w tygodniu albo co 10 dni, ok. 25–30% tygodniowego kilometrażu, w strefie Z2. Wydłużaj stopniowo – max o ok. 10% od najdłuższego biegu z ostatniego miesiąca.' },
  { id: 'recovery', term: 'Rozruch (bieg regeneracyjny)', aka: 'recovery run, trucht', type: 'recovery', text: 'Bardzo krótki i bardzo wolny bieg dzień po mocnym treningu. Ma rozruszać, a nie zmęczyć.', how: '20–30 min w strefie Z1. Wolniej, niż ci się wydaje.' },
  { id: 'strides', term: 'Przebieżki', aka: 'strides, rytmy (RT)', text: 'Krótkie, 15–20 s przyspieszenia do szybkiego, ale luźnego tempa, z pełnym odpoczynkiem. Uczą techniki i szybkości bez zmęczenia.', how: '4–6 × 15–20 s po spokojnym biegu, 1–2 razy w tygodniu. Przerwa: marsz albo trucht 60–90 s.' },
  { id: 'trucht', term: 'Trucht', text: 'Bardzo wolny bieg, niewiele szybszy od marszu. Używany jako przerwa między odcinkami albo na rozgrzewkę.' },
  { id: 'warmup', term: 'Rozgrzewka i schłodzenie', aka: 'warm-up, cool-down, WU/CD', text: 'Przed mocnym treningiem 10–20 min truchtu (plus ewentualnie skipy i przebieżki), po nim 5–15 min spokojnie. Rozgrzewka poprawia wynik i samopoczucie na odcinkach.' },
  { id: 'treadmill', term: 'Bieżnia mechaniczna', aka: '„kołowrotek”, treadmill', type: 'treadmill', text: 'Bieg na bieżni. Dystans liczy czujnik zegarka albo bieżnia – bywa niedokładny. Ustaw nachylenie 1%, żeby wysiłek był podobny jak na zewnątrz.' },
  { id: 'race', term: 'Zawody', aka: 'start, race, parkrun, życiówka (PB/PR)', type: 'race', text: 'Start na wynik. Życiówka (PB, PR) to najlepszy wynik w życiu na danym dystansie. Po zawodach potrzeba kilku dni lżejszego biegania – mniej więcej 1 dzień na każde 1–2 km startu na maksa.' },
  { id: 'cadence', term: 'Kadencja', aka: 'spm, kroki na minutę', text: 'Liczba kroków na minutę. Zwykle 160–185. Zwiększenie kadencji o 5–10% (przy tym samym tempie) skraca krok i zmniejsza obciążenie kolan i bioder. Nie celuj na siłę w magiczne 180.' },
  { id: 'negative', term: 'Negative split', aka: 'negatywny podział', text: 'Druga połowa biegu szybsza niż pierwsza. Najczęściej najlepsza strategia na zawodach – rezerwy zostają na koniec, zamiast „umierać” w drugiej połowie.' },
  { id: 'positive', term: 'Positive split', text: 'Druga połowa wolniejsza niż pierwsza. Zwykle znak za szybkiego startu.' },
  { id: 'taper', term: 'Tapering', aka: 'roztrenowanie przed startem, „szlif”', text: 'Zmniejszenie objętości treningu przed ważnymi zawodami (o ok. 40–60%) przy zachowaniu krótkich mocnych akcentów. Zmęczenie znika, forma zostaje.', how: '5 km / 10 km: ok. 7–10 dni. Półmaraton: ok. 10–14 dni. Maraton: 2–3 tygodnie.' },
  { id: 'hrmax', term: 'HRmax', aka: 'tętno maksymalne', text: 'Najwyższe tętno, jakie potrafisz osiągnąć. Wzory z wieku (np. 208 − 0,7 × wiek) mylą się nawet o 10 uderzeń – lepiej wpisać najwyższe tętno zmierzone na zawodach albo po mocnym podbiegu.' },
  { id: 'karvonen', term: 'Metoda Karvonena', aka: 'rezerwa tętna, HRR', text: 'Strefy liczone z rezerwy tętna: (HRmax − tętno spoczynkowe) × % + tętno spoczynkowe. Dokładniejsza niż sam % HRmax, bo uwzględnia twoją kondycję. Wpisz tętno spoczynkowe w Ustawieniach.' },
  { id: 'zones', term: 'Strefy tętna (Z1–Z5)', aka: 'zakresy', text: 'Z1 regeneracja, Z2 spokojna baza (BC1), Z3 tempo (BC2), Z4 próg (BC3), Z5 VO2max (interwały). Twoje strefy są w zakładce Trener.' },
  { id: '8020', term: 'Zasada 80/20', aka: 'trening spolaryzowany', text: 'Ok. 80% czasu biegania spokojnie, ok. 20% mocno. Tak trenuje większość najlepszych biegaczy – i działa też u amatorów. Najczęstszy błąd: wszystko w „szarej strefie” – za szybko na regenerację, za wolno na bodziec.' },
  { id: 'drift', term: 'Dryf tętna', aka: 'decoupling, Pa:HR', text: 'Wzrost tętna przy tym samym tempie w drugiej połowie biegu. Poniżej 5% na spokojnym biegu = dobra baza tlenowa. Rośnie w upale, przy odwodnieniu i zmęczeniu.' },
  { id: 'form', term: 'Forma, kondycja, zmęczenie', aka: 'fitness, fatigue, CTL/ATL/TSB', text: 'Model z obciążeń treningowych: kondycja to średnie obciążenie z ok. 6 tygodni, zmęczenie – z ostatniego tygodnia. Forma = kondycja − zmęczenie. Przed startem forma powinna wyjść na plus (tapering).' },
  { id: 'trimp', term: 'Obciążenie treningowe (TRIMP)', text: 'Liczba łącząca czas i intensywność biegu (z tętna). Godzina spokojnie to mniej więcej tyle co 30–40 min mocno.' },
  { id: 'riegel', term: 'Prognoza wyniku (wzór Riegela)', text: 'Przelicza wynik z jednego dystansu na inny: czas × (nowy dystans / stary dystans)^1,06. Działa dobrze między podobnymi dystansami; na maraton bez długich wybiegań zwykle jest zbyt optymistyczny.' },
  { id: 'pace', term: 'Tempo', aka: 'min/km', text: 'Czas na kilometr, np. 5:00 /km. Im mniejsza liczba, tym szybciej. 5:00 /km = 12 km/h.' },
  { id: 'splits', term: 'Splity', aka: 'międzyczasy, odcinki km', text: 'Czasy kolejnych kilometrów. Pokazują, czy biegłeś równo, gdzie zwolniłeś i jak reagowało tętno.' },
  { id: 'ok', term: 'Odcinki i przerwy', aka: '„5 × 1 km p. 2 min”', text: 'Zapis treningu: liczba powtórzeń × długość odcinka, p. = przerwa. „p. 2 min tr.” = przerwa 2 minuty truchtem.' },
  { id: 'deload', term: 'Tydzień lżejszy', aka: 'deload, roztrenowanie', text: 'Co 3–4 tygodnie zmniejsz kilometraż o ok. 20–30%. Pozwala odbudować się po kilku cięższych tygodniach i zmniejsza ryzyko kontuzji.' },
  { id: 'brick', term: 'Ściana', aka: '„ściana” na maratonie, bonk', text: 'Nagły kryzys ok. 30.–35. km maratonu, gdy kończy się glikogen. Chronią przed nią długie wybiegania, rozsądne tempo startu i jedzenie żeli w trakcie.' },
]
