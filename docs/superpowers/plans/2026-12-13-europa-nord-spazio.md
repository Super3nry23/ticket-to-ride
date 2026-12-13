# Europa: spazio nel nord e mappa allineata — piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Obiettivo:** Allargare di 10–18 px Bruxelles, Amsterdam, Dieppe, Essen e Francoforte, eliminare le sovrapposizioni dei vagoni nel nord Europa e deformare la mappa in modo che segua le città, senza cambiare gli USA.

**Architettura:** Espansione radiale dopo il rilassamento in `tools/europe-layout.mjs`, parametri geometrici per tabellone in `src/client/js/route-geometry.js`, e una thin-plate spline esatta in `tools/thin-plate-spline.mjs` applicata dalla pipeline della mappa. I file generati (`europe-data.js`, `map-art-europe.js`) si rigenerano e si committano.

**Stack:** Node.js ESM, Node standard library, SVG, Puppeteer solo per gli smoke. Nessuna dipendenza runtime nuova.

**Spec:** `docs/superpowers/specs/2026-12-13-europa-nord-spazio-design.md`

## Vincoli globali

- Nessuna dipendenza runtime nuova: solo moduli ES vanilla e Node standard library. `puppeteer-core` resta uno strumento di verifica.
- Gli USA sono il tabellone predefinito e devono restare identici: coordinate, geometria, path, regole, suoni, animazioni, privacy, PWA.
- Ogni tratta Europa deve avere `carWidth >= 23.5` px: non abbassare questa soglia.
- Due vagoni di tratte non correlate (non stessa tratta, non stessa coppia doppia) devono distare almeno 6 px; nessuna sovrapposizione SAT.
- Le bande di tratte non correlate devono restare ad almeno 14 px (distanza tra centerline); una banda non deve avvicinarsi a una città estranea meno di `CITY_R + BAND_H / 2 = 20` px.
- La mappa deformata deve passare per tutte le 47 città con errore ≤ 0,1 px e non avere pieghe (determinante della Jacobiana positivo).
- `ttr-europa/` è uno spazio di lavoro dell'amico: sola lettura, mai modificarlo.
- I file generati si committano; a runtime non si scarica nulla. La cache del service worker passa da `ttr-v29` a `ttr-v30`.
- Interfaccia e documentazione in italiano; stile del codice esistente.
- Ramo di lavoro `fix/europa-nord-spazio`; merge su `main` solo dopo tutti i controlli del Task 4.

## Fuoco della revisione

- **Tratta Europa corta in un nodo affollato:** l'inset deve ridursi prima di comprimere i vagoni. Atteso `carWidth >= 23.5` e vagoni dentro la tratta. Test: `le tratte Europa hanno spazio per vagoni pieni` (Task 1) e distanza vagoni (Task 2).
- **Doppia corsia accanto a una tratta non correlata:** con `maxFan = 12` i vagoni non devono avvicinarsi sotto i 6 px e le bande sotto i 14 px. Test: distanza poligonale dei vagoni e distanza tra bande (Task 2).
- **Città o vagoni al bordo del tabellone dopo l'espansione:** restano dentro 0–1400 × 0–820 e le etichette non coprono altri nodi. Test: limiti esistenti (Task 1) e `check-board.mjs` (Task 4).
- **Mappa al bordo nord dopo il warp:** nessun `NaN`, nessuna piega, costa continua. Test: `MAP_WARP` e `checkFolds` (Task 3).
- **Cache PWA con la mappa vecchia:** il service worker deve servire i nuovi dati e la nuova arte. Test: bump `ttr-v30` (Task 3) e smoke offline (Task 4).

---

### Task 1: Geometria delle tratte per tabellone e regressione USA

**File:**
- Create: `test/usa-geometry.test.js`
- Modify: `src/client/js/route-geometry.js`
- Modify: `src/engine/games/europe.js`
- Modify: `docs/superpowers/specs/2026-12-13-europa-nord-spazio-design.md` (stato: approvato)
- Commit anche il piano `docs/superpowers/plans/2026-12-13-europa-nord-spazio.md`

**Interfacce:**
- Consuma: `def.geometry` opzionale, oggi `{ trim: 20 }` per Europa.
- Produce: `createGeometry(def)` legge da `def.geometry` i campi `trim`, `carInset`, `minCarWidth`, `carGap`, `spread`, `fanAngle`, `maxFan`, `lane`, `maxCarWidth`; i valori assenti restano quelli USA.

- [ ] **Step 1: Scrivi il test di regressione USA**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { USA } from '../src/engine/games/usa.js';
import { geometryFor } from '../src/client/js/route-geometry.js';

const EXPECTED = '5c1d75c0e38ad1f10270a626b52b6038f9b6bf88efaae6a10bbe398e232542c8';

const round3 = (value) => Math.round(value * 1000) / 1000;
const num = (value) => round3(value).toFixed(3);
const point = (p) => `${num(p.x)},${num(p.y)}`;

function canonicalGeometry(def) {
  const geometry = geometryFor(def);
  const parts = [];
  for (const route of def.routes) {
    const geo = geometry.ROUTE_GEOMETRY.get(route.id);
    parts.push(route.id, num(geo.carWidth), num(geo.carHeight), num(geo.usable));
    parts.push(num(geo.ax), num(geo.ay), num(geo.bx), num(geo.by));
    parts.push(num(geo.midX), num(geo.midY));
    parts.push(geo.path, geo.bandPath);
    parts.push(point(geo.p0), point(geo.p1), point(geo.p2), point(geo.p3));
    for (const car of geo.cars) {
      parts.push(point(car), num(car.angle), num(car.width), num(car.height), num(car.t));
    }
    for (const bandPoint of geo.bandPoints) parts.push(point(bandPoint));
  }
  return parts.join('|');
}

test('la geometria USA resta identica', () => {
  const hash = createHash('sha256').update(canonicalGeometry(USA)).digest('hex');
  assert.equal(hash, EXPECTED);
});
```

- [ ] **Step 2: Esegui il test USA prima del refactor**

Run: `node --test test/usa-geometry.test.js`
Expected: `pass 1`. Questo fissa la geometria USA attuale; se fallisce, non proseguire.

- [ ] **Step 3: Rendi parametrica `src/client/js/route-geometry.js`**

Sostituisci le costanti `TRIM`, `MIN_CAR_WIDTH`, `CAR_GAP`, `SPREAD`, `FAN_ANGLE`, `MAX_FAN` con un oggetto interno:

```js
const DEFAULTS = {
  trim: 23,
  carInset: 0,
  minCarWidth: 18,
  carGap: 3.2,
  spread: 18,
  fanAngle: 0.95,
  maxFan: 20,
  lane: 11,
  maxCarWidth: 34,
};
```

Mantieni `export const CITY_R = 13`, `export const BAND_H = 14` e `export const LANE = 11`.

In `createGeometry(def)`:

```js
const tuning = { ...DEFAULTS, ...def.geometry };
```

Passa `tuning` a `spreadRing(entries, tuning)` e usa `tuning.spread`, `tuning.lane`, `tuning.fanAngle`, `tuning.trim`, `tuning.maxFan` dentro `spreadRing`.

In `routeGeometry` usa `tuning.trim`, `tuning.lane`, `tuning.maxCarWidth` e applica il clamp dell'inset:

```js
const inset = Math.min(
  tuning.carInset,
  Math.max(
    0,
    (usable - route.length * tuning.minCarWidth - (route.length - 1) * tuning.carGap) / 2,
  ),
);
const carWidth = Math.max(
  tuning.minCarWidth,
  Math.min(
    tuning.maxCarWidth,
    (usable - 2 * inset - (route.length - 1) * tuning.carGap) / route.length,
  ),
);
const total = route.length * carWidth + (route.length - 1) * tuning.carGap;
const lead = (usable - 2 * inset - total) / 2;
```

L'ascissa del vagone diventa `inset + lead + carWidth / 2 + index * (carWidth + tuning.carGap)`.

Non introdurre `fanHold` o `fanSign`: per gli USA `inset = 0` e la formula deve produrre gli stessi valori di prima, nello stesso ordine di operazioni.

- [ ] **Step 4: Verifica che gli USA non siano cambiati**

Run: `node --test test/usa-geometry.test.js test/route-geometry.test.js`
Expected: `fail 0`. Se l'hash USA cambia, ripristina l'ordine delle operazioni.

- [ ] **Step 5: Configura la geometria Europa**

In `src/engine/games/europe.js` sostituisci:

```js
geometry: { trim: 20 },
```

con:

```js
// Vagoni a grandezza piena e fan più stretto nel nord affollato.
geometry: { trim: 20, carInset: 24, minCarWidth: 23.5, maxFan: 12 },
```

- [ ] **Step 6: Esegui tutta la suite**

Run: `npm test`
Expected: `fail 0`, tutti i test esistenti verdi.

- [ ] **Step 7: Aggiorna lo stato del design e committa**

Cambia in `docs/superpowers/specs/2026-12-13-europa-nord-spazio-design.md` la riga di stato in `Stato: approvato il 2026-12-13`.

```bash
git add test/usa-geometry.test.js src/client/js/route-geometry.js src/engine/games/europe.js \
  docs/superpowers/specs/2026-12-13-europa-nord-spazio-design.md \
  docs/superpowers/plans/2026-12-13-europa-nord-spazio.md
git commit -m "feat: geometria delle tratte per tabellone"
```

---

### Task 2: Espansione del nord, Budapest e dati Europa

**File:**
- Create: `tools/europe-cities.mjs`
- Create: `test/europe-layout.test.js`
- Modify: `tools/europe-layout.mjs`
- Modify: `tools/make-europe-data.mjs`
- Modify: `test/europe-data.test.js`
- Modify: `test/route-geometry.test.js`
- Rigenera: `src/engine/games/europe-data.js`

**Interfacce:**
- Consuma: `relaxLayout(points, routes, options) -> Map<id, {x,y}>` (pixel, asse Y verso il basso) dal Task 1.
- Produce:
  - `EUROPE_EXPANSION` con `origin`, `targets`, `factor`, `minShift`, `maxShift`, `nudges`.
  - `expandFromOrigin(points: Map, options?) -> Map`.
  - `applyNudges(points: Map, nudges?) -> Map`.
  - `loadProjectedCities(): Promise<Array<{ id, name, x, y }>>` con coordinate normalizzate y-up.

- [ ] **Step 1: Scrivi i test puri dell'espansione**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EUROPE_EXPANSION,
  applyNudges,
  expandFromOrigin,
} from '../tools/europe-layout.mjs';

const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test('l’espansione radiale parte da Parigi e rispetta il clamp 10–18 px', () => {
  const points = new Map([
    ['paris', { x: 400, y: 400 }],
    ['near', { x: 450, y: 400 }],
    ['mid', { x: 500, y: 400 }],
    ['far', { x: 700, y: 400 }],
    ['other', { x: 100, y: 100 }],
  ]);
  const expanded = expandFromOrigin(points, {
    origin: 'paris',
    targets: ['near', 'mid', 'far'],
  });
  assert.deepEqual(expanded.get('paris'), { x: 400, y: 400 });
  assert.deepEqual(expanded.get('other'), { x: 100, y: 100 });
  close(expanded.get('near').x, 460);
  close(expanded.get('mid').x, 512);
  close(expanded.get('far').x, 718);
  for (const id of ['near', 'mid', 'far']) close(expanded.get(id).y, 400);
});

test('l’aggiustamento di Budapest sposta solo la città indicata', () => {
  const points = new Map([
    ['wien', { x: 700, y: 400 }],
    ['budapest', { x: 776.2, y: 478.1 }],
  ]);
  const nudged = applyNudges(points, EUROPE_EXPANSION.nudges);
  assert.deepEqual(nudged.get('wien'), { x: 700, y: 400 });
  close(nudged.get('budapest').x, 782.2);
  close(nudged.get('budapest').y, 470.1);
});

test('la configurazione Europa usa il fattore 1,12 e i cinque obiettivi', () => {
  assert.equal(EUROPE_EXPANSION.factor, 1.12);
  assert.deepEqual(EUROPE_EXPANSION.targets, [
    'bruxelles',
    'amsterdam',
    'dieppe',
    'essen',
    'frankfurt',
  ]);
  assert.deepEqual(EUROPE_EXPANSION.nudges, { budapest: { dx: 6, dy: -8 } });
});
```

- [ ] **Step 2: Verifica che i test falliscano**

Run: `node --test test/europe-layout.test.js`
Expected: FAIL, modulo senza export `EUROPE_EXPANSION`.

- [ ] **Step 3: Implementa espansione e aggiustamento in `tools/europe-layout.mjs`**

Aggiungi:

```js
export const EUROPE_EXPANSION = {
  origin: 'paris',
  targets: ['bruxelles', 'amsterdam', 'dieppe', 'essen', 'frankfurt'],
  factor: 1.12,
  minShift: 10,
  maxShift: 18,
  nudges: { budapest: { dx: 6, dy: -8 } },
};

export function expandFromOrigin(points, options = {}) { /* Map -> Map */ }

export function applyNudges(points, nudges = EUROPE_EXPANSION.nudges) { /* Map -> Map */ }
```

`expandFromOrigin` legge l'origine, per ogni città calcola `dx`, `dy`, `distance = hypot(dx, dy) || 1`, `shift = clamp(distance * (factor - 1), minShift, maxShift)` e sposta lungo la direzione radiale. Le città non in `targets` e l'origine restano invariate (copia, non mutare l'input).

`applyNudges` somma `dx`/`dy` solo alle città presenti nella mappa `nudges`.

- [ ] **Step 4: Verifica che i test puri passino**

Run: `node --test test/europe-layout.test.js`
Expected: `pass 3`.

- [ ] **Step 5: Estrai il caricamento delle città proiettate**

Crea `tools/europe-cities.mjs` con:

```js
export function cityName(name) { /* normalizza Warzawa, Danzic, Khobenhaven */ }
export function citySlug(name) { /* lowercase, NFD, trattini */ }
export async function loadProjectedCities() { /* Promise<Array<{id,name,x,y}>> */ }
```

`loadProjectedCities` legge `tools/data/europe-cities.csv`, applica l'override di Sofia (`lon 23.3219`, `lat 42.6977`) e usa `project` di `tools/europe-projection.mjs`. Restituisce le coordinate normalizzate y-up, come faceva `projectedCities` in `make-europe-data.mjs`.

In `tools/make-europe-data.mjs` rimuovi `parseCsv`, `CITY_NAMES`, `cityName`, `slug` e la lettura locale del CSV; importa `cityName` e `loadProjectedCities`, poi:

```js
const projectedCities = await loadProjectedCities();
```

- [ ] **Step 6: Applica espansione e aggiustamento dopo il rilassamento**

In `tools/make-europe-data.mjs`:

```js
const relaxedCities = relaxLayout(/* ... invariato ... */);
const settledCities = applyNudges(expandFromOrigin(relaxedCities));

const cities = projectedCities.map((city) => {
  const point = settledCities.get(city.id);
  return {
    ...city,
    x: round5(point.x / BOARD.width),
    y: round5(1 - point.y / BOARD.height),
  };
});
```

L'ordine è obbligatorio: prima `relaxLayout`, poi `expandFromOrigin`, poi `applyNudges`, poi arrotondamento a 5 decimali.

- [ ] **Step 7: Scrivi il test di integrazione sullo spostamento**

Aggiungi in `test/europe-data.test.js`:

```js
test('le città del nord si allontanano da Parigi di 10–18 px', () => {
  const width = EUROPE.board.width;
  const height = EUROPE.board.height;
  const BEFORE = {
    bruxelles: { x: 412.4, y: 371.9 },
    amsterdam: { x: 388.3, y: 312.6 },
    dieppe: { x: 321.5, y: 413.5 },
    essen: { x: 505.0, y: 331.9 },
    frankfurt: { x: 510.4, y: 422.9 },
    budapest: { x: 776.2, y: 478.1 },
  };
  for (const [id, before] of Object.entries(BEFORE)) {
    const city = EUROPE.cityById(id);
    const moved = Math.hypot(
      city.x * width - before.x,
      (1 - city.y) * height - before.y,
    );
    assert.ok(moved >= 9.9 && moved <= 18.1, `${id}: ${moved.toFixed(2)}px`);
  }
  const budapest = EUROPE.cityById('budapest');
  const moved = Math.hypot(
    budapest.x * width - BEFORE.budapest.x,
    (1 - budapest.y) * height - BEFORE.budapest.y,
  );
  assert.ok(Math.abs(moved - 10) <= 0.1, `budapest: ${moved.toFixed(2)}px`);
});
```

- [ ] **Step 8: Aggiungi i test di distanza dei vagoni e delle bande**

In `test/route-geometry.test.js` aggiungi gli helper:

```js
function segmentSegmentDistance(a, b, c, d) {
  const orient = (p, q, r) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  if (orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0) {
    return 0;
  }
  return Math.min(
    pointSegmentDistance(a, c, d),
    pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b),
    pointSegmentDistance(d, a, b),
  );
}

function polygonDistance(a, b) {
  if (overlap(a, b)) return 0;
  let best = Infinity;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      best = Math.min(
        best,
        segmentSegmentDistance(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length]),
      );
    }
  }
  return best;
}
```

Aggiungi i test:

```js
test('i vagoni Europa di tratte non correlate restano ad almeno 6 px', () => {
  const geometry = geometryFor(EUROPE);
  const cars = EUROPE.routes.flatMap((route) =>
    geometry.ROUTE_GEOMETRY.get(route.id).cars.map((car) => ({
      route,
      poly: carPolygon(car),
    })),
  );
  const violations = [];
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      if (a.route.id === b.route.id) continue;
      if (a.route.pairId && a.route.pairId === b.route.pairId) continue;
      const distance = polygonDistance(a.poly, b.poly);
      if (distance < 6) {
        violations.push({
          a: a.route.id,
          b: b.route.id,
          distance: Math.round(distance * 100) / 100,
        });
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('le bande Europa di tratte non correlate restano ad almeno 14 px', () => {
  const geometry = geometryFor(EUROPE);
  const segments = EUROPE.routes.flatMap((route) => {
    const points = geometry.ROUTE_GEOMETRY.get(route.id).bandPoints;
    return points.slice(1).map((point, index) => ({
      route,
      a: points[index],
      b: point,
    }));
  });
  const violations = [];
  for (let i = 0; i < segments.length; i++) {
    for (let j = i + 1; j < segments.length; j++) {
      const a = segments[i];
      const b = segments[j];
      if (a.route.id === b.route.id) continue;
      if (a.route.pairId && a.route.pairId === b.route.pairId) continue;
      const distance = segmentSegmentDistance(a.a, a.b, b.a, b.b);
      if (distance < 14) {
        violations.push({
          a: a.route.id,
          b: b.route.id,
          distance: Math.round(distance * 100) / 100,
        });
      }
    }
  }
  assert.deepEqual(violations, []);
});
```

- [ ] **Step 9: Verifica che i test falliscano sui dati vecchi**

Run: `node --test test/europe-data.test.js test/route-geometry.test.js`
Expected: FAIL sullo spostamento (città non ancora mosse) e sulla distanza dei vagoni (almeno una coppia sotto 6 px).

- [ ] **Step 10: Rigenera i dati Europa**

Run: `node tools/make-europe-data.mjs`

- [ ] **Step 11: Controlla che il diff tocchi solo le sei città**

Run: `git diff -- src/engine/games/europe-data.js`
Expected: cambiano solo le righe di `bruxelles`, `amsterdam`, `dieppe`, `essen`, `frankfurt` e `budapest`. Se altre città cambiano, fermati: il refactor in `tools/europe-cities.mjs` non è equivalente.

- [ ] **Step 12: Esegui i test e i checker**

Run: `node --test test/europe-data.test.js test/europe-layout.test.js test/route-geometry.test.js`
Expected: `fail 0`.

Run: `node tools/check-car-overlaps.mjs --game=europe`
Expected: `"overlaps": 0` e `"hits": []`.

Run: `node tools/check-band-overlaps.mjs --game=europe`
Expected: `"overlaps": 0` e `"hits": []`.

- [ ] **Step 13: Committa**

```bash
git add tools/europe-layout.mjs tools/europe-cities.mjs tools/make-europe-data.mjs \
  src/engine/games/europe-data.js test/europe-layout.test.js test/europe-data.test.js \
  test/route-geometry.test.js
git commit -m "fix: più spazio alle città del nord Europa"
```

---

### Task 3: Mappa deformata con thin-plate spline

**File:**
- Create: `tools/thin-plate-spline.mjs`
- Create: `test/thin-plate-spline.test.js`
- Modify: `tools/make-map-europe.mjs`
- Modify: `test/europe-art.test.js`
- Modify: `src/client/sw.js`
- Rigenera: `src/client/js/map-art-europe.js`

**Interfacce:**
- Consuma: `EUROPE.cities` (coordinate finali y-up) dal Task 2; `loadProjectedCities()` dal Task 2.
- Produce:
  - `createTps(controls, options?) -> { warp(x, y): {x, y} }`, con `controls: Array<{ id, fromX, fromY, toX, toY }>`, `options: { lambda?: number, scale?: number }`.
  - `checkFolds(tps, { width, height, step?, derivativeStep? }) -> { minDet, negative, at }`.
  - `MAP_WARP` esportato da `map-art-europe.js`: 47 voci `{ id, fromX, fromY, toX, toY }`.

- [ ] **Step 1: Scrivi il test sintetico della TPS**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTps, checkFolds } from '../tools/thin-plate-spline.mjs';

test('la TPS passa esattamente per i punti di controllo', () => {
  const controls = [
    { id: 'a', fromX: 10, fromY: 10, toX: 12, toY: 8 },
    { id: 'b', fromX: 90, fromY: 10, toX: 92, toY: 8 },
    { id: 'c', fromX: 50, fromY: 90, toX: 55, toY: 95 },
  ];
  const tps = createTps(controls);
  for (const control of controls) {
    const point = tps.warp(control.fromX, control.fromY);
    assert.ok(
      Math.hypot(point.x - control.toX, point.y - control.toY) < 1e-9,
      control.id,
    );
  }
  const folds = checkFolds(tps, { width: 100, height: 100, step: 5 });
  assert.equal(folds.negative, 0);
  assert.ok(folds.minDet > 0);
});
```

- [ ] **Step 2: Verifica che il test fallisca**

Run: `node --test test/thin-plate-spline.test.js`
Expected: FAIL, modulo `tools/thin-plate-spline.mjs` mancante.

- [ ] **Step 3: Implementa `tools/thin-plate-spline.mjs`**

Nucleo `phi(r) = r > 0 ? r² ln(r) : 0`; termini affini; sistema `(n + 3) × (n + 3)` risolto con eliminazione gaussiana a pivoting parziale. Normalizza le coordinate sorgente su `scale = 1000`; i delta restano in pixel. Con `lambda = 0` la TPS interpola esattamente i punti.

`checkFolds` campiona una griglia `step = 4` e calcola il determinante con differenze di 0,5 px:

```js
const det =
  (px.x - p.x) * (py.y - p.y) - (py.x - p.x) * (px.y - p.y);
```

Restituisce `minDet`, `negative` (determinanti ≤ 0) e `at` (punto del minimo).

- [ ] **Step 4: Verifica che il test sintetico passi**

Run: `node --test test/thin-plate-spline.test.js`
Expected: `pass 1`.

- [ ] **Step 5: Aggiungi il test della mappa reale**

In `test/europe-art.test.js` aggiorna l'import esistente in
`import { LAND_PATH, LAKES_PATH, BORDERS_PATH, MAP_WARP } from '../src/client/js/map-art-europe.js';`
e aggiungi:

```js
import { createTps, checkFolds } from '../tools/thin-plate-spline.mjs';
import { loadProjectedCities } from '../tools/europe-cities.mjs';

test('la mappa Europa è deformata esattamente sulle città', async () => {
  const projected = new Map(
    (await loadProjectedCities()).map((city) => [city.id, city]),
  );
  assert.equal(MAP_WARP.length, 47);
  assert.equal(new Set(MAP_WARP.map((entry) => entry.id)).size, 47);

  for (const entry of MAP_WARP) {
    const city = EUROPE.cityById(entry.id);
    const source = projected.get(entry.id);
    assert.ok(city, entry.id);
    assert.ok(source, entry.id);
    assert.ok(
      [entry.fromX, entry.fromY, entry.toX, entry.toY].every(Number.isFinite),
      entry.id,
    );
    const toX = city.x * EUROPE.board.width;
    const toY = city.y * EUROPE.board.height;
    const fromX = source.x * EUROPE.board.width;
    const fromY = source.y * EUROPE.board.height;
    assert.ok(Math.hypot(entry.toX - toX, entry.toY - toY) <= 0.11, entry.id);
    assert.ok(Math.hypot(entry.fromX - fromX, entry.fromY - fromY) <= 0.11, entry.id);
  }

  const tps = createTps(MAP_WARP);
  for (const entry of MAP_WARP) {
    const point = tps.warp(entry.fromX, entry.fromY);
    assert.ok(Math.hypot(point.x - entry.toX, point.y - entry.toY) <= 0.11, entry.id);
  }

  const folds = checkFolds(tps, {
    width: EUROPE.board.width,
    height: EUROPE.board.height,
    step: 4,
  });
  assert.equal(folds.negative, 0);
  assert.ok(folds.minDet > 0);
});
```

- [ ] **Step 6: Verifica che il test della mappa fallisca**

Run: `node --test test/europe-art.test.js`
Expected: FAIL, `MAP_WARP` non esportato.

- [ ] **Step 7: Applica la TPS in `tools/make-map-europe.mjs`**

Importa `EUROPE` da `../src/engine/games/europe.js`, `loadProjectedCities` e `createTps`/`checkFolds`.

Costruisci i punti di controllo prima di `toPixels`:

```js
const projectedById = new Map(
  (await loadProjectedCities()).map((city) => [city.id, city]),
);
const controls = EUROPE.cities.map((city) => {
  const source = projectedById.get(city.id);
  if (!source) throw new Error(`città senza proiezione: ${city.id}`);
  return {
    id: city.id,
    fromX: source.x * WIDTH,
    fromY: source.y * HEIGHT,
    toX: city.x * WIDTH,
    toY: city.y * HEIGHT,
  };
});
const tps = createTps(controls);
```

In `toPixels`, dopo `project(lon, lat)` e prima del dedupe, applica `tps.warp(px, py)`; i punti restano nello spazio y-up dei path attuali.

Prima di scrivere il file esegui:

```js
const folds = checkFolds(tps, { width: WIDTH, height: HEIGHT, step: 4 });
if (folds.negative > 0 || !(folds.minDet > 0)) {
  throw new Error(
    `mappa piegata: determinante minimo ${folds.minDet} a ${JSON.stringify(folds.at)}`,
  );
}
console.log('tps', JSON.stringify(folds));
```

Aggiungi al modulo generato:

```js
export const MAP_WARP = [
  { id: "lisboa", fromX: 123.4, fromY: 456.7, toX: 120.1, toY: 450.2 },
  // ... 47 voci, una per riga, valori arrotondati a 0,1
];
```

- [ ] **Step 8: Rigenera la mappa**

Run: `node tools/make-map-europe.mjs`
Expected: log `tps` con `negative: 0` e `minDet > 0`; scritto `map-art-europe.js`. Se la cache `tools/.cache/` è assente, serve rete per scaricare Natural Earth una volta.

- [ ] **Step 9: Esegui i test della mappa**

Run: `node --test test/europe-art.test.js test/thin-plate-spline.test.js`
Expected: `fail 0`.

- [ ] **Step 10: Aggiorna la cache del service worker**

In `src/client/sw.js` cambia `const CACHE = 'ttr-v29';` in `const CACHE = 'ttr-v30';`.

- [ ] **Step 11: Esegui tutta la suite**

Run: `npm test`
Expected: `fail 0`.

- [ ] **Step 12: Committa**

```bash
git add tools/thin-plate-spline.mjs tools/make-map-europe.mjs \
  src/client/js/map-art-europe.js src/client/sw.js \
  test/thin-plate-spline.test.js test/europe-art.test.js
git commit -m "fix: mappa Europa deformata sulle città"
```

---

### Task 4: Verifica finale, pulizia e merge

**File:** nessuna modifica di prodotto; solo verifica e rimozione degli strumenti temporanei.

**Interfacce:** consuma tutti i task precedenti.

- [ ] **Step 1: Esegui la suite completa**

Run: `npm test`
Expected: `fail 0`.

- [ ] **Step 2: Esegui i checker di sovrapposizione**

Run: `node tools/check-car-overlaps.mjs --game=europe`
Expected: `"overlaps": 0`, `"hits": []`.

Run: `node tools/check-band-overlaps.mjs --game=europe`
Expected: `"overlaps": 0`, `"hits": []`.

- [ ] **Step 3: Avvia il server locale**

Run: `npm start` (in background, porta 3000).
Expected: server in ascolto; se la porta è occupata, ferma il processo precedente.

- [ ] **Step 4: Esegui gli smoke e il controllo della plancia**

Run: `node tools/check-board.mjs --game=europe`
Expected: `failed: []`, `errors: []`, `labelOverlaps: []`, `labelsOutside: []`, `ownCover: []`.

Se `labelOverlaps` non è vuoto, aggiungi in `LABEL_SUGGESTIONS.europe` di
`src/client/js/board-labels.js` i suggerimenti `{ dx, dy, anchor }` per le
città coinvolte (senza toccare il motore delle etichette), poi ripeti il
controllo.

Run: `node tools/smoke-europe.mjs`
Expected: `errors: []`, `failures: []`.

Run: `node tools/smoke-mobile.mjs`
Expected: `errors: []`, `failures: []`.

Run: `node tools/smoke-online.mjs --game=europe`
Expected: `errors: []`, `failures: []`.

Run: `node tools/smoke-offline.mjs`
Expected: `errors: []`, `offlineEurope.game === 'europe'`, cache aggiornata.

- [ ] **Step 5: Verifica visiva**

Apri `/tmp/opencode/ttr-europe-smoke.png` (e, se serve, un ritaglio del nord con Puppeteer).
Expected:
- la costa olandese e la Manica sono continue, senza pizzichi o pieghe;
- i nodi di Bruxelles, Amsterdam, Dieppe, Essen, Francoforte e Budapest sono sopra la terra, non in mare;
- le etichette non si sovrappongono e non coprono altri nodi;
- il nodo Budapest–Zagabria ha spazio sufficiente;
- la plancia USA non è cambiata.

- [ ] **Step 6: Rimuovi gli strumenti temporanei**

```bash
rm -f tools/_*-tmp.mjs tools/_warp-proto.mjs src/client/js/_proto-geometry.js
rm -rf /tmp/opencode/*
```

Run: `git status --short`
Expected: nessun file temporaneo e nessuna modifica a `ttr-europa/`; resta solo
`?? ttr-europa/`, lo spazio di lavoro dell'amico.

- [ ] **Step 7: Push del ramo**

```bash
git push -u origin fix/europa-nord-spazio
```

- [ ] **Step 8: Merge su main solo dopo la verifica**

Usa la skill `superpowers:finishing-a-development-branch`. Dopo la sua conferma:

```bash
git checkout main
git merge --no-ff fix/europa-nord-spazio
npm test
git push origin main
```

Expected: `npm test` verde anche su `main`; `origin/main` aggiornato.

Se un controllo dei Task 1–4 fallisce, non fare merge: correggi, ripeti il controllo e solo dopo riprendi dal passo corrispondente.
