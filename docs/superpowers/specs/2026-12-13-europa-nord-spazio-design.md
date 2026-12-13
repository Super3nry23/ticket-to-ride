# Europa: spazio nel nord e mappa allineata — design

Data: 2026-12-13
Stato: approvato il 2026-12-13
Ramo di lavoro: `fix/europa-nord-spazio` (base `main` a `0b17928`)

## Intento

La plancia Europa è completa e giocabile, ma nel nord le tratte si
stringono: Bruxelles, Amsterdam, Dieppe, Essen e Francoforte sono troppo
vicine e i vagoni di tratte diverse arrivano a pochi pixel, in alcuni casi
a sovrapporsi. L'utente ha chiesto di **allargare quelle cinque città di
circa 10–18 px** e di far seguire la mappa, senza rinunciare ai vagoni a
grandezza piena.

Il problema non è il disegno delle tratte: è lo spazio fisico. Il
rilassamento attuale (`EUROPE_LAYOUT.carWidth = 24`) garantisce la
lunghezza delle tratte, ma la geometria resa usa `SPREAD = 18`,
`LANE = 11` e `MAX_FAN = 20`; nel nord il fan di Parigi spinge alcune
tratte dentro le altre. Prima di questa modifica si misurano 18 coppie di
vagoni del nord sotto i 6 px e 4 coppie in sovrapposizione sull'intero
tabellone.

La modifica resta confinata a Europa: gli USA mantengono coordinate,
geometria, regole, suoni, animazioni, privacy e PWA. La mappa Europa
continua a essere originale (Natural Earth, dominio pubblico) e viene
deformata in modo deterministico per restare allineata alle città.

## Obiettivi

- Allargare Bruxelles, Amsterdam, Dieppe, Essen e Francoforte con uno
  spostamento radiale di 10–18 px rispetto alla posizione attuale.
- Eliminare le sovrapposizioni di vagoni e portare ogni coppia di vagoni
  di tratte non correlate ad almeno 6 px, nel nord e — se possibile senza
  altri compromessi — sull'intero tabellone.
- Mantenere i vagoni Europa a grandezza piena: ogni tratta continua ad
  avere `carWidth >= 23.5` px.
- Far seguire alla mappa (terra, laghi, confini) le città spostate, con
  errore massimo di 0,1 px nei punti città e senza pieghe.
- Non cambiare la geometria USA.
- Lasciare invariati regole, UI italiana, suoni, animazioni, privacy,
  stanze online, salvataggi e PWA offline.

## Non obiettivi

- Rifare il tabellone Europa o cambiare la proiezione Mercatore.
- Comprimere i vagoni Europa sotto i 23,5 px.
- Spostare città diverse dalle cinque richieste, oltre al piccolo
  aggiustamento di Budapest descritto sotto.
- Introdurre nuove dipendenze runtime o nuovi servizi.
- Cambiare il motore, il server o il formato dei salvataggi.
- Toccare la plancia USA o il suo stile.

## Anti-obiettivi

- Ottenere spazio riducendo i vagoni o la lunghezza visiva delle tratte.
- Sistemare il nord rompendo il sud o il centro (Parigi, Vienna,
  Budapest, Zagabria).
- Deformare la mappa con pieghe, coste spezzate o città fuori posto.
- Cambiare l'aspetto degli USA per effetto collaterale del refactor.
- Marcare il lavoro come finito senza aver rigenerato dati e mappa
  insieme.

## Vincoli

- Vanilla ES modules e Node standard library: nessuna dipendenza nuova.
  `puppeteer-core` resta solo negli strumenti di verifica.
- La geometria è deterministica: stessi input, stesse coordinate.
- `ttr-europa/` resta uno spazio di lavoro dell'amico, in sola lettura.
- I file generati (`europe-data.js`, `map-art-europe.js`) si committano;
  a runtime non si scarica nulla.
- Gli USA sono il tabellone predefinito e non devono cambiare.
- Interfaccia e documentazione in italiano; stile del codice esistente.
- Il test `test/route-geometry.test.js` continua a richiedere
  `carWidth >= 23.5` su ogni tratta Europa.

## Approcci considerati

**A. Espansione radiale dopo il rilassamento, tuning geometrico per
tabellone e deformazione TPS della mappa — scelta.**

Le cinque città vengono allontanate da Parigi dopo il rilassamento, così
il rilassamento non annulla lo spostamento. La geometria riceve parametri
Europa separati (inset dei vagoni, larghezza minima, fan massimo), mentre
gli USA restano sui valori attuali. La mappa viene deformata con una
thin-plate spline che passa esattamente per tutte le 47 città. È la sola
combinazione provata che rispetta insieme spazio, vagoni pieni, mappa
allineata e USA invariati.

**B. Aumentare solo il rilassamento (carWidth target, stiffness,
anchor).**

Il rilassamento è già tarato su 24 px e sposta molte città per ragioni
geografiche. Aumentarlo muove l'intero tabellone, non solo il nord, e il
fan alle città resta il collo di bottiglia. Gli spostamenti radiali fatti
prima del rilassamento vengono inoltre riassorbiti (misurato: Dieppe
6,3 px invece di 10, Francoforte 10,3 px invece di 17). Scartato.

**C. Comprimere i vagoni Europa a 18 px.**

Libera spazio subito, ma contraddice il requisito dei vagoni pieni e il
test esistente `carWidth >= 23.5`; cambierebbe l'aspetto della plancia
già approvata. Scartato.

**D. Per la coppia Wien–Budapest / Budapest–Zagrab: piegare la tratta
oppure spostare Budapest.**

Una piega `bend = -0.14` su Budapest–Zagrab porta il minimo a 6,65 px, ma
curva una tratta corta e lascia il nodo di Budapest nello stesso spazio.
Uno spostamento di Budapest di 6 px a est e 8 px a nord porta il minimo a
6,86 px, mantiene le tratte dritte e dà più spazio a tutte le tratte
incidenti. Scelto lo spostamento; la piega resta l'alternativa se
l'utente preferisce non muovere Budapest.

**E. Deformazione della mappa: TPS contro campo gaussiano/Shepard.**

Un campo gaussiano è liscio ma non passa esattamente per le città
(residuo massimo circa 35 px); lo Shepard esatto interpolava le città ma
pizzicava la costa olandese. La thin-plate spline passa esattamente per
tutte le 47 città, è liscia e non produce pieghe (determinante minimo
0,1197 su griglia da 1 px). Scelta la TPS.

## Design

### 1. Città e spazio nel nord

La pipeline del generatore diventa:

```
CSV coordinate reali
  → proiezione Mercatore (europe-projection.mjs)
  → relaxLayout (tools/europe-layout.mjs)
  → espansione radiale delle cinque città
  → aggiustamento di Budapest
  → arrotondamento a 5 decimali
  → src/engine/games/europe-data.js
```

L'espansione radiale usa Parigi come origine e si applica **dopo** il
rilassamento, quando le posizioni sono già stabilizzate:

```
distanza = hypot(city - parigi)
spostamento = clamp(distanza * (FACTOR - 1), 10, 18)
city += normalizza(city - parigi) * spostamento
```

con `FACTOR = 1.12`. Il clamp garantisce che ogni città si muova di
10–18 px anche quando la distanza da Parigi è piccola o grande. I valori
esatti sono:

| Città | Prima (px, schermo) | Dopo (px, schermo) | Spostamento |
|---|---:|---:|---:|
| Bruxelles | 412,4 · 371,9 | 417,3 · 362,1 | 10,9 px |
| Amsterdam | 388,3 · 312,6 | 390,4 · 295,7 | 17,0 px |
| Dieppe | 321,5 · 413,5 | 313,6 · 407,3 | 10,0 px |
| Essen | 505,0 · 331,9 | 518,3 · 319,8 | 18,0 px |
| Frankfurt | 510,4 · 422,9 | 527,1 · 419,2 | 17,1 px |

Le coordinate sono in pixel con l'asse Y verso il basso, come le usa il
generatore; nei dati normalizzati l'asse Y è verso l'alto. Parigi non si
muove.

**Budapest.** Per risolvere la coppia Wien–Budapest / Budapest–Zagrab
(3,08 px con la sola espansione), Budapest viene spostata di 6 px a est e
8 px a nord (10,0 px totali):

| Città | Prima (px) | Dopo (px) | Spostamento |
|---|---:|---:|---:|
| Budapest | 776,2 · 478,1 | 782,2 · 470,1 | 10,0 px |

Lo spostamento non fa parte delle cinque città richieste: è un
aggiustamento locale al nodo più affollato del sud, motivato dal criterio
«nessun vagone sotto i 6 px» esteso all'intero tabellone. Se l'utente
preferisce non muovere Budapest, l'alternativa è la piega
`bend = -0.14` su Budapest–Zagrab (minimo 6,65 px).

### 2. Geometria delle tratte

`src/engine/games/europe.js` aggiunge alla propria geometria:

```js
geometry: {
  trim: 20,
  carInset: 24,
  minCarWidth: 23.5,
  maxFan: 12,
}
```

I valori predefiniti di `src/client/js/route-geometry.js` restano quelli
USA: `trim = 23`, `carInset = 0`, `minCarWidth = 18`, `maxFan = 20`,
`SPREAD = 18`, `LANE = 11`, `FAN_ANGLE = 0.95`, `CAR_GAP = 3.2`,
`BAND_H = 14`, larghezza massima 34. In questo modo gli USA non cambiano
nemmeno di un pixel.

Per ogni tratta il calcolo diventa:

```
inset = min(carInset,
            max(0, (usable - length * minCarWidth
                         - (length - 1) * CAR_GAP) / 2))
carWidth = max(minCarWidth,
               min(34, (usable - 2 * inset
                              - (length - 1) * CAR_GAP) / length))
```

I vagoni partono dopo `inset` e la banda continua a seguire il primo e
l'ultimo vagone. Il clamp dell'inset è la garanzia che nessuna tratta
Europa scenda sotto 23,5 px: se lo spazio non basta, l'inset si riduce
prima di comprimere i vagoni. Il rilassamento continua a puntare a 24 px,
quindi il caso normale resta 24 px o poco meno sulle tratte più corte.

`maxFan` diventa un parametro per tabellone. Il valore Europa 12 evita
che il fan di Parigi spinga Parigi–Marsiglia dentro Pamplona–Parigi; il
valore USA resta 20 (la tratta USA più offsets usa esattamente 20, quindi
non va toccata). Aumentare `LANE` o `SPREAD` è stato provato e peggiora:
`LANE = 12` crea nuove coppie nord sotto i 6 px, `SPREAD` più grande
sposta il problema verso Parigi.

Misure del candidato completo (fattore 1,12 + Budapest + parametri
sopra):

| Metrica | Prima | Dopo |
|---|---:|---:|
| Coppie di vagoni nord sotto 6 px | 18 | 0 |
| Sovrapposizioni SAT di vagoni (globale) | 4 | 0 |
| Minimo globale tra vagoni non correlati | 0 px (sovrapposizioni) | 6,86 px |
| Tratte con `carWidth < 23.5` | 0 | 0 |
| Bande di tratte non correlate sovrapposte | 0 | 0 |
| Distanza minima tra bande non correlate | — | 23,77 px |
| Distanza minima banda–città estranea | — | 33,83 px |

La coppia minima dopo la modifica è Bruxelles–Parigi #0 / Francoforte–
Parigi #2 (6,86 px). Il test userà una distanza poligono-poligono con
separazione degli assi e distanza segmento-segmento, non la sola distanza
tra vertici: la metrica vecchia non vedeva le sovrapposizioni incrociate.

### 3. Mappa allineata (thin-plate spline)

`tools/make-map-europe.mjs` continua a proiettare Natural Earth con la
stessa Mercatore e a generare terra, laghi e confini. Prima di ritagliare
e semplificare, ogni punto proiettato viene deformato.

I punti di controllo sono tutte le 47 città:

```
sorgente = (project(lon, lat).x * W, project(lon, lat).y * H)
destinazione = (city.x * W, city.y * H)
delta = destinazione - sorgente
```

Le coordinate dell'arte sono nello stesso spazio y-up dei path attuali
(il tabellone le ribalta con `translate(0 H) scale(1 -1)`).

La deformazione è una TPS con nucleo `phi(r) = r² ln(r)` e termini
affini, risolta con eliminazione gaussiana a pivoting parziale. Le
coordinate vengono normalizzate su una base di 1000 px per il
condizionamento; i delta restano in pixel. Con `lambda = 0` la TPS passa
esattamente per i punti di controllo:

- errore massimo nelle 47 città: 0,00 px;
- determinante minimo della Jacobiana su griglia da 1 px: 0,1197;
- determinanti negativi: 0.

Il generatore applica la deformazione a terra, laghi e confini prima di
`outside`, `clipPolygon`/`clipSegment` e `simplify`, così il ritaglio
avviene nello spazio finale. Se il controllo della Jacobiana trova un
determinante non positivo, il generatore si ferma con errore: non si
committa una mappa piegata.

Il file generato esporta anche i punti di controllo:

```js
export const MAP_WARP = [
  { id: 'lisboa', fromX, fromY, toX, toY },
  // ... 47 voci
];
```

Non serve a runtime per disegnare, ma permette a un test di verificare
che la mappa sia stata rigenerata dalle città attuali. Se le coordinate
delle città cambiano e la mappa no, il test fallisce.

### 4. Ordine di generazione e cache

L'ordine è obbligatorio:

```bash
node tools/make-europe-data.mjs
node tools/make-map-europe.mjs
```

`make-map-europe.mjs` legge le posizioni finali da
`src/engine/games/europe-data.js` (tramite `EUROPE.cities`) e le
confronta con la proiezione del CSV. Se manca una città o un id non
corrisponde, si ferma. Entrambi i file generati si committano.

La cache del service worker passa da `ttr-v29` a `ttr-v30` perché
cambiano dati e arte Europa. Nessun altro modulo client cambia per gli
USA.

## Criteri di accettazione

1. Le cinque città si spostano di 10–18 px rispetto alla posizione
   attuale, radialmente da Parigi; Budapest si sposta di 10 px.
2. Ogni coppia di vagoni di tratte non correlate (non stessa tratta, non
   stessa coppia doppia) ha distanza poligonale ≥ 6 px; nessuna
   sovrapposizione SAT.
3. Ogni tratta Europa ha `carWidth >= 23.5` px.
4. Nessuna banda di tratta non correlata si sovrappone; la distanza
   minima banda–banda resta ≥ 14 px e banda–città estranea ≥ 20 px.
5. La mappa deformata passa per tutte le 47 città con errore ≤ 0,1 px e
   non ha pieghe (determinante positivo).
6. La geometria USA è identica a prima (posizioni, angoli, larghezze e
   path dei vagoni).
7. `npm test` verde; smoke Europa, mobile e online con 0 errori; PWA
   offline funzionante con la nuova cache.
8. Nessuna modifica a regole, UI, suoni, animazioni, privacy o server.

## Strategia di test

**Geometria Europa** (`test/route-geometry.test.js` o nuovo file):
- test SAT di sovrapposizione dei vagoni Europa, come già avviene per gli
  USA;
- distanza minima ≥ 6 px tra vagoni di tratte non correlate, con
  distanza poligonale completa;
- test bande: nessuna banda non correlata a distanza < 14 px;
- test banda–città estranea: soglia `CITY_R + BAND_H / 2 = 20 px`;
- test `carWidth >= 23.5` già presente, esteso se serve a tutte le
  tratte;
- regressione USA: snapshot leggero della geometria (o hash
  canonico) catturato prima del refactor e confrontato dopo.

**Mappa** (`test/europe-art.test.js`):
- `MAP_WARP` ha 47 voci con id unici e valori finiti;
- per ogni voce, `toX/toY` coincide con `EUROPE.cities` in pixel entro
  0,1 px;
- i path non contengono `NaN` e iniziano con `M`;
- il generatore ha già validato la Jacobiana; il test può ripetere il
  controllo sui punti di controllo esportati.

**Dati** (`test/europe-data.test.js`):
- i conteggi esistenti restano 47 città, 101 tratte, 46 biglietti;
- se si estrae la funzione di espansione, test puro del clamp 10–18 px e
  del fattore 1,12 su punti sintetici;
- Sofia/Atene e i nomi normalizzati restano validi.

**Verifica manuale e smoke:**
- rendering della plancia Europa a 1400×820 e su mobile;
- zoom sul nord (Parigi–Bruxelles–Amsterdam–Dieppe–Essen–Francoforte) e
  sul nodo Budapest–Zagabria;
- smoke locale Europa, smoke online a due client, smoke mobile e PWA
  offline;
- `tools/check-car-overlaps.mjs --game=europe` e
  `tools/check-band-overlaps.mjs --game=europe` senza hit.

## Rischi e questioni aperte

- **TPS e costa olandese:** la TPS è liscia ma globale; un delta locale
  può spostare leggermente anche coste lontane. Il prototipo non mostra
  pieghe e la costa resta leggibile; la verifica visiva del nord è
  obbligatoria prima del commit.
- **Budapest extra:** spostare Budapest non era nella richiesta
  iniziale. È la soluzione più pulita per il minimo globale, ma se
  l'utente preferisce non muoverla si torna alla piega di
  Budapest–Zagrab (6,65 px).
- **Etichette:** le cinque città e Budapest si muovono; le etichette
  Europe hanno già un layout dedicato. Va rifatto lo screenshot e
  controllato che non nascano sovrapposizioni intorno a Bruxelles,
  Amsterdam e Budapest.
- **Peso della mappa:** la TPS non aggiunge punti, quindi il modulo
  `map-art-europe.js` resta della stessa dimensione. `MAP_WARP` aggiunge
  poche centinaia di byte.
- **PWA:** la cache va bumpata e lo smoke offline rifatto; senza bump il
  browser può continuare a mostrare la mappa vecchia.

## Ordine di realizzazione

1. Estrarre l'espansione radiale e l'aggiustamento di Budapest in
   `tools/europe-layout.mjs` (o in un modulo puro vicino), applicarli in
   `tools/make-europe-data.mjs` dopo il rilassamento e rigenerare
   `europe-data.js`.
2. Aggiungere i parametri per tabellone in `route-geometry.js`, configurare
   Europa e verificare che gli USA siano identici.
3. Aggiungere la TPS a `make-map-europe.mjs`, esportare `MAP_WARP`,
   rigenerare `map-art-europe.js` e controllare le pieghe.
4. Aggiungere i test di geometria, mappa e regressione USA.
5. Bumpare `ttr-v30` in `src/client/sw.js`.
6. Eseguire `npm test`, gli smoke, i checker e la verifica visiva.
7. Commit sul ramo, merge su `main` solo dopo verifica, push.

## Decisioni prese in questo documento

- **Espansione radiale dopo il rilassamento**, fattore 1,12, clamp
  10–18 px, origine Parigi. (Direzione già scelta dall'utente; numeri
  finalizzati qui.)
- **Budapest +6 px a est, −8 px a nord** per chiudere il minimo globale;
  alternativa: piega −0,14 su Budapest–Zagrab.
- **Parametri Europa separati:** `carInset = 24`,
  `minCarWidth = 23.5`, `maxFan = 12`; USA sui valori attuali.
- **TPS esatta su tutte le 47 città** per la mappa, con controllo delle
  pieghe e `MAP_WARP` esportato per i test.
- **Nessuna nuova dipendenza**, dati e mappa rigenerati e committati,
  cache PWA bumpata.

## Cosa resta al costruttore

- Scegliere la forma esatta dello snapshot di regressione USA (hash
  canonico o fixture leggera).
- Decidere se l'espansione radiale vive in `europe-layout.mjs` o in un
  modulo dedicato, mantenendo la pipeline leggibile.
- Scegliere la risoluzione della griglia di controllo della Jacobiana
  (1 px o 4 px) e il messaggio d'errore del generatore.
- Rifinire l'ordine di clipping/semplificazione della mappa se la TPS
  sposta qualche punto fuori bordo.
- Controllare visivamente le etichette dopo lo spostamento e, se serve,
  aggiornare i suggerimenti di posizione esistenti.

## Approvazione

Questa proposta non modifica ancora nessun file di gioco. Dopo
l'approvazione si passa al piano di implementazione (`writing-plans`) e
solo dopo si tocca il codice.
