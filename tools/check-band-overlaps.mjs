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

function pointSegmentDistance(point, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? ((point.x - a.x) * dx + (point.y - a.y) * dy) / length : 0;
  const clamped = Math.max(0, Math.min(1, t));
  return Math.hypot(point.x - (a.x + clamped * dx), point.y - (a.y + clamped * dy));
}

function segmentDistance(a, b, c, d) {
  return Math.min(
    pointSegmentDistance(a, c, d),
    pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b),
    pointSegmentDistance(d, a, b),
  );
}

const segments = ROUTES.flatMap((route) => {
  const points = geometry.ROUTE_GEOMETRY.get(route.id).bandPoints;
  return points.slice(1).map((point, index) => ({
    route,
    a: points[index],
    b: point,
  }));
});

const hits = [];
for (let i = 0; i < segments.length; i++) {
  for (let j = i + 1; j < segments.length; j++) {
    const a = segments[i];
    const b = segments[j];
    if (a.route.id === b.route.id) continue;
    if (a.route.pairId && a.route.pairId === b.route.pairId) continue;
    const distance = segmentDistance(a.a, a.b, b.a, b.b);
    if (distance < 14) {
      hits.push({
        a: a.route.id,
        b: b.route.id,
        distance: Number(distance.toFixed(1)),
      });
    }
  }
}

const pairs = new Map();
for (const hit of hits) {
  const key = [hit.a, hit.b].sort().join('|');
  const current = pairs.get(key);
  if (!current || hit.distance < current.distance) pairs.set(key, hit);
}

console.log(
  JSON.stringify(
    { game: gameId, overlaps: pairs.size, hits: [...pairs.values()].sort((x, y) => x.distance - y.distance) },
    null,
    2,
  ),
);
