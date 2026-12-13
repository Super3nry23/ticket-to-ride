import { USA } from '../../engine/games/usa.js';
import { BAND_H, CITY_R, geometryFor } from './route-geometry.js';

// Posizione preferita delle etichette: solo un suggerimento per il punteggio,
// il posizionamento effettivo evita tratte, nodi e altre etichette.
const LABEL_SUGGESTIONS = {
  usa: {
    vancouver: { dx: -14, dy: -12, anchor: 'end' },
    seattle: { dx: -14, dy: 4, anchor: 'end' },
    portland: { dx: 14, dy: 8, anchor: 'start' },
    'san-francisco': { dx: 14, dy: 4, anchor: 'start' },
    'los-angeles': { dx: 14, dy: 2, anchor: 'start' },
    'las-vegas': { dx: 14, dy: -2, anchor: 'start' },
    phoenix: { dx: 14, dy: 2, anchor: 'start' },
    'el-paso': { dx: 0, dy: -18, anchor: 'middle' },
    'santa-fe': { dx: 14, dy: 4, anchor: 'start' },
    'salt-lake-city': { dx: 14, dy: 8, anchor: 'start' },
    helena: { dx: 0, dy: -18, anchor: 'middle' },
    calgary: { dx: 0, dy: -18, anchor: 'middle' },
    winnipeg: { dx: 0, dy: -18, anchor: 'middle' },
    duluth: { dx: 0, dy: -18, anchor: 'middle' },
    'sault-ste-marie': { dx: 14, dy: 18, anchor: 'start' },
    toronto: { dx: -14, dy: 16, anchor: 'end' },
    montreal: { dx: 0, dy: 24, anchor: 'middle' },
    boston: { dx: -14, dy: -10, anchor: 'end' },
    'new-york': { dx: 14, dy: 2, anchor: 'start' },
    washington: { dx: 14, dy: 4, anchor: 'start' },
    pittsburgh: { dx: 0, dy: 22, anchor: 'middle' },
    charleston: { dx: 14, dy: 4, anchor: 'start' },
    raleigh: { dx: 14, dy: 4, anchor: 'start' },
    atlanta: { dx: 14, dy: 4, anchor: 'start' },
    nashville: { dx: 0, dy: -18, anchor: 'middle' },
    miami: { dx: 0, dy: -18, anchor: 'middle' },
    'new-orleans': { dx: 14, dy: -8, anchor: 'start' },
    houston: { dx: 0, dy: -18, anchor: 'middle' },
    dallas: { dx: 0, dy: 22, anchor: 'middle' },
    'little-rock': { dx: 14, dy: 4, anchor: 'start' },
    chicago: { dx: 14, dy: 0, anchor: 'start' },
    'st-louis': { dx: 14, dy: 14, anchor: 'start' },
    'kansas-city': { dx: -14, dy: -8, anchor: 'end' },
    omaha: { dx: -14, dy: 4, anchor: 'end' },
    'oklahoma-city': { dx: -14, dy: 4, anchor: 'end' },
    denver: { dx: 0, dy: -18, anchor: 'middle' },
  },
};

// Posizioni fisse per le etichette dell'Europa che il punteggio automatico
// sposterebbe sopra le tratte: sono state scelte a mano e vanno rispettate.
const FIXED_LABEL_POSITIONS = {
  europe: {
    amsterdam: { x: 393.3, y: 265.3, anchor: 'middle' },
    smolensk: { x: 1103.7, y: 211.1, anchor: 'middle' },
    munchen: { x: 632, y: 477.5, anchor: 'start' },
    venezia: { x: 568.5, y: 548.3, anchor: 'end' },
    zagrab: { x: 674.3, y: 565.9, anchor: 'middle' },
    marseille: { x: 446.8, y: 626.7, anchor: 'start' },
    angora: { x: 1129.8, y: 730.5, anchor: 'middle' },
    erzurum: { x: 1350.4, y: 736.5, anchor: 'middle' },
    smyrna: { x: 991.3, y: 775.5, anchor: 'middle' },
  },
};

function pointSegmentDistance(point, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(point.x - a.x, point.y - a.y);
  let t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t));
}

function distancePointToBox(point, box) {
  const dx = Math.max(box.left - point.x, 0, point.x - box.right);
  const dy = Math.max(box.top - point.y, 0, point.y - box.bottom);
  return Math.hypot(dx, dy);
}

function distanceBoxToSegment(box, a, b) {
  if (segmentIntersectsBox(a, b, box)) return 0;
  const corners = [
    { x: box.left, y: box.top },
    { x: box.right, y: box.top },
    { x: box.right, y: box.bottom },
    { x: box.left, y: box.bottom },
  ];
  let distance = Math.min(distancePointToBox(a, box), distancePointToBox(b, box));
  for (const corner of corners) {
    distance = Math.min(distance, pointSegmentDistance(corner, a, b));
  }
  return distance;
}

function distanceBoxToBand(box, points) {
  let distance = Infinity;
  for (let index = 0; index < points.length - 1; index++) {
    distance = Math.min(distance, distanceBoxToSegment(box, points[index], points[index + 1]));
    if (distance === 0) return 0;
  }
  return distance;
}

function segmentIntersectsBox(a, b, box) {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const p = [-dx, dx, -dy, dy];
  const q = [a.x - box.left, box.right - a.x, a.y - box.top, box.bottom - a.y];
  for (let index = 0; index < 4; index++) {
    if (Math.abs(p[index]) < 1e-9) {
      if (q[index] < 0) return false;
    } else {
      const ratio = q[index] / p[index];
      if (p[index] < 0) {
        if (ratio > t1) return false;
        if (ratio > t0) t0 = ratio;
      } else {
        if (ratio < t0) return false;
        if (ratio < t1) t1 = ratio;
      }
    }
  }
  return true;
}

function labelBox(x, y, anchor, width, pad = 0) {
  let left;
  let right;
  if (anchor === 'start') {
    left = x;
    right = x + width;
  } else if (anchor === 'end') {
    left = x - width;
    right = x;
  } else {
    left = x - width / 2;
    right = x + width / 2;
  }
  return {
    left: left - pad,
    right: right + pad,
    top: y - 12 - pad,
    bottom: y + 5 + pad,
  };
}

function boxIntersectsCircle(box, cx, cy, radius) {
  const x = Math.max(box.left, Math.min(cx, box.right));
  const y = Math.max(box.top, Math.min(cy, box.bottom));
  return Math.hypot(cx - x, cy - y) < radius;
}

function boxesOverlap(a, b, pad) {
  return !(
    a.right + pad < b.left ||
    b.right + pad < a.left ||
    a.bottom + pad < b.top ||
    b.bottom + pad < a.top
  );
}

function labelRadiusCost(radius) {
  if (radius <= 40) return radius * 0.5;
  return 40 * 0.5 + (radius - 40) * 5;
}

export function createLabelEngine(def, geometry) {
  const W = def.board.width;
  const H = def.board.height;
  const { CITY_POINTS, ROUTE_GEOMETRY } = geometry;
  const LABEL_POSITIONS = LABEL_SUGGESTIONS[def.id] ?? {};

  const ROUTE_BANDS = [];
  for (const route of def.routes) {
    const bandPoints = ROUTE_GEOMETRY.get(route.id).bandPoints;
    const xs = bandPoints.map((point) => point.x);
    const ys = bandPoints.map((point) => point.y);
    ROUTE_BANDS.push({
      route,
      points: bandPoints,
      bounds: {
        left: Math.min(...xs),
        right: Math.max(...xs),
        top: Math.min(...ys),
        bottom: Math.max(...ys),
      },
    });
  }

  let cachedLabelLayout = null;
  const candidateCache = new Map();

  function computeLabelLayout(labels) {
    const entries = labels.map((element) => {
      const city = def.cities.find((candidate) => candidate.id === element.dataset.cityId);
      const textWidth = Math.max(28, element.getComputedTextLength() + 8);
      return { element, city, textWidth };
    });

    const incidence = new Map(def.cities.map((city) => [city.id, 0]));
    for (const route of def.routes) {
      incidence.set(route.a, incidence.get(route.a) + 1);
      incidence.set(route.b, incidence.get(route.b) + 1);
    }
    entries.sort(
      (a, b) =>
        incidence.get(b.city.id) - incidence.get(a.city.id) ||
        b.textWidth - a.textWidth,
    );

    const placed = [];
    const chosen = new Map();

    const scoreCandidate = (candidate, others) => {
      let cost = candidate.base;
      let labelHits = 0;
      for (const other of others) {
        if (boxesOverlap(candidate.box, other.box, 5)) labelHits++;
      }
      cost += labelHits * 40000;
      return cost;
    };

    const bestFor = (entry) => {
      const point = CITY_POINTS.get(entry.city.id);
      let best = null;
      let fallback = null;
      for (const candidate of candidatesFor(entry)) {
        const cost = scoreCandidate(candidate, placed);
        if (!best || cost < best.cost) best = { ...candidate, cost };
        // Esclusione netta: l'etichetta non deve coprire il proprio nodo.
        if (!boxIntersectsCircle(candidate.box, point.x, point.y, CITY_R + 10)) {
          if (!fallback || cost < fallback.cost) fallback = { ...candidate, cost };
        }
      }
      return fallback ?? best;
    };

    for (const entry of entries) {
      const best = bestFor(entry);
      chosen.set(entry.city.id, { entry, best });
      placed.push({ cityId: entry.city.id, box: best.box });
    }

    // Due passate di rifinitura bastano: con i costi statici precalcolati la
    // differenza rispetto alle otto passate precedenti è impercettibile.
    for (let pass = 0; pass < 2; pass++) {
      let changed = false;
      for (const entry of entries) {
        const current = chosen.get(entry.city.id);
        const index = placed.findIndex((item) => item.cityId === entry.city.id);
        const removed = placed.splice(index, 1)[0];
        const best = bestFor(entry);
        const currentCost = scoreCandidate(current.best, placed);
        if (best.cost < currentCost - 1) {
          chosen.set(entry.city.id, { entry, best });
          placed.push({ cityId: entry.city.id, box: best.box });
          changed = true;
        } else {
          placed.push(removed);
        }
      }
      if (!changed) break;
    }

    const fixedFor = (entry) => {
      const fixed = FIXED_LABEL_POSITIONS[def.id]?.[entry.city.id];
      if (!fixed) return null;
      const point = CITY_POINTS.get(entry.city.id);
      return {
        cityId: entry.city.id,
        x: fixed.x,
        y: fixed.y,
        anchor: fixed.anchor,
        radius: Math.hypot(fixed.x - point.x, fixed.y - point.y),
        box: labelBox(fixed.x, fixed.y, fixed.anchor, entry.textWidth, 1),
      };
    };

    return [...chosen.values()].map(
      ({ entry, best }) =>
        fixedFor(entry) ?? {
          cityId: entry.city.id,
          x: best.x,
          y: best.y,
          anchor: best.anchor,
          radius: best.radius,
          box: best.box,
        },
    );
  }

  function candidatesFor(entry) {
    const key = `${entry.city.id}:${entry.textWidth.toFixed(1)}`;
    const cached = candidateCache.get(key);
    if (cached) return cached;

    const point = CITY_POINTS.get(entry.city.id);
    const preferred = LABEL_POSITIONS[entry.city.id] ?? { dx: 14, dy: 4 };
    const preferredAngle = Math.atan2(preferred.dy, preferred.dx);
    const list = [];

    for (let degrees = 0; degrees < 360; degrees += 7.5) {
      const angle = (degrees * Math.PI) / 180;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const anchors = Math.abs(dx) > 0.2 ? ['start', 'end'] : ['middle'];
      for (const radius of [22, 28, 34, 40, 48, 56, 66, 78]) {
        const x = point.x + dx * radius;
        const y = point.y + dy * radius;
        for (const anchor of anchors) {
          const box = labelBox(x, y, anchor, entry.textWidth, 1);
          let difference = Math.abs(angle - preferredAngle);
          difference = Math.min(difference, Math.PI * 2 - difference);

          let base = labelRadiusCost(radius) + difference * 2.6;
          if (box.left < 8 || box.right > W - 8 || box.top < 8 || box.bottom > H - 8) {
            base += 40000;
          }

          for (const band of ROUTE_BANDS) {
            const bounds = band.bounds;
            if (
              box.right < bounds.left - BAND_H / 2 - 2 ||
              box.left > bounds.right + BAND_H / 2 + 2 ||
              box.bottom < bounds.top - BAND_H / 2 - 2 ||
              box.top > bounds.bottom + BAND_H / 2 + 2
            ) {
              continue;
            }
            const distance = distanceBoxToBand(box, band.points);
            const penetration = Math.max(0, BAND_H / 2 + 1.5 - distance);
            if (penetration > 0) base += penetration * 3000 + 800;
          }

          if (boxIntersectsCircle(box, point.x, point.y, CITY_R + 10)) base += 9000;

          let nodeHits = 0;
          for (const city of def.cities) {
            if (city.id === entry.city.id) continue;
            const other = CITY_POINTS.get(city.id);
            if (boxIntersectsCircle(box, other.x, other.y, CITY_R + 4)) nodeHits++;
          }
          base += nodeHits * 9000;

          list.push({ x, y, anchor, radius, angle, box, base });
        }
      }
    }

    candidateCache.set(key, list);
    return list;
  }

  function applyLabelLayout(root, labels, layout) {
    const group = root.querySelector('.city-labels');
    const byId = new Map(layout.map((item) => [item.cityId, item]));
    const leaders = root.querySelector('.city-leaders');
    if (leaders) leaders.innerHTML = '';

    for (const element of labels) {
      const best = byId.get(element.dataset.cityId);
      if (!best) continue;
      element.setAttribute('x', best.x.toFixed(1));
      element.setAttribute('y', best.y.toFixed(1));
      element.setAttribute('text-anchor', best.anchor);

      if (!leaders || best.radius < 44) continue;
      const point = CITY_POINTS.get(best.cityId);
      const box = best.box;
      const targetX = Math.max(box.left + 2, Math.min(point.x, box.right - 2));
      const targetY = Math.max(box.top + 2, Math.min(point.y, box.bottom - 2));
      const dx = targetX - point.x;
      const dy = targetY - point.y;
      const distance = Math.hypot(dx, dy);
      if (distance < CITY_R + 8) continue;
      const startX = point.x + (dx / distance) * (CITY_R + 1.5);
      const startY = point.y + (dy / distance) * (CITY_R + 1.5);
      const endX = targetX - (dx / distance) * 2.5;
      const endY = targetY - (dy / distance) * 2.5;
      leaders.insertAdjacentHTML(
        'beforeend',
        `<line class="city-leader" x1="${startX.toFixed(1)}" y1="${startY.toFixed(1)}" x2="${endX.toFixed(1)}" y2="${endY.toFixed(1)}"/>`,
      );
    }

    group.classList.add('is-placed');
    leaders?.classList.add('is-placed');
  }

  function placeCityLabels(root) {
    if (!root) return;
    const group = root.querySelector('.city-labels');
    if (!group) return;
    const labels = [...group.querySelectorAll('.city-label')];
    if (!labels.length) return;

    // La classe is-placed viene aggiunta PRIMA di qualsiasi lettura di stile:
    // così non esiste un frame dipinto con opacità 0 e il re-render non lampeggia.
    group.classList.add('is-placed');
    root.querySelector('.city-leaders')?.classList.add('is-placed');

    if (!cachedLabelLayout) cachedLabelLayout = computeLabelLayout(labels);
    applyLabelLayout(root, labels, cachedLabelLayout);
  }

  return { LABEL_POSITIONS, placeCityLabels };
}

const engineCache = new Map();

function labelEngineFor(def) {
  let engine = engineCache.get(def.id);
  if (!engine) {
    engine = createLabelEngine(def, geometryFor(def));
    engineCache.set(def.id, engine);
  }
  return engine;
}

export function placeCityLabels(root, def = USA) {
  labelEngineFor(def).placeCityLabels(root);
}

// Alias storico della definizione USA: il client esistente non cambia.
export const LABEL_POSITIONS = labelEngineFor(USA).LABEL_POSITIONS;
