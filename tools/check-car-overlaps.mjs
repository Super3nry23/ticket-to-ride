import { gameById } from '../src/engine/games/index.js';
import { geometryFor } from '../src/client/js/route-geometry.js';

const requested = process.argv.find((arg) => arg.startsWith('--game='))?.slice('--game='.length) ?? 'usa';
const gameId = requested === 'europe' ? 'europe' : requested === 'usa' ? 'usa' : null;
if (!gameId) {
  console.error(`Gioco sconosciuto: ${requested}. Usa --game=usa o --game=europe.`);
  process.exit(2);
}

const def = gameById(gameId);
const geometry = geometryFor(def);
const ROUTES = def.routes;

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

const cars = ROUTES.flatMap((route) =>
  geometry.ROUTE_GEOMETRY.get(route.id).cars.map((car) => ({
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
      hits.push({
        a: `${a.route.id} ${a.route.a}-${a.route.b}`,
        b: `${b.route.id} ${b.route.a}-${b.route.b}`,
        distance: Math.round(Math.hypot(a.car.x - b.car.x, a.car.y - b.car.y)),
      });
    }
  }
}

const pairs = new Set(hits.map((hit) => [hit.a, hit.b].sort().join(' | ')));
console.log(
  JSON.stringify(
    { game: gameId, totalCars: cars.length, overlaps: hits.length, pairs: pairs.size, hits },
    null,
    2,
  ),
);
