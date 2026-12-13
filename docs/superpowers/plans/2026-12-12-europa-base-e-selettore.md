# Europa base e selettore del tabellone — piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aggiungere Europa base completa come seconda definizione di gioco nella stessa app, con selettore alla creazione della stanza e nel setup locale, senza cambiare il comportamento USA.

**Architecture:** Il motore esistente viene generalizzato con un registro `src/engine/games/` che espone definizioni (città, tratte, biglietti, mazzo, regole). Motore, server, client e salvataggi leggono `state.game`; gli USA restano la definizione predefinita e il loro codice dati viene spostato senza cambiare valori. Europa aggiunge stazioni, gallerie, traghetti, doppie e punteggio europeo.

**Tech Stack:** Node.js standard library, ES modules vanilla, SVG, service worker/PWA. Nessuna dipendenza runtime nuova. `puppeteer-core` resta solo negli strumenti di verifica.

**Spec:** `docs/superpowers/specs/2026-12-12-europa-base-e-selettore-design.md`

## Global Constraints

- Interfaccia in italiano; terminologia del regolamento italiano.
- Nessuna nuova dipendenza runtime; niente framework, database o servizi esterni.
- USA resta il tabellone predefinito e conserva regole, suoni, animazioni, privacy, salvataggi e PWA.
- Il server resta autoritativo; `getView(state, viewerId)` è l'unico punto di proiezione.
- Nessun asset o scansione della plancia ufficiale nel repository; artwork originale.
- Salvataggi vecchi senza `game` vanno letti come USA; `state.version` resta `1`.
- I file generati (`europe-data.js`, `map-art-europe.js`) si committano; a runtime non si scarica nulla.
- PWA offline-first: ogni nuovo modulo client va nel precache e la cache va bumpata.
- Commit frequenti, un commit per task, messaggi in italiano.

## Review Focus

- Un salvataggio USA creato prima di questa modifica, senza `game`, `stationCities` o `stationsLeft`, deve riaprirsi, continuare e calcolare i risultati senza errori.
- Una galleria con mazzo e scarti esauriti non deve crashare né trattenere carte: si rivelano zero carte e la tratta si completa senza extra.
- L'ottimizzatore stazioni non deve prendere due volte la stessa tratta per lo stesso giocatore né entrare in loop con stazioni concatenate; il risultato deve essere deterministico.
- In 2–3 giocatori, una tratta doppia con l'altra corsia già occupata deve risultare chiusa anche se la corsia libera è adiacente a una stazione.
- Dopo l'aggiunta dei nuovi moduli, l'app deve caricarsi offline dal service worker senza richieste di rete mancanti.

---

### Task 1: Registro dei giochi e definizione USA

**Files:**
- Create: `src/engine/games/shared.js`
- Create: `src/engine/games/usa.js`
- Create: `src/engine/games/index.js`
- Modify: `src/engine/data.js` (diventa re-export compatibile)
- Test: `test/games.test.js`

**Interfaces:**
- Consumes: nessuna.
- Produces: `DEFAULT_GAME_ID = 'usa'`; `GAME_LIST: GameDefinition[]`; `gameById(id): GameDefinition | undefined`; `gameForState(state): GameDefinition` (default USA quando `state.game` manca).
- `GameDefinition`: `{ id, label, board: { width, height }, cities, routes, tickets, longTickets, regularTickets, trainCards, cityById, routeById, rules }`.

- [ ] **Step 1: Scrivi il test che fallisce**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GAME_ID, GAME_LIST, gameById, gameForState } from '../src/engine/games/index.js';
import { CITIES, ROUTES, TICKETS } from '../src/engine/data.js';

test('il registro espone gli USA come gioco predefinito', () => {
  assert.equal(DEFAULT_GAME_ID, 'usa');
  assert.equal(gameById('usa').label, 'Stati Uniti');
  assert.equal(gameForState({}).id, 'usa');
  assert.equal(GAME_LIST.length >= 1, true);
});

test('la definizione USA conserva i dati esistenti e le sue regole', () => {
  const usa = gameById('usa');
  assert.equal(usa.cities.length, 36);
  assert.equal(usa.routes.length, 100);
  assert.equal(usa.tickets.length, 30);
  assert.equal(usa.rules.trainsPerPlayer, 45);
  assert.equal(usa.rules.initialTickets, 3);
  assert.equal(usa.rules.initialKeepMin, 2);
  assert.equal(usa.rules.ticketDiscard, 'deck');
  assert.equal(usa.rules.stations, false);
  assert.equal(CITIES.length, 36);
  assert.equal(ROUTES.length, 100);
  assert.equal(TICKETS.length, 30);
});
```

- [ ] **Step 2: Esegui il test e verifica che fallisca**

Run: `node --test test/games.test.js`
Expected: FAIL, modulo `src/engine/games/index.js` non trovato.

- [ ] **Step 3: Crea `shared.js`, sposta i dati USA e crea il registro**

`shared.js` esporta `COLORS`, `COLOR_NAMES`, `ROUTE_POINTS`, `PLAYER_COLORS`. `ROUTE_POINTS` viene esteso con `{ 7: 18, 8: 21 }` (tabella Europa, RE-055/056); gli USA non hanno tratte oltre 6, quindi il comportamento non cambia. Aggiorna `test/data.test.js` perché il `deepEqual` su `ROUTE_POINTS` includa 7 e 8.

`usa.js` contiene tabelle e calcolo di `CITIES`, `ROUTES`, `TICKETS`, `TRAIN_CARDS` oggi in `data.js`, più:

```js
export const USA = {
  id: 'usa',
  label: 'Stati Uniti',
  board: { width: 1400, height: 820 },
  cities: CITIES,
  routes: ROUTES,
  tickets: TICKETS,
  longTickets: [],
  regularTickets: TICKETS,
  trainCards: TRAIN_CARDS,
  cityById,
  routeById: (id) => ROUTE_BY_ID.get(id),
  rules: {
    minPlayers: 2, maxPlayers: 5,
    trainsPerPlayer: 45, stationsPerPlayer: 0,
    initialTrainCards: 4, faceUpCards: 5,
    initialLongTickets: 0, initialTickets: 3, initialKeepMin: 2,
    drawTickets: 3, drawKeepMin: 1, ticketDiscard: 'deck',
    longestBonus: 10, unusedStationBonus: 4,
    tunnels: false, ferries: false, stations: false,
    stationCosts: [], tieBreak: 'usa',
  },
};
```

`data.js` diventa un re-export di `shared.js` e `usa.js`. `index.js` importa `USA` e costruisce `GAME_LIST`/`gameById`; `gameForState` usa `state?.game ?? DEFAULT_GAME_ID`.

- [ ] **Step 4: Esegui i test**

Run: `npm test`
Expected: PASS, tutti i test esistenti verdi.

- [ ] **Step 5: Commit**

```bash
git add src/engine/games src/engine/data.js test/games.test.js
git commit -m "refactor: estrae la definizione di gioco USA"
```

---

### Task 2: Dati Europa, proiezione e generatore

**Files:**
- Create: `tools/data/europe-cities.csv`
- Create: `tools/data/europe-routes.json`
- Create: `tools/data/tickets-1912.json`
- Create: `tools/europe-projection.mjs`
- Create: `tools/make-europe-data.mjs`
- Create: `src/engine/games/europe-data.js` (generato)
- Create: `src/engine/games/europe.js`
- Modify: `src/engine/games/index.js`
- Test: `test/europe-data.test.js`

**Interfaces:**
- Consumes: `GameDefinition` da Task 1.
- Produces: `EUROPE` con `id: 'europe'`, `label: 'Europa'`, 47 città, 101 tratte, 46 biglietti; `EUROPE_DATA` con `CITIES`, `ROUTES`, `TICKETS`, `TRAIN_CARDS`, `LONG_TICKETS`, `REGULAR_TICKETS`.
- `project(lon, lat) -> { x, y }` con `x,y` normalizzati 0..1 e `y` crescente verso nord.

- [ ] **Step 1: Copia i dati sorgente verificati**

```bash
mkdir -p tools/data
cp /tmp/opencode/europe-cities.csv tools/data/europe-cities.csv
cp /tmp/opencode/europe-routes-11s.json tools/data/europe-routes.json
cp ttr-europa/docs/data/tickets-1912.json tools/data/tickets-1912.json
```

- [ ] **Step 2: Scrivi il test dei dati Europa**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { EUROPE } from '../src/engine/games/europe.js';

test('Europa ha 47 città, 101 tratte e 46 biglietti base', () => {
  assert.equal(EUROPE.cities.length, 47);
  assert.equal(EUROPE.routes.length, 101);
  assert.equal(EUROPE.tickets.length, 46);
  assert.equal(EUROPE.longTickets.length, 6);
  assert.equal(EUROPE.regularTickets.length, 40);
  assert.equal(EUROPE.regularTickets.filter((t) => t.bigCity).length, 15);
});

test('le tratte Europa hanno doppie, gallerie e traghetti attesi', () => {
  const pairs = new Map();
  for (const route of EUROPE.routes) {
    const key = [route.a, route.b].sort().join('|');
    pairs.set(key, [...(pairs.get(key) ?? []), route]);
  }
  assert.equal(pairs.size, 90);
  assert.equal([...pairs.values()].filter((list) => list.length === 2).length, 11);
  assert.equal(EUROPE.routes.filter((r) => r.type === 'tunnel').length, 19);
  assert.equal(EUROPE.routes.filter((r) => r.type === 'ferry').length, 13);
  assert.equal(EUROPE.routes.reduce((sum, r) => sum + (r.locoSpaces ?? 0), 0), 17);
  assert.equal(Math.max(...EUROPE.routes.map((r) => r.length)), 8);
  assert.equal(EUROPE.routes.filter((r) => r.length === 8).length, 1);
});

test('ogni città e biglietto esiste e il grafo è connesso', () => {
  for (const ticket of EUROPE.tickets) {
    const { from, to } = ticket;
    assert.ok(EUROPE.cityById(from), from);
    assert.ok(EUROPE.cityById(to), to);
  }
  const adjacency = new Map(EUROPE.cities.map((city) => [city.id, []]));
  for (const route of EUROPE.routes) {
    assert.ok(EUROPE.cityById(route.a), route.a);
    assert.ok(EUROPE.cityById(route.b), route.b);
    adjacency.get(route.a).push(route.b);
    adjacency.get(route.b).push(route.a);
  }
  const seen = new Set(['lisboa']);
  const queue = ['lisboa'];
  while (queue.length) {
    for (const next of adjacency.get(queue.shift())) {
      if (!seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  assert.equal(seen.size, 47);
});

test('Sofia non è sovrapposta ad Atene e i nomi sono normalizzati', () => {
  const sofia = EUROPE.cityById('sofia');
  const athina = EUROPE.cityById('athina');
  assert.ok(Math.abs(sofia.x - athina.x) > 0.02);
  assert.ok(EUROPE.cityById('warszawa'));
  assert.ok(EUROPE.cityById('danzig'));
  assert.ok(EUROPE.cityById('kobenhavn'));
});
```

- [ ] **Step 3: Esegui il test e verifica che fallisca**

Run: `node --test test/europe-data.test.js`
Expected: FAIL, modulo non trovato.

- [ ] **Step 4: Scrivi `europe-projection.mjs` e `make-europe-data.mjs`**

`europe-projection.mjs`:

```js
export const BOARD = { width: 1400, height: 820 };
export const LON_MIN = -12, LON_MAX = 44, LAT_MIN = 35, LAT_MAX = 61;
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const Y_MIN = merc(LAT_MIN), Y_MAX = merc(LAT_MAX);
export function project(lon, lat) {
  return { x: (lon - LON_MIN) / (LON_MAX - LON_MIN), y: (merc(lat) - Y_MIN) / (Y_MAX - Y_MIN) };
}
```

`make-europe-data.mjs` deve:
- leggere CSV e JSON da `tools/data/`;
- normalizzare `Warzawa → Warszawa`, `Danzic → Danzig`, `Khobenhaven → Kobenhavn`;
- correggere `Sofia` a `lon 23.3219, lat 42.6977`;
- calcolare `x,y` con `project`, arrotondati a 5 decimali;
- normalizzare colori `pink → purple`, `gray → grey`, `whote → white`;
- applicare l'override `Erzurum–Sochi` → `type: 'tunnel'`;
- generare `id` città come slug minuscolo del nome; `id` tratta `e001…e101`; `pairId`/`lane` con lo stesso algoritmo USA;
- mappare ogni tratta in `{ id, a, b, length: len, color, type, locoSpaces: type === 'ferry' ? loco : 0, pairId, lane }`;
- filtrare i biglietti `y1912 === false`, mapparli in `{ id: 't01'…, from, to, points, long, bigCity }`, con `from`/`to` tradotti in id città;
- esportare `CITIES`, `ROUTES`, `TICKETS`, `TRAIN_CARDS` (12 per colore + 14 locomotive), `LONG_TICKETS`, `REGULAR_TICKETS`.

Esegui `node tools/make-europe-data.mjs` e committa anche il file generato.

- [ ] **Step 5: Crea `europe.js` e registralo**

`EUROPE` usa le regole:

```js
rules: {
  minPlayers: 2, maxPlayers: 5,
  trainsPerPlayer: 45, stationsPerPlayer: 3,
  initialTrainCards: 4, faceUpCards: 5,
  initialLongTickets: 1, initialTickets: 3, initialKeepMin: 2,
  drawTickets: 3, drawKeepMin: 1, ticketDiscard: 'box',
  longestBonus: 10, unusedStationBonus: 4,
  tunnels: true, ferries: true, stations: true,
  stationCosts: [1, 2, 3], tieBreak: 'europe',
}
```

Aggiungi `EUROPE` a `GAME_LIST` in `index.js`.

- [ ] **Step 6: Esegui i test**

Run: `node --test test/europe-data.test.js test/games.test.js`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add tools/data tools/europe-projection.mjs tools/make-europe-data.mjs src/engine/games test/europe-data.test.js
git commit -m "feat: aggiunge i dati verificati dell'Europa base"
```

---

### Task 3: Motore generalizzato per gioco, mazzi e preparazione Europa

**Files:**
- Modify: `src/engine/game.js`
- Modify: `src/engine/scoring.js` (solo risoluzione definizione)
- Test: `test/game-europe.test.js`
- Test: `test/game.test.js` (regressione, nessuna modifica ai casi)

**Interfaces:**
- Consumes: `gameForState`, `gameById` da Task 1/2.
- Produces: `createGame({ gameId = 'usa', variant = 'base', players, seed, startingPlayer = null, initialTickets })`.
- `state.game`, `state.variant`, `state.options`, `state.stationCities`, `state.pendingTunnel`, `state.longTicketDeck`.
- Ogni giocatore ha `stationsLeft` e `stations: []`; gli USA hanno `stationsLeft: 0`.

- [ ] **Step 1: Scrivi i test di preparazione Europa**

```js
test('la preparazione Europa distribuisce 4 carte, 1 lungo e 3 normali', () => {
  const state = createGame({ gameId: 'europe', players: makePlayers(2), seed: 7, startingPlayer: 0 });
  assert.equal(state.game, 'europe');
  assert.equal(state.options.trainsPerPlayer, 45);
  for (const player of state.players) {
    assert.equal(player.trains, 45);
    assert.equal(player.stationsLeft, 3);
    assert.equal(player.hand.length, 4);
    assert.equal(player.initialOptions.length, 4);
    assert.equal(player.initialOptions.filter((t) => t.long).length, 1);
  }
  assert.equal(state.faceUp.length, 5);
  assert.equal(state.longTicketDeck.length, 0);
  assert.equal(state.ticketDeck.length, 34); // 40 normali - 3 a testa
});

test('gli USA restano invariati', () => {
  const state = createGame({ players: makePlayers(2), seed: 7, startingPlayer: 0, initialTickets: 3 });
  assert.equal(state.game, 'usa');
  assert.equal(state.players[0].stationsLeft, 0);
  assert.equal(state.players[0].initialOptions.length, 3);
  assert.equal(state.ticketDeck.length, 24);
});
```

- [ ] **Step 2: Esegui e verifica il fallimento**

Run: `node --test test/game-europe.test.js`
Expected: FAIL, `state.game` undefined.

- [ ] **Step 3: Generalizza `createGame` e gli handler**

Sostituisci gli import statici di `ROUTES`/`TICKETS`/`TRAIN_CARDS` con `const def = gameForState(state)` e `def.routes`, `def.trainCards`, ecc. Mantieni `ROUTE_BY_ID` come funzione `routeById(def, id)`. Aggiungi:

- `state.game = def.id`, `state.variant = variant`, `state.options = { ...def.rules }`;
- `state.stationCities = {}`, `state.pendingTunnel = null`, `state.longTicketDeck = []`;
- preparazione USA: `ticketDeck = shuffle(def.tickets)`, distribuzione `Math.max(2, initialTickets)`;
- preparazione Europa: `longTicketDeck = shuffle(def.longTickets)`, 1 a testa; `ticketDeck = shuffle(def.regularTickets)`, 3 a testa; poi `longTicketDeck = []`;
- `returnTicketsToBottom` restituisce al mazzo solo se `options.ticketDiscard === 'deck'`, altrimenti scarta (Europa);
- `validateKeptTickets` usa `state.options.initialKeepMin` / `drawKeepMin`;
- `getView` espone `game`, `variant`, `stationCities`, `stationsLeft` per giocatore, `pendingTunnel` pubblico ridotto, e `rules.stations`.

- [ ] **Step 4: Esegui i test**

Run: `npm test`
Expected: PASS; i test USA restano invariati.

- [ ] **Step 5: Commit**

```bash
git add src/engine/game.js src/engine/scoring.js test/game-europe.test.js
git commit -m "feat: generalizza il motore per più tabelloni"
```

---

### Task 4: Regole Europa nel motore — traghetti, gallerie, stazioni

**Files:**
- Modify: `src/engine/game.js`
- Test: `test/game-europe.test.js`
- Test: `test/payment.test.js` (aggiunge casi traghetto)

**Interfaces:**
- Consumes: `EUROPE`, `createGame`, `applyAction` da Task 3.
- Produces: azioni `BUILD_STATION { cityId, cards }` e `RESOLVE_TUNNEL { pay }` / `{ abandon: true }`.
- `state.pendingTunnel = { playerId, routeId, baseCards, baseColor, extraNeeded, revealed }` durante la scelta.

- [ ] **Step 1: Scrivi i test fallibili**

Copri almeno:

```js
test('un traghetto richiede le locomotive obbligatorie', () => {
  // Dieppe–London: 2 spazi, 1 locomotiva obbligatoria.
  assert.throws(() => claim(state, route, ['red', 'red']), /locomotiv/i);
  claim(state, route, ['red', 'locomotive']);
  assert.equal(state.routes[route.id], 'p1');
});

test('una galleria senza carte del colore non chiede extra', () => {
  state.trainDeck = ['white', 'white', 'white']; // pescate dal fondo
  claim(state, tunnelBlue, ['blue', 'blue']);
  assert.equal(state.routes[tunnelBlue.id], 'p1');
});

test('una galleria con 2 carte del colore chiede 2 carte extra', () => {
  state.trainDeck = ['red', 'blue', 'blue'];
  claim(state, tunnelBlue, ['blue', 'blue']);
  assert.equal(state.pendingTunnel.extraNeeded, 2);
  assert.equal(state.routes[tunnelBlue.id], undefined);
  applyAction(state, 'p1', { type: 'RESOLVE_TUNNEL', pay: ['blue', 'locomotive'] });
  assert.equal(state.routes[tunnelBlue.id], 'p1');
});

test('rinunciare a una galleria restituisce le carte e chiude il turno', () => {
  const before = [...state.players[0].hand];
  applyAction(state, 'p1', { type: 'RESOLVE_TUNNEL', abandon: true });
  assert.deepEqual(state.players[0].hand, before);
  assert.equal(state.routes[tunnelBlue.id], undefined);
});

test('una galleria pagata solo con locomotive conta solo le locomotive rivelate', () => {
  state.trainDeck = ['blue', 'red', 'red'];
  claim(state, tunnelBlue, ['locomotive', 'locomotive']);
  assert.equal(state.pendingTunnel.extraNeeded, 0);
});

test('la stazione costa 1, 2 e 3 carte e chiude il turno', () => {
  buildStation(state, 'p1', 'paris', ['red']);
  assert.equal(state.players[0].stationsLeft, 2);
  assert.equal(state.stationCities.paris, 'p1');
  advanceToPlayer(state, 'p1');
  assert.throws(() => buildStation(state, 'p1', 'berlin', ['red', 'blue']), /colore/i);
  buildStation(state, 'p1', 'berlin', ['red', 'red']);
  advanceToPlayer(state, 'p1');
  buildStation(state, 'p1', 'wien', ['blue', 'blue', 'blue']);
  assert.equal(state.players[0].stationsLeft, 0);
});
```

Aggiungi test per: città già occupata da una stazione, quarta stazione rifiutata, galleria con mazzo e scarti vuoti, `RESOLVE_TUNNEL` da parte di un altro giocatore rifiutato, doppia chiusa in 2–3 giocatori, doppia disponibile a giocatori diversi in 4–5, mai entrambe allo stesso giocatore.

- [ ] **Step 2: Esegui e verifica il fallimento**

Run: `node --test test/game-europe.test.js`
Expected: FAIL sulle nuove azioni.

- [ ] **Step 3: Implementa le regole**

- `validatePayment(state, player, route, cards)` rifiuta se `cards` contiene meno di `route.locoSpaces` locomotive; per una tratta grigia continua a imporre un solo colore non-locomotiva.
- In `handleClaimRoute`, se `def.rules.tunnels && route.type === 'tunnel'`: valida il pagamento base, rivela fino a 3 carte dal mazzo (`state.trainDeck.pop()`, rimescolando gli scarti se vuoto). Conta come «match» una carta del colore base o una locomotiva; se il pagamento base è tutto locomotive, contano solo le locomotive rivelate. `extraNeeded = matches`. Se zero, completa subito; altrimenti salva `pendingTunnel` e non rimuovere ancora le carte.
- `RESOLVE_TUNNEL`: solo il giocatore in sospeso; `pay` deve avere esattamente `extraNeeded` carte del colore base o locomotive (solo locomotive se il pagamento base era tutto locomotive). Con `abandon`, scarta le carte rivelate, non toccare la mano, `endTurn`. Con pagamento, rimuovi base + extra, scarta tutto, assegna la tratta e i punti, `endTurn`.
- Tutti gli handler normali chiamano `assertNoPendingTunnel(state)`.
- `BUILD_STATION`: solo Europa; controlla fase, attore, `stationsLeft > 0`, città esistente, città non già in `stationCities`, nessuna carta pescata. Costo `options.stationCosts[3 - stationsLeft]`; valida 1 carta qualsiasi oppure 2/3 carte dello stesso colore (locomotive jolly). Aggiorna mano, scarti, `stationCities[cityId]=playerId`, `player.stations.push(cityId)`, `stationsLeft--`, poi `endTurn`.
- `endTurn` azzera `pendingTunnel`.
- `payments.js` client: `suggestPayment` e `validatePaymentChoice` rispettano `route.locoSpaces`.

- [ ] **Step 4: Esegui i test**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/engine/game.js src/client/js/payment.js test/game-europe.test.js test/payment.test.js
git commit -m "feat: regole Europa per traghetti, gallerie e stazioni"
```

---

### Task 5: Punteggio Europa e ottimizzatore stazioni

**Files:**
- Create: `src/engine/stations.js`
- Modify: `src/engine/scoring.js`
- Test: `test/stations.test.js`
- Test: `test/scoring.test.js`

**Interfaces:**
- Consumes: `gameForState`, `longestPathLength`, `ticketStatus`.
- Produces:

```js
export function optimizeStations(state, playerId, def = gameForState(state)) -> {
  tickets,              // ticketStatus con le tratte prese in prestito
  borrowed: [{ stationCityId, routeId }],
  usedCount, unusedCount, stationBonus, ticketPoints, completedCount
}
```

- `computeResults(state, def = gameForState(state))` include per ogni giocatore `stationsUsed`, `stationsUnused`, `stationBonus`, `borrowed`.

- [ ] **Step 1: Scrivi i test**

```js
test('una stazione può completare un biglietto e perde il bonus di 4', () => {
  const result = optimizeStations(state, 'p1', EUROPE);
  assert.equal(result.usedCount, 1);
  assert.equal(result.completedCount, 1);
  assert.equal(result.stationBonus, 8);
});

test('la stessa tratta non può essere presa in prestito due volte dallo stesso giocatore', () => {
  const ids = result.borrowed.map((b) => b.routeId);
  assert.equal(new Set(ids).size, ids.length);
});

test('due stazioni possono concatenarsi', () => {
  // stazione in X prende X–Y, stazione in Y prende Y–Z
  assert.equal(result.completedCount, 1);
  assert.equal(result.usedCount, 2);
});

test('l’ottimizzatore sceglie i punti netti, non il numero di biglietti', () => {
  // Due combinazioni: A completa 2 biglietti da 3 punti usando 2 stazioni,
  // B completa 1 biglietto da 20 usando 1 stazione. Vince B (16 < 6).
  assert.equal(result.borrowed[0].routeId, '...B...');
});

test('il percorso più lungo ignora le tratte prese in prestito', () => {
  const results = computeResults(state, EUROPE);
  assert.equal(results.players[0].longestPath, 2);
});
```

Aggiungi i casi: stazione non usata +4, biglietto fallito che resta fallito, spareggio Europa (più biglietti, poi meno stazioni, poi European Express, poi vittoria condivisa).

- [ ] **Step 2: Esegui e verifica il fallimento**

Run: `node --test test/stations.test.js`
Expected: FAIL, modulo non trovato.

- [ ] **Step 3: Implementa l'ottimizzatore**

Per ogni giocatore: tratte possedute, biglietti, stazioni. Ogni stazione ha opzioni `[null, ...tratte avversarie adiacenti alla città ordinate per id]`. DFS su al massimo 3 stazioni; una tratta può apparire una sola volta nell'assegnamento. Per ogni assegnamento calcola i biglietti con rete = tratte possedute + tratte prese in prestito. Chiave di scelta: `net = ticketPoints - 4 * usedCount` massimo; a parità meno stazioni usate, poi più biglietti completati, poi combinazione lessicografica stabile. Includi sempre l'assegnamento vuoto. Restituisci le tratte prestate e i biglietti risultanti.

In `computeResults`: per Europa usa `optimizeStations`; `routePoints` resta `player.score`; `ticketPoints` e `tickets` vengono dal piano; `stationBonus = unusedCount * 4`; `finalScore = routePoints + ticketPoints + stationBonus + longestBonus`; `longestPath` calcolato solo sulle tratte possedute. Spareggio Europa: `finalScore`, poi `completedCount`, poi `stationsUsed` crescente, poi `longestPath === maxLongest` (European Express), poi condivisione. USA mantiene lo spareggio attuale.

- [ ] **Step 4: Esegui i test**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/engine/stations.js src/engine/scoring.js test/stations.test.js test/scoring.test.js
git commit -m "feat: punteggio Europa e stazioni automatiche"
```

---

### Task 6: Server — gioco e variante nella stanza

**Files:**
- Modify: `src/server/server.js`
- Test: `test/server.test.js`

**Interfaces:**
- Consumes: `gameById`, `GAME_LIST` da Task 1/2; `createGame` da Task 3.
- Produces: `POST /api/rooms` accetta `{ name, gameId, variantId }`; lobby, stanza pubblica ed elenco espongono `gameId`, `gameName`, `variantId`, `variantName`.

- [ ] **Step 1: Scrivi i test**

```js
test('creare una stanza Europa conserva la scelta e la mostra', async () => {
  const room = await createRoom('Enrico', { gameId: 'europe', variantId: 'base' });
  assert.equal(room.room.gameId, 'europe');
  assert.equal(room.room.gameName, 'Europa');
  const list = await call('/api/rooms');
  assert.equal(list.data.rooms.find((r) => r.code === room.code).gameId, 'europe');
});

test('un gioco sconosciuto viene rifiutato', async () => {
  const result = await call('/api/rooms', { method: 'POST', body: { name: 'X', gameId: 'marte' } });
  assert.equal(result.status, 400);
});

test('avviare una stanza Europa crea lo stato Europa', async () => {
  // crea, join, start; assert data.game.game === 'europe' e initialOptions 4
});
```

Aggiorna l'helper `createRoom(name, options = {})` per passare il body. I test USA esistenti devono continuare a funzionare senza `gameId`.

- [ ] **Step 2: Esegui e verifica il fallimento**

Run: `node --test test/server.test.js`
Expected: FAIL su `gameId` undefined.

- [ ] **Step 3: Implementa**

- Valida `gameId` con `gameById`; default `usa`; accetta solo `variantId === 'base'`.
- Salva `gameId`, `variantId` nella stanza.
- `lobbyView`, `publicRoomView`, `openRoomList` espongono `gameId`, `gameName`, `variantId`, `variantName` (etichetta «Base»).
- `POST start` passa `gameId` e `variantId` a `createGame`.
- Le stanze esistenti senza campi restano USA (default in lettura).

- [ ] **Step 4: Esegui i test**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/server.js test/server.test.js
git commit -m "feat: scelta del tabellone nelle stanze online"
```

---

### Task 7: Geometria e etichette per gioco

**Files:**
- Modify: `src/client/js/route-geometry.js`
- Modify: `src/client/js/board-labels.js`
- Test: `test/route-geometry.test.js`

**Interfaces:**
- Consumes: `gameById`/`gameForState`.
- Produces: `createGeometry(def) -> { CITY_POINTS, ROUTE_OFFSETS, ROUTE_GEOMETRY, routeGeometry }`; `geometryFor(def)` con cache per `def.id`; `placeCityLabels(root, def = USA)`.

- [ ] **Step 1: Scrivi il test Europa**

```js
import { EUROPE } from '../src/engine/games/europe.js';
import { geometryFor } from '../src/client/js/route-geometry.js';

test('la geometria Europa copre tutte le tratte e resta nei limiti', () => {
  const geometry = geometryFor(EUROPE);
  assert.equal(geometry.CITY_POINTS.size, 47);
  assert.equal(geometry.ROUTE_GEOMETRY.size, 101);
  for (const point of geometry.CITY_POINTS.values()) {
    assert.ok(point.x >= 0 && point.x <= 1400);
    assert.ok(point.y >= 0 && point.y <= 820);
  }
  for (const route of geometry.ROUTE_GEOMETRY.values()) {
    assert.ok(Number.isFinite(route.cars[0].x));
    assert.ok(route.cars.length > 0);
  }
});
```

- [ ] **Step 2: Esegui e verifica il fallimento**

Run: `node --test test/route-geometry.test.js`
Expected: FAIL, `geometryFor` non esportato.

- [ ] **Step 3: Estrai le factory**

Trasforma le costanti e le funzioni che dipendono da `CITIES`, `ROUTES`, `BOARD` in closure di `createGeometry(def)`. Mantieni le esportazioni attuali (`CITY_POINTS`, `ROUTE_GEOMETRY`, `ROUTE_OFFSETS`, `routeGeometry`) come alias della definizione USA, così test e client esistenti non cambiano. `geometryFor(def)` usa una `Map` per id.

In `board-labels.js`, sposta `LABEL_POSITIONS`, `ROUTE_BANDS`, `cachedLabelLayout`, `candidateCache` dentro `createLabelEngine(def, geometry)`. `placeCityLabels(root, def = USA)` istanzia e riusa il motore per id. Le etichette Europa partono senza suggerimenti e usano il posizionamento automatico.

- [ ] **Step 4: Esegui i test**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/client/js/route-geometry.js src/client/js/board-labels.js test/route-geometry.test.js
git commit -m "refactor: geometria ed etichette per tabellone"
```

---

### Task 8: Plancia Europa originale e registro client

**Files:**
- Create: `tools/make-map-europe.mjs`
- Create: `src/client/js/map-art-europe.js` (generato)
- Create: `src/client/js/games.js`
- Test: `test/europe-art.test.js`

**Interfaces:**
- Consumes: `project`, `BOARD` da `tools/europe-projection.mjs`; `EUROPE`.
- Produces: `LAND_PATH`, `LAKES_PATH`, `BORDERS_PATH` per Europa; `CLIENT_GAMES`, `clientGame(id)` che aggiunge `art: { land, lakes, borders, scenicRoutes }`.

- [ ] **Step 1: Scrivi il test**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { LAND_PATH, LAKES_PATH, BORDERS_PATH } from '../src/client/js/map-art-europe.js';
import { clientGame, CLIENT_GAMES } from '../src/client/js/games.js';

test('la plancia Europa ha percorsi validi e il registro client', () => {
  for (const path of [LAND_PATH, LAKES_PATH, BORDERS_PATH]) {
    assert.match(path, /^M/);
    assert.equal(path.includes('NaN'), false);
  }
  assert.deepEqual(CLIENT_GAMES.map((g) => g.id).sort(), ['europe', 'usa']);
  assert.ok(clientGame('europe').art.land);
});
```

- [ ] **Step 2: Esegui e verifica il fallimento**

Run: `node --test test/europe-art.test.js`
Expected: FAIL, file mancanti.

- [ ] **Step 3: Genera la costa**

`tools/make-map-europe.mjs` scarica (una volta, con cache in `tools/.cache/`) `ne_50m_land.geojson`, `ne_50m_lakes.geojson`, `ne_50m_admin_0_boundary_lines_land.geojson` da Natural Earth. Proietta ogni coordinata con `project`, scarta le geometrie fuori dal riquadro allargato di 2 unità, semplifica con Douglas–Peucker a 0.35 px e scrive path SVG con coordinate `x * 1400`, `y * 820` (y crescente verso nord, come `map-art.js`). Genera il modulo con `LAND_PATH`, `LAKES_PATH`, `BORDERS_PATH` e commento di provenienza pubblico dominio.

- [ ] **Step 4: Crea `games.js`**

Unisce definizioni e arte:

```js
export const CLIENT_GAMES = [
  { ...USA, art: { land: LAND_PATH_USA, lakes: LAKES_PATH_USA, borders: STATES_PATH, scenicRoutes: [...] } },
  { ...EUROPE, art: { land: LAND_PATH_EU, lakes: LAKES_PATH_EU, borders: BORDERS_PATH_EU, scenicRoutes: [...] } },
];
export function clientGame(id) { return CLIENT_GAMES.find((g) => g.id === id) ?? CLIENT_GAMES[0]; }
```

Le `scenicRoutes` Europa sono catene di id città per la hero:
`['lisboa','madrid','barcelona','paris','berlin','warszawa','moskva']`,
`['edinburgh','london','paris','marseille','roma','palermo']`,
`['amsterdam','bruxelles','frankfurt','wien','budapest','bucuresti','constantinople']`.

- [ ] **Step 5: Esegui i test**

Run: `node --test test/europe-art.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add tools/make-map-europe.mjs src/client/js/map-art-europe.js src/client/js/games.js test/europe-art.test.js
git commit -m "feat: plancia Europa originale da Natural Earth"
```

---

### Task 9: Tabellone e interfaccia di gioco per definizione

**Files:**
- Modify: `src/client/js/board.js`
- Modify: `src/client/js/game-ui.js`
- Modify: `src/client/js/app.js` (solo azioni di gioco)
- Modify: `src/client/styles.css`
- Test: `tools/smoke-ui.mjs` (esteso in Task 12)

**Interfaces:**
- Consumes: `clientGame`, `geometryFor`, `placeCityLabels`, `optimizeStations` results.
- Produces: `renderBoard(view, options)` disegna il tabellone da `view.game`; `mountBoard()` legge `data-game`; pannelli `tunnel` e `station`; risultati con stazioni.

- [ ] **Step 1: Parametrizza `board.js`**

- `renderBoard` ricava `def = clientGame(view.game)`, `geometry = geometryFor(def)`, usando `def.cities`, `def.routes`, `def.routeById`.
- Tutte le funzioni (`routeStatus`, `renderRoute`, `renderCityNode`, `renderCityLabel`, `ticketMarkers`) ricevono `def`/`geometry` come argomenti.
- La radice SVG espone `data-game="${def.id}"` e un `aria-label` per tabellone.
- Usa `def.art.land/lakes/borders`; il gruppo geografia resta con `translate(0 H) scale(1 -1)`.
- Disegna le stazioni costruite: un cerchio colorato del proprietario nel nodo città, con titolo «Stazione di …».
- In modalità stazione evidenzia le città senza stazione; mostra le tratte avversarie adiacenti alle proprie stazioni quando richiesto.

- [ ] **Step 2: Parametrizza `game-ui.js`**

- `brand` e il gamebar usano `clientGame(view.game).label`.
- `cityName` usa `def.cityById`.
- `paymentModal` usa `def.routeById`, mostra «N locomotive obbligatorie» per i traghetti e blocca il pagamento se mancano.
- Aggiungi `tunnelModal(vc)`: mostra le 3 carte rivelate, il costo extra e i pulsanti «Paga N carte» / «Rinuncia». Il pagamento extra usa gli stessi stepper del pagamento, con solo colore base o locomotive.
- Aggiungi `stationModal(vc)`: scelta della città (o conferma dopo click sulla mappa), costo 1/2/3, stepper delle carte, validazione colore unico per 2/3.
- `resultsModal` mostra `Stazioni non usate +N`, `Tratte prese in prestito` e i biglietti completati grazie alle stazioni. Ordina con lo spareggio del gioco.
- `rulesModal` diventa a due schede USA/Europa con `ctx.rulesTab`; il testo Europa copre stazioni, gallerie, traghetti, doppie e spareggio.

- [ ] **Step 3: Collega le azioni in `app.js`**

- `handleRouteClick` usa `clientGame(view.game).routes`.
- Nel gamebar Europa aggiungi il pulsante «Stazione» (`data-action="toggle-station"`) quando `view.canAct`, `phase === 'playing'`, `drawsThisTurn === 0`, `stationsLeft > 0`.
- `ctx.stationMode` evidenzia le città; il click su `[data-city-id]` (anche sul nodo città) apre il modale stazione. Il nodo città porta `data-city-id` e `data-action="pick-station-city"`.
- `confirmPayment` invariato per le tratte normali; per una galleria il motore risponde con `pendingTunnel` e `syncModals` apre il modale tunnel.
- `dispatchAction` supporta `BUILD_STATION` e `RESOLVE_TUNNEL`; dopo ogni azione azzera `ctx.stationMode`.
- `syncModals` considera `tunnel` e `station` bloccanti e li chiude se l'attore cambia. Apri `tunnel` per tutti quando `view.pendingTunnel` esiste: le 3 carte rivelate sono pubbliche, ma solo `view.canAct` vede i pulsanti di pagamento/rinuncia; gli altri vedono «In attesa di …». Apri `station` solo dopo `pick-station-city`.
- Nel modale tunnel: `data-action="tunnel-inc"` / `tunnel-dec"` con `data-card`, `tunnel-pay`, `tunnel-abandon`. Nel modale stazione: `station-inc` / `station-dec` e `station-confirm`.
- Nelle regole: pulsanti `data-action="rules-tab"` con `data-tab="usa"|"europe"` che aggiornano `ctx.rulesTab`.

- [ ] **Step 4: Aggiungi il CSS**

Nel file esistente aggiungi classi per: selettore tabellone, chip espansioni disabilitate, badge stanza, pulsante stazione, evidenziazione città, pannello galleria, pannello stazione, riga risultati stazioni/prestiti. Rispetta palette e spaziature esistenti; nessun font o colore nuovo fuori tema.

- [ ] **Step 5: Verifica**

Run: `npm test`
Expected: PASS.

Avvia `npm start`, apri il gioco, gioca una partita locale USA e una Europa: nessun errore console, board visibile, stazioni e gallerie utilizzabili.

- [ ] **Step 6: Commit**

```bash
git add src/client/js/board.js src/client/js/game-ui.js src/client/js/app.js src/client/styles.css
git commit -m "feat: tabellone e interfaccia Europa"
```

---

### Task 10: Selettore tabellone, stanze e salvataggi

**Files:**
- Modify: `src/client/js/screens.js`
- Modify: `src/client/js/app.js`
- Modify: `src/client/js/api.js`
- Modify: `src/client/js/storage.js`
- Modify: `src/client/index.html`
- Test: `test/storage.test.js`

**Interfaces:**
- Consumes: `CLIENT_GAMES`, `clientGame`, `createGame`.
- Produces: `createRoom(name, gameId = 'usa', variantId = 'base')`; `normalizeGame(game)` per salvataggi vecchi.

- [ ] **Step 1: Scrivi il test di migrazione**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGame } from '../src/client/js/storage.js';

test('un salvataggio senza game diventa USA senza perdere lo stato', () => {
  const old = { version: 1, phase: 'playing', players: [{ id: 'p1' }, { id: 'p2' }], routes: {} };
  const game = normalizeGame(old);
  assert.equal(game.game, 'usa');
  assert.equal(game.variant, 'base');
  assert.deepEqual(game.stationCities, {});
});
```

- [ ] **Step 2: Esegui e verifica il fallimento**

Run: `node --test test/storage.test.js`
Expected: FAIL, `normalizeGame` non esportato.

- [ ] **Step 3: Implementa selettore e persistenza**

- `api.createRoom(name, gameId, variantId)` invia i campi.
- `ctx.home.gameId = 'usa'`, `ctx.setup.gameId = 'usa'`.
- Home: due schede grandi «Stati Uniti» / «Europa» sopra il modulo di creazione, con `data-action="pick-game"` e `data-game="usa"|"europe"`; la scelta aggiorna `ctx.home.gameId`, hero, titolo e mappa (`homeMapSvg(ctx.home.gameId)`). Per Europa mostra i chip: Base attivo; Europa Allargata, Mega Europa, Grandi Città, Magazzini & Depositi con «Prossimamente».
- Setup locale: stesso selettore con `data-action="setup-game"` e `data-game`; i riquadri laterali leggono `clientGame(...).rules` (45 vagoni, 3 stazioni, 110 carte, 46 biglietti, 4 iniziali).
- `submitCreateRoom` passa `ctx.home.gameId`; `startLocal` passa `ctx.setup.gameId`.
- Lobby e righe stanza mostrano badge «USA»/«Europa».
- `storage.normalizeGame`: se manca `game` imposta `usa`; se mancano `variant`, `stationCities`, `options`, `pendingTunnel`, `longTicketDeck`, aggiunge i default senza toccare il resto; `loadLocalGame` lo applica.
- `summarizeLocal` include `gameId` e `gameLabel` per la home.
- `index.html`: titolo e descrizione «Ticket to Ride — USA & Europa».

- [ ] **Step 4: Esegui i test**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/client/js/screens.js src/client/js/app.js src/client/js/api.js src/client/js/storage.js src/client/index.html test/storage.test.js
git commit -m "feat: selettore tabellone e compatibilità salvataggi"
```

---

### Task 11: PWA, smoke test e documentazione

**Files:**
- Modify: `src/client/sw.js`
- Modify: `src/client/manifest.webmanifest`
- Modify: `README.md`
- Create: `tools/smoke-europe.mjs`
- Modify: `tools/smoke-online.mjs` (parametro gioco, se utile)
- Modify: `tools/check-*.mjs` (accettano `--game=europe`)

**Interfaces:**
- Consumes: tutto quanto sopra.
- Produces: cache PWA bumpata; smoke Europa locale e online; README con i due tabelloni.

- [ ] **Step 1: Aggiorna il service worker**

Aggiungi a `SHELL` tutti i nuovi moduli: `games.js`, `map-art-europe.js`, `engine/games/shared.js`, `engine/games/usa.js`, `engine/games/europe.js`, `engine/games/europe-data.js`, `engine/games/index.js`, `engine/stations.js`. Bumpa `CACHE` a `ttr-v22`.

- [ ] **Step 2: Aggiorna manifest e README**

`name: "Ticket to Ride — USA & Europa"`, `short_name: "TTR"`, descrizione che cita entrambi i tabelloni. README: come scegliere Europa, regole incluse, espansioni non ancora disponibili, dati e artwork originali.

- [ ] **Step 3: Aggiungi lo smoke Europa**

`tools/smoke-europe.mjs` con `puppeteer-core`: home → Europa → partita locale 2 giocatori → scelta biglietti → costruzione stazione → galleria (se disponibile) → fine partita. Verifica assenza di errori console e presenza di `.board-svg[data-game="europe"]`.

- [ ] **Step 4: Esegui la verifica completa**

```bash
npm test
npm start            # in un terminale
node tools/smoke-europe.mjs
node tools/smoke-offline.mjs
node tools/smoke-mobile.mjs
```

Expected: test verdi; smoke senza errori; la PWA si carica offline.

- [ ] **Step 5: Commit**

```bash
git add src/client/sw.js src/client/manifest.webmanifest README.md tools
git commit -m "chore: PWA, smoke test e documentazione Europa"
```

---

### Task 12: Revisione finale e pubblicazione

**Files:**
- Modify: eventuali correzioni emerse dai test.

**Interfaces:**
- Consumes: tutto.
- Produces: branch pronta, USA ed Europa giocabili.

- [ ] **Step 1: Riesegui l'intera suite**

Run: `npm test`
Expected: PASS.

- [ ] **Step 2: Verifica manuale**

Desktop e mobile: creazione stanza USA ed Europa, invito, lobby con badge corretto, partita Europa con stazione, galleria e traghetto, risultati con stazioni e prestiti. Riprendi un salvataggio USA vecchio e uno nuovo.

- [ ] **Step 3: Controlla gli asset**

Verifica che nel repository non siano finiti PDF, scansioni o file della plancia ufficiale; solo Natural Earth e artwork generato.

- [ ] **Step 4: Commit finale**

```bash
git add -A
git commit -m "feat: Europa base completa e selettore del tabellone"
```

---

## Self-Review

- **Copertura spec:** registro giochi (Task 1–2), dati Europa (Task 2), preparazione e azioni (Task 3–4), stazioni e punteggio (Task 5), server (Task 6), plancia originale (Task 8), board e UI (Task 9), selettore e persistenza (Task 10), PWA e verifica (Task 11–12).
- **Nomi coerenti:** `gameForState`, `geometryFor`, `placeCityLabels(root, def)`, `clientGame`, `optimizeStations`, `normalizeGame`, `state.pendingTunnel` sono usati con la stessa firma in tutti i task.
- **Review Focus coperto:** salvataggi vecchi (Task 10), galleria a mazzo vuoto (Task 4), doppio prestito/loop (Task 5), doppia chiusa in 2–3 (Task 4), PWA offline (Task 11).
- **Fuori scope rispettato:** nessuna espansione 1912 giocabile, nessuna nuova dipendenza, nessun asset ufficiale.
