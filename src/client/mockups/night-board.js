import {
  BOARD,
  CITIES,
  PLAYER_COLORS,
  ROUTES,
  cityById,
} from '../../engine/data.js';
import { LAND_PATH, LAKES_PATH, STATES_PATH } from '../js/map-art.js';
import {
  BAND_H,
  CITY_POINTS,
  CITY_R,
  ROUTE_GEOMETRY,
} from '../js/route-geometry.js';

const W = BOARD.width;
const H = BOARD.height;

const PLAYER_HEX = new Map(PLAYER_COLORS.map((color) => [color.id, color.hex]));

// Versioni più luminose dei colori giocatore, per il fondo notturno.
const PLAYER_ROUTE = {
  red: '#f2645a',
  blue: '#55a6ef',
  green: '#63c979',
  yellow: '#f4d05a',
  black: '#a7b4b6',
};

const ROUTE_FILL = {
  purple: '#ad7fe0',
  white: '#f5eddb',
  blue: '#54a6ef',
  yellow: '#f2cc55',
  orange: '#f19152',
  black: '#6d7d80',
  red: '#f26459',
  green: '#63c979',
  grey: '#9db0b1',
};

const LABEL_POSITIONS = {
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
};

const players = [
  { id: 'p1', name: 'Enrico', colorId: 'red' },
  { id: 'p2', name: 'Anna', colorId: 'blue' },
];

// Rete dimostrativa: due giocatori, tratte doppie chiuse, qualche tratta libera.
const claims = {
  r009: 'p1',
  r013: 'p1',
  r017: 'p1',
  r025: 'p1',
  r057: 'p1',
  r008: 'p1',
  r072: 'p2',
  r079: 'p2',
  r081: 'p2',
  r094: 'p2',
  r096: 'p2',
  r098: 'p2',
};

const readyRoutes = new Set(['r030', 'r035']);

function round(value) {
  return Number(value.toFixed(1));
}

function isLight(hex) {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 140;
}

// Tratte libere leggermente smorzate: i treni dei giocatori restano il segno più forte.
function shade(hex, amount, base = '#0a1c23') {
  const parse = (value) => {
    const raw = value.replace('#', '');
    return [0, 2, 4].map((index) => parseInt(raw.slice(index, index + 2), 16));
  };
  const a = parse(hex);
  const b = parse(base);
  return `#${a
    .map((channel, index) =>
      Math.round(channel * (1 - amount) + b[index] * amount)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

function routeStatus(route) {
  const ownerId = claims[route.id];
  if (ownerId) {
    return { state: 'owned', owner: players.find((player) => player.id === ownerId) };
  }
  if (route.pairId) {
    const sibling = ROUTES.find(
      (candidate) => candidate.pairId === route.pairId && candidate.id !== route.id,
    );
    if (sibling && claims[sibling.id]) return { state: 'closed' };
  }
  return { state: 'free' };
}

function routeTitle(route, status) {
  const from = cityById(route.a)?.name ?? route.a;
  const to = cityById(route.b)?.name ?? route.b;
  const base = `${from}–${to} · ${route.length} ${route.length === 1 ? 'vagone' : 'vagoni'}`;
  if (status.state === 'owned') return `${base} · di ${status.owner.name}`;
  if (status.state === 'closed') return `${base} · chiusa (tratta doppia)`;
  return `${base} · libera`;
}

function connector(route, geo, color, opacity) {
  const from = CITY_POINTS.get(route.a);
  const to = CITY_POINTS.get(route.b);
  const first = geo.bandPoints[0];
  const last = geo.bandPoints[geo.bandPoints.length - 1];
  return `<g class="connectors" opacity="${opacity}">
    <line x1="${round(from.x)}" y1="${round(from.y)}" x2="${round(first.x)}" y2="${round(first.y)}" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>
    <line x1="${round(to.x)}" y1="${round(to.y)}" x2="${round(last.x)}" y2="${round(last.y)}" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>
  </g>`;
}

const SLOT_H = BAND_H - 1;

function slot(car, fill, ready) {
  const width = car.width;
  const height = SLOT_H;
  const light = isLight(fill);
  const stroke = light ? '#0b2329' : '#041015';
  const outline = ready
    ? `<rect x="${round(-width / 2 - 2.4)}" y="${round(-height / 2 - 2.4)}" width="${round(
        width + 4.8,
      )}" height="${round(height + 4.8)}" rx="2.4" fill="none" stroke="#fff8e8" stroke-width="1.4" stroke-dasharray="2 3" opacity=".85"/>`
    : '';
  return `<g class="slot" transform="translate(${round(car.x)} ${round(car.y)}) rotate(${round(
    car.angle,
  )})">
    ${outline}
    <rect x="${round(-width / 2)}" y="${round(-height / 2)}" width="${round(
      width,
    )}" height="${round(height)}" rx="1.6" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>
    <rect x="${round(-width / 2 + 1.6)}" y="${round(-height / 2 + 1.3)}" width="${round(
      width - 3.2,
    )}" height="1.6" rx=".8" fill="#ffffff" opacity=".16"/>
  </g>`;
}

function renderFree(route, geo, fill, ready) {
  const classes = ['route', 'is-free'];
  if (ready) classes.push('is-ready');
  const boardFill = ready ? fill : shade(fill, 0.18);
  const slots = geo.cars.map((car) => slot(car, boardFill, ready)).join('');
  return `<g class="${classes.join(' ')}" data-route-id="${route.id}">
    <title>${routeTitle(route, { state: 'free' })}</title>
    ${connector(route, geo, boardFill, ready ? 0.7 : 0.36)}
    <path class="route-glow" d="${geo.bandPath}" fill="none" stroke="${fill}" stroke-width="${
      BAND_H + 10
    }" stroke-linecap="round" opacity="${ready ? 0.24 : 0.06}"/>
    <path d="${geo.bandPath}" fill="none" stroke="#020c10" stroke-width="4.6" stroke-linecap="round" opacity=".9"/>
    <g class="slots">${slots}</g>
  </g>`;
}

function train(route, geo, car, fill, index) {
  const width = car.width - 0.8;
  const height = BAND_H + 1;
  const light = isLight(fill);
  const outline = light ? '#082026' : '#fff8ea';
  const window = light ? '#082026' : '#07181d';
  const wheel = light ? '#082026' : '#041015';
  const nose = Math.min(5.5, width * 0.18);
  const shape = `M ${round(-width / 2)} ${round(-height / 2)} L ${round(
    width / 2 - nose,
  )} ${round(-height / 2)} L ${round(width / 2)} ${round(-height / 2 + 3.6)} L ${round(
    width / 2,
  )} ${round(height / 2)} L ${round(-width / 2)} ${round(height / 2)} Z`;
  const blackRim = `<path d="${shape}" fill="${fill}" stroke="#020b0e" stroke-width="4.6" stroke-linejoin="round"/>`;
  const body = `<path d="${shape}" fill="${fill}" stroke="${outline}" stroke-width="1.6" stroke-linejoin="round"/>`;
  const roof = `<rect x="${round(-width / 2 + 2)}" y="${round(-height / 2 + 1.4)}" width="${round(
    width - 4,
  )}" height="2.1" rx="1.05" fill="#ffffff" opacity=".3"/>`;
  const undercarriage = `<rect x="${round(-width / 2 + 1.6)}" y="${round(
    height / 2 - 3.3,
  )}" width="${round(width - 3.2)}" height="2.4" rx="1.2" fill="${wheel}" opacity=".52"/>`;
  const windows =
    width >= 26
      ? `<rect x="${round(-width * 0.38)}" y="${round(-height * 0.15)}" width="${round(
          width * 0.18,
        )}" height="4.4" rx="1.2" fill="${window}" opacity=".96"/>
         <rect x="${round(-width * 0.09)}" y="${round(-height * 0.15)}" width="${round(
           width * 0.18,
         )}" height="4.4" rx="1.2" fill="${window}" opacity=".96"/>
         <rect x="${round(width * 0.2)}" y="${round(-height * 0.15)}" width="${round(
           width * 0.12,
         )}" height="4.4" rx="1.2" fill="${window}" opacity=".96"/>`
      : `<rect x="${round(-width * 0.3)}" y="${round(-height * 0.15)}" width="${round(
          width * 0.24,
        )}" height="4.4" rx="1.2" fill="${window}" opacity=".96"/>
         <rect x="${round(width * 0.06)}" y="${round(-height * 0.15)}" width="${round(
           width * 0.24,
         )}" height="4.4" rx="1.2" fill="${window}" opacity=".96"/>`;
  const wheels = `<circle cx="${round(-width * 0.27)}" cy="${round(
    height / 2 - 2.1,
  )}" r="1.65" fill="${wheel}"/>
    <circle cx="${round(width * 0.27)}" cy="${round(height / 2 - 2.1)}" r="1.65" fill="${wheel}"/>`;
  const locomotive =
    index === 0
      ? `<rect x="${round(width * 0.1)}" y="${round(-height / 2 - 2.4)}" width="3" height="3" rx=".8" fill="${outline}" opacity=".9"/>
         <circle cx="${round(width / 2 - 3.4)}" cy="${round(-height / 2 + 4.3)}" r="1.8" fill="#ffe9a8" stroke="#4a360c" stroke-width=".6"/>`
      : '';
  const tail =
    index === geo.cars.length - 1
      ? `<circle cx="${round(-width / 2 + 2.8)}" cy="${round(-height / 2 + 4.3)}" r="1.5" fill="#ff6a5b" stroke="#3d0b08" stroke-width=".5"/>`
      : '';
  return `<g class="car" transform="translate(${round(car.x)} ${round(car.y)}) rotate(${round(
    car.angle,
  )})">
    ${blackRim}
    ${body}
    ${roof}
    ${undercarriage}
    ${windows}
    ${wheels}
    ${locomotive}
    ${tail}
  </g>`;
}

function renderOwned(route, geo, fill, owner) {
  const cars = geo.cars.map((car, index) => train(route, geo, car, fill, index)).join('');
  return `<g class="route is-owned" data-route-id="${route.id}">
    <title>${routeTitle(route, { state: 'owned', owner })}</title>
    ${connector(route, geo, fill, 0.72)}
    <path class="owned-glow" d="${geo.bandPath}" fill="none" stroke="${fill}" stroke-width="${
      BAND_H + 16
    }" stroke-linecap="round" opacity=".32"/>
    <path d="${geo.bandPath}" fill="none" stroke="#020c10" stroke-width="5" stroke-linecap="round" opacity=".95"/>
    <path d="${geo.bandPath}" fill="none" stroke="${fill}" stroke-width="2" stroke-linecap="round" opacity=".35"/>
    <g class="train" filter="url(#trainShadow)">${cars}</g>
  </g>`;
}

function renderClosed(route, geo) {
  const from = CITY_POINTS.get(route.a);
  const to = CITY_POINTS.get(route.b);
  const centerX = (from.x + to.x) / 2;
  const centerY = (from.y + to.y) / 2;
  const outwardX = geo.midX - centerX;
  const outwardY = geo.midY - centerY;
  const outwardLength = Math.hypot(outwardX, outwardY) || 1;
  const markerX = geo.midX + (outwardX / outwardLength) * 4;
  const markerY = geo.midY + (outwardY / outwardLength) * 4;
  return `<g class="route is-closed" data-route-id="${route.id}">
    <title>${routeTitle(route, { state: 'closed' })}</title>
    <path d="${geo.bandPath}" fill="none" stroke="#7f9497" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="4 6" opacity=".48"/>
    <g transform="translate(${round(markerX)} ${round(markerY)})">
      <circle r="6" fill="#0a2027" fill-opacity=".82" stroke="#7f9497" stroke-opacity=".4"/>
      <path d="M-2.2 -2.2 2.2 2.2M2.2 -2.2-2.2 2.2" stroke="#b8c9c9" stroke-width="1.4" stroke-linecap="round"/>
    </g>
  </g>`;
}

function renderRoute(route) {
  const status = routeStatus(route);
  const geo = ROUTE_GEOMETRY.get(route.id);
  const fill =
    status.state === 'owned'
      ? PLAYER_ROUTE[status.owner.colorId] ?? PLAYER_HEX.get(status.owner.colorId)
      : ROUTE_FILL[route.color];

  if (status.state === 'closed') return renderClosed(route, geo);
  if (status.state === 'owned') return renderOwned(route, geo, fill, status.owner);
  return renderFree(route, geo, fill, readyRoutes.has(route.id));
}

function renderCityNode(city) {
  const point = CITY_POINTS.get(city.id);
  return `<g class="city">
    <circle class="city-halo" cx="${round(point.x)}" cy="${round(point.y)}" r="18"/>
    <circle class="city-ring" cx="${round(point.x)}" cy="${round(point.y)}" r="${CITY_R}"/>
    <circle class="city-core" cx="${round(point.x)}" cy="${round(point.y)}" r="4.6"/>
  </g>`;
}

function renderCityLabel(city) {
  const point = CITY_POINTS.get(city.id);
  const label = LABEL_POSITIONS[city.id] ?? { dx: 14, dy: 4, anchor: 'start' };
  return `<text class="city-label" data-city-id="${city.id}" x="${round(
    point.x + label.dx,
  )}" y="${round(point.y + label.dy)}" text-anchor="${label.anchor}">${city.name}</text>`;
}

const ROUTE_SEGMENTS = [];
const ROUTE_BANDS = [];
for (const route of ROUTES) {
  const geo = ROUTE_GEOMETRY.get(route.id);
  const xs = geo.bandPoints.map((point) => point.x);
  const ys = geo.bandPoints.map((point) => point.y);
  ROUTE_BANDS.push({
    route,
    points: geo.bandPoints,
    bounds: { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) },
  });
  for (let index = 0; index < geo.bandPoints.length - 1; index++) {
    ROUTE_SEGMENTS.push({ a: geo.bandPoints[index], b: geo.bandPoints[index + 1] });
  }
  const from = CITY_POINTS.get(route.a);
  const to = CITY_POINTS.get(route.b);
  ROUTE_SEGMENTS.push({ a: from, b: geo.bandPoints[0] });
  ROUTE_SEGMENTS.push({ a: to, b: geo.bandPoints[geo.bandPoints.length - 1] });
}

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

function labelCandidates(city, width) {
  const point = CITY_POINTS.get(city.id);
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
        list.push({ x, y, anchor, radius, angle });
      }
    }
  }
  return list;
}

function labelRadiusCost(radius) {
  if (radius <= 40) return radius * 0.5;
  return 40 * 0.5 + (radius - 40) * 5;
}

function placeCityLabels() {
  const group = board.querySelector('.city-labels');
  if (!group) return;
  const labels = [...group.querySelectorAll('.city-label')];
  const entries = labels.map((element) => {
    const city = CITIES.find((candidate) => candidate.id === element.dataset.cityId);
    const textWidth = Math.max(28, element.getComputedTextLength() + 8);
    return { element, city, textWidth };
  });

  const incidence = new Map(CITIES.map((city) => [city.id, 0]));
  for (const route of ROUTES) {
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
  const entriesToPlace = [...entries];

  const scoreCandidate = (entry, candidate, box, others) => {
    let cost = labelRadiusCost(candidate.radius);
    const preferred = LABEL_POSITIONS[entry.city.id] ?? { dx: 14, dy: 4 };
    const preferredAngle = Math.atan2(preferred.dy, preferred.dx);
    let difference = Math.abs(candidate.angle - preferredAngle);
    difference = Math.min(difference, Math.PI * 2 - difference);
    cost += difference * 2.6;

    if (box.left < 8 || box.right > W - 8 || box.top < 8 || box.bottom > H - 8) {
      cost += 40000;
    }

    let routeCost = 0;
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
      if (penetration > 0) routeCost += penetration * 3000 + 800;
    }
    cost += routeCost;

    const ownPoint = CITY_POINTS.get(entry.city.id);
    if (boxIntersectsCircle(box, ownPoint.x, ownPoint.y, CITY_R + 10)) cost += 9000;

    let nodeHits = 0;
    for (const city of CITIES) {
      if (city.id === entry.city.id) continue;
      const point = CITY_POINTS.get(city.id);
      if (boxIntersectsCircle(box, point.x, point.y, CITY_R + 4)) nodeHits++;
    }
    cost += nodeHits * 9000;

    let labelHits = 0;
    for (const other of others) {
      if (boxesOverlap(box, other.box, 5)) labelHits++;
    }
    cost += labelHits * 40000;
    return cost;
  };

  const bestFor = (entry) => {
    let best = null;
    for (const candidate of labelCandidates(entry.city, entry.textWidth)) {
      const box = labelBox(candidate.x, candidate.y, candidate.anchor, entry.textWidth, 1);
      const cost = scoreCandidate(entry, candidate, box, placed);
      if (!best || cost < best.cost) best = { ...candidate, box, cost };
    }
    return best;
  };

  for (const entry of entriesToPlace) {
    const best = bestFor(entry);
    chosen.set(entry.city.id, { entry, best });
    placed.push({ cityId: entry.city.id, box: best.box });
  }

  for (let pass = 0; pass < 8; pass++) {
    for (const entry of entriesToPlace) {
      const current = chosen.get(entry.city.id);
      const index = placed.findIndex((item) => item.cityId === entry.city.id);
      const removed = placed.splice(index, 1)[0];
      const best = bestFor(entry);
      const currentCost = scoreCandidate(entry, current.best, removed.box, placed);
      if (best.cost < currentCost - 1) {
        chosen.set(entry.city.id, { entry, best });
        placed.push({ cityId: entry.city.id, box: best.box });
      } else {
        placed.push(removed);
      }
    }
  }

  const leaders = board.querySelector('.city-leaders');
  if (leaders) leaders.innerHTML = '';

  for (const { entry, best } of chosen.values()) {
    entry.element.setAttribute('x', best.x.toFixed(1));
    entry.element.setAttribute('y', best.y.toFixed(1));
    entry.element.setAttribute('text-anchor', best.anchor);

    if (!leaders || best.radius < 44) continue;
    const point = CITY_POINTS.get(entry.city.id);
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
      `<line class="city-leader" x1="${round(startX)}" y1="${round(startY)}" x2="${round(
        endX,
      )}" y2="${round(endY)}"/>`,
    );
  }

  window.__labelDebug = [...chosen.values()].map(({ entry, best }) => ({
    id: entry.city.id,
    name: entry.city.name,
    width: entry.textWidth,
    best,
  }));
  group.classList.add('is-placed');
  leaders?.classList.add('is-placed');
}

function renderCompass() {
  return `<g class="compass" transform="translate(66 82)" aria-hidden="true">
    <circle r="27" fill="none" stroke="#2c565d" stroke-width="1.2" opacity=".85"/>
    <circle r="20" fill="none" stroke="#2c565d" stroke-width="1" opacity=".45"/>
    <path d="M0-20 5.4 0 0 6-5.4 0Z" fill="#e2b34a"/>
    <path d="M0 20 5.4 0 0-6-5.4 0Z" fill="#d9e8e5" opacity=".38"/>
    <path d="M20 0 0 5.4-6 0 0-5.4Z" fill="#d9e8e5" opacity=".22"/>
    <path d="M-20 0 0 5.4 6 0 0-5.4Z" fill="#d9e8e5" opacity=".22"/>
    <text y="-35" text-anchor="middle" fill="#d9e8e5" opacity=".55" font-size="9" font-weight="700" letter-spacing=".2em" style="font-family:Inter,sans-serif">N</text>
  </g>`;
}

const trainShadow = `<filter id="trainShadow" x="-25%" y="-25%" width="150%" height="160%">
  <feDropShadow dx="0" dy="1.7" stdDeviation="1.2" flood-color="#000000" flood-opacity=".6"/>
</filter>`;

const routeGroups = { closed: [], free: [], owned: [] };
for (const route of ROUTES) routeGroups[routeStatus(route).state].push(renderRoute(route));
const routes = [...routeGroups.closed, ...routeGroups.free, ...routeGroups.owned].join('');
const cityNodes = CITIES.map(renderCityNode).join('');
const cityLabels = CITIES.map(renderCityLabel).join('');

const svg = `<svg class="board-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Tabellone degli Stati Uniti in stile transit notturna">
  <defs>
    <linearGradient id="ocean" x1="0" y1="0" x2="0.25" y2="1">
      <stop offset="0" stop-color="#071b24"/>
      <stop offset="0.55" stop-color="#05161e"/>
      <stop offset="1" stop-color="#030e14"/>
    </linearGradient>
    <linearGradient id="land" x1="0" y1="0" x2="0.2" y2="1">
      <stop offset="0" stop-color="#12313a"/>
      <stop offset="0.6" stop-color="#0d2831"/>
      <stop offset="1" stop-color="#0a222a"/>
    </linearGradient>
    <pattern id="dots" width="44" height="44" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1" fill="#2d5d63" opacity=".4"/>
    </pattern>
    <pattern id="grid" width="100" height="100" patternUnits="userSpaceOnUse">
      <path d="M100 0H0V100" fill="none" stroke="#1a4046" stroke-width="1" opacity=".45"/>
    </pattern>
    <radialGradient id="vignette" cx="50%" cy="45%" r="72%">
      <stop offset="0.55" stop-color="#02090c" stop-opacity="0"/>
      <stop offset="1" stop-color="#02090c" stop-opacity=".6"/>
    </radialGradient>
    <filter id="landShadow" x="-10%" y="-10%" width="120%" height="130%">
      <feDropShadow dx="0" dy="-10" stdDeviation="14" flood-color="#000000" flood-opacity=".55"/>
    </filter>
    ${trainShadow}
  </defs>

  <rect width="${W}" height="${H}" fill="url(#ocean)"/>
  <rect width="${W}" height="${H}" fill="url(#dots)"/>
  <rect width="${W}" height="${H}" fill="url(#grid)"/>

  <g transform="translate(0 ${H}) scale(1 -1)">
    <g filter="url(#landShadow)">
      <path d="${LAND_PATH}" fill="url(#land)" stroke="#2b5c63" stroke-width="1.4"/>
    </g>
    <path d="${STATES_PATH}" fill="none" stroke="#2a4b50" stroke-opacity=".55" stroke-width="1"/>
    <path d="${LAKES_PATH}" fill="#04151b" stroke="#27555c" stroke-opacity=".85" stroke-width="1"/>
  </g>

  <rect width="${W}" height="${H}" fill="url(#vignette)"/>

  ${renderCompass()}
  <text x="66" y="146" text-anchor="middle" fill="#d9e8e5" opacity=".3" font-size="8" font-weight="700" letter-spacing=".3em" style="font-family:Inter,sans-serif">STATI UNITI</text>

  <g class="routes">${routes}</g>
  <g class="city-leaders"></g>
  <g class="cities">${cityNodes}</g>
  <g class="city-labels">${cityLabels}</g>
</svg>`;

const board = document.getElementById('board');
if (board) {
  board.innerHTML = svg;
  const runPlacement = () => {
    try {
      placeCityLabels();
    } catch (error) {
      console.error(error);
      board.querySelector('.city-labels')?.classList.add('is-placed');
    }
  };
  if (document.fonts?.ready) document.fonts.ready.then(runPlacement);
  else runPlacement();
}
