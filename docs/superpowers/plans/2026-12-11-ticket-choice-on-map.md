# Ticket Choice On Map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sostituire il modale di scelta dei biglietti con una scelta a tabellone aperto (striscia di tessere sotto la mappa + evidenziazione destinazioni sulla mappa) e aggiungere un visualizzatore dei biglietti in partita nella sidebar.

**Architecture:** Un nuovo modulo puro `ticket-layer.js` calcola la geometria delle linee tratteggiate; `board.js` rende un livello SVG decorativo (`<g class="ticket-layer">`) pilotato da nuove opzioni `ticketChoice`/`ticketView`; `game-ui.js` sostituisce il modale con una striscia e aggiunge un pannello sidebar; `app.js` gestisce lo stato di selezione e il toggle del biglietto visualizzato.

**Tech Stack:** ES modules, SVG, CSS, Node test runner, Puppeteer smoke scripts.

**Spec:** `docs/superpowers/specs/2026-12-11-ticket-choice-on-map.md`

## Global Constraints

- Il progetto **non è un repository git**. Non eseguire `git init`; i checkpoint di verifica sostituiscono i commit.
- Nessuna modifica a regole, motore, server o dati. Il flusso privacy (velo) resta com'è.
- Reuse dei selettori esistenti usati da `tools/smoke-ui.mjs`: `[data-action="ticket-confirm"]`, `.selection-count`, `.ticket-option`, `.ticket-option.is-selected`.
- Tabellone: un solo SVG `viewBox 0 0 1400 820`; il livello biglietti è decorativo (aria-hidden), l'accessibilità resta sulle tessere (buttons con `aria-pressed`).
- Colori biglietti (ciclo): 1 corallo `#ff6a5c`, 2 oro `#e2b34a`, 3 azzurro `#55a6ef`. Linea: dash `2 7`, spessore `3` in unità SVG, opacità 0.8 → 0.15 deselezionato. Curva: controllo a metà + perpendicolare di 6% della lunghezza.
- Dev server su `http://localhost:3000`, smoke con `?nosw` tranne offline; Chrome `/usr/bin/google-chrome` con `--no-sandbox`.

## Review Focus

- **Privacy (velo)**: durante il velo privacy la striscia e i marker NON devono essere visibili (si rivelerebbero i biglietti). Test: `smoke-ui.mjs` controlla `.ticket-strip` prima del reveal del velo.
- **Sotto-minimo**: togliendo spunte sotto il minimo (2 iniziali / 1 in partita) il bottone Conferma si disabilita e i numeri della selezione restano coerenti. Test: `smoke-ui.mjs` deseleziona fino a 1 nel flusso iniziale e verifica `disabled` e testo `.selection-count`.
- **Sovrapposizione marker su tratte**: linea e badge devono restare leggibili sopra tratte occupate/luminose (linea scura con alone, badge su sfondo scuro). Test: `check-board.mjs` verifica stroke-dasharray e colori computati del badge.
- **Condivisione città**: due biglietti con la stessa città mostrano un solo nome città ricolorato (vince il primo) ma entrambi gli anelli. Test: nessuno dei ticket base USA condivide città; coperto dall'algoritmo "primo colore vince" nel Task 2.
- **Re-render del polling online**: la striscia e la selezione sopravvivono a re-render ogni 1,6 s (stato in `ctx`). Test: `check-board.mjs` esegue due render consecutivi e riasserisce marker/selezione.

---

### Task 1: Geometria dei biglietti

**Files:**
- Create: `src/client/js/ticket-layer.js`
- Test: `test/ticket-layer.test.js`

**Interfaces:**
- Consumes: `CITY_POINTS` da `src/client/js/route-geometry.js`.
- Produces:
  - `TICKET_COLORS`: array `['#ff6a5c', '#e2b34a', '#55a6ef']`.
  - `ticketArc(fromId, toId, options = {})` → `{ x1, y1, x2, y2, cx, cy, mx, my, d }` dove `d` = `M x1 y1 Q cx cy x2 y2`, `(mx,my)` punto medio della curva, coordinate con 1 decimale.

- [ ] **Step 1: Write the failing test**

Create `test/ticket-layer.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ticketArc, TICKET_COLORS } from '../src/client/js/ticket-layer.js';
import { CITY_POINTS } from '../src/client/js/route-geometry.js';

test('arc endpoints are the city points', () => {
  const arc = ticketArc('new-york', 'chicago');
  const a = CITY_POINTS.get('new-york');
  const b = CITY_POINTS.get('chicago');
  assert.equal(Number(arc.x1), Number(a.x.toFixed(1)));
  assert.equal(Number(arc.y1), Number(a.y.toFixed(1)));
  assert.equal(Number(arc.x2), Number(b.x.toFixed(1)));
  assert.equal(Number(arc.y2), Number(b.y.toFixed(1)));
  assert.match(arc.d, /^M .+ Q .+$/);
});

test('arc control point bows 6% perpendicular at the midpoint', () => {
  const arc = ticketArc('new-york', 'chicago');
  const mx = arc.x1 + (arc.x2 - arc.x1) / 2;
  const my = arc.y1 + (arc.y2 - arc.y1) / 2;
  const length = Math.hypot(arc.x2 - arc.x1, arc.y2 - arc.y1);
  const bow = Math.hypot(arc.cx - mx, arc.cy - my);
  assert.ok(Math.abs(bow - length * 0.06) < 0.01 * length);
  // la direzione della curva è perpendicolare alla congiungente
  const dot = (arc.cx - mx) * (arc.x2 - arc.x1) + (arc.cy - my) * (arc.y2 - arc.y1);
  assert.ok(Math.abs(dot) < 0.01 * length);
});

test('midpoint of the curve sits on the bow', () => {
  const arc = ticketArc('new-york', 'chicago');
  const expected = {
    x: arc.x1 / 4 + arc.cx / 2 + arc.x2 / 4,
    y: arc.y1 / 4 + arc.cy / 2 + arc.y2 / 4,
  };
  assert.ok(Math.abs(arc.mx - expected.x) < 0.5);
  assert.ok(Math.abs(arc.my - expected.y) < 0.5);
  assert.equal(TICKET_COLORS.length, 3);
});
```

Nota sul punto medio della quadratica: `M(t)= (1-t)²·P0 + 2t(1-t)·C + t²·P2`, con `t=0.5` → `P0/4 + C/2 + P2/4` (formula esatta usata dal test).

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/ticket-layer.test.js`
Expected: FAIL con `Cannot find module .../ticket-layer.js`.

- [ ] **Step 3: Implement `ticketArc` in `src/client/js/ticket-layer.js`**

Firma: `ticketArc(fromId, toId, { curveAmount = 0.06 } = {})`. Control point = punto medio della congiungente + perpendicolare normalizzata × `curveAmount × length`; perpendicolare = `(-dy, dx)/length`. `mx, my` = punto medio della curva quadratica a `t = 0.5`. Arrotonda a 1 decimale con `Number(v.toFixed(1))`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/ticket-layer.test.js`
Expected: 3 pass.

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: `fail 0` (58 test).

- [ ] **Step 6: Checkpoint**

Run: `node tools/check-board.mjs`
Expected: `"failed": []` (nessuna regressione).

---

### Task 2: Livello biglietti nel renderer del tabellone

**Files:**
- Modify: `src/client/js/board.js`
- Modify: `tools/check-board.mjs` (nuova fase di asserzione)
- Test: `npm test` (nessun test nuovo; le asserzioni vivono in check-board)

**Interfaces:**
- Consumes: `ticketArc`, `TICKET_COLORS` da `ticket-layer.js`; `CITY_POINTS` esistenti.
- Produces in `renderBoard(view, options)`:
  - `options.ticketChoice = { tickets: [{id, from, to, points}], selected: [id] }` — render tutti i biglietti, colore per indice, classe `is-dimmed` se non selezionato.
  - `options.ticketView = { ticket: {id, from, to, points}, color }` — render un solo marker con classe `is-view`.
  - Markup per biglietto, dentro `<g class="ticket-layer">` posto dopo `.cities` e prima di `.city-labels`:
    ```html
    <g class="tline ${dimmed?...}" data-ticket-id="..." style="--tc:...">
      <circle class="tdot" cx cy r="CITY_R+5"/>
      <circle class="tdot tdot--2" cx2 cy2 r="CITY_R+5"/>
      <path class="tdash" d="..."/>
      <g class="tbadge"><rect …/><text …>N</text></g>
    </g>
    ```
    `tdot` wreight solo stroke (fill none, stroke var(--tc)); `tbadge` con → `rect` rx 7, largo `24`, alto `13`, testo punti anchore middle. `aria-hidden="true"` sul layer, `data-ticket-id` presente.
  - `renderCityLabel` accetta colore override: `options` da `renderBoard` riporta `destColors: Map(cityId → colore)` costruito scorrendo i ticket nell'ordine (primo colore vince); il `<text>` della città destinazione riceve `style="--tc:<colore>"` e classe `is-dest`.

- [ ] **Step 1: Extend `tools/check-board.mjs` with a ticket-layer phase (failing)**

Dopo la fase board attuale e prima di `await browser.close()` del primo giro, dentro la stessa `page.evaluate` (dopo il secondo `mount()`) aggiungere:

```js
const view2 = {
  phase: 'playing',
  canAct: true,
  drawsThisTurn: 0,
  routes: {},
  players: [
    { id: 'p1', name: 'Enrico', colorId: 'red', trains: 45 },
    { id: 'p2', name: 'Anna', colorId: 'blue', trains: 45 },
  ],
  rules: { doubleRoutesClosed: true },
  you: { id: 'p1', hand: [] },
};
document.body.innerHTML = `<div class="game"><div class="board-stage"><div class="board-scroll">${renderBoard(
  view2,
  {
    interactive: false,
    ticketChoice: {
      tickets: [
        { id: 't01', from: 'new-york', to: 'chicago', points: 21 },
        { id: 't02', from: 'los-angeles', to: 'miami', points: 20 },
      ],
      selected: ['t01'],
    },
  },
)}</div></div></div>`;
mountBoard();
await document.fonts.ready;
await new Promise((resolve) => setTimeout(resolve, 120));
```

Assert (sempre dentro evaluate, in `result`):
- `result.tLines = document.querySelectorAll('.ticket-layer .tline').length` → atteso `2`;
- `result.tDimmed = document.querySelectorAll('.ticket-layer .tline.is-dimmed').length` → atteso `1`;
- `result.tDashCount = document.querySelectorAll('.ticket-layer .tdash').length` → `2`;
- `result.tDotCount = document.querySelectorAll('.ticket-layer .tdot').length` → `4`;
- `result.tLabels = document.querySelectorAll('.city-label.is-dest').length` → `4`;
- `result.tBadges = [...document.querySelectorAll('.ticket-layer .tbadge text')].map(t => t.textContent)` → `['21', '20']`;
- il layer ha `aria-hidden="true"`.

- ogni asserzione nel `failed[]`: se `tLines !== 2`, `tDimmed !== 1`, `tDotCount !== 4`, `tLabels !== 4`, i badge non sono `21`,`20`, o `tLinesAfterRerender !== 2` dopo un secondo `renderBoard(view2, …)` + `mountBoard()` (verifica di persistenza su re-render/polling).

Run: `node tools/check-board.mjs`
Expected: FAIL sulle nuove asserzioni (nessun `.ticket-layer` nel render attuale).

- [ ] **Step 2: Implement the ticket layer in `renderBoard`**

In `renderBoard(view, options = {})` prepara i dati (`ticketChoice`/`ticketView` → array di `{ticket, color, dimmed, isView}`), calcola gli archi con `ticketArc`, costruisci `destColors`, passa il colore a `renderCityLabel(city, destColors)`, e inserisci `<g class="ticket-layer" aria-hidden="true">…</g>` dopo il gruppo `.cities`.

- [ ] **Step 3: Run the board smoke**

Run: `node tools/check-board.mjs`
Expected: `"failed": []` con `tLines: 2`, `tDimmed: 1`, `tDotCount: 4`, `tLabels: 4`, badge `21/20`.

- [ ] **Step 4: Checkpoint**

Run: `node tools/smoke-ui.mjs`
Expected: `errors: []` (il render del gioco attuale non passa ancora le opzioni ticket → nessun cambiamento visivo; nessuna regressione).

---

### Task 3: Striscia di scelta al posto del modale

**Files:**
- Modify: `src/client/js/game-ui.js` (`renderGame`, rimozione `ticketsModal`, nuova `ticketStrip`)
- Modify: `tools/smoke-ui.mjs` (estensioni ai passi ticket)
- Nessun cambio `app.js` necessario (gli handler `ticket-toggle`/`ticket-confirm` esistono)

**Interfaces:**
- Consumes: `TICKET_COLORS` da `./ticket-layer.js`; `ctx.modal.selection` (array id), `view.you.initialOptions` / `view.you.pendingTickets`, `defaultTicketSelection`.
- Produces: `ticketStrip(ctx, vc) → string` con:
  - wrapper `<div class="ticket-strip" data-ticket-choice>`;
  - per ogni ticket: bottone con classi `ticket-option` (riusata) + `is-selected` se selezionato, `data-action="ticket-toggle" data-ticket-id`, `aria-pressed`, contenuto: nome città A → B, punti `N pt`, spunta `ticket-check`; colore via `style="--tc:…"` ciclo `TICKET_COLORS` per indice;
  - `<span class="selection-count"><b>X</b> biglietti scelti · minimo 2</span>` (minimo 2 in setup, 1 in ticket-choice);
  - `<button class="btn btn--primary" data-action="ticket-confirm" ${disabled}>…</button>`.
  - `renderGame` la inserisce dentro `.board-stage` (dopo `.board-scroll`) quando `ctx.modal?.type === 'tickets' && !vc.hidden`, e passa al board `ticketChoice: { tickets, selected: ctx.modal.selection }` (solo quando la striscia è visibile).
  - `renderModal` per `type === 'tickets'` ritorna `''` (non c'è più modale); rimuovere la funzione `ticketsModal`.

- [ ] **Step 1: Extend `tools/smoke-ui.mjs`**

Aggiungere in cima `const failures = [];` e, a fine script, `console.log(JSON.stringify({ errors, failures, steps: report.steps }, null, 2)); process.exitCode = errors.length || failures.length ? 1 : 0;` (sostituendo il log attuale se presente).

Riscrivere `ticketStep()` così:

```js
async function ticketStep() {
  if (!(await page.$('[data-action="ticket-confirm"]'))) return false;
  const minText = await page.$eval('.selection-count', (el) => el.textContent.replace(/\s+/g, ' ').trim());
  const tickets = await page.$$eval('.ticket-option', (els) =>
    els.map((el) => el.textContent.replace(/\s+/g, ' ').trim()),
  );
  const selected = await page.$$eval('.ticket-option.is-selected', (els) => els.length);
  const markers = await page.$$eval('.ticket-layer .tline', (els) => els.length);
  const strip = Boolean(await page.$('.ticket-strip'));
  const hasModal = await page.evaluate(() => document.body.classList.contains('has-modal'));
  const min = Number(minText.match(/minimo (\d+)/)?.[1] ?? 2);
  const uncheck = async (count) => {
    for (let i = 0; i < count; i++) {
      const el = await page.$('.ticket-option.is-selected');
      if (!el) break;
      await el.click();
      await wait(120);
    }
  };
  await uncheck(tickets.length - min + 1); // scende a min - 1
  const belowMinDisabled = await page.$eval('[data-action="ticket-confirm"]', (el) => el.disabled);
  const belowMinCount = await page.$eval('.selection-count b', (el) => el.textContent.trim());
  const free = await page.$('.ticket-option:not(.is-selected)');
  if (free) await free.click();
  await wait(150);
  const confirmEnabledAgain = await page.$eval('[data-action="ticket-confirm"]', (el) => !el.disabled);
  await page.click('[data-action="ticket-confirm"]');
  await wait(450);
  return { minText, tickets, selected, markers, strip, hasModal, belowMinDisabled, belowMinCount, confirmEnabledAgain };
}
```

Nel corpo principale, per il giocatore 2, catturare la striscia PRIMA del reveal `revealIfNeeded()`:

```js
const stripBehindVeilP2 = Boolean(await page.$('.ticket-strip'));
await revealIfNeeded();
const p2 = await ticketStep();
p2.stripBehindVeil = stripBehindVeilP2;
report.steps.push({ step: 'tickets-p2', ...p2 });
```

Dopo i due passi ticket, aggiungere il gate:

```js
for (const step of report.steps.filter((s) => s.step === 'tickets-p1' || s.step === 'tickets-p2')) {
  if (!step || step === false) failures.push(`${step.step}: ticketStep skipped`);
  else {
    if (!step.strip) failures.push(`${step.step}: no ticket strip`);
    if (step.hasModal) failures.push(`${step.step}: modal still covers the board`);
    if (step.markers !== 3) failures.push(`${step.step}: map markers ${step.markers}`);
    if (step.belowMinDisabled !== true) failures.push(`${step.step}: confirm not disabled below min`);
    if (step.belowMinCount !== String(Number(step.minText.match(/minimo (\d+)/)?.[1] ?? 2) - 1)) failures.push(`${step.step}: wrong count ${step.belowMinCount}`);
    if (step.confirmEnabledAgain !== true) failures.push(`${step.step}: confirm not re-enabled at min`);
  }
}
if (stripBehindVeilP2) failures.push('tickets-p2: strip visible behind privacy veil');
```

Run: `node tools/smoke-ui.mjs`
Expected: FAIL con `failures` che elencano `no ticket strip`, `modal still covers the board`, ecc.

- [ ] **Step 2: Implement `ticketStrip` and remove `ticketsModal`**

Sostituire in `renderGame` il passaggio corrente; `renderModal` esclude `tickets`; `body.classList` `has-modal` non viene più attivato per i ticket (già gestito da `renderModalOnly`).

- [ ] **Step 3: Run the integration smoke**

Run: `node tools/smoke-ui.mjs`
Expected: `errors: []`; nei passi ticket: `strip: true`, `hasModal: false`, `markers: 3`, `dimmed: 0`, `belowMinDisabled: true` con `belowMinCount` = min−1; passi successivi invariati (rigged-board, payment, results ok).

- [ ] **Step 4: Checkpoint**

Run: `node tools/check-board.mjs && node tools/smoke-mobile.mjs`
Expected: `failed: []`, `errors: []` in entrambi.

---

### Task 4: Visualizzatore biglietti in partita

**Files:**
- Modify: `src/client/js/game-ui.js` (pannello `ticketsViewer`, riga in `rail`)
- Modify: `src/client/js/app.js` (stato `ctx.ticketViewId`, handler `ticket-view`)
- Modify: `tools/check-board.mjs` (asserzioni viewer nella fase game rigged)

**Interfaces:**
- Consumes: `view.you.tickets` (array `{id, from, to, points}`), `ctx.ticketViewId`.
- Produces:
  - `ticketsViewer(ctx, vc) → string`: sezione `<section class="rail-panel tickets-panel">` con header "I tuoi biglietti" e, per ogni ticket, `<button class="ticket-chip ${active ? 'is-active' : ''}" data-action="ticket-view" data-ticket-id="${id}" aria-pressed="${active}" style="--tc:colore ciclo per indice">A → B · N pt</button>`. Da mostrare solo con `!vc.hidden` e `view.you?.tickets?.length > 0`, inserita in `rail` PRIMA di `logPanel` (dopo `playersPanel`).
  - `renderBoard` riceve `ticketView: { ticket, color }` quando `ctx.ticketViewId` punta a un biglietto posseduto e non c'è scelta in corso.
  - In `app.js`: `ctx.ticketViewId = null` nello stato iniziale; `case 'ticket-view':` alterna `ctx.ticketViewId = current === id ? null : id` e chiama `render()`.

- [ ] **Step 1: Add viewer assertions to `tools/check-board.mjs` (failing)**

Nella fase game rigged (dopo `resume-local`), aggiungere:

```js
const chips = document.querySelectorAll('.ticket-chip');
const chipCount = chips.length;
const firstChip = chips[0];
const viewers = {
  chipCount,
  firstCities: firstChip ? firstChip.textContent.replace(/\s+/g, ' ').trim() : null,
  activeBefore: !!document.querySelector('.ticket-chip.is-active'),
  layerBefore: document.querySelectorAll('.ticket-layer .tline.is-view').length,
};
if (firstChip) {
  firstChip.click();
}
const viewersAfter = await new Promise(resolve => setTimeout(() => resolve({
  activeAfter: !!document.querySelector('.ticket-chip.is-active'),
  layerAfter: document.querySelectorAll('.ticket-layer .tline.is-view').length,
  layerTicketId: document.querySelector('.ticket-layer .tline.is-view')?.dataset.ticketId ?? null,
  boardDots: document.querySelectorAll('.ticket-layer .tdot').length,
}), 250);
```

Il risultato va aggiunto all'output e a `failed[]` se `chipCount < 2`, `layerBefore !== 0 && activeBefore` inconsistente (atteso: nessun marker prima), `layerAfter !== 1`, `boardDots !== 2`, `layerTicketId` ≠ id della prima chip.

Nota: la view rigged attuale di `smoke-ui` tiene 2 biglietti (KEEP_INITIAL_TICKETS con i primi 2) — sufficiente per il test.

Run: `node tools/check-board.mjs`
Expected: FAIL (`.ticket-chip` non esiste).

- [ ] **Step 2: Implement viewer panel and action**

`ticketsViewer` in `game-ui.js`, inserimento in `rail`, `renderBoard` con `ticketView`, handler in `app.js`.

- [ ] **Step 3: Run the board smoke**

Run: `node tools/check-board.mjs`
Expected: `"failed": []`; `chipCount: 2`, `activeAfter: true`, `layerAfter: 1`, `boardDots: 2`.

- [ ] **Step 4: Checkpoint**

Run: `node tools/smoke-ui.mjs`
Expected: `errors: []`; nessuna regressione sui flussi.

---

### Task 5: CSS di striscia e marker (zoom annullata)

**Files:**
- Modify: `src/client/styles.css` (nuovo blocco dopo `.city-leader`; modifiche a `.board-scroll`, `.board-svg`, `.rail`)

**Interfaces:**
- Consumes: classi di Task 2-4 (`.ticket-strip`, `.ticket-option` dentro striscia, `.tline`, `.tdot`, `.tdash`, `.tbadge`, `.is-dimmed`, `.is-view`, `.city-label.is-dest`, `.tickets-panel`, `.ticket-chip`).
- Produces: nessuna interfaccia JS.

- [ ] **Step 1: Add computed-style assertions to `tools/check-board.mjs` (failing)**

Nella fase ticket-layer:

```js
const dash = getComputedStyle(document.querySelector('.ticket-layer .tdash'));
const dimmedDash = getComputedStyle(document.querySelector('.ticket-layer .tline.is-dimmed .tdash'));
const dot = getComputedStyle(document.querySelector('.ticket-layer .tdot'));
const badge = document.querySelector('.ticket-layer .tbadge rect');
result.tDashDash = dash.strokeDasharray;
result.tDimmedOpacity = dimmedDash.opacity;
result.tDotFill = dot.fill;
result.tDotStroke = dot.stroke;
result.tBadgeFill = badge ? getComputedStyle(badge).fill : null;
const destLabel = getComputedStyle(document.querySelector('.city-label.is-dest'));
result.tDestFill = destLabel.fill;
```

Aggiungere a `failed[]` se: `tDashDash` non contiene `2` e `7`; `tDimmedOpacity` ≥ `0.3` (atteso ≤ 0.15+ε); `tDotFill !== 'none'` o `tDotStroke === 'none'`; `tBadgeFill` non scuro (somma canali > 140); `tDestFill` non è né corallo né oro (confronto con una tolleranza sui canali di `#ff6a5c`/`#e2b34a`).

Run: `node tools/check-board.mjs`
Expected: FAIL sulle nuove asserzioni.

- [ ] **Step 2: Write the CSS**

- `.ticket-layer .tdash { fill:none; stroke: var(--tc); stroke-width:3; stroke-dasharray:2 7; stroke-linecap:round; opacity:.8; transition: opacity .2s; }`
- `.tline.is-dimmed .tdash { opacity:.15; }`
- `.tdot { fill:none; stroke: var(--tc); stroke-width:2.4; opacity:.9; }` + animazione `ticket-pulse` (scale visiva via `r` fissa; pulsazione con `stroke-opacity` keyframes) — disabilitata con `prefers-reduced-motion`.
- `.tbadge rect { fill:#041115; stroke: var(--tc); stroke-width:1.6; }`, `.tbadge text { fill: var(--tc); font: 800 10px Inter; text-anchor: middle; }`
- `.city-label.is-dest { fill: var(--tc); }` (l'alone scuro resta da `.city-label`).
- `.ticket-strip { position:absolute; left:10px; right:10px; bottom:10px; display:flex; gap:8px; align-items:stretch; padding:8px; border:1px solid rgba(215,232,229,.16); border-radius:14px; background:rgba(4,17,21,.86); backdrop-filter:blur(10px); z-index:4; }` con tessere compatte (`.ticket-option` ridefinita dentro `.ticket-strip`, fascia `--tc` in alto, punti in evidenza) e bottone conferma a destra; su mobile `left:6px;right:6px;bottom:6px;flex-wrap:wrap`.
- `.tickets-panel .ticket-chip { ... fascia --tc a sinistra, aria-pressed visibile con bordo }`, `.ticket-chip.is-active { border-color: var(--tc); }`
- Zoom: **annullata su feedback** (tagliava il fondo del tabellone). La mappa
  resta `width/height: 100%` dentro lo stage; nessuna trasformazione. Il blocco
  mobile esistente (`.board-svg { width:960px; ... }`) resta e vince.

- [ ] **Step 3: Run the board smoke**

Run: `node tools/check-board.mjs`
Expected: `"failed": []` (incluse le computed-style).

- [ ] **Step 4: Visual checkpoint**

Run: `node tools/smoke-ui.mjs` poi controlla `/tmp/opencode/ttr-board.png`, `/tmp/opencode/ttr-rigged-board.png`.
Expected: mappa interamente contenuta nello stage (nessun taglio), striscia sotto la mappa con tessere colorate; marcatori tratteggiati leggibili; nessuna label sopra catene di treni.

- [ ] **Step 5: Checkpoint**

Run: `node tools/smoke-mobile.mjs`
Expected: `errors: []`, `innerWidth === scrollWidth` della pagina (niente overflow orizzontale).

---

### Task 6: Service worker e regressione completa

**Files:**
- Modify: `src/client/sw.js`

**Interfaces:**
- Consumes: `/js/ticket-layer.js`.
- Produces: cache `ttr-usa-v5`.

- [ ] **Step 1: Bump cache and shell**

`const CACHE = 'ttr-usa-v5';` e aggiungere `/js/ticket-layer.js` alla `SHELL` (ordine alfabetico con le altre voci `/js/`).

- [ ] **Step 2: Offline smoke**

Run: `node tools/smoke-offline.mjs`
Expected: SW attivo, cache `ttr-usa-v5` con 25 voci, `errors: []`.

- [ ] **Step 3: Full regression**

Run:

```bash
npm test
node tools/check-board.mjs
node tools/smoke-ui.mjs
node tools/smoke-mobile.mjs
node tools/smoke-offline.mjs
```

Expected: `npm test` → `fail 0`; tutte le smoke → `errors: []` e `failed: []`.

- [ ] **Step 4: Update the spec status**

In `docs/superpowers/specs/2026-12-11-ticket-choice-on-map.md` cambiare `Stato: proposta da approvare` in `Stato: implementato` con la data di verifica.

- [ ] **Step 5: Final checkpoint**

Catturare `/tmp/opencode/ttr-board.png` aggiornata e riportare lo stato finale all'utente.