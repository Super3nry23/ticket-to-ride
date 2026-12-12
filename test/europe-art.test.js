import test from 'node:test';
import assert from 'node:assert/strict';
import { LAND_PATH, LAKES_PATH, BORDERS_PATH } from '../src/client/js/map-art-europe.js';
import { clientGame, CLIENT_GAMES } from '../src/client/js/games.js';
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
