import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD, CITIES, ROUTES } from '../src/engine/data.js';
import { CITY_POINTS, ROUTE_GEOMETRY } from '../src/client/js/route-geometry.js';

function carPolygon(car) {
  const rad = (car.angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = car.width / 2 + 0.4;
  const hh = car.height / 2 + 0.4;
  return [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ].map(([x, y]) => ({
    x: car.x + x * cos - y * sin,
    y: car.y + x * sin + y * cos,
  }));
}

function axes(poly) {
  return poly.map((point, index) => {
    const next = poly[(index + 1) % poly.length];
    const dx = next.x - point.x;
    const dy = next.y - point.y;
    const length = Math.hypot(dx, dy) || 1;
    return { x: -dy / length, y: dx / length };
  });
}

function overlap(a, b) {
  for (const poly of [a, b]) {
    for (const axis of axes(poly)) {
      const project = (points) => {
        const values = points.map((point) => point.x * axis.x + point.y * axis.y);
        return [Math.min(...values), Math.max(...values)];
      };
      const [amin, amax] = project(a);
      const [bmin, bmax] = project(b);
      if (amax <= bmin || bmax <= amin) return false;
    }
  }
  return true;
}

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
  const cars = ROUTES.flatMap((route) =>
    ROUTE_GEOMETRY.get(route.id).cars.map((car) => ({
      route,
      car,
      poly: carPolygon(car),
    })),
  );

  const hits = [];
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      if (a.route.id === b.route.id) continue;
      if (a.route.pairId && a.route.pairId === b.route.pairId) continue;
      if (overlap(a.poly, b.poly)) {
        hits.push({ a: a.route.id, b: b.route.id });
      }
    }
  }

  assert.deepEqual(hits, []);
});
