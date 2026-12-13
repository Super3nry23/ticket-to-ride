import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { USA } from '../src/engine/games/usa.js';
import { geometryFor } from '../src/client/js/route-geometry.js';

// Hash di regressione: fissa la geometria USA. L'unico cambiamento voluto è
// nelle bande delle tratte da 1 vagone, prima degeneri in un punto (e quindi
// non cliccabili). Tutte le altre tratte restano identiche.
const EXPECTED = 'a44292d48b1fa05223e578d10d5876348ff970f6a974ff1b4465f373075b0e43';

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
