import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LAND_PATH, LAKES_PATH, BORDERS_PATH } from '../src/client/js/map-art-europe.js';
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
  assert.equal((svg.match(/class="route-tunnel"/g) ?? []).length, 19);
  assert.equal((svg.match(/slot slot--loco/g) ?? []).length, 17);
  assert.equal((svg.match(/route-badge--tunnel/g) ?? []).length, 19);
  assert.equal((svg.match(/route-badge--loco/g) ?? []).length, 13);
  assert.match(svg, /id="locoRainbow"/);

  const css = await readFile(new URL('../src/client/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.route > \*:not\(\.route-hit\)\s*\{\s*pointer-events:\s*none;/);
  assert.match(css, /\.route--double \.route-hit\s*\{\s*stroke-width:\s*20;/);
  assert.match(css, /\.cities\s*\{\s*pointer-events:\s*none;/);
  assert.match(css, /\.city\.is-station-pickable\s*\{\s*pointer-events:\s*auto;/);
  assert.match(css, /\.city-labels\s*\{[^}]*pointer-events:\s*none;/);
  assert.match(css, /\.city-label\.is-station-pickable\s*\{[^}]*pointer-events:\s*auto;/);
});
