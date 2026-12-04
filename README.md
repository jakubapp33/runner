# Runner

Darmowa aplikacja (PWA) do analizy biegów ze Stravy: historia z mapą i splitami, rekordy i ich historia, porównanie dwóch biegów, cele, forma, prognozy, typy biegów ze slangiem biegaczy, strefy tętna i porady. Dane zostają w telefonie.

## Połączenie z Garminem (w aplikacji: Ustawienia → Połącz z Garminem)
1. Dodaj Runnera do ekranu początkowego i otwórz go z ikony.
2. Na https://connect.garmin.com/app/settings/personalApiToken utwórz osobisty klucz API (Create Key, ważność 1 rok) i skopiuj go.
3. Wklej klucz w Runnerze i stuknij „Połącz”.

Garmin nie pozwala na zapytania z przeglądarki, więc idą przez mały przekaźnik na Cloudflare (`worker/`), który niczego nie zapisuje.

`npm run dev` · `npm test` · `npm run deploy`
