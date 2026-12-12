import { BOARD, CITIES, ROUTES } from '../src/engine/data.js';

const W = BOARD.width;
const H = BOARD.height;
const CITY_R = 13;
const points = new Map(CITIES.map((city) => [city.id, { x: city.x * W, y: city.y * H }]));

function compute({ trim, carHeight, lane, gap = 3.2, endGap = 0 }) {
  const cars = [];
  for (const route of ROUTES) {
    const from = points.get(route.a);
    const to = points.get(route.b);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const distance = Math.hypot(dx, dy) || 1;
    const ux = dx / distance;
    const uy = dy / distance;
    let ax = from.x + ux * trim;
    let ay = from.y + uy * trim;
    let bx = to.x - ux * trim;
    let by = to.y - uy * trim;
    if (route.pairId) {
      const offset = route.lane === 0 ? -lane : lane;
      ax += -uy * offset;
      ay += ux * offset;
      bx += -uy * offset;
      by += ux * offset;
    }
    const usable = Math.hypot(bx - ax, by - ay);
    const chain = Math.max(0, usable - 2 * endGap);
    const carWidth = Math.max(11, Math.min(30, (chain - (route.length - 1) * gap) / route.length));
    const total = route.length * carWidth + (route.length - 1) * gap;
    const lead = endGap + (chain - total) / 2;
    const angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    for (let index = 0; index < route.length; index++) {
      const along = lead + carWidth / 2 + index * (carWidth + gap);
      const car = {
        route: route.id,
        pair: route.pairId,
        x: ax + ux * along,
        y: ay + uy * along,
        angle,
        width: carWidth,
        height: carHeight,
      };
      const rad = (angle * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const hw = carWidth / 2 + 0.55;
      const hh = carHeight / 2 + 0.55;
      car.poly = [
        [-hw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
      ].map(([x, y]) => ({ x: car.x + x * cos - y * sin, y: car.y + x * sin + y * cos }));
      cars.push(car);
    }
  }
  return cars;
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
      if (amax < bmin || bmax < amin) return false;
    }
  }
  return true;
}

function count(config) {
  const cars = compute(config);
  let hits = 0;
  let siblingHits = 0;
  const pairs = new Set();
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      if (a.route === b.route) continue;
      if (!overlap(a.poly, b.poly)) continue;
      hits++;
      if (a.pair && a.pair === b.pair) siblingHits++;
      pairs.add([a.route, b.route].sort().join('|'));
    }
  }
  return { hits, siblingHits, pairs: pairs.size, cars: cars.length };
}

const rows = [];
for (const trim of [18]) {
  for (const carHeight of [12, 13, 14]) {
    for (const lane of [10]) {
      for (const endGap of [0, 8, 16, 24, 32]) { const result = count({ trim, carHeight, lane, endGap }); rows.push({ trim, carHeight, lane, endGap, ...result }); }
      
    }
  }
}
rows.sort((a, b) => a.hits - b.hits || a.pairs - b.pairs);
console.log(JSON.stringify(rows.slice(0, 20), null, 2));
