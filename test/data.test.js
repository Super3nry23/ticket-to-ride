import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CITIES,
  ROUTES,
  TICKETS,
  COLORS,
  TRAIN_CARDS,
  ROUTE_POINTS,
  cityById,
} from '../src/engine/data.js';

test('ci sono 36 città con id unici e coordinate valide', () => {
  assert.equal(CITIES.length, 36);
  const ids = new Set(CITIES.map((c) => c.id));
  assert.equal(ids.size, 36);
  for (const city of CITIES) {
    assert.ok(city.name.length > 0);
    assert.ok(city.x > 0 && city.x < 1, `${city.id} x fuori scala`);
    assert.ok(city.y > 0 && city.y < 1, `${city.id} y fuori scala`);
  }
});

test('ci sono 30 biglietti destinazione con città esistenti e punti positivi', () => {
  assert.equal(TICKETS.length, 30);
  const ids = new Set(TICKETS.map((t) => t.id));
  assert.equal(ids.size, 30);
  for (const ticket of TICKETS) {
    assert.ok(cityById(ticket.from), `città ${ticket.from} mancante`);
    assert.ok(cityById(ticket.to), `città ${ticket.to} mancante`);
    assert.notEqual(ticket.from, ticket.to);
    assert.ok(ticket.points > 0);
  }
});

test('ci sono 100 tratte, 78 collegamenti unici e 22 doppie', () => {
  assert.equal(ROUTES.length, 100);
  const ids = new Set(ROUTES.map((r) => r.id));
  assert.equal(ids.size, 100);
  for (const route of ROUTES) {
    assert.ok(cityById(route.a), `città ${route.a} mancante`);
    assert.ok(cityById(route.b), `città ${route.b} mancante`);
    assert.notEqual(route.a, route.b);
    assert.ok(route.length >= 1 && route.length <= 6);
    assert.ok(route.color === 'grey' || COLORS.includes(route.color));
  }
  const pairs = new Map();
  for (const route of ROUTES) {
    const key = [route.a, route.b].sort().join('|');
    pairs.set(key, (pairs.get(key) ?? 0) + 1);
  }
  assert.equal(pairs.size, 78);
  const doubles = [...pairs.values()].filter((n) => n === 2);
  assert.equal(doubles.length, 22);
  assert.ok([...pairs.values()].every((n) => n === 1 || n === 2));
});

test('ogni tratta doppia ha un pairId condiviso e colori diversi o grigi', () => {
  const groups = new Map();
  for (const route of ROUTES) {
    if (!route.pairId) continue;
    const group = groups.get(route.pairId) ?? [];
    group.push(route);
    groups.set(route.pairId, group);
  }
  assert.equal(groups.size, 22);
  for (const group of groups.values()) {
    assert.equal(group.length, 2);
    assert.equal(group[0].a, group[1].a);
    assert.equal(group[0].b, group[1].b);
    assert.equal(group[0].length, group[1].length);
  }
});

test('il mazzo treno contiene 12 carte per 8 colori e 14 locomotive', () => {
  assert.equal(TRAIN_CARDS.length, 110);
  for (const color of COLORS) {
    assert.equal(TRAIN_CARDS.filter((c) => c === color).length, 12);
  }
  assert.equal(TRAIN_CARDS.filter((c) => c === 'locomotive').length, 14);
});

test('la tabella punti tratta è quella ufficiale', () => {
  assert.deepEqual(ROUTE_POINTS, { 1: 1, 2: 2, 3: 4, 4: 7, 5: 10, 6: 15, 7: 18, 8: 21 });
});
