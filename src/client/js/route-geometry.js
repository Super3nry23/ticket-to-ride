import { USA } from '../../engine/games/usa.js';

export const CITY_R = 13;
export const BAND_H = 14;
export const LANE = 11;
const DEFAULTS = {
  trim: 23,
  carInset: 0,
  minCarWidth: 18,
  carGap: 3.2,
  spread: 18,
  fanAngle: 0.95,
  maxFan: 20,
  lane: 11,
  maxCarWidth: 34,
};
const CURVE_STEPS = 64;

function angleBetween(from, to) {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

function spreadRing(entries, tuning) {
  const count = entries.length;
  if (count < 2) return;

  let largest = -1;
  let after = 0;
  for (let index = 0; index < count; index++) {
    const current = entries[index];
    const next = entries[(index + 1) % count];
    const gap = (next.angle - current.angle + Math.PI * 2) % (Math.PI * 2);
    if (gap > largest) {
      largest = gap;
      after = (index + 1) % count;
    }
  }

  const ordered = [];
  for (let step = 0; step < count; step++) {
    const index = (after + step) % count;
    const entry = entries[index];
    const angle = entry.angle + (index < after ? Math.PI * 2 : 0);
    ordered.push({ entry, angle, offset: 0 });
  }

  const half = (entry) => tuning.spread / 2 + (entry.routes.length > 1 ? tuning.lane : 0);

  for (let pass = 0; pass < 10; pass++) {
    let moved = false;
    for (let index = 0; index < ordered.length - 1; index++) {
      const left = ordered[index];
      const right = ordered[index + 1];
      const gap = right.angle - left.angle;
      if (gap > tuning.fanAngle) continue;
      const natural = tuning.trim * Math.sin(gap) * 0.85;
      const required = half(left.entry) + half(right.entry) - natural;
      if (required <= 0) continue;
      const current = right.offset - left.offset;
      if (current >= required) continue;
      const push = (required - current) / 2;
      left.offset -= push;
      right.offset += push;
      moved = true;
    }
    if (!moved) break;
  }

  for (const item of ordered) {
    item.entry.offset = Math.max(-tuning.maxFan, Math.min(tuning.maxFan, item.offset));
  }
}

function cubicPoint(p0, p1, p2, p3, t) {
  const inv = 1 - t;
  const a = inv * inv * inv;
  const b = 3 * inv * inv * t;
  const c = 3 * inv * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
  };
}

function cubicTangent(p0, p1, p2, p3, t) {
  const inv = 1 - t;
  return {
    x: 3 * inv * inv * (p1.x - p0.x) + 6 * inv * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x),
    y: 3 * inv * inv * (p1.y - p0.y) + 6 * inv * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y),
  };
}

function sampleCurve(p0, p1, p2, p3) {
  const samples = [];
  let length = 0;
  let previous = p0;
  for (let step = 0; step <= CURVE_STEPS; step++) {
    const t = step / CURVE_STEPS;
    const point = cubicPoint(p0, p1, p2, p3, t);
    if (step > 0) {
      length += Math.hypot(point.x - previous.x, point.y - previous.y);
    }
    samples.push({ t, point, length });
    previous = point;
  }
  return samples;
}

function pointAtLength(samples, target, p0, p1, p2, p3) {
  let low = 0;
  let high = samples.length - 1;
  while (low < high - 1) {
    const middle = Math.floor((low + high) / 2);
    if (samples[middle].length < target) low = middle;
    else high = middle;
  }
  const before = samples[low];
  const after = samples[high];
  const span = after.length - before.length || 1;
  const ratio = Math.max(0, Math.min(1, (target - before.length) / span));
  const t = before.t + (after.t - before.t) * ratio;
  const point = cubicPoint(p0, p1, p2, p3, t);
  const tangent = cubicTangent(p0, p1, p2, p3, t);
  return {
    x: point.x,
    y: point.y,
    angle: (Math.atan2(tangent.y, tangent.x) * 180) / Math.PI,
    t,
  };
}

function lerp(a, b, t) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function subCurve(p0, p1, p2, p3, t0, t1) {
  const clamp0 = Math.max(0, Math.min(0.999, t0));
  const clamp1 = Math.max(clamp0 + 0.001, Math.min(1, t1));
  const a = lerp(p0, p1, clamp0);
  const b = lerp(p1, p2, clamp0);
  const c = lerp(p2, p3, clamp0);
  const d = lerp(a, b, clamp0);
  const e = lerp(b, c, clamp0);
  const start = lerp(d, e, clamp0);

  const right = [start, e, c, p3];
  const u = clamp1 >= 1 ? 1 : (clamp1 - clamp0) / (1 - clamp0);
  const r0 = lerp(right[0], right[1], u);
  const r1 = lerp(right[1], right[2], u);
  const r2 = lerp(right[2], right[3], u);
  const s0 = lerp(r0, r1, u);
  const s1 = lerp(r1, r2, u);
  const end = lerp(s0, s1, u);
  return [
    start,
    ...(u >= 1 ? [right[1], right[2], right[3]] : [r0, s0, end]),
  ];
}

export function createGeometry(def) {
  const W = def.board.width;
  const H = def.board.height;
  // Il tabellone può avvicinare le tratte alle città per guadagnare spazio
  // per i vagoni (l'Europa ne ha bisogno); gli USA mantengono il rifilo storico.
  const tuning = { ...DEFAULTS, ...def.geometry };

  // Le coordinate città sono espresse con la latitudine crescente verso l'alto:
  // in SVG l'asse Y punta in basso, quindi va ribaltato una volta qui.
  const CITY_POINTS = new Map(
    def.cities.map((city) => [city.id, { x: city.x * W, y: H - city.y * H }]),
  );

  const endpointOffsets = new Map();

  function prepare() {
    const byCity = new Map();

    for (const route of def.routes) {
      for (const end of ['a', 'b']) {
        const cityId = route[end];
        const otherId = route[end === 'a' ? 'b' : 'a'];
        const city = CITY_POINTS.get(cityId);
        const other = CITY_POINTS.get(otherId);
        const key = route.pairId ? `pair:${route.pairId}` : `route:${route.id}`;
        if (!byCity.has(cityId)) byCity.set(cityId, new Map());
        const groups = byCity.get(cityId);
        if (!groups.has(key)) {
          groups.set(key, {
            angle: angleBetween(city, other),
            offset: 0,
            routes: [],
          });
        }
        groups.get(key).routes.push({ route, end });
      }
    }

    for (const groups of byCity.values()) {
      const entries = [...groups.values()];
      entries.sort((a, b) => a.angle - b.angle);
      spreadRing(entries, tuning);
      for (const entry of entries) {
        for (const { route, end } of entry.routes) {
          if (!endpointOffsets.has(route.id)) endpointOffsets.set(route.id, {});
          endpointOffsets.get(route.id)[end] = entry.offset;
        }
      }
    }
  }

  prepare();

  function routeGeometry(route) {
    const fromCity = CITY_POINTS.get(route.a);
    const toCity = CITY_POINTS.get(route.b);
    const offsets = endpointOffsets.get(route.id);

    const startAngle = angleBetween(fromCity, toCity);
    const endAngle = angleBetween(toCity, fromCity);
    const dx = Math.cos(startAngle);
    const dy = Math.sin(startAngle);
    const perp = { x: -dy, y: dx };

    const ax = fromCity.x + dx * tuning.trim + perp.x * offsets.a;
    const ay = fromCity.y + dy * tuning.trim + perp.y * offsets.a;
    const bx = toCity.x + Math.cos(endAngle) * tuning.trim - perp.x * offsets.b;
    const by = toCity.y + Math.sin(endAngle) * tuning.trim - perp.y * offsets.b;

    const chord = Math.hypot(bx - ax, by - ay) || 1;
    const lane = route.pairId ? (route.lane === 0 ? -tuning.lane : tuning.lane) : 0;
    // Alcune tratte (es. il traghetto Palermo–Smirne) curvano per seguire il
    // mare ed evitare le città che la linea retta attraverserebbe.
    const bend = route.bend ?? 0;
    const bowX = perp.x * chord * bend;
    const bowY = perp.y * chord * bend;

    const p0 = { x: ax, y: ay };
    const p1 = {
      x: ax + dx * chord * 0.33 + perp.x * lane * 1.33 + bowX,
      y: ay + dy * chord * 0.33 + perp.y * lane * 1.33 + bowY,
    };
    const p2 = {
      x: bx - dx * chord * 0.33 + perp.x * lane * 1.33 + bowX,
      y: by - dy * chord * 0.33 + perp.y * lane * 1.33 + bowY,
    };
    const p3 = { x: bx, y: by };

    const samples = sampleCurve(p0, p1, p2, p3);
    const usable = samples[samples.length - 1].length;
    // L'inset allarga i margini ai due capi della tratta. Se la tratta è corta
    // si riduce prima l'inset, poi (solo se serve) la larghezza dei vagoni.
    const inset = Math.min(
      tuning.carInset,
      Math.max(
        0,
        (usable - route.length * tuning.minCarWidth - (route.length - 1) * tuning.carGap) / 2,
      ),
    );
    const carWidth = Math.max(
      tuning.minCarWidth,
      Math.min(
        tuning.maxCarWidth,
        (usable - 2 * inset - (route.length - 1) * tuning.carGap) / route.length,
      ),
    );
    const total = route.length * carWidth + (route.length - 1) * tuning.carGap;
    const lead = (usable - 2 * inset - total) / 2;
    const cars = [];
    for (let index = 0; index < route.length; index++) {
      const along = inset + lead + carWidth / 2 + index * (carWidth + tuning.carGap);
      const car = pointAtLength(samples, along, p0, p1, p2, p3);
      cars.push({ ...car, width: carWidth, height: BAND_H });
    }

    // Con un solo vagone inizio e fine della banda coinciderebbero con il
    // centro dell'unico vagone: il tracciato avrebbe lunghezza zero e la
    // pista trasparente dei clic non sarebbe più raggiungibile. In quel caso
    // la banda va dagli estremi del vagone.
    const bandStart =
      cars.length === 1
        ? pointAtLength(samples, inset + lead, p0, p1, p2, p3).t
        : cars[0].t;
    const bandEnd =
      cars.length === 1
        ? pointAtLength(samples, inset + lead + total, p0, p1, p2, p3).t
        : cars[cars.length - 1].t;
    const bandCurve = subCurve(p0, p1, p2, p3, bandStart, bandEnd);
    const bandPoints = [];
    for (let step = 0; step <= 16; step++) {
      bandPoints.push(
        cubicPoint(bandCurve[0], bandCurve[1], bandCurve[2], bandCurve[3], step / 16),
      );
    }

    return {
      ax,
      ay,
      bx,
      by,
      p0,
      p1,
      p2,
      p3,
      path: `M ${ax.toFixed(1)} ${ay.toFixed(1)} C ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`,
      bandPoints,
      bandPath: `M ${bandPoints[0].x.toFixed(1)} ${bandPoints[0].y.toFixed(1)} ${bandPoints
        .slice(1)
        .map((point) => `L ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
        .join(' ')}`,
      usable,
      cars,
      carWidth,
      carHeight: BAND_H,
      midX: (ax + bx) / 2,
      midY: (ay + by) / 2,
    };
  }

  const ROUTE_GEOMETRY = new Map(def.routes.map((route) => [route.id, routeGeometry(route)]));

  return {
    CITY_POINTS,
    ROUTE_OFFSETS: endpointOffsets,
    ROUTE_GEOMETRY,
    routeGeometry,
  };
}

const geometryCache = new Map();

export function geometryFor(def) {
  let geometry = geometryCache.get(def.id);
  if (!geometry) {
    geometry = createGeometry(def);
    geometryCache.set(def.id, geometry);
  }
  return geometry;
}

const USA_GEOMETRY = geometryFor(USA);

// Alias storici della definizione USA: il client esistente non cambia.
export const CITY_POINTS = USA_GEOMETRY.CITY_POINTS;
export const ROUTE_OFFSETS = USA_GEOMETRY.ROUTE_OFFSETS;
export const ROUTE_GEOMETRY = USA_GEOMETRY.ROUTE_GEOMETRY;
export const routeGeometry = USA_GEOMETRY.routeGeometry;
