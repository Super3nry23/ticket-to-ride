import test from 'node:test';
import assert from 'node:assert/strict';
import { optimizeStations } from '../src/engine/stations.js';
import { EUROPE } from '../src/engine/games/europe.js';

const ticket = (from, to, points) => ({ id: `${from}-${to}`, from, to, points });

const player = (id, { tickets = [], stations = [], stationsLeft = 3 } = {}) => ({
  id,
  name: id,
  colorId: 'red',
  score: 0,
  tickets,
  stations,
  stationsLeft,
});

const makeState = (players, routes, stationCities = {}) => ({
  game: 'europe',
  players,
  routes,
  stationCities,
});

test('una stazione può completare un biglietto e perde il bonus di 4', () => {
  const state = makeState(
    [
      player('p1', {
        tickets: [ticket('paris', 'dieppe', 10)],
        stations: ['paris'],
        stationsLeft: 2,
      }),
      player('p2'),
    ],
    { e015: 'p2' },
    { paris: 'p1' },
  );

  const result = optimizeStations(state, 'p1', EUROPE);

  assert.equal(result.usedCount, 1);
  assert.equal(result.unusedCount, 2);
  assert.equal(result.stationBonus, 8);
  assert.equal(result.completedCount, 1);
  assert.equal(result.ticketPoints, 10);
  assert.equal(result.tickets[0].completed, true);
  assert.deepEqual(result.borrowed, [{ stationCityId: 'paris', routeId: 'e015' }]);
});

test('la stessa tratta non può essere presa in prestito due volte dallo stesso giocatore', () => {
  const state = makeState(
    [
      player('p1', {
        tickets: [ticket('paris', 'dieppe', 10)],
        stations: ['paris', 'dieppe'],
        stationsLeft: 1,
      }),
      player('p2'),
    ],
    { e015: 'p2' },
    { paris: 'p1', dieppe: 'p1' },
  );

  const result = optimizeStations(state, 'p1', EUROPE);
  const ids = result.borrowed.map((borrow) => borrow.routeId);

  assert.equal(new Set(ids).size, ids.length);
  assert.equal(result.usedCount, 1);
  assert.equal(result.borrowed.length, 1);
});

test('due stazioni possono concatenarsi', () => {
  const state = makeState(
    [
      player('p1', {
        tickets: [ticket('paris', 'london', 15)],
        stations: ['paris', 'dieppe'],
        stationsLeft: 1,
      }),
      player('p2'),
    ],
    { e015: 'p2', e016: 'p2' },
    { paris: 'p1', dieppe: 'p1' },
  );

  const result = optimizeStations(state, 'p1', EUROPE);

  assert.equal(result.completedCount, 1);
  assert.equal(result.usedCount, 2);
  assert.equal(result.unusedCount, 1);
  assert.equal(result.stationBonus, 4);
  assert.deepEqual(result.borrowed.map((borrow) => borrow.routeId).sort(), ['e015', 'e016']);
});

test('l’ottimizzatore sceglie i punti netti, non il numero di biglietti', () => {
  const state = makeState(
    [
      player('p1', {
        tickets: [
          ticket('paris', 'brest', 20),
          ticket('paris', 'dieppe', 1),
          ticket('dieppe', 'london', 1),
        ],
        stations: ['paris', 'dieppe', 'london'],
        stationsLeft: 0,
      }),
      player('p2'),
    ],
    { e013: 'p2', e015: 'p2', e016: 'p2' },
    { paris: 'p1', dieppe: 'p1', london: 'p1' },
  );

  const result = optimizeStations(state, 'p1', EUROPE);

  // Un solo prestito vale 18 punti netti (20 - 4 punti di stazione). I due
  // biglietti da 1 punto costerebbero due stazioni e renderebbero 10: meno.
  assert.equal(result.usedCount, 1);
  assert.equal(result.completedCount, 1);
  assert.equal(result.ticketPoints, 18);
  assert.deepEqual(result.borrowed, [{ stationCityId: 'paris', routeId: 'e013' }]);
});

test('a parità di punti netti preferisce meno stazioni', () => {
  const state = makeState(
    [
      player('p1', {
        tickets: [
          ticket('paris', 'brest', 20),
          ticket('paris', 'dieppe', 2),
          ticket('dieppe', 'london', 2),
        ],
        stations: ['paris', 'dieppe', 'london'],
        stationsLeft: 0,
      }),
      player('p2'),
    ],
    { e013: 'p2', e015: 'p2', e016: 'p2' },
    { paris: 'p1', dieppe: 'p1', london: 'p1' },
  );

  const result = optimizeStations(state, 'p1', EUROPE);

  // Un prestito, due prestiti e tre prestiti valgono tutti 12 punti netti.
  assert.equal(result.usedCount, 1);
  assert.equal(result.completedCount, 1);
  assert.equal(result.ticketPoints, 16);
  assert.deepEqual(result.borrowed, [{ stationCityId: 'paris', routeId: 'e013' }]);
});

test('a parità di punti netti e stazioni preferisce più biglietti completati', () => {
  const state = makeState(
    [
      player('p1', {
        tickets: [
          ticket('paris', 'pamplona', 20),
          ticket('paris', 'london', 10),
          ticket('paris', 'bruxelles', 10),
        ],
        stations: ['paris'],
        stationsLeft: 2,
      }),
      player('p2'),
    ],
    {
      e012: 'p1',
      e013: 'p2',
      e015: 'p2',
      e016: 'p1',
      e018: 'p1',
    },
    { paris: 'p1' },
  );

  const result = optimizeStations(state, 'p1', EUROPE);

  // Entrambe le scelte valgono -4 punti netti; e013 (id minore) completa un
  // solo biglietto, e015 ne completa due: vince e015.
  assert.equal(result.usedCount, 1);
  assert.equal(result.completedCount, 2);
  assert.equal(result.ticketPoints, 0);
  assert.deepEqual(result.borrowed, [{ stationCityId: 'paris', routeId: 'e015' }]);
});

test('a parità di punti netti sceglie la combinazione lessicografica stabile', () => {
  const state = makeState(
    [
      player('p1', {
        tickets: [ticket('paris', 'bruxelles', 10)],
        stations: ['paris'],
        stationsLeft: 2,
      }),
      player('p2'),
    ],
    { e019: 'p2', e020: 'p2' },
    { paris: 'p1' },
  );

  const first = optimizeStations(state, 'p1', EUROPE);
  const second = optimizeStations(state, 'p1', EUROPE);

  assert.deepEqual(first.borrowed, [{ stationCityId: 'paris', routeId: 'e019' }]);
  assert.deepEqual(second, first);
});

test('una stazione non usata vale 4 punti e un biglietto irraggiungibile resta fallito', () => {
  const state = makeState(
    [
      player('p1', {
        tickets: [ticket('lisboa', 'petrograd', 20)],
        stations: ['paris'],
        stationsLeft: 2,
      }),
      player('p2'),
    ],
    { e015: 'p2' },
    { paris: 'p1' },
  );

  const result = optimizeStations(state, 'p1', EUROPE);

  assert.equal(result.usedCount, 0);
  assert.equal(result.unusedCount, 3);
  assert.equal(result.stationBonus, 12);
  assert.equal(result.completedCount, 0);
  assert.equal(result.ticketPoints, -20);
  assert.equal(result.tickets[0].completed, false);
  assert.deepEqual(result.borrowed, []);
});

test('giocatori diversi possono prendere in prestito la stessa tratta', () => {
  const state = makeState(
    [
      player('p1', {
        tickets: [ticket('paris', 'dieppe', 10)],
        stations: ['paris'],
        stationsLeft: 2,
      }),
      player('p2', {
        tickets: [ticket('paris', 'dieppe', 10)],
        stations: ['dieppe'],
        stationsLeft: 2,
      }),
      player('p3'),
    ],
    { e015: 'p3' },
    { paris: 'p1', dieppe: 'p2' },
  );

  const first = optimizeStations(state, 'p1', EUROPE);
  const second = optimizeStations(state, 'p2', EUROPE);

  assert.deepEqual(first.borrowed, [{ stationCityId: 'paris', routeId: 'e015' }]);
  assert.deepEqual(second.borrowed, [{ stationCityId: 'dieppe', routeId: 'e015' }]);
});
