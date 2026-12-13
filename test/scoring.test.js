import test from 'node:test';
import assert from 'node:assert/strict';
import { computeResults, ticketStatus } from '../src/engine/scoring.js';
import { ROUTES } from '../src/engine/data.js';
import { EUROPE } from '../src/engine/games/europe.js';

const route = (a, b) =>
  ROUTES.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));

const ticket = (from, to, points) => ({ id: `${from}-${to}`, from, to, points });

const player = (id, score, tickets = []) => ({
  id,
  name: id,
  colorId: 'red',
  score,
  tickets,
});

const makeState = (players, routes) => ({ players, routes });

test('ticketStatus segna completati solo i biglietti collegati alla rete', () => {
  const kcOkc = route('kansas-city', 'oklahoma-city');
  const okcDallas = route('oklahoma-city', 'dallas');
  const state = makeState(
    [player('p1', 0, [ticket('kansas-city', 'dallas', 8), ticket('los-angeles', 'new-york', 21)])],
    { [kcOkc.id]: 'p1', [okcDallas.id]: 'p1' },
  );
  const status = ticketStatus(state, 'p1', state.players[0].tickets);
  assert.deepEqual(status.map((t) => t.completed), [true, false]);
  assert.equal(status[0].id, 'kansas-city-dallas');
});

test('i biglietti completati aggiungono punti, quelli falliti li tolgono (anche sotto zero)', () => {  const kcOkc = route('kansas-city', 'oklahoma-city');
  const okcDallas = route('oklahoma-city', 'dallas');
  const dallasHouston = route('dallas', 'houston');
  const state = makeState(
    [
      player('p1', 5, [
        ticket('kansas-city', 'houston', 5),
        ticket('los-angeles', 'new-york', 21),
      ]),
    ],
    {
      [kcOkc.id]: 'p1',
      [okcDallas.id]: 'p1',
      [dallasHouston.id]: 'p1',
    },
  );

  const results = computeResults(state);
  const p1 = results.players[0];
  assert.equal(p1.ticketPoints, -16);
  assert.equal(p1.completedTickets.length, 1);
  assert.equal(p1.failedTickets.length, 1);
  assert.equal(p1.longestPath, 5);
  assert.equal(p1.finalScore, -1);
});

test('in caso di parità il bonus percorso più lungo va a tutti i pari merito', () => {
  const a1 = route('vancouver', 'seattle');
  const a2 = route('seattle', 'portland');
  const b1 = route('kansas-city', 'st-louis');
  const state = makeState(
    [player('p1', 10), player('p2', 10)],
    {
      [a1.id]: 'p1',
      [a2.id]: 'p1',
      [b1.id]: 'p2',
    },
  );

  const results = computeResults(state);
  for (const p of results.players) {
    assert.equal(p.longestPath, 2);
    assert.equal(p.longestBonus, 10);
    assert.equal(p.finalScore, 20);
  }
  assert.deepEqual(results.winners.sort(), ['p1', 'p2']);
});

test('a parità di punti vince chi ha completato più biglietti', () => {
  const kcOkc = route('kansas-city', 'oklahoma-city');
  const okcDallas = route('oklahoma-city', 'dallas');
  const dallasHouston = route('dallas', 'houston');
  const state = makeState(
    [
      player('p1', 20, [ticket('kansas-city', 'houston', 5)]),
      player('p2', 35),
    ],
    {
      [kcOkc.id]: 'p1',
      [okcDallas.id]: 'p1',
      [dallasHouston.id]: 'p1',
    },
  );

  const results = computeResults(state);
  assert.equal(results.players[0].finalScore, 35);
  assert.equal(results.players[1].finalScore, 35);
  assert.deepEqual(results.winners, ['p1']);
});

test('se restano pari decide il percorso più lungo', () => {
  const a1 = route('vancouver', 'seattle');
  const a2 = route('seattle', 'portland');
  const b1 = route('dallas', 'houston');
  const state = makeState(
    [player('p1', 30), player('p2', 40)],
    {
      [a1.id]: 'p1',
      [a2.id]: 'p1',
      [b1.id]: 'p2',
    },
  );

  const results = computeResults(state);
  assert.equal(results.players[0].finalScore, 40);
  assert.equal(results.players[1].finalScore, 40);
  assert.deepEqual(results.winners, ['p1']);
});

test('se è tutto pari la vittoria è condivisa', () => {
  const state = makeState([player('p1', 40), player('p2', 40)], {});
  const results = computeResults(state);
  assert.equal(results.players[0].longestBonus, 0);
  assert.deepEqual(results.winners.sort(), ['p1', 'p2']);
});

const europePlayer = (id, score, tickets = [], stations = [], stationsLeft = 3) => ({
  ...player(id, score, tickets),
  stations,
  stationsLeft,
});

const europeState = (players, routes, stationCities = {}) => ({
  game: 'europe',
  players,
  routes,
  stationCities,
});

test('computeResults Europa somma stazioni e prestiti al punteggio', () => {
  const state = europeState(
    [
      europePlayer('p1', 2, [ticket('paris', 'dieppe', 10)], ['paris'], 2),
      europePlayer('p2', 0),
    ],
    { e015: 'p2', e021: 'p1' },
    { paris: 'p1' },
  );

  const results = computeResults(state, EUROPE);
  const p1 = results.players[0];

  assert.equal(p1.ticketPoints, 10);
  assert.equal(p1.tickets[0].completed, true);
  assert.equal(p1.stationsUsed, 1);
  assert.equal(p1.stationsUnused, 2);
  assert.equal(p1.stationBonus, 8);
  assert.deepEqual(p1.borrowed, [{ stationCityId: 'paris', routeId: 'e015' }]);
  assert.equal(p1.finalScore, 30);
  assert.deepEqual(results.winners, ['p1']);

  const p2 = results.players[1];
  assert.equal(p2.stationsUsed, 0);
  assert.equal(p2.stationsUnused, 3);
  assert.equal(p2.stationBonus, 12);
  assert.deepEqual(p2.borrowed, []);
  assert.equal(p2.finalScore, 22);
});

test('il percorso più lungo ignora le tratte prese in prestito', () => {
  const state = europeState(
    [
      europePlayer('p1', 2, [ticket('lisboa', 'madrid', 10)], ['cadiz'], 2),
      europePlayer('p2', 3),
    ],
    { e001: 'p1', e003: 'p2' },
    { cadiz: 'p1' },
  );

  const results = computeResults(state);
  const p1 = results.players[0];

  assert.equal(p1.tickets[0].completed, true);
  assert.equal(p1.borrowed[0].routeId, 'e003');
  assert.equal(p1.longestPath, 2);
});

test('le stazioni contano anche quando il tie-break non è Europa', () => {
  const def = { ...EUROPE, rules: { ...EUROPE.rules, tieBreak: 'usa' } };
  const state = europeState(
    [europePlayer('p1', 2, [ticket('paris', 'dieppe', 10)], ['paris'], 2), europePlayer('p2', 0)],
    { e015: 'p2' },
    { paris: 'p1' },
  );

  const results = computeResults(state, def);

  assert.equal(results.players[0].stationsUsed, 1);
  assert.equal(results.players[0].stationsUnused, 2);
  assert.equal(results.players[0].stationBonus, 8);
  assert.equal(results.players[0].finalScore, 20);
});

test('in Europa a parità di punti vince chi ha completato più biglietti', () => {
  const state = europeState(
    [
      europePlayer('p1', 20, [ticket('paris', 'dieppe', 5)]),
      europePlayer('p2', 25),
    ],
    { e015: 'p1', e021: 'p2' },
  );

  const results = computeResults(state);

  assert.equal(results.players[0].finalScore, 47);
  assert.equal(results.players[1].finalScore, 47);
  assert.deepEqual(results.winners, ['p1']);
});

test('in Europa a parità di punti e biglietti vince chi ha usato meno stazioni', () => {
  const state = europeState(
    [
      europePlayer('p1', 20, [ticket('paris', 'dieppe', 10)], ['paris'], 2),
      europePlayer('p2', 6, [ticket('bruxelles', 'amsterdam', 10)]),
    ],
    { e015: 'p2', e021: 'p2' },
  );

  const results = computeResults(state);

  assert.equal(results.players[0].finalScore, 38);
  assert.equal(results.players[1].finalScore, 38);
  assert.equal(results.players[0].stationsUsed, 1);
  assert.equal(results.players[1].stationsUsed, 0);
  assert.deepEqual(results.winners, ['p2']);
});

test('in Europa a parità di tutto vince il detentore dell’European Express', () => {
  const state = europeState(
    [
      europePlayer('p1', 10),
      europePlayer('p2', 20),
    ],
    { e013: 'p1', e014: 'p1', e015: 'p1', e008: 'p2' },
  );

  const results = computeResults(state);

  assert.equal(results.players[0].longestPath, 6);
  assert.equal(results.players[1].longestPath, 4);
  assert.equal(results.players[0].finalScore, 32);
  assert.equal(results.players[1].finalScore, 32);
  assert.deepEqual(results.winners, ['p1']);
});

test('in Europa se resta tutto pari la vittoria è condivisa', () => {
  const state = europeState([europePlayer('p1', 5), europePlayer('p2', 5)], {});

  const results = computeResults(state);

  assert.equal(results.players[0].finalScore, 17);
  assert.deepEqual(results.winners.sort(), ['p1', 'p2']);
});

test('gli stati USA senza campi Europa calcolano i risultati senza errori', () => {
  const state = makeState([player('p1', 10)], {});
  const results = computeResults(state);
  const p1 = results.players[0];

  assert.equal(p1.stationsUsed, 0);
  assert.equal(p1.stationsUnused, 0);
  assert.equal(p1.stationBonus, 0);
  assert.deepEqual(p1.borrowed, []);
  assert.equal(p1.finalScore, 10);
  assert.deepEqual(results.winners, ['p1']);
});
