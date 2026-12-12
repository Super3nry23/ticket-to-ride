# Transit notturna Board Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port the approved “Transit notturna” board, train, label and game-chrome visuals from the mockup into the production game without changing rules or flows.

**Architecture:** Promote the mockup’s route geometry into a shared client module, rewrite `board.js` as a view renderer over that geometry, and add a post-mount label placement pass. Keep `renderBoard(view, options)` as the public API consumed by `game-ui.js`; add `mountBoard()` for DOM-only label work after each render.

**Tech Stack:** ES modules, SVG, CSS, Node test runner, Puppeteer smoke scripts.

**Spec:** `docs/superpowers/specs/2026-12-11-transit-notturna-design.md`

## Global Constraints

- The project is **not a git repository**. Do not run `git init`; replace commit steps with the listed verification checkpoint.
- No new runtime dependencies. Artwork stays SVG/CSS only.
- Do not change engine, server, data, rules, Italian copy, or screen flow.
- Keep `renderBoard(view, options)` call signature and the `aria-label` format used by `tools/smoke-ui.mjs` (`A–B · N vagoni · Colore · …`).
- Board remains one SVG with `viewBox 0 0 1400 820`.
- City coordinates are latitude-like; production must flip Y once and flip map art with `translate(0 H) scale(1 -1)`.
- Dev server runs at `http://localhost:3000`; smoke scripts except offline use `?nosw`.
- Chrome executable is `/usr/bin/google-chrome`; Puppeteer needs `--no-sandbox`.

## Review Focus

- **Online polling re-render:** labels must not flicker, disappear, or fall back to raw positions on every 1.6 s refresh.
- **Mobile board pan:** labels stay inside the SVG bounds and the page gains no horizontal overflow.
- **Low-contrast route colours (white, grey, black):** slots and trains remain distinguishable from the night background and from each other.
- **Closed double route:** the X marker never sits on top of drawn trains and the closed lane is not clickable.
- **Curved interactive route:** click, tap and keyboard focus work across the curved band, not just a straight chord.

---

### Task 1: Promote shared route geometry

**Files:**
- Create: `src/client/js/route-geometry.js` (move `src/client/mockups/night-geometry.js`)
- Delete: `src/client/mockups/night-geometry.js`
- Modify: `src/client/mockups/night-board.js:2` (geometry import)
- Modify: `tools/check-car-overlaps.mjs:2`
- Modify: `tools/check-band-overlaps.mjs:2`
- Modify: `tools/sweep-car-overlaps.mjs` (geometry import)
- Test: `test/route-geometry.test.js`

**Interfaces:**
- Consumes: `BOARD`, `CITIES`, `ROUTES` from `src/engine/data.js`.
- Produces: `CITY_R`, `BAND_H`, `LANE`, `CITY_POINTS` (map cityId → `{x, y}` already Y-flipped), `ROUTE_GEOMETRY` (map routeId → `{bandPath, bandPoints, cars, usable, carWidth, carHeight, midX, midY}`).

- [ ] **Step 1: Move the geometry module and repoint imports**

Run:

```bash
mv src/client/mockups/night-geometry.js src/client/js/route-geometry.js
```

Change the mockup import to `from '../js/route-geometry.js'`. Change the geometry imports in the three tools to `../src/client/js/route-geometry.js`.

- [ ] **Step 2: Write the failing regression test**

Create `test/route-geometry.test.js` with three tests:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD, CITIES, ROUTES } from '../src/engine/data.js';
import { CITY_POINTS, ROUTE_GEOMETRY } from '../src/client/js/route-geometry.js';

test('city points are north-up and inside the board', () => {
  for (const city of CITIES) {
    const point = CITY_POINTS.get(city.id);
    assert.ok(point.x >= 0 && point.x <= BOARD.width, city.id);
    assert.ok(point.y >= 0 && point.y <= BOARD.height, city.id);
  }
  assert.ok(CITY_POINTS.get('los-angeles').y > CITY_POINTS.get('seattle').y);
  assert.ok(CITY_POINTS.get('miami').y > CITY_POINTS.get('montreal').y);
});

test('every route has one car per wagon', () => {
  for (const route of ROUTES) {
    assert.equal(ROUTE_GEOMETRY.get(route.id).cars.length, route.length, route.id);
  }
});

test('cars of unrelated routes do not overlap', () => {
  // SAT on oriented rectangles, same helper as tools/check-car-overlaps.mjs.
  // Skip cars of the same route and siblings sharing a pairId.
  // Assert hits.length === 0.
});
```

Implement the SAT helper inside the test file (copy the `carPolygon`, `axes`, `overlap` functions from `tools/check-car-overlaps.mjs`, keeping the `+0.4` padding).

- [ ] **Step 3: Run the test to verify it fails or errors**

Run: `node --test test/route-geometry.test.js`

Expected before the move: `Cannot find module .../route-geometry.js`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test`

Expected: all engine tests plus the three new tests pass, `fail 0`.

- [ ] **Step 5: Run geometry collision tools**

Run:

```bash
node tools/check-car-overlaps.mjs
node tools/check-band-overlaps.mjs
```

Expected: `"overlaps": 0` in both outputs.

- [ ] **Step 6: Checkpoint**

Run the mockup smoke to confirm the moved module still renders:

```bash
node tools/mockup-shot.mjs
```

Expected: `"errors": []`.

---

### Task 2: Rewrite the board renderer and label placement

**Files:**
- Create: `src/client/js/board-labels.js`
- Rewrite: `src/client/js/board.js`
- Modify: `src/client/js/app.js:1-27` and after `app.innerHTML = html` (`app.js:247`)
- Create: `tools/check-board.mjs`

**Interfaces:**
- Consumes: `CITY_POINTS`, `ROUTE_GEOMETRY`, `BAND_H`, `CITY_R` from `route-geometry.js`; `LAND_PATH`, `LAKES_PATH`, `STATES_PATH`; `suggestPayment`; `esc`.
- Produces:
  - `renderBoard(view, options = {}) → string` (unchanged signature; keeps `data-route-id`, `is-free`/`is-owned`/`is-closed`/`is-ready`/`is-selected`, `role`, `aria-label`, `<title>`).
  - `mountBoard() → void` (finds `.board-svg`, places labels synchronously once fonts are loaded).
  - `placeCityLabels(root) → void` in `board-labels.js`.

- [ ] **Step 1: Write the failing board smoke test**

Create `tools/check-board.mjs`. It must launch Puppeteer at `http://localhost:3000/?nosw`, then in one `page.evaluate`:

1. import `/js/board.js`;
2. build a fabricated playing view:
   ```js
   const view = {
     phase: 'playing',
     canAct: true,
     drawsThisTurn: 0,
     routes: { r009: 'p1', r072: 'p2' },
     players: [
       { id: 'p1', name: 'Enrico', colorId: 'red', trains: 45 },
       { id: 'p2', name: 'Anna', colorId: 'blue', trains: 45 },
     ],
     rules: { doubleRoutesClosed: true },
     you: { id: 'p1', hand: [] },
   };
   ```
3. replace `document.body` content with `<div class="game"><div class="board-stage"><div class="board-scroll">${renderBoard(view, { interactive: true })}</div></div></div>`;
4. import and call `mountBoard()`;
5. return the assertions below.

Assertions:

- `errors` array is empty.
- `.route` count is `100`.
- `.city-label` count is `37`.
- every `.route` has `data-route-id`, `aria-label`, and a `<title>`.
- `.route.is-owned` contains `.car` elements; `.route.is-free` contains `.slot` elements; at least one `.route.is-closed` exists.
- `.city-ring`, `.city-core`, `.city-leader` selectors exist after placement (CSS task still pending, so `.city-core` may be absent now).
- no two `.city-label` rectangles overlap.
- every city-label rectangle is inside the `.board-svg` rectangle.
- `document.querySelectorAll('.board-svg').length === 1`.
- `.route--white .slot` and `.route--grey .slot` exist and their computed fill is not `none`/transparent.
- `.route.is-closed .route-hit` has `pointer-events: none`.
- after a second `renderBoard(view, …)` + `mountBoard()`, `.city-labels.is-placed` is present immediately (no font wait on re-render).

Run: `node tools/check-board.mjs`

Expected now: FAIL because production still renders old `.city-dot` / simple cars.

- [ ] **Step 2: Create `board-labels.js`**

Move the label logic from `src/client/mockups/night-board.js` lines ~400–590 into a module exporting `LABEL_POSITIONS` and `placeCityLabels(root)`. Keep:

- candidate angles every `7.5°`, radii `[22, 28, 34, 40, 48, 56, 66, 78]`;
- anchors `start`/`end` for oblique candidates, `middle` for vertical;
- preferred-angle cost `2.6`, radius cost `0.5/unit` up to 40 then `5/unit`;
- route penetration cost `penetration * 3000 + 800` (`penetration > 0`);
- node cost `9000`, own-node check `CITY_R + 10`, label cost `40000`, edge cost `40000`;
- 8 relaxation passes;
- leaders drawn when `radius >= 44`;
- `group.classList.add('is-placed')` and `leaders.classList.add('is-placed')`.

Do not write `window.__labelDebug`. Query labels via `.city-label` inside `root`.

- [ ] **Step 3: Rewrite `board.js`**

Implement:

- `ROUTE_FILL` and `PLAYER_ROUTE` exactly as the spec palette.
- `cityPoints` and `ROUTES` status helpers from the mockup, plus the existing `routeStatus`, `routeTitle`, `ownerOf` logic from production (colour name included in title/aria-label).
- `renderRoute(view, route, options)` output:
  ```html
  <g class="route route--{color} is-…" data-route-id="…" role="img" aria-label="…" tabindex="0">
    <title>…</title>
    <path class="route-hit" d="…"/>
    …connector, glow/band, slots or trains, closed marker…
  </g>
  ```
  `route-hit` uses `geo.bandPath`; the CSS gives it a wide transparent stroke. Keep `tabindex` only for interactive free routes.
- Free routes: muted slots unless `is-ready`; ready adds pulse class.
- Owned routes: train chain with black rim `4.6`, cream/dark inner outline, windows, roof highlight, undercarriage, wheels, headlight, tail light, glow.
- Closed routes: dashed band and small X; no `route-hit` pointer events (CSS handles).
- Cities: halo, ring, core, label.
- `renderBoard`: defs (`ocean`, `land`, `dots`, `grid`, `vignette`, `landShadow`, `trainShadow`), flipped map group, compass, route layer, leader layer, city layer, label layer in that order.
- Export `mountBoard()`:
  ```js
  export function mountBoard() {
    const root = document.querySelector('.board-svg');
    if (!root) return;
    const run = () => placeCityLabels(root);
    if (document.fonts?.status === 'loaded') run();
    else document.fonts.ready.then(run).catch(run);
  }
  ```

- [ ] **Step 4: Call `mountBoard()` after each game render**

In `app.js`, import `mountBoard` from `./board.js`, and after `app.innerHTML = html` add:

```js
if (ctx.screen === 'game') mountBoard();
```

- [ ] **Step 5: Run the board smoke test**

Run: `node tools/check-board.mjs`

Expected: `errors: []`, `routes: 100`, `labels: 37`, `labelOverlaps: []`, all routes inside the board, owned/free/closed states present.

- [ ] **Step 6: Run the integration smoke test**

Run: `node tools/smoke-ui.mjs`

Expected: `errors: []`; `target-route` is non-null; `payment-modal` has an Italian title and a route; after claim the score/trains update.

- [ ] **Step 7: Checkpoint**

Run `node tools/mockup-shot.mjs` and `node tools/smoke-mobile.mjs`.

Expected: no console errors in either.

---

### Task 3: Board CSS for slots, trains, nodes and labels

**Files:**
- Modify: `src/client/styles.css:1867-2042`

**Interfaces:**
- Consumes: class names emitted by Task 2 (`.city-ring`, `.city-core`, `.city-halo`, `.city-leader`, `.slot`, `.car`, `.owned-glow`, `.route-glow`, `.train`).
- Produces: no JS interface.

- [ ] **Step 1: Add computed-style assertions to the board smoke test**

Extend `tools/check-board.mjs` to assert:

- `.city-ring` computed `stroke` is not `none` and `fill` is dark;
- `.city-core` exists with a light fill;
- `.slot` computed `stroke-width` ≥ `1`;
- `.route.is-ready .slot` has a non-`none` animation when reduced motion is off.

Run: `node tools/check-board.mjs`

Expected: FAIL on the new assertions.

- [ ] **Step 2: Replace the board style block**

In `styles.css` replace the `.city-halo` / `.city-dot` / `.city-label` rules with the mockup styles:

- `.city-halo` mint at 5.5% opacity;
- `.city-ring` fill `#06171d`, stroke `#d9e8e5`, width `2.2`;
- `.city-core` fill `#f2fbf8`;
- `.city-label` mint fill, dark stroke `4.2`, `paint-order: stroke`, Inter 14px 800, uppercase;
- `.city-labels` / `.city-leaders` opacity `0` until `.is-placed`;
- `.city-leader` dotted mint line;
- `.slot` transition; `.route.is-ready .slot` pulse; `prefers-reduced-motion` disables it;
- `.car` transition; `.route.is-selected .car` and `:focus-visible .car` outline in cream;
- `.route-hit` works as a `<path>` with `fill: none`, transparent stroke, `stroke-width: 27`, `pointer-events: stroke`.

Update `.board-stage` to ink navy:

```css
background: radial-gradient(700px 420px at 50% 50%, #0a2027, #041115 78%);
border-color: rgba(160, 214, 210, 0.16);
```

- [ ] **Step 3: Run the board smoke test**

Run: `node tools/check-board.mjs`

Expected: PASS, including the computed-style assertions.

- [ ] **Step 4: Visual checkpoint**

Run `node tools/smoke-ui.mjs`, then inspect `/tmp/opencode/ttr-rigged-board.png` and `/tmp/opencode/ttr-board.png`.

Expected: night board, rectangular slots, strong train outlines, labels beside nodes, no labels on train chains.

---

### Task 4: Align tray, rail and cards with the night palette

**Files:**
- Modify: `src/client/styles.css:2264-2573` (tray, card and market rules)
- Modify: `src/client/styles.css:1708-1718` (`.game` background)

**Interfaces:**
- Consumes: existing markup from `game-ui.js` (`cardTile`, `faceUpCards`, `tray`, `playersPanel`). Do not change JS markup.
- Produces: no JS interface.

- [ ] **Step 1: Add chrome assertions to the smoke test**

Extend `tools/check-board.mjs` with a second page load that starts a rigged local game (copy the localStorage setup from `tools/smoke-ui.mjs`), then assert:

- `.tray` computed `border-top-color` is the coral accent;
- `.card` background is not a bright gradient (computed `background-image` is `none` or a subtle dark gradient);
- `.card-count` is visible and has a border;
- `.card--locomotive` has a gold border.

Run: `node tools/check-board.mjs`

Expected: FAIL on the chrome assertions.

- [ ] **Step 2: Apply the night chrome CSS**

- `.game` background: ink navy radial glows (`#0a2027` → `#041115`).
- `.tray`: background `linear-gradient(180deg, rgba(6, 27, 33, .97), rgba(4, 17, 21, .99))`; top border `rgba(255, 106, 92, .32)`.
- `.rail-panel`: same glass tone, mint border `rgba(215, 232, 229, .12)`.
- `.card`: flat dark glass (`#0a2027`), border `#020b0e`, radius `4px`, no glossy gradient; keep `--card` colour as a thin top band via `.card::before` height `11px` and `background: var(--card)`; `.card::after` becomes the mint inset line.
- `.card-count`: coral stamp (`background: #ff6a5c`, ink text, square-ish radius).
- `.card--locomotive`: gold border and gold `--card`, star-like gold `::before` band.
- `.card--white` / `.card--yellow`: dark ink text on the colour band; keep name/count readable.
- `.turn-orb`, `.deck-stack`, `.final-flag`, `.board-pan-tip`: mint/coral accents, no gold-only treatment.

Do not touch home, setup, lobby or modal rules.

- [ ] **Step 3: Run the chrome assertions**

Run: `node tools/check-board.mjs`

Expected: PASS.

- [ ] **Step 4: Visual checkpoint**

Run `node tools/smoke-ui.mjs`, then inspect `/tmp/opencode/ttr-rigged-board.png`, `/tmp/opencode/ttr-payment.png`, `/tmp/opencode/ttr-results.png`.

Expected: cards read as flat tickets, tray reads as night glass, modals remain cream and readable.

---

### Task 5: Service worker, offline and full regression

**Files:**
- Modify: `src/client/sw.js:1-24`

**Interfaces:**
- Consumes: new modules `/js/route-geometry.js` and `/js/board-labels.js`.
- Produces: cache name `ttr-usa-v4`.

- [ ] **Step 1: Bump the cache and shell**

Set `const CACHE = 'ttr-usa-v4';` and add `/js/route-geometry.js` and `/js/board-labels.js` to `SHELL` (alphabetical order next to the other `/js/` entries).

- [ ] **Step 2: Run offline smoke**

Run: `node tools/smoke-offline.mjs`

Expected: service worker active, offline home loads, offline local game starts, no console errors.

- [ ] **Step 3: Run the full verification suite**

Run:

```bash
npm test
node tools/check-car-overlaps.mjs
node tools/check-band-overlaps.mjs
node tools/check-board.mjs
node tools/smoke-ui.mjs
node tools/smoke-mobile.mjs
node tools/smoke-offline.mjs
```

Expected:

- `npm test`: `fail 0`
- geometry tools: `"overlaps": 0`
- board smoke: `errors: []`, 100 routes, 37 labels, no label overlap
- integration/mobile/offline smokes: `errors: []`

- [ ] **Step 4: Update spec status**

In `docs/superpowers/specs/2026-12-11-transit-notturna-design.md`, change `Stato: approvato (mockup revisione 5)` to `Stato: implementato` and add the verification date.

- [ ] **Step 5: Final checkpoint**

Capture `/tmp/opencode/ttr-rigged-board.png` and report the final status to the user with the board screenshot path.
