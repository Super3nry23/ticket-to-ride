# Europa base e selettore del tabellone — design

Data: 2026-12-12
Stato: proposta, in attesa di approvazione

## Intento

Una sola applicazione, non due. Quando si crea una stanza (e quando si
prepara una partita locale) si sceglie il tabellone: **Stati Uniti** o
**Europa**. Sotto Europa compaiono le espansioni 1912, così il percorso di
crescita è visibile fin da subito.

La prima versione giocabile è **Europa base completa**: plancia intera,
stazioni, gallerie, traghetti, 46 biglietti, punteggio europeo. Le varianti
1912 e i Magazzini/Depositi restano selezionabili nell'interfaccia ma
disattivati con l'etichetta «Prossimamente».

L'obiettivo non è sostituire gli USA. Gli USA restano il tabellone
predefinito, con lo stesso comportamento, gli stessi suoni, le stesse
animazioni, la stessa privacy e la stessa PWA offline. Europa è una seconda
definizione di gioco che usa lo stesso motore, lo stesso server di stanze e
lo stesso client.

## Obiettivi

- Introdurre una **definizione di gioco** (città, tratte, biglietti, mazzo,
  regole) letta da motore, server, client e salvataggi.
- Scegliere il tabellone quando si crea la stanza, prima di condividere il
  codice; la scelta si vede nell'elenco stanze e nella lobby.
- Scegliere il tabellone anche nella partita locale, così Europa è
  giocabile offline.
- Rendere Europa base completa e fedele al regolamento italiano:
  47 città, 101 tratte (11 doppie), gallerie, traghetti, 3 stazioni a testa,
  45 vagoni, 110 carte Treno, 46 biglietti (6 lunghi + 40 normali).
- Disegnare una plancia Europa **originale**, in stile transit notturna, senza
  usare scansioni o grafica del gioco originale.
- Mantenere intatti gli USA: stesse regole, stessi test, stessi salvataggi
  locali, stesse stanze online.
- Aggiungere test automatici per dati, motore, server, geometria e flussi
  caldi (galleria, traghetto, stazione).

## Non obiettivi

- Varianti 1912 giocabili (Europa Allargata, Mega Europa, Grandi Città).
- Modulo Magazzini & Depositi.
- Nuove dipendenze runtime, framework, database o servizi esterni.
- Account, matchmaking pubblico, bot, tornei, spettatori.
- Rifacimento della plancia USA o del suo stile.
- Riprodurre la plancia ufficiale o usare i suoi file.

## Anti-obiettivi

- Duplicare client/server per fare «due app».
- Rompere i salvataggi locali USA già esistenti o le stanze online in corso.
- Far trapelare mano e biglietti degli avversari attraverso la vista.
- Spedire nel repository scansioni della plancia o asset protetti.
- Trasformare la scelta del tabellone in un passaggio nascosto o in un
  parametro tecnico.

## Vincoli

- Vanilla ES modules e Node standard library: nessuna dipendenza nuova per
  l'app. `puppeteer-core` resta solo negli strumenti di verifica.
- Interfaccia in italiano, terminologia del regolamento italiano.
- Offline-first: la PWA deve continuare a funzionare, Europa locale compresa.
- Server autoritativo: il client non calcola mai stato o punteggi definitivi.
- `getView(state, viewerId)` resta l'unico punto di proiezione: mano,
  biglietti e scelte non confermate restano privati.
- Gli USA restano il default per stanze e salvataggi creati prima di questa
  modifica.
- Stile, struttura e pattern del codice esistente: niente refactor gratuiti.

## Approcci considerati

**A. Generalizzare il gioco esistente** — *scelto dall'utente il 2026-12-12*.
Una definizione di gioco passata a motore, server, client e salvataggi. Gli
USA diventano la prima definizione, Europa la seconda. Si riusano stanze,
hot-seat, PWA, suoni, animazioni, privacy e test già collaudati.

**B. App Europa separata nello stesso repository.**
Si vede la mappa prima, ma si duplicano correzioni, stanze e flussi; il
«selettore» diventa un link tra due applicazioni e le espansioni andrebbero
fatte due volte. Scartato.

**C. Partire dal core TypeScript del progetto dell'amico.**
I documenti e i dati sono ottimi, ma il motore si ferma alla creazione della
partita: non ci sono azioni, gallerie, traghetti, stazioni, stanze, UI o PWA.
Si butterebbe codice funzionante e si ripartirebbe da zero con uno stack
diverso. Scartato.

**Perché A:** è l'unica strada che tiene la promessa «una sola app» e lascia
la porta aperta alle espansioni come nuove configurazioni, non come nuovi
prodotti.

## Architettura

### 1. Definizione di gioco (motore)

Nuova cartella `src/engine/games/`:

```
src/engine/games/shared.js   → colori, nomi, punti tratta, colori giocatore
src/engine/games/usa.js      → dati e regole USA (spostati da data.js)
src/engine/games/europe.js   → dati e regole Europa base
src/engine/games/index.js    → registro GAMES, gameById(), GAME_LIST
```

Ogni definizione espone:

```js
{
  id: 'europe',
  label: 'Europa',
  board: { width: 1400, height: 820 },
  cities, routes, tickets, trainCards,
  routeById, cityById,
  rules: {
    trainsPerPlayer: 45,
    stationsPerPlayer: 3,
    initialTrainCards: 4,
    faceUpCards: 5,
    initialTickets: 3,
    initialLongTickets: 1,
    initialKeepMin: 2,
    drawTickets: 3,
    drawKeepMin: 1,
    ticketDeck: 'regular',     // 'all' per USA
    longestBonus: 10,
    unusedStationBonus: 4,
    tunnels: true,
    ferries: true,
  },
}
```

`src/engine/data.js` resta come re-export compatibile degli USA e delle
costanti condivise, così i test e gli import esistenti non si rompono. Il
motore nuovo importa dal registro, non da `data.js`.

### 2. Stato della partita

Campi aggiunti, senza cambiare `state.version`:

- `state.game`: `'usa' | 'europe'`; se manca (salvataggi vecchi) vale `'usa'`.
- `state.variant`: per ora sempre `'base'`; predisposto per il 1912.
- `state.options`: le regole effettive della partita (minimi, pescate,
  stazioni, bonus).
- `state.players[].stationsLeft` e `state.players[].stations` (città dove il
  giocatore ha costruito).
- `state.stationCities`: mappa città → proprietario, per il vincolo «una sola
  stazione per città».
- `state.pendingTunnel`: `null` oppure `{ playerId, routeId, baseCards,
  color, extraNeeded, revealed }`.
- `state.longTicketDeck`: solo durante la preparazione; dopo la distribuzione
  i biglietti lunghi avanzati escono dal gioco.

Nessun oggetto di regole o di dati statici viene serializzato nello stato:
si salva solo `game`/`variant` e si rilegge la definizione dal registro. Così
un salvataggio resta piccolo e le correzioni ai dati non rompono le partite.

### 3. Motore

`createGame({ gameId, variant, players, seed })`:

- carica la definizione;
- prepara 45 vagoni, 3 stazioni (Europa) e 4 carte Treno a testa;
- rivela 5 carte;
- per gli USA distribuisce 3 biglietti dal mazzo completo;
- per Europa distribuisce **1 biglietto lungo + 3 normali** a testa, poi
  rimuove i lunghi avanzati; il mazzo di gioco contiene solo i 40 normali
  rimasti.

`applyAction` e gli handler usano `state.game` per risolvere tratte, carte,
biglietti e nomi città. Le azioni esistenti restano le stesse; se ne
aggiungono due:

- `BUILD_STATION` `{ cityId, cards }`
- `RESOLVE_TUNNEL` `{ pay: cards }` oppure `{ abandon: true }`

Regole Europa implementate nel motore:

- **Traghetti:** `locoSpaces` è un dato della tratta; le carte locomotive
  obbligatorie non sono sostituibili. Il resto è un solo colore (tratta
  grigia).
- **Gallerie:** si paga la lunghezza normale, poi si rivelano 3 carte. Ogni
  carta del colore giocato (o locomotiva) chiede una carta extra dello stesso
  colore o una locomotiva. Se il pagamento è tutto locomotive, solo le
  locomotive rivelate contano. Se non si paga, le carte tornano in mano, le 3
  rivelate si scartano e il turno finisce. Mazzo insufficiente: si rivelano
  solo le carte disponibili; zero carte = nessun rischio.
- **Stazioni:** 1ª = 1 carta qualsiasi; 2ª = 2 carte dello stesso colore;
  3ª = 3 carte dello stesso colore. Locomotive sostituibili. Una sola
  stazione per città, massimo 3 a testa, una per turno.
- **Doppie:** con 4–5 giocatori entrambe disponibili a giocatori diversi; con
  2–3 se ne usa una sola e l'altra resta chiusa per sempre. Mai entrambe allo
  stesso giocatore.
- **Pescata biglietti:** 3, tenerne almeno 1; i biglietti scartati escono dal
  gioco.
- **Fine partita:** quando un giocatore scende a 2 vagoni o meno alla fine del
  suo turno, tutti completano un ultimo turno.
- **Punteggio:** punti tratta + biglietti completati − biglietti falliti +
  4 punti per ogni stazione non usata + 10 al percorso più lungo. Le linee
  prese in prestito da una stazione non contano per il percorso più lungo.
- **Spareggio Europa (RE-139):** prima più biglietti completati, poi meno
  stazioni usate, poi il detentore della carta European Express. Se restano
  pari, vittoria condivisa. Gli USA mantengono il loro spareggio attuale.

### 4. Stazioni a fine partita

Il regolamento lascia al proprietario la scelta di quale linea avversaria
prendere in prestito con ogni stazione. Per la prima versione il motore
**sceglie automaticamente la combinazione che massimizza il punteggio netto**
(biglietti completati meno i 4 punti persi per ogni stazione usata), con
risultato deterministico. Il riepilogo finale mostra, per ogni giocatore,
quali tratte sono state prese in prestito.

La ricerca è esaustiva e piccola: al massimo 3 stazioni, ognuna con le tratte
avversarie adiacenti alla città (o «non usata»). Le stazioni possono
concatenarsi (stazione in X prende X–Y, stazione in Y prende Y–Z) e questo è
gestito dal grafo.

L'obiettivo è massimizzare i **punti netti**: punti dei biglietti completati
grazie alle tratte prese in prestito, meno 4 punti per ogni stazione usata.
A parità di punti netti si preferisce, nell'ordine: meno stazioni usate, più
biglietti completati, combinazione lessicografica stabile. L'esclusività vale
solo tra le stazioni dello stesso giocatore: giocatori diversi possono
prendere in prestito la stessa tratta avversaria, perché il punteggio di ogni
giocatore è indipendente. Non serve quindi una risoluzione congiunta tra
giocatori.

Se in futuro si vorrà la scelta manuale, il punto di estensione è la fase di
punteggio: il motore può esporre le combinazioni legali e il client può
mostrare una schermata di scelta. Non è necessario ora.

### 5. Server e stanze

- `POST /api/rooms` accetta `{ name, gameId, variantId }`; valida il gioco nel
  registro e salva la scelta nella stanza.
- `lobbyView`, `publicRoomView` e `openRoomList` espongono `gameId`,
  `gameName` e `variantId`.
- `POST /api/rooms/:code/start` passa `gameId` e `variantId` a `createGame`.
- Chi entra in una stanza eredita la scelta; non può cambiarla.
- La scelta è fatta alla creazione, prima del codice d'invito. Se l'host ha
  sbagliato, ricrea la stanza: niente riconfigurazione a partita avviata.
- Il codice stanza, i colori giocatore, i token e la riconnessione restano
  invariati.

### 6. Client

Nuovo modulo `src/client/js/games.js` (o `board-defs.js`) che unisce la
definizione del motore alla parte visiva:

```
usa:    { ...game, landPath, lakesPath, bordersPath, labelHints, artStyle }
europe: { ...game, landPath, lakesPath, bordersPath, labelHints, artStyle }
```

Refactor mirati:

- `board.js` riceve la definizione attiva e non importa più i dati USA.
- `route-geometry.js` e `board-labels.js` diventano funzioni per definizione,
  con cache per gioco.
- `map-art.js` resta la plancia USA; `map-art-europe.js` è la nuova plancia.
- `game-ui.js` legge dal contesto la definizione attiva per brand, carte,
  regole, punteggio e nomi.
- `app.js` usa la definizione attiva per le tratte nei modali e nei
  pagamenti.

La vista contiene `game`, così il client sa sempre quale plancia disegnare e
quali regole mostrare, anche dopo un rientro in una stanza.

### 7. Interfaccia

**Home / creazione stanza.** Sopra il modulo «Crea stanza» compaiono due
schede grandi: **Stati Uniti** e **Europa**. La scheda scelta aggiorna il
testo dell'hero (per gli USA resta quello attuale; per Europa diventa un
testo europeo) e mostra, solo per Europa, i chip delle espansioni:

```
Base ✓   Europa Allargata (prossimamente)   Mega Europa (prossimamente)
Grandi Città (prossimamente)   Magazzini & Depositi (prossimamente)
```

Il codice stanza viene creato con la scelta già fissata. L'elenco stanze
mostra un badge «USA» o «Europa».

**Partita locale.** La schermata di preparazione ha lo stesso selettore. I
riquadri laterali cambiano i numeri: per Europa 45 vagoni, 3 stazioni, 110
carte, 46 biglietti, 4 iniziali da cui tenerne almeno 2.

**Lobby.** La stanza mostra tabellone e variante scelti, oltre ai giocatori.
L'host avvia quando ci sono almeno 2 giocatori.

**Partita.** Il brand e le tessere mostrano il tabellone attivo. In alto a
destra, per Europa, compare il contatore delle stazioni. Le azioni sono:
pesca carte, occupa tratta, pesca biglietti, costruisci stazione. Il tabellone
evidenzia città vuote in modalità stazione, tratte avversarie adiacenti alle
proprie stazioni e tratte già prese.

**Galleria.** Dopo l'invio del pagamento base compare un pannello con le 3
carte rivelate, il costo extra e due scelte: «Paga N carte» oppure
«Rinuncia». Il pannello è visibile a tutti (le carte rivelate sono pubbliche),
ma solo il giocatore di turno può agire.

**Stazione.** Si sceglie una città vuota, poi si paga: 1 carta, oppure 2/3
carte dello stesso colore. Il pannello mostra il costo e le carte valide; le
locomotive sono sempre valide.

**Traghetto.** Il pannello di pagamento mostra quante locomotive sono
obbligatorie e impedisce pagamenti senza di esse.

**Regole.** Il modale diventa a due schede, USA ed Europa; si apre sulla
scheda del tabellone attivo. Il testo Europa è una sintesi italiana delle
regole base (stazioni, gallerie, traghetti, doppie, punteggio), non una copia
del PDF.

**Risultati.** Oltre a punti tratta, biglietti e percorso più lungo, mostra
stazioni non usate (+4), tratte prese in prestito e il dettaglio dei biglietti
completati grazie alle stazioni.

### 8. Dati Europa

Fonte dei dati: le due tabelle pubbliche `11samype/TicketToRideEurope`
(`trainroutes.txt`) e `jkornel44/Ticket-to-Ride-Europe`
(`ticket-to-ride-data.js`), riconciliate con la plancia ufficiale. Le due
tabelle concordano su tutte le 101 tratte per lunghezza, colore e locomotive;
le differenze con una terza fonte (`leonsi7/ticket-to-ride-europe`) sono state
risolte guardando la plancia:

| Caso | Scelta |
|---|---|
| Berlin–Danzig | 4 spazi grigi (non 3) |
| Marseille–Zurich | 2 spazi viola, galleria |
| Rostov–Sevastopol | 4 spazi grigi, galleria |
| Erzurum–Sochi | 3 spazi rossi, galleria |
| Palermo–Smyrna | 6 spazi traghetto, 2 locomotive (non Palermo–Athina) |
| Smyrna–Athina | 2 spazi traghetto, 1 locomotiva |

Le coordinate delle 47 città vengono da
`leonsi7/ticket-to-ride-europe/cities.csv` (longitudine e latitudine reali),
con le grafie normalizzate (`Warzawa` → `Warszawa`, `Danzic` → `Danzig`,
`Khobenhaven` → `Kobenhavn`). Le posizioni normalizzate di
`jkornel44/Ticket-to-Ride-Europe` servono solo come controllo incrociato
dell'ordine dei nodi, non come coordinate della plancia. La proiezione è
Mercatore, la stessa usata per generare la costa: così i nodi e la geografia
restano allineati.

Conteggi da bloccare nei test:

- 47 città, 101 tratte, 90 coppie distinte, 11 coppie doppie.
- 13 segmenti traghetto su 11 coppie, due delle quali doppie.
- 19 gallerie.
- 46 biglietti base: 6 lunghi, 40 normali; 15 dei normali hanno il flag
  «Grandi Città» per il 1912.
- Grafo connesso; ogni città dei biglietti esiste nella plancia.

I biglietti vengono dal dataset già verificato
`ttr-europa/docs/data/tickets-1912.json`, filtrando `y1912 === false`.
Non si riscrive a mano nessun biglietto nel codice.

### 9. Plancia originale

La plancia Europa è disegnata da noi. La costa viene da **Natural Earth**
(dominio pubblico): `ne_50m_land`, `ne_50m_lakes` e, se serve,
`ne_50m_admin_0_boundary_lines_land`. Uno script in `tools/` le proietta con
la stessa proiezione delle città e genera
`src/client/js/map-art-europe.js`, che viene committato: a runtime non si
scarica nulla.

Proiezione: Mercatore, ritagliata sul riquadro Europa (Lisbona–Erzurum,
Cadice–Petrograd), normalizzata su 1400×820. Le città usano longitudine e
latitudine reali di `cities.csv` (leonsi7), quindi la costa e i nodi restano
allineati.

Stile: fondo notturno, terra in verde-teal desaturato, acqua più scura,
bordi sottili, graticola tenue, etichette città compatte. Nessun elemento
grafico della plancia ufficiale viene ricalcato. Le tratte sono disegnate dal
motore geometrico esistente (caselle, doppie, fan alle città); per le poche
tratte che si incrociano si aggiungono curve di aggiustamento per tratto,
non per città.

La plancia USA non cambia.

### 10. Persistenza e compatibilità

- I salvataggi locali contengono già lo stato completo: aggiungendo `game`
  restano compatibili. Un salvataggio senza `game` viene letto come USA.
- La chiave `ttr:local:v1` resta; non serve una migrazione distruttiva.
- Le stanze online sono in memoria: dopo il riavvio del server le partite
  online ripartono da zero, come oggi.
- I salvataggi online nel browser restano validi finché la stanza esiste.
- La PWA deve pre-cacheare i nuovi moduli (`games/*`, `map-art-europe.js`) e
  bumpare `CACHE` in `src/client/sw.js`.

### 11. Test e verifica

**Dati**
- 47 città, 101 tratte, 90 coppie, 11 doppie, 19 gallerie, 13 segmenti
  traghetto.
- Ogni tratta collega città esistenti; il grafo è connesso.
- 46 biglietti base con i conteggi 6/40/15 e i punti del regolamento.
- Le doppie hanno stessa lunghezza e `pairId` reciproco; `locoSpaces` solo su
  traghetti.

**Motore**
- Preparazione Europa: 4 carte a testa, 5 scoperte, 4 biglietti iniziali
  (1 lungo + 3 normali), minimo 2; il mazzo di gioco non contiene lunghi.
- Traghetto: pagamento senza locomotive rifiutato; con locomotive corrette
  accettato.
- Galleria: nessun extra, extra 2, rinuncia con carte restituite, pagamento
  tutto-locomotive, mazzo insufficiente.
- Stazione: costo 1/2/3, colore unico per 2/3, città occupata rifiutata,
  massimo 3, fine turno.
- Doppie: 2–3 giocatori chiudono l'altra; 4–5 permettono a giocatori diversi;
  mai entrambe allo stesso.
- Punteggio: stazione usata/non usata, biglietti completati via stazione,
  concatenazione di due stazioni, percorso più lungo senza tratte prese in
  prestito, spareggi (più biglietti completati, poi meno stazioni usate, poi
  European Express).
- Stazioni: due giocatori diversi possono prendere in prestito la stessa
  tratta; le stazioni dello stesso giocatore non possono usarla due volte.
- Ottimizzatore stazioni: massimizza i punti netti, non il numero di
  biglietti; a parità preferisce meno stazioni usate, poi più biglietti
  completati, poi una combinazione stabile.
- Regressione USA: `npm test` resta verde.

**Server**
- Creazione stanza con `gameId`; lobby e lista espongono la scelta.
- Avvio stanza Europa: lo stato ha `game: 'europe'`.
- Un giocatore non può cambiare gioco dopo la creazione.
- Privacy: la vista degli avversari non contiene mano, biglietti o scelte
  pendenti non pubbliche.

**Client e flussi**
- Geometria: nessuna sovrapposizione di caselle o etichette fuori soglia
  (adattando `tools/check-band-overlaps.mjs`, `check-car-overlaps.mjs`,
  `check-labels.mjs`).
- Smoke locale Europa: preparazione, scelta biglietti, traghetto, galleria,
  stazione, fine partita.
- Smoke online Europa con due client; smoke mobile; smoke offline/PWA.
- Verifica manuale della plancia su desktop e mobile.

### 12. Rischi e questioni aperte

- **Qualità della plancia:** 47 città sono tante; etichette e tratte possono
  sovrapporsi. Mitigazione: generazione automatica, strumenti di overlap già
  esistenti, aggiustamenti per singola tratta.
- **Peso della PWA:** la costa a 50m può produrre un modulo grande. Se serve,
  si semplifica la geometria o si usa 110m per i dettagli minori.
- **Stazioni automatiche:** è una semplificazione della scelta finale. Il
  riepilogo mostra le tratte prese in prestito, quindi il giocatore capisce
  cosa è successo. La scelta manuale resta un'estensione pulita.
- **Galleria in due passi:** introduce una fase sospesa. Va testata con
  riconnessione e con azioni concorrenti.
- **Percorso più lungo:** il grafo Europa è più grande; l'algoritmo esistente
  va misurato. Se necessario, si limita alle componenti connesse del
  giocatore.
- **Dati:** le fonti pubbliche si contraddicono su pochi tratti. I casi sono
  chiusi qui sopra e vanno bloccati con test.

### 13. Ordine di realizzazione

1. Dati Europa, registro dei giochi, test dei dati.
2. Generalizzazione del motore e regressione USA.
3. Regole Europa nel motore (traghetti, gallerie, stazioni, punteggio) e test.
4. Server: `gameId` in creazione/lobby/avvio e test.
5. Plancia Europa originale e geometria.
6. Selettore UI su home, setup locale, lobby ed elenco stanze.
7. UI di gioco Europa: stazioni, galleria, traghetto, regole, risultati.
8. Smoke test, mobile, offline, PWA.
9. Commit e push.

## Decisioni prese in questo documento

- **Una sola app**, Europa come seconda definizione di gioco. (Scelta utente.)
- **Europa base completa** come primo traguardo; 1912 visibile ma disattivato.
- **Scelta alla creazione della stanza**, non a partita avviata; anche in
  locale.
- **Stazioni risolte automaticamente** al punteggio, con dettaglio nel
  riepilogo. L'ottimizzatore massimizza i punti netti; l'esclusività delle
  tratte prese in prestito vale solo tra le stazioni dello stesso giocatore.
- **Spareggio Europa ufficiale:** biglietti completati, stazioni usate,
  European Express; gli USA restano com'è.
- **Costa da Natural Earth** (dominio pubblico), plancia originale;
  coordinate città da `cities.csv` (leonsi7) e proiezione Mercatore.
- **Nessuna nuova dipendenza** e nessun asset ufficiale nel repository.
- **USA invariati** e salvataggi vecchi letti come USA.

## Cosa resta al costruttore

- Scegliere la semplificazione esatta della costa e l'eventuale spessore dei
  confini.
- Trovare le curve di aggiustamento delle poche tratte che si incrociano.
- Definire i suggerimenti di posizione delle etichette per le città più
  affollate.
- Scegliere i dettagli CSS del selettore, del pannello galleria e del
  pannello stazione, rispettando lo stile esistente.
- Aggiungere gli smoke test definitivi e le eventuali correzioni ai dati che
  emergessero dal confronto con la plancia.

## Approvazione

Questa proposta non modifica ancora nessun file di gioco. Dopo l'approvazione
si passa al piano di implementazione (`writing-plans`) e solo dopo si tocca
il codice.
