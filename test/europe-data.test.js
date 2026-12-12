import test from 'node:test';
import assert from 'node:assert/strict';
import { EUROPE } from '../src/engine/games/europe.js';
import { EUROPE_DATA } from '../src/engine/games/europe-data.js';
import { DEFAULT_GAME_ID, GAME_LIST, gameById } from '../src/engine/games/index.js';
import { COLORS } from '../src/engine/games/shared.js';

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
  assert.ok(Math.abs(sofia.x - athina.x) > 0.005);
  assert.ok(EUROPE.cityById('warszawa'));
  assert.ok(EUROPE.cityById('danzig'));
  assert.ok(EUROPE.cityById('kobenhavn'));
});

test('Europa è registrata dopo gli USA e ne espone i dati', () => {
  assert.equal(DEFAULT_GAME_ID, 'usa');
  assert.equal(GAME_LIST[0].id, 'usa');
  assert.equal(gameById('europe'), EUROPE);
  assert.equal(EUROPE_DATA.CITIES, EUROPE.cities);
  assert.equal(EUROPE_DATA.ROUTES, EUROPE.routes);
  assert.equal(EUROPE_DATA.TICKETS, EUROPE.tickets);
});

test('il mazzo Europa ha 12 carte per colore e 14 locomotive', () => {
  assert.equal(EUROPE.trainCards.length, 110);
  for (const color of COLORS) {
    assert.equal(EUROPE.trainCards.filter((card) => card === color).length, 12);
  }
  assert.equal(EUROPE.trainCards.filter((card) => card === 'locomotive').length, 14);
});
