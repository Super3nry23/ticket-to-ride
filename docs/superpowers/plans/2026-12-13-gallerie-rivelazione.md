# Gallerie: rivelazione animata sulla tratta — piano di implementazione

> **Per chi esegue:** usa `superpowers:subagent-driven-development` (consigliato) oppure `superpowers:executing-plans` per implementare questo piano un task alla volta. I passi sono caselle (`- [ ]`) da spuntare.

**Obiettivo:** sostituire il modale della galleria con una capsula animata sopra la tratta e il pagamento extra nella fascia in basso, senza cambiare il motore.

**Architettura:** il client crea uno stato `ctx.tunnelReveal` quando compare `pendingTunnel`, anima le tre carte in una capsula dentro l'SVG del tabellone e, a rivelazione finita, riusa il pannello di pagamento della fascia con un nuovo tipo `tunnel`. Il motore resta invariato.

**Stack:** JavaScript vanilla (ES modules), Node test runner, Puppeteer per gli smoke, CSS esistente.

**Spec:** `docs/superpowers/specs/2026-12-13-gallerie-rivelazione-design.md`

## Vincoli globali

- Nessuna dipendenza nuova; `puppeteer-core` solo negli strumenti di verifica.
- Motore, server, salvataggi, privacy, USA e PWA non cambiano (tranne il bump cache).
- UI e documentazione in italiano; usa lo stile del codice esistente.
- `ttr-europa/`, `MappaEuropa-EtichetteGiuste.jpg` e `src/client/mockups/sidebar-rail.html` non vanno toccati.
- Classi stabili per gli smoke: `.tunnel-capsule`, `.tunnel-card`, `.tunnel-cost`, `[data-action="tunnel-pay"]`, `[data-action="tunnel-abandon"]`.
- `prefers-reduced-motion: reduce`: niente animazioni, rivelazione immediata.
- La capsula vive dentro l'SVG (nessun overlay HTML fuori dal tabellone).

## Punti di attenzione

- **Avversario con galleria pendente:** deve vedere lo stato, mai i comandi di pagamento, e non deve poter pescare.
- **Re-render durante la rivelazione:** aprire il diario o un menu non deve annullare la rivelazione, duplicare i timer o saltare il pannello di pagamento.
- **Movimento ridotto:** il pannello di pagamento deve comparire subito e le tre carte essere già visibili.
- **Mano corta:** se non ci sono carte extra valide, la conferma resta disabilitata, le carte base non sono selezionabili e resta solo «Rinuncia».
- **Ricaricamento a galleria aperta:** la rivelazione deve ripartire senza errori e la selezione iniziale deve essere coerente.
- **Colore base locomotiva:** si accettano solo locomotive.
- **Tratte di bordo:** la capsula resta dentro il tabellone e la linea punta comunque alla tratta.

---

### Task 1: Modulo puro della rivelazione

**File:**
- Crea: `src/client/js/tunnel-reveal.js`
- Test: `test/tunnel-reveal.test.js`

**Interfacce:**
- Produce: `TUNNEL_REVEAL` (costanti), `tunnelRevealKey(view) -> string | null`, `tunnelShownAt(elapsed, reducedMotion = false) -> 0..3`.

- [ ] **Step 1: Scrivi il test che fallisce**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TUNNEL_REVEAL,
  tunnelRevealKey,
  tunnelShownAt,
} from '../src/client/js/tunnel-reveal.js';

test('la rivelazione scopre una carta ogni 240 ms dopo 460 ms', () => {
  assert.equal(TUNNEL_REVEAL.done, 1900);
  assert.equal(TUNNEL_REVEAL.reducedDone, 220);
  assert.equal(tunnelShownAt(0), 0);
  assert.equal(tunnelShownAt(459), 0);
  assert.equal(tunnelShownAt(460), 1);
  assert.equal(tunnelShownAt(699), 1);
  assert.equal(tunnelShownAt(700), 2);
  assert.equal(tunnelShownAt(939), 2);
  assert.equal(tunnelShownAt(940), 3);
  assert.equal(tunnelShownAt(5000), 3);
});

test('con movimento ridotto tutte le carte sono subito scoperte', () => {
  assert.equal(tunnelShownAt(0, true), 3);
});

test('la chiave cambia con versione, giocatore o tratta', () => {
  const view = { version: 12, pendingTunnel: { playerId: 'p1', routeId: 'e094' } };
  assert.equal(tunnelRevealKey(view), '12:p1:e094');
  assert.notEqual(tunnelRevealKey(view), tunnelRevealKey({ ...view, version: 13 }));
  assert.notEqual(
    tunnelRevealKey(view),
    tunnelRevealKey({ ...view, pendingTunnel: { playerId: 'p1', routeId: 'e080' } }),
  );
  assert.equal(tunnelRevealKey({ version: 1, pendingTunnel: null }), null);
});
```

- [ ] **Step 2: Esegui il test e verifica che fallisca**

Esegui: `node --test test/tunnel-reveal.test.js`
Atteso: FAIL, modulo non trovato.

- [ ] **Step 3: Implementa `src/client/js/tunnel-reveal.js`**

Esporta:

```js
export const TUNNEL_REVEAL = {
  step: 240,
  first: 460,
  done: 1900,
  reducedDone: 220,
};
export function tunnelRevealKey(view) { /* null se manca pendingTunnel */ }
export function tunnelShownAt(elapsed, reducedMotion = false) { /* 3 se reduced; 0..3 a scaglioni */ }
```

`tunnelShownAt`: `reducedMotion` → 3; altrimenti `first` → 1, `first + step` → 2, `first + step * 2` → 3, sotto `first` → 0. `tunnelRevealKey`: `` `${view.version}:${pending.playerId}:${pending.routeId}` ``, `null` senza `pendingTunnel`.

- [ ] **Step 4: Esegui il test e verifica che passi**

Esegui: `node --test test/tunnel-reveal.test.js`
Atteso: PASS (3 test).

- [ ] **Step 5: Commit**

```bash
git add src/client/js/tunnel-reveal.js test/tunnel-reveal.test.js
git commit -m "feat: tempi e chiave della rivelazione gallerie"
```

---

### Task 2: Capsula animata sopra la tratta

**File:**
- Modifica: `src/client/js/board.js` (import, `renderTunnelCapsule`, innesto in `renderBoard`)
- Modifica: `src/client/styles.css` (nuove regole `.tunnel-capsule …`)
- Test: `test/tunnel-capsule.test.js`

**Interfacce:**
- Consuma: `renderBoard(view, options)` esistente; opzione `options.tunnelReveal = { routeId, revealed, baseColor, extraNeeded, done }`.
- Produce: markup con `.tunnel-capsule`, `.tunnel-card`, `.tunnel-cost`; nessuna capsula se `done` o opzione assente.

- [ ] **Step 1: Scrivi il test che fallisce**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, getView } from '../src/engine/game.js';
import { PLAYER_COLORS } from '../src/engine/data.js';
import { EUROPE } from '../src/engine/games/europe.js';
import { renderBoard } from '../src/client/js/board.js';

const makePlayers = (n) =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Giocatore ${i + 1}`,
    colorId: PLAYER_COLORS[i].id,
  }));

function pendingView() {
  const state = createGame({ gameId: 'europe', players: makePlayers(2), seed: 7, startingPlayer: 0 });
  while (state.phase === 'setup') {
    const player = state.players.find((candidate) => candidate.initialOptions.length > 0);
    applyAction(state, player.id, {
      type: 'KEEP_INITIAL_TICKETS',
      ticketIds: player.initialOptions.slice(0, 2).map((ticket) => ticket.id),
    });
  }
  const p1 = state.players[0];
  p1.hand = ['blue', 'blue', 'blue', 'locomotive'];
  state.trainDeck = ['red', 'blue', 'blue'];
  state.trainDiscard = [];
  applyAction(state, 'p1', { type: 'CLAIM_ROUTE', routeId: 'e094', cards: ['blue', 'blue'] });
  return getView(state, 'p1');
}

const reveal = {
  routeId: 'e094',
  revealed: ['blue', 'red', 'blue'],
  baseColor: 'blue',
  extraNeeded: 2,
  done: false,
};

test('la capsula mostra tre carte e il costo extra', () => {
  const svg = renderBoard(pendingView(), { tunnelReveal: reveal });
  assert.match(svg, /class="tunnel-capsule/);
  assert.equal((svg.match(/class="tunnel-card/g) ?? []).length, 3);
  assert.match(svg, /class="tunnel-cost"[^>]*>[\s\S]*?2[\s\S]*?carte in più/);
});

test('senza rivelazione o a rivelazione finita non c\'è capsula', () => {
  const view = pendingView();
  assert.doesNotMatch(renderBoard(view, {}), /class="tunnel-capsule/);
  assert.doesNotMatch(renderBoard(view, { tunnelReveal: { ...reveal, done: true } }), /class="tunnel-capsule/);
});

test('la capsula resta dentro il tabellone per tutte le gallerie', () => {
  const view = pendingView();
  for (const route of EUROPE.routes.filter((route) => route.type === 'tunnel')) {
    const svg = renderBoard(view, { tunnelReveal: { ...reveal, routeId: route.id } });
    const match = svg.match(
      /<foreignObject[^>]*x="([\d.-]+)"[^>]*y="([\d.-]+)"[^>]*width="([\d.-]+)"[^>]*height="([\d.-]+)"/,
    );
    assert.ok(match, `capsula assente su ${route.id}`);
    const [x, y, width, height] = match.slice(1).map(Number);
    assert.ok(x >= 0 && x + width <= EUROPE.board.width, `capsula fuori in X su ${route.id}`);
    assert.ok(y >= 0 && y + height <= EUROPE.board.height, `capsula fuori in Y su ${route.id}`);
  }
});
```

- [ ] **Step 2: Esegui il test e verifica che fallisca**

Esegui: `node --test test/tunnel-capsule.test.js`
Atteso: FAIL, nessun `.tunnel-capsule`.

- [ ] **Step 3: Implementa la capsula in `board.js`**

- Importa `cardArtMarkup` e `cardBackSvg` da `./card-art.js`.
- Costanti: pannello `320 × 184`, distanza dalla tratta `30`, raggi di clamp orizzontale `160`.
- `renderTunnelCapsule(def, geometry, reveal)`:
  - esce con `''` se `!reveal` o `reveal.done`;
  - trova `route = def.routeById(reveal.routeId)` e `geo = geometry.ROUTE_GEOMETRY.get(route.id)`;
  - punto medio `mid = geo.bandPoints[Math.floor(geo.bandPoints.length / 2)]`;
  - se c'è spazio sopra (`mid.y - 30 - 184 >= 12`) mette il pannello sopra (`panelTop = mid.y - 30 - 184`, linea dal bordo inferiore), altrimenti sotto (`panelTop = mid.y + 30`, linea dal bordo superiore);
  - `x = clamp(mid.x - 160, 0, def.board.width - 320)`, `y = clamp(panelTop, 0, def.board.height - 184)`;
  - `<g class="tunnel-capsule" aria-hidden="true" pointer-events="none">` con `<line class="tunnel-tail" …>` verso `mid` e `<foreignObject x y width="320" height="184">` contenente:
    - `<div xmlns="http://www.w3.org/1999/xhtml" class="tunnel-capsule-inner">`;
    - testata: «Galleria» + «München → Venezia» (usa `cityById`);
    - tre `.tunnel-card` (`style="--i:${i};--c:${COLOR_HEX[card]}"`) con `.tunnel-flip` a due facce (retro `cardBackSvg`, fronte `.card card--${card}` con `cardArtMarkup` e nome da `COLOR_NAMES`), tag `+1` se `card === reveal.baseColor || card === 'locomotive'`, altrimenti `scartata`;
    - `.tunnel-cost` con `Servono <b>${reveal.extraNeeded}</b> carte in più`.
- Innesta `${renderTunnelCapsule(def, geometry, options.tunnelReveal)}` prima di `</svg>`.

- [ ] **Step 4: Aggiungi lo stile in `styles.css`**

Aggiungi regole con prefisso `.board-svg .tunnel-capsule` (per non toccare il vecchio `.tunnel-card` del modale ancora presente):

- pannello scuro, bordo oro, testata in maiuscoletto, tre carte 62×84, tag, chip del costo;
- `.tunnel-flip` con `perspective`, facce `backface-visibility: hidden`, fronte `rotateY(180deg)`;
- animazioni `tunnel-deal` (0,34 s, delay `calc(var(--i) * .24s + .12s)`), `tunnel-flip` (0,5 s, delay `calc(var(--i) * .24s + .3s)`), tag (delay `calc(var(--i) * .24s + .8s)`), costo (delay 1,35 s);
- `@media (prefers-reduced-motion: reduce)`: animazioni disattivate, carte e tag visibili, fronte già girato.

- [ ] **Step 5: Esegui il test e verifica che passi**

Esegui: `node --test test/tunnel-capsule.test.js`
Atteso: PASS (3 test).

- [ ] **Step 6: Esegui i test esistenti del tabellone**

Esegui: `node --test test/usa-geometry.test.js test/route-geometry.test.js test/europe-art.test.js`
Atteso: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/client/js/board.js src/client/styles.css test/tunnel-capsule.test.js
git commit -m "feat: capsula animata della galleria sul tabellone"
```

---

### Task 3: Pannello di stato e pagamento galleria nella fascia

**File:**
- Modifica: `src/client/js/game-ui.js` (`resolveTrayPay`, `payPanel`, `renderTray`, `tunnelStatusPanel`, `actorHint`, `stationDock`)
- Test: `test/tunnel-tray.test.js`

**Interfacce:**
- Consuma: `tunnelAvailableCounts`, `suggestTunnelPayment`, `validateTunnelChoice` da `payment.js` (già importati/da importare).
- Produce: `resolveTrayPay` con `kind: 'tunnel'` e campi `pending, route, need, locoSpaces: 0, selection, cards, available, validation, eligible(card)`; markup `.pay-panel--tunnel`, `.tunnel-status`, `[data-action="tunnel-pay"]`, `[data-action="tunnel-abandon"]`.

- [ ] **Step 1: Scrivi il test che fallisce**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, getView } from '../src/engine/game.js';
import { PLAYER_COLORS } from '../src/engine/data.js';
import { renderTray, resolveTrayPay } from '../src/client/js/game-ui.js';

const makePlayers = (n) =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Giocatore ${i + 1}`,
    colorId: PLAYER_COLORS[i].id,
  }));

function completeSetup(state) {
  while (state.phase === 'setup') {
    const player = state.players.find((candidate) => candidate.initialOptions.length > 0);
    applyAction(state, player.id, {
      type: 'KEEP_INITIAL_TICKETS',
      ticketIds: player.initialOptions.slice(0, 2).map((ticket) => ticket.id),
    });
  }
}

function pendingTunnel({ hand = ['blue', 'blue', 'blue', 'locomotive'], deck = ['red', 'blue', 'blue'], cards = ['blue', 'blue'] } = {}) {
  const state = createGame({ gameId: 'europe', players: makePlayers(2), seed: 7, startingPlayer: 0 });
  completeSetup(state);
  const p1 = state.players[0];
  p1.hand = [...hand];
  state.trainDeck = [...deck];
  state.trainDiscard = [];
  applyAction(state, 'p1', { type: 'CLAIM_ROUTE', routeId: 'e094', cards });
  return state;
}

const actorCtx = {
  trayPay: { type: 'tunnel', actorId: 'p1', routeId: 'e094', selection: { blue: 1, locomotive: 1 } },
  tunnelReveal: { done: true, shown: 3 },
};

test('la galleria usa il colore base e le locomotive non impegnate', () => {
  const state = pendingTunnel();
  const view = getView(state, 'p1');
  const pay = resolveTrayPay(view, { view, hidden: false }, actorCtx);
  assert.equal(pay.kind, 'tunnel');
  assert.equal(pay.need, 2);
  assert.equal(pay.validation.ok, true);
  assert.equal(pay.eligible('blue'), true);
  assert.equal(pay.eligible('locomotive'), true);
  assert.equal(pay.eligible('red'), false);
});

test('durante la rivelazione non si paga e non si pesca', () => {
  const view = getView(pendingTunnel(), 'p1');
  const ctx = { ...actorCtx, tunnelReveal: { done: false, shown: 1 } };
  assert.equal(resolveTrayPay(view, { view, hidden: false }, ctx), null);
  const html = renderTray({ view, hidden: false }, ctx);
  assert.match(html, /tunnel-status/);
  assert.doesNotMatch(html, /data-action="tunnel-pay"/);
  assert.match(html, /data-action="draw-deck"[^>]*disabled/);
});

test('a rivelazione finita compare il pannello di pagamento', () => {
  const view = getView(pendingTunnel(), 'p1');
  const html = renderTray({ view, hidden: false }, actorCtx);
  assert.match(html, /Completa la galleria/);
  assert.match(html, /pay-panel--tunnel/);
  assert.match(html, /data-action="tunnel-pay"/);
  assert.match(html, /data-action="tunnel-abandon"/);
  assert.doesNotMatch(html, /tunnel-status/);
});

test('senza carte extra valide resta solo la rinuncia', () => {
  const view = getView(pendingTunnel({ hand: ['blue', 'blue', 'locomotive'] }), 'p1');
  const ctx = {
    trayPay: { type: 'tunnel', actorId: 'p1', routeId: 'e094', selection: {} },
    tunnelReveal: { done: true, shown: 3 },
  };
  const pay = resolveTrayPay(view, { view, hidden: false }, ctx);
  assert.equal(pay.eligible('blue'), false);
  assert.equal(pay.eligible('locomotive'), true);
  const html = renderTray({ view, hidden: false }, ctx);
  assert.match(html, /Non hai abbastanza carte/);
  assert.match(html, /data-action="tunnel-pay"[^>]*disabled/);
});

test('una galleria con base locomotiva accetta solo locomotive', () => {
  const state = pendingTunnel({
    hand: ['locomotive', 'locomotive', 'locomotive'],
    deck: ['red', 'blue', 'locomotive'],
    cards: ['locomotive', 'locomotive'],
  });
  const view = getView(state, 'p1');
  assert.equal(view.pendingTunnel.baseColor, 'locomotive');
  const ctx = {
    trayPay: { type: 'tunnel', actorId: 'p1', routeId: 'e094', selection: { locomotive: 1 } },
    tunnelReveal: { done: true, shown: 3 },
  };
  const pay = resolveTrayPay(view, { view, hidden: false }, ctx);
  assert.equal(pay.eligible('locomotive'), true);
  assert.equal(pay.eligible('blue'), false);
});

test('chi non agisce vede lo stato ma non i comandi', () => {
  const state = pendingTunnel();
  state.turn = 1;
  const view = getView(state, 'p1');
  const html = renderTray({ view, hidden: false }, { tunnelReveal: { done: true, shown: 3 } });
  assert.match(html, /tunnel-status/);
  assert.doesNotMatch(html, /data-action="tunnel-pay"/);
});
```

Nota: il test «chi non agisce» dipende da `view.canAct === false`; se `getView` non lo fa, imposta `state.turn = 1` prima di `getView`.

- [ ] **Step 2: Esegui il test e verifica che fallisca**

Esegui: `node --test test/tunnel-tray.test.js`
Atteso: FAIL (nessun tipo `tunnel`).

- [ ] **Step 3: Implementa in `game-ui.js`**

- `resolveTrayPay`: nuovo ramo `pay.type === 'tunnel'` **prima** di `route`/`station`:
  - se `ctx.tunnelReveal && !ctx.tunnelReveal.done` → `null`;
  - `pending = view.pendingTunnel`, `route = def.routeById(pending.routeId)`;
  - `available = tunnelAvailableCounts(pending, hand)`;
  - `validation = validateTunnelChoice(pending, hand, cards)`;
  - `eligible = (card) => (available[card] ?? 0) > 0 && (pending.baseColor === card || card === 'locomotive')`.
- `payPanel`: `isTunnel = pay.kind === 'tunnel'`; titolo «Completa la galleria», azioni `tunnel-pay`/`tunnel-abandon`, niente pulsante di chiusura, badge `+${need} carte`, riga «Carte base già impegnate: …» (con `pending.baseCards`, presente solo per l'attore), regola «Carte X o locomotive» / «Solo locomotive», `rightStat` con i punti tratta, «Auto» con `data-action="payment-auto"` (l'handler viene aggiornato nel Task 4). `showWarn` deve coprire anche `canComplete === false` con testo «Non hai abbastanza carte …».
- `renderTray`: `const tunnelPending = Boolean(view.pendingTunnel);` disabilita deck/biglietti/stazione; se `tunnelPending && !pay` mostra `tunnelStatusPanel(view, ctx)` al posto del mercato; se `pay` mostra `payPanel`.
- `tunnelStatusPanel(view, ctx)`: pannello `.pay-panel--tunnel.pay-panel--reveal` con conteggio `shown / 3`, barra a tre segmenti, tre righe (prima della rivelazione «Carta 1…», poi colore e «+1»/«scartata»), nota sul colore base.
- `actorHint`: pending + rivelazione in corso → «La galleria sta rivelando le carte.»; pending + finita → «Scegli le carte extra o rinuncia.»
- `stationDock`: non usabile con `view.pendingTunnel`.
- `renderModal`: **non toccare** `tunnelModal` in questo task (l'app lo usa ancora).

- [ ] **Step 4: Esegui il test e verifica che passi**

Esegui: `node --test test/tunnel-tray.test.js`
Atteso: PASS (6 test).

- [ ] **Step 5: Esegui i test client esistenti**

Esegui: `node --test test/payment.test.js test/card-art.test.js`
Atteso: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/client/js/game-ui.js test/tunnel-tray.test.js
git commit -m "feat: pagamento della galleria nella fascia"
```

---

### Task 4: Integrazione nell'app e rimozione del flusso modale

**File:**
- Modifica: `src/client/js/app.js`
- Modifica: `src/client/js/game-ui.js` (solo `renderGame`: passaggio di `tunnelReveal` al tabellone)
- Crea: `tools/smoke-tunnel.mjs`
- Modifica: `tools/smoke-europe.mjs`

**Interfacce:**
- Consuma: `TUNNEL_REVEAL`, `tunnelRevealKey`, `tunnelShownAt`; `resolveTrayPay` con `kind: 'tunnel'`.
- Produce: `ctx.tunnelReveal` e `ctx.trayPay.type === 'tunnel'`; azioni `tunnel-pay`/`tunnel-abandon` funzionanti dalla fascia; `boardOptions.tunnelReveal` per la capsula.

- [ ] **Step 1: Scrivi lo smoke deterministico che fallisce**

Crea `tools/smoke-tunnel.mjs` (stesso stile di `smoke-europe.mjs`):

1. In Node costruisci una partita Europa con `createGame` + setup completo, mano `['blue','blue','blue','locomotive']`, `trainDeck = ['red','blue','blue']`, e `CLAIM_ROUTE` su `e094` con due blu: lo stato ha `pendingTunnel` con `extraNeeded = 2`.
2. Con `page.evaluateOnNewDocument` scrivi in `localStorage` la chiave `ttr:local:v1` con `{ version: 1, savedAt: Date.now(), privacy: false, game: state }`.
3. Apri `BASE`, clicca `[data-action="resume-local"]`, attendi.
4. Verifica entro 1 s: nessun `.modal`, `.tunnel-capsule` presente, 3 `.tunnel-card`, `.tunnel-cost` contiene «2 carte», `[data-action="tunnel-pay"]` assente.
5. Apri il diario (`[data-action="toggle-log"]` o il selettore esistente) per forzare un `render()` durante la rivelazione; verifica che la capsula ci sia ancora.
6. Attendi ~2,2 s: `.tunnel-capsule` assente, `[data-action="tunnel-pay"]` presente, pannello «Completa la galleria».
7. Seleziona le due carte valide (o usa la selezione precompilata), clicca `[data-action="tunnel-pay"]`, verifica che `e094` sia nel giocatore e che la capsula sparisca.
8. Ricarica la pagina con lo stesso stato pendente e verifica che la rivelazione riparta senza errori.
9. Emula `prefers-reduced-motion: reduce` (`page.emulateMediaFeatures`), ricarica e verifica che il pannello di pagamento compaia entro ~700 ms con 3 `.tunnel-card` già visibili.

Esegui: `node tools/smoke-tunnel.mjs` (server su `http://localhost:3000`)
Atteso: FAIL (modale galleria, nessuna capsula).

- [ ] **Step 2: Implementa `src/client/js/app.js`**

- Importa `TUNNEL_REVEAL`, `tunnelRevealKey`, `tunnelShownAt`.
- Inizializza `ctx.tunnelReveal = null` nello stato globale.
- `clearTunnelReveal()`: annulla `timers`, azzera `tunnelReveal`.
- `syncTunnel(vc)`:
  - senza `pendingTunnel` → `clearTunnelReveal()`, `ctx.trayPay = null`;
  - stessa `key` → niente;
  - nuova key → `clearTunnelReveal()`, crea `{ key, routeId, revealed, extraNeeded, startedAt, shown, done, timers }`;
  - se `view.canAct && !vc.hidden`: `ctx.trayPay = { type:'tunnel', actorId, routeId, selection: cardsToSelection(suggestTunnelPayment(pending, hand)) }`, altrimenti `null`;
  - ridotto movimento: `shown = 3`, `done = true`, nessun timer;
  - altrimenti timer a `first`, `first+step`, `first+step*2` che aggiornano `shown` con `tunnelShownAt` e chiamano `renderTrayOnly(gameContext())`; timer a `done` che imposta `done = true` e chiama `render()`.
- In `syncModals` sostituisci l'intero ramo `view.pendingTunnel` (apertura modale) con `syncTunnel(vc)`. Non impostare più `ctx.modal` per la galleria.
- Rimuovi `tunnel` da `modalSignature` e dal guard di `closeModal`.
- `payCardTap`: `maxForCard` usa `pay.available?.[card] ?? available`; `singleColorOnly` esclude `pay.kind === 'tunnel'`.
- `resetTrayPay`: per `kind === 'tunnel'` usa `suggestTunnelPayment(pay.pending, hand)`.
- Riscrivi `confirmTunnel()`: guard `ctx.trayPay?.type === 'tunnel'`, `pay = resolveTrayPay(...)`, validazione, `ctx.trayPay = null`, `clearTunnelReveal()`, dispatch `{ type:'RESOLVE_TUNNEL', pay: cards }`.
- Riscrivi `abandonTunnel()`: guard `ctx.trayPay?.type === 'tunnel'`, pulisci e dispatch `{ type:'RESOLVE_TUNNEL', abandon: true }`.
- Elimina `selectedTunnelCards` e `changeTunnel`; elimina i case `tunnel-inc`/`tunnel-dec`.
- Nel cleanup di `render()` per schermate non di gioco, chiama `clearTunnelReveal()`.
- In `game-ui.js`, dentro `renderGame`, passa al tabellone:
  ```js
  if (view.pendingTunnel && ctx.tunnelReveal && !ctx.tunnelReveal.done && !vc.hidden) {
    boardOptions.tunnelReveal = {
      routeId: view.pendingTunnel.routeId,
      revealed: ctx.tunnelReveal.revealed,
      baseColor: view.pendingTunnel.baseColor,
      extraNeeded: view.pendingTunnel.extraNeeded,
      done: false,
    };
  }
  ```
- Assicurati che dopo `confirmTunnel`/`abandonTunnel` un eventuale `render()` non riapra il modale.

- [ ] **Step 3: Esegui lo smoke e verifica che passi**

Esegui: `node tools/smoke-tunnel.mjs`
Atteso: PASS, nessun errore console.

- [ ] **Step 4: Aggiorna `tools/smoke-europe.mjs`**

- Quando compare `.tunnel-capsule`, cattura `{ capsule, cards, cost, modal }` e attendi ~2,2 s; poi prosegui con il pagamento.
- Sostituisci le letture del vecchio modale (`.sheet-head h2`, `.tunnel-cost` del modale) con `[data-action="tunnel-pay"]`/`.pay-panel--tunnel` e il titolo «Completa la galleria».
- Verifica che a fine pagamento `.tunnel-capsule` non ci sia più e la tratta risulti occupata.

Esegui: `node tools/smoke-europe.mjs`
Atteso: PASS.

- [ ] **Step 5: Esegui la suite**

Esegui: `npm test`
Atteso: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/client/js/app.js tools/smoke-tunnel.mjs tools/smoke-europe.mjs
git commit -m "feat: rivelazione galleria senza modale"
```

---

### Task 5: Pulizia del vecchio modale e cache

**File:**
- Modifica: `src/client/js/game-ui.js` (rimozione `tunnelModal` e ramo in `renderModal`, import inutilizzati)
- Modifica: `src/client/styles.css` (rimozione `.tunnel-revealed`, `.tunnel-card` vecchio, `.tunnel-empty`, `.tunnel-cost` vecchio, `.tunnel-wait`, `.tunnel-reserved`, regola mobile `.tunnel-card`)
- Modifica: `src/client/sw.js` (`ttr-v33` → `ttr-v34`)

**Interfacce:**
- Nessuna nuova; rimuove solo codice morto.

- [ ] **Step 1: Rimuovi il modale**

- Elimina `tunnelModal` e il ramo `ctx.modal.type === 'tunnel'` da `renderModal`.
- Elimina gli import ora inutilizzati (`tunnelCardTypes`, `validateTunnelChoice` se non usati altrove; verifica con `grep`).
- Elimina gli stili del vecchio modale elencati sopra. Attenzione: `.tunnel-card`/`.tunnel-cost` nuovi hanno il prefisso `.board-svg .tunnel-capsule`, quindi non si rompono.

- [ ] **Step 2: Bumpa la cache**

In `src/client/sw.js` porta `ttr-v33` a `ttr-v34`.

- [ ] **Step 3: Verifica che non restino riferimenti**

Esegui: `grep -rn "tunnelModal\|tunnel-inc\|tunnel-dec\|\.tunnel-wait\|\.tunnel-reserved" src tools test`
Atteso: nessun risultato (a parte eventuali commenti storici da rimuovere).

- [ ] **Step 4: Esegui test e smoke**

Esegui: `npm test && node tools/smoke-tunnel.mjs && node tools/smoke-europe.mjs`
Atteso: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/client/js/game-ui.js src/client/styles.css src/client/sw.js
git commit -m "chore: rimuove il modale galleria e aggiorna la cache"
```

---

### Task 6: Verifica completa e chiusura

**File:**
- Modifica: `docs/superpowers/specs/2026-12-13-gallerie-rivelazione-design.md` (stato → implementato)
- Nessun altro file di gioco.

- [ ] **Step 1: Verifica visiva**

Con il server attivo, apri una partita Europa e gioca una galleria:
- cattura la capsula durante la rivelazione (desktop 1440×900);
- cattura il pannello di pagamento;
- prova il caso senza carte sufficienti;
- prova con `prefers-reduced-motion: reduce`;
- prova mobile 430×932;
- controlla che la capsula resti ancorata alla tratta e non copra il pannello dei giocatori.

Salva gli screenshot in `/tmp/opencode/` e controllali.

- [ ] **Step 2: Esegui tutti i controlli**

```bash
npm test
node tools/check-board.mjs --game=usa
node tools/check-board.mjs --game=europe
node tools/smoke-ui.mjs
node tools/smoke-europe.mjs
node tools/smoke-tunnel.mjs
node tools/smoke-mobile.mjs
node tools/smoke-online.mjs --game=usa
node tools/smoke-online.mjs --game=europe
```

Atteso: tutto verde, zero errori console.

- [ ] **Step 3: Aggiorna lo stato dello spec**

Cambia `Stato: proposta, in attesa di approvazione` in `Stato: implementato (2026-12-13) — verificato con la suite completa`.

- [ ] **Step 4: Commit finale**

```bash
git add docs/superpowers/specs/2026-12-13-gallerie-rivelazione-design.md
git commit -m "docs: gallerie animate implementate"
```

- [ ] **Step 5: Chiudi il ramo**

Usa `superpowers:finishing-a-development-branch` per decidere merge su `main`, push e pulizia. Non cancellare `src/client/mockups/sidebar-rail.html` senza permesso esplicito.
