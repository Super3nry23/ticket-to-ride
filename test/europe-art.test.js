import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { LAND_PATH, LAKES_PATH, BORDERS_PATH, MAP_WARP, MAP_ART_HASH } from '../src/client/js/map-art-europe.js';
import { createTps, checkFolds } from '../tools/thin-plate-spline.mjs';
import { loadProjectedCities } from '../tools/europe-cities.mjs';
import { clientGame, CLIENT_GAMES } from '../src/client/js/games.js';
import { renderBoard } from '../src/client/js/board.js';
import { EUROPE } from '../src/engine/games/europe.js';
import { USA } from '../src/engine/games/usa.js';
import { LAND_PATH as LAND_PATH_USA, STATES_PATH, LAKES_PATH as LAKES_PATH_USA } from '../src/client/js/map-art.js';

test('la plancia Europa ha percorsi validi e il registro client', () => {
  for (const path of [LAND_PATH, LAKES_PATH, BORDERS_PATH]) {
    assert.match(path, /^M/);
    assert.equal(path.includes('NaN'), false);
  }
  assert.deepEqual(CLIENT_GAMES.map((g) => g.id).sort(), ['europe', 'usa']);
  assert.ok(clientGame('europe').art.land);
});

test('il registro unisce definizioni e arte senza cambiare gli USA', () => {
  assert.equal(CLIENT_GAMES.length, 2);
  const usa = clientGame('usa');
  assert.deepEqual(usa, {
    ...USA,
    art: {
      land: LAND_PATH_USA,
      lakes: LAKES_PATH_USA,
      borders: STATES_PATH,
      scenicRoutes: [
        ['seattle', 'helena', 'duluth', 'chicago', 'new-york'],
        ['los-angeles', 'denver', 'kansas-city', 'st-louis', 'atlanta', 'miami'],
        ['vancouver', 'calgary', 'winnipeg', 'sault-ste-marie', 'montreal'],
        ['san-francisco', 'salt-lake-city', 'denver', 'omaha', 'chicago'],
      ],
    },
  });
  assert.equal(clientGame('sconosciuto'), usa);
});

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

const EXPECTED_ART_HASH = 'b78e53ca3b21daab48b810ca4c02dc4288b1e2817a45aa89e25354427a9925f9';

test('l’arte Europa è quella generata con la deformazione', () => {
  const hash = createHash('sha256')
    .update(`${LAND_PATH}|${LAKES_PATH}|${BORDERS_PATH}`)
    .digest('hex');
  assert.equal(MAP_ART_HASH, hash);
  assert.equal(MAP_ART_HASH, EXPECTED_ART_HASH);
});

test('le catene panoramiche Europa usano città esistenti', () => {
  const europe = clientGame('europe');
  assert.equal(europe.id, EUROPE.id);
  assert.deepEqual(europe.art.scenicRoutes, [
    ['lisboa', 'madrid', 'barcelona', 'paris', 'berlin', 'warszawa', 'moskva'],
    ['edinburgh', 'london', 'paris', 'marseille', 'roma', 'palermo'],
    ['amsterdam', 'bruxelles', 'frankfurt', 'wien', 'budapest', 'bucuresti', 'constantinople'],
  ]);
  for (const route of europe.art.scenicRoutes) {
    assert.ok(route.length >= 2);
    for (const id of route) assert.ok(europe.cityById(id), id);
  }
});

test('le corsie doppie restano cliccabili anche quando sono vicine', async () => {
  const view = {
    game: 'europe',
    phase: 'playing',
    canAct: true,
    you: { id: 'p1', hand: [] },
    players: [{ id: 'p1', name: 'Enrico', colorId: 'red' }],
    routes: {},
    stationCities: {},
    rules: { doubleRoutesClosed: true },
    drawsThisTurn: 0,
    log: [],
  };
  const svg = renderBoard(view, {});
  assert.equal((svg.match(/route--double/g) ?? []).length, 22);
  assert.match(
    svg,
    /<g class="route route--yellow is-free route--double" data-route-id="e019"/,
  );
  assert.match(
    svg,
    /<g class="route route--red is-free route--double" data-route-id="e020"/,
  );
  // Gallerie e traghetti restano riconoscibili a colpo d'occhio.
  assert.equal((svg.match(/class="route[^"]*is-tunnel/g) ?? []).length, 19);
  assert.equal((svg.match(/class="route[^"]*is-ferry/g) ?? []).length, 13);
  assert.equal((svg.match(/slot slot--tunnel/g) ?? []).length, 59);
  assert.equal(svg.includes('route-badge'), false);
  assert.equal(svg.includes('route-tunnel'), false);
  assert.equal((svg.match(/slot slot--loco/g) ?? []).length, 17);
  assert.match(svg, /id="locoRainbow"/);

  const css = await readFile(new URL('../src/client/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.route > \*:not\(\.route-hit\)\s*\{\s*pointer-events:\s*none;/);
  assert.match(css, /\.route--double \.route-hit\s*\{\s*stroke-width:\s*20;/);
  assert.match(css, /\.cities\s*\{\s*pointer-events:\s*none;/);
  assert.match(css, /\.city\.is-station-pickable\s*\{\s*pointer-events:\s*auto;/);
  assert.match(css, /\.city-labels\s*\{[^}]*pointer-events:\s*none;/);
  assert.match(css, /\.city-label\.is-station-pickable\s*\{[^}]*pointer-events:\s*auto;/);
});
