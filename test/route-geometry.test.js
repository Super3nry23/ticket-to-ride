import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD, CITIES, ROUTES } from '../src/engine/data.js';
import { EUROPE } from '../src/engine/games/europe.js';
import { USA } from '../src/engine/games/usa.js';
import {
  CITY_POINTS,
  CITY_R,
  BAND_H,
  ROUTE_GEOMETRY,
  geometryFor,
} from '../src/client/js/route-geometry.js';
import { placeCityLabels } from '../src/client/js/board-labels.js';

function pointSegmentDistance(point, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? ((point.x - a.x) * dx + (point.y - a.y) * dy) / length : 0;
  const clamped = Math.max(0, Math.min(1, t));
  return Math.hypot(point.x - (a.x + clamped * dx), point.y - (a.y + clamped * dy));
}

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

test('la geometria Europa copre tutte le tratte e resta nei limiti', () => {
  const geometry = geometryFor(EUROPE);
  assert.equal(geometryFor(EUROPE), geometry);
  assert.equal(geometry.CITY_POINTS.size, 47);
  assert.equal(geometry.ROUTE_GEOMETRY.size, 101);
  for (const point of geometry.CITY_POINTS.values()) {
    assert.ok(point.x >= 0 && point.x <= 1400);
    assert.ok(point.y >= 0 && point.y <= 820);
  }
  for (const route of geometry.ROUTE_GEOMETRY.values()) {
    assert.ok(Number.isFinite(route.cars[0].x));
    assert.ok(route.cars.length > 0);
    for (const car of route.cars) {
      assert.ok(car.x >= 0 && car.x <= 1400);
      assert.ok(car.y >= 0 && car.y <= 820);
    }
  }
});

test('la banda di ogni tratta segue il percorso dei vagoni', () => {
  const violations = [];
  for (const def of [USA, EUROPE]) {
    const geometry = geometryFor(def);
    for (const route of def.routes) {
      const geo = geometry.ROUTE_GEOMETRY.get(route.id);
      let worst = 0;
      for (const car of geo.cars) {
        let distance = Infinity;
        for (let index = 1; index < geo.bandPoints.length; index++) {
          distance = Math.min(
            distance,
            pointSegmentDistance(car, geo.bandPoints[index - 1], geo.bandPoints[index]),
          );
        }
        worst = Math.max(worst, distance);
      }
      if (worst > 1) {
        violations.push({
          game: def.id,
          route: route.id,
          distance: Math.round(worst * 10) / 10,
        });
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('la banda di ogni tratta ha una lunghezza cliccabile', () => {
  const violations = [];
  for (const def of [USA, EUROPE]) {
    const geometry = geometryFor(def);
    for (const route of def.routes) {
      const points = geometry.ROUTE_GEOMETRY.get(route.id).bandPoints;
      // La pista trasparente riceve i clic tramite stroke: se inizio e fine
      // coincidono il tracciato ha lunghezza zero e la tratta non è cliccabile.
      let span = 0;
      for (let index = 1; index < points.length; index++) {
        span += Math.hypot(
          points[index].x - points[index - 1].x,
          points[index].y - points[index - 1].y,
        );
      }
      if (span < 1) {
        violations.push({
          game: def.id,
          route: route.id,
          span: Math.round(span * 100) / 100,
        });
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('nessuna tratta attraversa il nodo di una città estranea', () => {
  const geometry = geometryFor(EUROPE);
  const clearance = CITY_R + BAND_H / 2;
  const violations = [];
  for (const route of EUROPE.routes) {
    const points = geometry.ROUTE_GEOMETRY.get(route.id).bandPoints;
    for (const [cityId, point] of geometry.CITY_POINTS) {
      if (cityId === route.a || cityId === route.b) continue;
      let distance = Infinity;
      for (let index = 1; index < points.length; index++) {
        distance = Math.min(distance, pointSegmentDistance(point, points[index - 1], points[index]));
      }
      if (distance < clearance) {
        violations.push({
          route: route.id,
          city: cityId,
          distance: Math.round(distance * 10) / 10,
        });
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('le tratte Europa hanno spazio per vagoni pieni', () => {
  const geometry = geometryFor(EUROPE);
  const bands = new Map();
  for (const route of EUROPE.routes) {
    const geo = geometry.ROUTE_GEOMETRY.get(route.id);
    // Nessun vagone compresso: il tabellone rilassato garantisce almeno 24px.
    assert.ok(geo.carWidth >= 23.5, `${route.id}: ${geo.carWidth.toFixed(1)}px`);
    const band = route.length * geo.carWidth + (route.length - 1) * 3.2;
    if (!bands.has(route.length)) bands.set(route.length, []);
    bands.get(route.length).push(band);
  }
  // Una tratta da 4 vagoni non può sembrare più corta di una da 2.
  assert.ok(Math.min(...bands.get(4)) > Math.max(...bands.get(2)));
  assert.ok(Math.min(...bands.get(3)) > Math.max(...bands.get(2)));
});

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

test('i vagoni Europa restano dentro gli estremi della tratta', () => {
  const violations = [];
  for (const route of EUROPE.routes) {
    const geo = geometryFor(EUROPE).ROUTE_GEOMETRY.get(route.id);
    const total = route.length * geo.carWidth + (route.length - 1) * 3.2;
    if (total > geo.usable + 1e-9) {
      violations.push({
        route: route.id,
        total: Math.round(total * 100) / 100,
        usable: Math.round(geo.usable * 100) / 100,
      });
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

function fakeLabelRoot(cities) {
  const labels = cities.map((city) => ({
    dataset: { cityId: city.id },
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    getComputedTextLength() {
      return 48;
    },
  }));
  const group = { classList: { add() {} }, querySelectorAll: () => labels };
  const leaders = { innerHTML: '', classList: { add() {} }, insertAdjacentHTML() {} };
  return {
    labels,
    root: {
      querySelector(selector) {
        if (selector === '.city-labels') return group;
        if (selector === '.city-leaders') return leaders;
        return null;
      },
    },
  };
}

test('le etichette USA ed Europa usano layout separati', () => {
  const usa = fakeLabelRoot(CITIES);
  placeCityLabels(usa.root);
  const europe = fakeLabelRoot(EUROPE.cities);
  placeCityLabels(europe.root, EUROPE);

  for (const { labels } of [usa, europe]) {
    for (const label of labels) {
      const x = Number(label.attributes.x);
      const y = Number(label.attributes.y);
      assert.ok(Number.isFinite(x) && x >= 0 && x <= 1400, label.dataset.cityId);
      assert.ok(Number.isFinite(y) && y >= 0 && y <= 820, label.dataset.cityId);
      assert.ok(['start', 'middle', 'end'].includes(label.attributes['text-anchor']));
    }
  }
});
