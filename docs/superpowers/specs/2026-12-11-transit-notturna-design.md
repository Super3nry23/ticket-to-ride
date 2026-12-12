# “Transit notturna” — tabellone e chrome di gioco

Data: 2026-12-11
Stato: implementato (2026-12-11) — verificato con la suite completa
Sostituisce: `2026-12-11-poster-board-design.md`

## Intento

Portare nel gioco di produzione la direzione visiva approvata nel mockup
`/mockups/night-board.html`: un tabellone notturno, moderno e leggibile, con
tratte ferroviarie spesse, vagoni riconoscibili e nomi delle città collocati
negli spazi liberi. L’interfaccia resta quella attuale (dark glass, teal
profondo), allineata alla nuova palette con accenti corallo e menta.

Il tabellone deve sembrare una mappa della metropolitana notturna, non un
diagramma: oceano blu-inchiostro, terra teal scura, nodi luminosi, tratte
colorate e treni in primo piano.

## Decisioni approvate

- **Orientamento**: Nord in alto. Le coordinate città di `data.js` sono
  latitudini (Y crescente verso l’alto) e vanno ribaltate in SVG
  (`y = H - city.y * H`). Anche la mappa (`LAND_PATH`, `STATES_PATH`,
  `LAKES_PATH`) va ribaltata con `translate(0 H) scale(1 -1)` e l’ombra della
  terra deve cadere verso l’alto (`dy = -10`).
- **Tratte**: geometria a ventaglio agli estremi delle città, corsie separate
  per le doppie, curve cubiche. Invariante: nessuna sovrapposizione tra bande
  di tratte diverse e nessuna sovrapposizione tra vagoni di tratte diverse
  (escluse le due corsie della stessa tratta doppia).
- **Tratte libere**: caselle rettangolari classiche (“schacchetti”), smorzate
  del 18% verso il fondo notturno. Le tratte occupabili pulsano e mostrano il
  colore pieno.
- **Tratte occupate**: catena di vagoni con bordo nero marcato, corpo nel
  colore del giocatore, finestrini, lucido sul tetto, sottocarro, ruote, faro
  giallo in testa e luce rossa in coda. Alone colorato attorno alla tratta.
- **Tratte chiuse**: linea tratteggiata e piccola X, disegnata sotto i treni e
  spostata verso l’esterno della corsia per non finire sopra i vagoni.
- **Città**: nodo a cerchi concentrici (alone, anello menta, nucleo chiaro).
  Nomi in Inter pesante con alone scuro.
- **Etichette**: posizionamento automatico attorno al nodo, ricerca ogni 7,5°
  su raggi 22–78, con penalità per tratte, nodi, altre etichette e bordi.
  Le etichette non coprono il proprio nodo. Sopra raggio 44 compare una linea
  puntinata di collegamento. Toronto e le città dense devono restare entro
  ~56 px dal nodo; il massimo accettato è 78 px.
- **Palette**:
  - inchiostro `#041115`, oceano `#071b24 → #030e14`
  - terra `#12313a → #0a222a`
  - menta `#d7e8e5`, corallo `#ff6a5c`, oro `#e2b34a`
  - tratte: viola `#ad7fe0`, bianco `#f5eddb`, blu `#54a6ef`,
    giallo `#f2cc55`, arancione `#f19152`, nero `#6d7d80`,
    rosso `#f26459`, verde `#63c979`, grigio `#9db0b1`
  - giocatori: rosso `#f2645a`, blu `#55a6ef`, verde `#63c979`,
    giallo `#f4d05a`, nero `#a7b4b6`
- **Chrome di gioco**: vassoio, pannelli laterali e carte restano dark glass,
  con bordi menta, accenti corallo e oro. Le carte diventano biglietti
  ferroviari piatti con fascia colore, timbro del numero e locomotiva a stella
  dorata. I modali restano chiari, come biglietti di carta in contrasto con il
  tabellone notturno.

## Non obiettivi

- Nessuna modifica a regole, motore, server, dati o flussi.
- Nessun asset ufficiale, nessuna texture importata, nessuna dipendenza nuova.
- Non si riscrive il layout delle schermate home/setup/lobby.
- Non si cambiano i modali oltre l’allineamento cromatico già esistente.

## Vincoli tecnici

- Tabellone come unico SVG con `viewBox 0 0 1400 820`, per mantenere la
  panoramica mobile.
- Le etichette città restano testo SVG selezionabile con alone.
- Le tratte restano interattive: `data-route-id`, `role`, `aria-label`,
  `<title>` e percorso di hit con `pointer-events: stroke`.
- Gli stati `is-free`, `is-owned`, `is-closed`, `is-ready`, `is-selected`
  conservano il significato attuale; `is-ready` solo per tratte occupabili
  nel turno corrente.
- `prefers-reduced-motion` disattiva il pulsare delle caselle pronte.
- Il service worker deve continuare a funzionare offline; i nuovi moduli
  entrano nella shell e la cache passa a `ttr-usa-v4`.

## Ambito tecnico

- `src/client/js/route-geometry.js` (nuovo): geometria condivisa, punti città
  ribaltati, corsie, curve, vagoni.
- `src/client/js/board-labels.js` (nuovo): posizionamento automatico etichette
  e linee guida.
- `src/client/js/board.js`: renderer SVG del tabellone, stati, mappa ribaltata,
  nodi, tratte, vagoni, bussola.
- `src/client/js/app.js`: montaggio del tabellone e posizionamento etichette
  dopo ogni render.
- `src/client/styles.css`: stile tabellone, caselle, treni, etichette, vagoni,
  vassoio e carte.
- `src/client/sw.js`: bump cache e shell.
- `src/client/mockups/*`: il mockup continua a funzionare e importa il modulo
  geometrico di produzione.
- `tools/check-car-overlaps.mjs`, `tools/check-band-overlaps.mjs`: puntano al
  modulo di produzione.
- `tools/check-board.mjs` (nuovo): smoke test DOM del tabellone di produzione.

## Criteri di accettazione

- `npm test` verde (motore + nuova regressione geometria).
- 0 sovrapposizioni tra bande e tra vagoni di tratte diverse.
- 0 sovrapposizioni tra etichette; tutte le etichette dentro il tabellone.
- Nessun errore console su desktop e mobile.
- Click e tastiera su una tratta pronta aprono il modale di pagamento.
- Nessun overflow orizzontale della pagina su mobile.
- Gioco offline funzionante con la nuova cache.
