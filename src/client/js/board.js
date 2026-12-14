import {
  COLOR_NAMES,
  PLAYER_COLORS,
} from '../../engine/data.js';
import { clientGame } from './games.js';
import { suggestPayment } from './payment.js';
import { esc } from './dom.js';
import { cardArtMarkup, cardBackSvg } from './card-art.js';
import {
  BAND_H,
  CITY_R,
  geometryFor,
} from './route-geometry.js';
import { placeCityLabels } from './board-labels.js';
import { TICKET_COLORS, ticketArc } from './ticket-layer.js';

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
  white: '#fffdf5',
  blue: '#54a6ef',
  yellow: '#f2cc55',
  orange: '#f19152',
  black: '#080e10',
  red: '#f26459',
  green: '#63c979',
  grey: '#aab9b9',
};

const SIBLINGS = new Map();
const LOCO_FILL = 'url(#locoRainbow)';

// Colori delle carte, per la capsula della galleria. Allineati a game-ui.js.
const CARD_HEX = {
  purple: '#7d4b9e',
  white: '#efe3c4',
  blue: '#2f6fb2',
  yellow: '#e0b528',
  orange: '#d97932',
  black: '#343432',
  red: '#c7443e',
  green: '#3e8b52',
  locomotive: '#283633',
  grey: '#98a39d',
};

// Capsula della galleria: pannello HTML dentro l'SVG, ancorato alla tratta.
const CAPSULE = {
  width: 320,
  height: 184,
  gap: 30,
  clampX: 160,
};

function siblingsFor(def) {
  let siblings = SIBLINGS.get(def.id);
  if (!siblings) {
    siblings = new Map();
    for (const route of def.routes) {
      if (!route.pairId) continue;
      if (!siblings.has(route.pairId)) siblings.set(route.pairId, []);
      siblings.get(route.pairId).push(route);
    }
    SIBLINGS.set(def.id, siblings);
  }
  return siblings;
}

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

function ownerOf(view, route) {
  return view.routes[route.id] ? view.players.find((p) => p.id === view.routes[route.id]) : null;
}

function routeStatus(view, route, hand, siblings) {
  const owner = ownerOf(view, route);
  if (owner) return { state: 'owned', owner, free: false, affordable: false };
  let closedReason = null;
  if (route.pairId) {
    const sibling = (siblings.get(route.pairId) ?? []).find((r) => r.id !== route.id);
    const siblingOwner = sibling ? ownerOf(view, sibling) : null;
    if (siblingOwner && view.rules.doubleRoutesClosed) closedReason = 'count';
    else if (siblingOwner && view.you?.id === siblingOwner.id) closedReason = 'own';
  }
  if (closedReason) {
    return { state: 'closed', reason: closedReason, owner: null, free: false, affordable: false };
  }
  const affordable = Boolean(hand && suggestPayment(route, hand));
  return { state: 'free', owner: null, free: true, affordable };
}

function routeTitle(view, route, status, def) {
  const from = def.cityById(route.a)?.name ?? route.a;
  const to = def.cityById(route.b)?.name ?? route.b;
  const color = COLOR_NAMES[route.color] ?? route.color;
  const kind = route.type === 'tunnel' ? ' · galleria' : route.type === 'ferry' ? ' · traghetto' : '';
  const loco = route.locoSpaces ? ` · ${route.locoSpaces} ${route.locoSpaces === 1 ? 'locomotiva obbligatoria' : 'locomotive obbligatorie'}` : '';
  const base = `${from}–${to} · ${route.length} ${route.length === 1 ? 'vagone' : 'vagoni'} · ${color}${kind}${loco}`;
  if (status.state === 'owned') return `${base} · di ${status.owner.name}`;
  if (status.state === 'closed') {
    return status.reason === 'own'
      ? `${base} · chiusa (hai già l'altra tratta doppia)`
      : `${base} · chiusa (tratta doppia, 2–3 giocatori)`;
  }
  if (!status.affordable) return `${base} · carte insufficienti`;
  return `${base} · occupabile`;
}

function connector(route, geo, points, color, opacity) {
  const from = points.get(route.a);
  const to = points.get(route.b);
  const first = geo.bandPoints[0];
  const last = geo.bandPoints[geo.bandPoints.length - 1];
  return `<g class="connectors" opacity="${opacity}">
    <line x1="${round(from.x)}" y1="${round(from.y)}" x2="${round(first.x)}" y2="${round(first.y)}" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>
    <line x1="${round(to.x)}" y1="${round(to.y)}" x2="${round(last.x)}" y2="${round(last.y)}" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>
  </g>`;
}

const SLOT_H = BAND_H - 1;

// Le gallerie del gioco originale sono vagoni a capsula con bordo nero e
// un condotto chiaro al centro: una sagoma diversa, non un alone sulla tratta.
function tunnelBore(width, height, contrast) {
  const boreWidth = Math.max(6, width * 0.42);
  const boreHeight = height * 0.5;
  return `<rect x="${round(-boreWidth / 2)}" y="${round(-boreHeight / 2)}" width="${round(
    boreWidth,
  )}" height="${round(boreHeight)}" rx="${round(boreHeight / 2)}" fill="${contrast}" opacity=".82"/>`;
}

function slot(car, fill, ready, { loco = false, tunnel = false, rim = null } = {}) {
  const width = car.width;
  const height = SLOT_H;
  const paint = loco ? LOCO_FILL : fill;
  const light = !loco && isLight(fill);
  const radius = tunnel ? height / 2 : 1.6;
  const rimWidth = tunnel ? 3.4 : 1.4;
  const stroke = tunnel
    ? rim ?? (light ? '#020b0e' : '#c9d6d3')
    : rim ?? (light ? '#0b2329' : '#041015');
  const inset = tunnel ? 2.6 : 2.4;
  const outline = ready
    ? `<rect x="${round(-width / 2 - inset)}" y="${round(-height / 2 - inset)}" width="${round(
        width + inset * 2,
      )}" height="${round(height + inset * 2)}" rx="${round(radius + inset)}" fill="none" stroke="#fff8e8" stroke-width="1.4" stroke-dasharray="2 3" opacity=".85"/>`
    : '';
  return `<g class="slot${loco ? ' slot--loco' : ''}${tunnel ? ' slot--tunnel' : ''}" transform="translate(${round(
    car.x,
  )} ${round(car.y)}) rotate(${round(car.angle)})">
    ${outline}
    <rect x="${round(-width / 2)}" y="${round(-height / 2)}" width="${round(
      width,
    )}" height="${round(height)}" rx="${round(radius)}" fill="${paint}" stroke="${stroke}" stroke-width="${rimWidth}"/>
    <rect x="${round(-width / 2 + 1.8)}" y="${round(-height / 2 + 1.3)}" width="${round(
      width - 3.6,
    )}" height="1.6" rx=".8" fill="#ffffff" opacity=".16"/>
    ${tunnel ? tunnelBore(width, height, light ? '#0a1416' : '#f6ecd6') : ''}
  </g>`;
}

function train(geo, car, fill, index, { loco = false, tunnel = false } = {}) {
  const width = car.width - 0.8;
  const height = BAND_H + 1;
  const paint = loco ? LOCO_FILL : fill;
  const light = !loco && isLight(fill);
  const outline = light ? '#082026' : '#fff8ea';
  const window = light ? '#082026' : '#07181d';
  const wheel = light ? '#082026' : '#041015';
  const nose = Math.min(5.5, width * 0.18);
  const shape = `M ${round(-width / 2)} ${round(-height / 2)} L ${round(
    width / 2 - nose,
  )} ${round(-height / 2)} L ${round(width / 2)} ${round(-height / 2 + 3.6)} L ${round(
    width / 2,
  )} ${round(height / 2)} L ${round(-width / 2)} ${round(height / 2)} Z`;
  const radius = round(height / 2);
  const rect = (stroke, strokeWidth) =>
    `<rect x="${round(-width / 2)}" y="${round(-height / 2)}" width="${round(
      width,
    )}" height="${round(height)}" rx="${radius}" fill="${paint}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>`;
  const blackRim = tunnel
    ? rect('#020b0e', 5)
    : `<path d="${shape}" fill="${paint}" stroke="#020b0e" stroke-width="4.6" stroke-linejoin="round"/>`;
  const body = tunnel
    ? rect(outline, 1.6)
    : `<path d="${shape}" fill="${paint}" stroke="${outline}" stroke-width="1.6" stroke-linejoin="round"/>`;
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
  const detail = tunnel
    ? tunnelBore(width, height, light ? '#0a1416' : '#f6ecd6')
    : windows;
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
    ${detail}
    ${wheels}
    ${locomotive}
    ${tail}
  </g>`;
}

function renderFree(geo, points, fill, ready, route) {
  const boardFill = ready ? fill : shade(fill, 0.18);
  const black = route.color === 'black';
  const lineColor = black ? '#8ea0a0' : boardFill;
  const locoSpaces = route.locoSpaces ?? 0;
  const tunnel = route.type === 'tunnel';
  const slots = geo.cars
    .map((car, index) =>
      slot(car, boardFill, ready, {
        loco: index < locoSpaces,
        tunnel,
        rim: black ? '#b7c6c6' : null,
      }),
    )
    .join('');
  return `${connector(
    { a: geo.a, b: geo.b },
    geo,
    points,
    lineColor,
    ready ? 0.7 : 0.36,
  )}
    <path class="route-glow" d="${geo.bandPath}" fill="none" stroke="${fill}" stroke-width="${
      BAND_H + 10
    }" stroke-linecap="round" opacity="${ready ? 0.24 : 0.06}"/>
    <path d="${geo.bandPath}" fill="none" stroke="#020c10" stroke-width="4.6" stroke-linecap="round" opacity=".9"/>
    <g class="slots">${slots}</g>`;
}

function renderOwned(geo, points, fill, route) {
  const locoSpaces = route.locoSpaces ?? 0;
  const tunnel = route.type === 'tunnel';
  const cars = geo.cars
    .map((car, index) =>
      train(geo, car, fill, index, {
        loco: index < locoSpaces,
        tunnel,
      }),
    )
    .join('');
  return `${connector({ a: geo.a, b: geo.b }, geo, points, fill, 0.72)}
    <path class="owned-glow" d="${geo.bandPath}" fill="none" stroke="${fill}" stroke-width="${
      BAND_H + 16
    }" stroke-linecap="round" opacity=".32"/>
    <path d="${geo.bandPath}" fill="none" stroke="#020c10" stroke-width="5" stroke-linecap="round" opacity=".95"/>
    <path d="${geo.bandPath}" fill="none" stroke="${fill}" stroke-width="2" stroke-linecap="round" opacity=".35"/>
    <g class="train" filter="url(#trainShadow)">${cars}</g>`;
}

function renderStationTarget(geo) {
  return `<path class="station-target-glow" d="${geo.bandPath}" fill="none" stroke="#e2b34a" stroke-width="${
    BAND_H + 9
  }" stroke-linecap="round" stroke-dasharray="3 7" opacity=".5"/>`;
}

function renderClosed(geo, route) {
  const points = geo.bandPoints;
  const mid = points[Math.floor(points.length / 2)];
  const prev = points[Math.floor(points.length / 2) - 1];
  const next = points[Math.floor(points.length / 2) + 1];
  const dx = next.x - prev.x;
  const dy = next.y - prev.y;
  const length = Math.hypot(dx, dy) || 1;
  const side = route.lane === 0 ? -1 : 1;
  const offset = BAND_H / 2 + 7;
  const markerX = mid.x - (dy / length) * offset * side;
  const markerY = mid.y + (dx / length) * offset * side;
  return `<path d="${geo.bandPath}" fill="none" stroke="#7f9497" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="4 6" opacity=".48"/>
    <g transform="translate(${round(markerX)} ${round(markerY)})">
      <circle r="6" fill="#0a2027" fill-opacity=".82" stroke="#7f9497" stroke-opacity=".4"/>
      <path d="M-2.2 -2.2 2.2 2.2M2.2 -2.2-2.2 2.2" stroke="#b8c9c9" stroke-width="1.4" stroke-linecap="round"/>
    </g>`;
}

function renderRoute(view, route, options, def, geometry, siblings) {
  const geo = { ...geometry.ROUTE_GEOMETRY.get(route.id), a: route.a, b: route.b };
  const hand = view.you?.hand ?? null;
  const status = routeStatus(view, route, hand, siblings);
  const fill =
    status.state === 'owned'
      ? PLAYER_ROUTE[status.owner.colorId] ?? PLAYER_HEX.get(status.owner.colorId)
      : ROUTE_FILL[route.color];
  const me = view.players.find((player) => player.id === view.you?.id);
  const ready =
    options.interactive &&
    status.free &&
    view.drawsThisTurn === 0 &&
    status.affordable &&
    (!me || me.trains >= route.length);
  const classes = ['route', `route--${route.color}`, `is-${status.state}`];
  if (route.pairId) classes.push('route--double');
  if (route.type === 'tunnel') classes.push('is-tunnel');
  if (route.type === 'ferry') classes.push('is-ferry');
  if (route.locoSpaces) classes.push('has-loco');
  if (status.free && status.affordable) classes.push('is-affordable');
  if (ready) classes.push('is-ready');
  if (options.selectedRouteId === route.id) classes.push('is-selected');
  if (options.stationTarget) classes.push('is-station-target');
  const title = routeTitle(view, route, status, def);
  const tabindex = options.interactive && status.free ? ' tabindex="0"' : '';
  const body =
    status.state === 'closed'
      ? renderClosed(geo, route)
      : status.state === 'owned'
        ? renderOwned(geo, geometry.CITY_POINTS, fill, route)
        : renderFree(geo, geometry.CITY_POINTS, fill, ready, route);
  const target = options.stationTarget ? renderStationTarget(geo) : '';

  return `<g class="${classes.join(' ')}" data-route-id="${route.id}" role="img" aria-label="${esc(title)}"${tabindex}>
    <title>${esc(title)}</title>
    <path class="route-hit" d="${geo.bandPath}"/>
    ${target}
    ${body}
  </g>`;
}

function renderCityStation(city, owner, point) {
  const fill = PLAYER_ROUTE[owner.colorId] ?? PLAYER_HEX.get(owner.colorId) ?? '#d95c48';
  const light = isLight(fill);
  const trim = light ? '#082026' : '#fff8ea';
  const roof = shade(fill, 0.3, '#041015');
  const clockFace = light ? '#fff8ea' : '#06171d';
  return `<g class="city-station" transform="translate(${round(point.x)} ${round(point.y)})">
    <title>Stazione di ${esc(city.name)} · ${esc(owner.name)}</title>
    <circle class="city-station-halo" r="20" fill="${fill}" opacity="0.24"/>
    <path d="M-12.5 8.5 H12.5 M-9.5 8.5 V-1 L-12 -1 L0 -12.5 L12 -1 L9.5 -1 V8.5 Z" fill="${fill}" stroke="#020b0e" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round"/>
    <rect x="-12.5" y="7.2" width="25" height="2.8" rx="1.4" fill="${trim}" stroke="#020b0e" stroke-width="1"/>
    <path d="M-9.5 7.4 V-1.5 L0 -10.5 L9.5 -1.5 V7.4 Z" fill="${fill}" stroke="${trim}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M-12.5 -0.8 L0 -12.5 L12.5 -0.8 L10.2 1.1 L0 -8.5 L-10.2 1.1 Z" fill="${roof}" stroke="${trim}" stroke-width="1.1" stroke-linejoin="round"/>
    <circle cx="0" cy="-4.2" r="2.1" fill="${trim}"/>
    <circle cx="0" cy="-4.2" r="1.05" fill="${clockFace}"/>
    <path d="M-3.3 7.4 V2.4 A3.3 3.3 0 0 1 3.3 2.4 V7.4 Z" fill="#06171d" stroke="${trim}" stroke-width="0.9"/>
  </g>`;
}

function renderCityNode(view, city, geometry, options) {
  const point = geometry.CITY_POINTS.get(city.id);
  const ownerId = view.stationCities?.[city.id];
  const owner = ownerId ? view.players.find((player) => player.id === ownerId) : null;
  const pickable = Boolean(options.stationMode) && !owner;
  const selected = Boolean(options.selectedCityId === city.id) && !owner;
  const classes = ['city'];
  if (owner) classes.push('has-station');
  if (pickable) classes.push('is-station-pickable');
  if (selected) classes.push('is-station-selected');
  const station = owner ? renderCityStation(city, owner, point) : '';
  const pickPrompt = pickable || selected
    ? `<g class="city-station-ghost" transform="translate(${round(point.x)} ${round(point.y)})" aria-hidden="true">
        <circle class="city-station-ghost-ring" r="16"/>
        <path class="city-station-ghost-roof" d="M-6.5 2.5 L0 -3.5 L6.5 2.5 M-4.5 1.2 V6 H4.5 V1.2"/>
      </g>`
    : '';
  return `<g class="${classes.join(' ')}" data-city-id="${city.id}" data-action="pick-station-city"${pickable ? ' tabindex="0" role="button"' : ''}>
    <circle class="city-halo" cx="${round(point.x)}" cy="${round(point.y)}" r="18"/>
    <circle class="city-ring" cx="${round(point.x)}" cy="${round(point.y)}" r="${CITY_R}"/>
    <circle class="city-core" cx="${round(point.x)}" cy="${round(point.y)}" r="4.6"/>
    ${pickPrompt}
    ${station}
  </g>`;
}

function renderCityLabel(city, destColors, geometry, pickable) {
  const point = geometry.CITY_POINTS.get(city.id);
  const label = { dx: 14, dy: 4, anchor: 'start' };
  const destColor = destColors.get(city.id);
  const classes = ['city-label'];
  if (destColor) classes.push('is-dest');
  if (pickable) classes.push('is-station-pickable');
  return `<text class="${classes.join(' ')}" data-city-id="${city.id}"${pickable ? ' data-action="pick-station-city"' : ''} x="${round(
    point.x + label.dx,
  )}" y="${round(point.y + label.dy)}" text-anchor="${label.anchor}"${destColor ? ` style="--tc:${destColor}"` : ''}>${esc(city.name)}</text>`;
}

function ticketMarkers(options = {}) {
  const markers = [];
  if (options.ticketChoice?.tickets?.length) {
    const selected = new Set(options.ticketChoice.selected ?? []);
    options.ticketChoice.tickets.forEach((ticket, index) => {
      markers.push({
        ticket,
        color: TICKET_COLORS[index % TICKET_COLORS.length],
        dimmed: !selected.has(ticket.id),
        isView: false,
      });
    });
  } else if (options.ticketViews?.length) {
    for (const view of options.ticketViews) {
      if (!view?.ticket || !view?.color) continue;
      markers.push({ ticket: view.ticket, color: view.color, dimmed: false, isView: true });
    }
  } else if (options.ticketView?.ticket && options.ticketView?.color) {
    markers.push({ ticket: options.ticketView.ticket, color: options.ticketView.color, dimmed: false, isView: true });
  }
  return markers;
}

function renderTicketMarker(marker, ringIndex, points) {
  const { ticket, color } = marker;
  const arc = ticketArc(ticket.from, ticket.to, { points });
  const fromRing = ringIndex.get(ticket.from) ?? 0;
  const toRing = ringIndex.get(ticket.to) ?? 0;
  const fromRadius = CITY_R + 5 + 3 * fromRing;
  const toRadius = CITY_R + 5 + 3 * toRing;
  ringIndex.set(ticket.from, fromRing + 1);
  ringIndex.set(ticket.to, toRing + 1);
  const classes = ['tline', marker.isView ? 'is-view' : '', marker.dimmed ? 'is-dimmed' : '']
    .filter(Boolean)
    .join(' ');
  return `<g class="${classes}" data-ticket-id="${ticket.id}" style="--tc:${color}">
    <circle class="tdot" cx="${arc.x1}" cy="${arc.y1}" r="${fromRadius}"/>
    <circle class="tdot" cx="${arc.x2}" cy="${arc.y2}" r="${toRadius}"/>
    <path class="tdash" d="${arc.d}"/>
    <g class="tbadge" transform="translate(${arc.mx} ${arc.my})">
      <rect x="-12" y="-6.5" width="24" height="13" rx="7"/>
      <text y="3.5" text-anchor="middle">${ticket.points}</text>
    </g>
  </g>`;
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

const TRAIN_SHADOW = `<filter id="trainShadow" x="-25%" y="-25%" width="150%" height="160%">
  <feDropShadow dx="0" dy="1.7" stdDeviation="1.2" flood-color="#000000" flood-opacity=".6"/>
</filter>`;

function tunnelCardMarkup(card, index, baseColor) {
  const label = COLOR_NAMES[card] ?? card;
  const bonus = card === baseColor || card === 'locomotive';
  return `<div class="tunnel-card" style="--i:${index};--c:${CARD_HEX[card] ?? CARD_HEX.grey}">
    <div class="tunnel-flip">
      <div class="tunnel-face tunnel-face--back">${cardBackSvg({ className: 'card-back' })}</div>
      <div class="tunnel-face tunnel-face--front">
        <div class="card card--${card}">${cardArtMarkup(card)}<span class="card-name">${esc(label)}</span></div>
      </div>
    </div>
    <span class="tunnel-tag ${bonus ? 'is-bonus' : 'is-lost'}">${bonus ? '+1' : 'scartata'}</span>
  </div>`;
}

function renderTunnelCapsule(def, geometry, reveal) {
  if (!reveal) return '';
  const route = def.routeById(reveal.routeId);
  const geo = route ? geometry.ROUTE_GEOMETRY.get(route.id) : null;
  if (!geo) return '';
  const mid = geo.bandPoints[Math.floor(geo.bandPoints.length / 2)];
  const { width, height, gap, clampX } = CAPSULE;
  const above = mid.y - gap - height >= 12;
  const panelTop = above ? mid.y - gap - height : mid.y + gap;
  const x = Math.min(Math.max(mid.x - clampX, 0), Math.max(0, def.board.width - width));
  const y = Math.min(Math.max(panelTop, 0), Math.max(0, def.board.height - height));
  const tailY = above ? y + height : y;
  const from = def.cityById(route.a)?.name ?? route.a;
  const to = def.cityById(route.b)?.name ?? route.b;
  const cards = reveal.revealed
    .map((card, index) => tunnelCardMarkup(card, index, reveal.baseColor))
    .join('');
  return `<g class="tunnel-capsule ${reveal.done ? 'is-done' : ''}" aria-hidden="true" pointer-events="none">
    <line class="tunnel-tail" x1="${round(x + width / 2)}" y1="${round(tailY)}" x2="${round(mid.x)}" y2="${round(mid.y)}"/>
    <foreignObject x="${round(x)}" y="${round(y)}" width="${width}" height="${height}">
      <div xmlns="http://www.w3.org/1999/xhtml" class="tunnel-capsule-inner">
        <div class="tunnel-capsule-head">
          <span class="tunnel-capsule-kicker">Galleria · 3 carte</span>
          <span class="tunnel-capsule-route">${esc(from)} → ${esc(to)}</span>
        </div>
        <div class="tunnel-capsule-cards">${cards}</div>
        <div class="tunnel-cost">${reveal.extraNeeded === 0 ? 'Nessuna carta in più' : `Servono <b>${reveal.extraNeeded}</b> carte in più`}</div>
      </div>
    </foreignObject>
  </g>`;
}

export function renderBoard(view, options = {}) {
  const def = clientGame(view.game);
  const geometry = geometryFor(def);
  const W = def.board.width;
  const H = def.board.height;
  const interactive = Boolean(view.canAct && view.phase === 'playing' && !options.hidden);
  const stationMode = Boolean(options.stationMode && interactive);
  const myId = view.you?.id ?? null;
  const stationTargets = new Set();
  if (stationMode && myId) {
    for (const route of def.routes) {
      const ownerId = view.routes[route.id];
      if (!ownerId || ownerId === myId) continue;
      if (view.stationCities?.[route.a] === myId || view.stationCities?.[route.b] === myId) {
        stationTargets.add(route.id);
      }
    }
  }
  const routeOptions = { ...options, interactive, stationMode };
  const siblings = siblingsFor(def);
  const routeGroups = { closed: [], free: [], owned: [] };
  for (const route of def.routes) {
    routeGroups[routeStatus(view, route, view.you?.hand ?? null, siblings).state].push(
      renderRoute(view, route, { ...routeOptions, stationTarget: stationTargets.has(route.id) }, def, geometry, siblings),
    );
  }
  // Le tratte chiuse stanno sotto, i treni dei giocatori sempre sopra.
  const routes = [...routeGroups.closed, ...routeGroups.free, ...routeGroups.owned].join('');
  const markers = ticketMarkers(options);
  const destColors = new Map();
  for (const marker of markers) {
    for (const cityId of [marker.ticket.from, marker.ticket.to]) {
      if (!destColors.has(cityId)) destColors.set(cityId, marker.color);
    }
  }
  const ticketLayer = markers.length
    ? (() => {
        const ringIndex = new Map();
        return `<g class="ticket-layer" aria-hidden="true">${markers
          .map((marker) => renderTicketMarker(marker, ringIndex, geometry.CITY_POINTS))
          .join('')}</g>`;
      })()
    : '';
  const cityNodes = def.cities
    .map((city) =>
      renderCityNode(view, city, geometry, {
        stationMode,
        selectedCityId: options.selectedCityId ?? null,
      }),
    )
    .join('');
  const cityLabels = def.cities
    .map((city) =>
      renderCityLabel(city, destColors, geometry, stationMode && !view.stationCities?.[city.id]),
    )
    .join('');

  return `<svg class="board-svg" data-game="${def.id}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Tabellone ${esc(def.label)} in stile transit notturna">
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
      <linearGradient id="locoRainbow" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#e4575c"/>
        <stop offset="0.25" stop-color="#e9bb4e"/>
        <stop offset="0.5" stop-color="#63c47a"/>
        <stop offset="0.75" stop-color="#4f9fe8"/>
        <stop offset="1" stop-color="#a97fe0"/>
      </linearGradient>
      ${TRAIN_SHADOW}
    </defs>

    <rect width="${W}" height="${H}" fill="url(#ocean)"/>
    <rect width="${W}" height="${H}" fill="url(#dots)"/>
    <rect width="${W}" height="${H}" fill="url(#grid)"/>

    <g transform="translate(0 ${H}) scale(1 -1)">
      <g filter="url(#landShadow)">
        <path d="${def.art.land}" fill="url(#land)" stroke="#2b5c63" stroke-width="1.4"/>
      </g>
      <path d="${def.art.borders}" fill="none" stroke="#2a4b50" stroke-opacity=".55" stroke-width="1"/>
      <path d="${def.art.lakes}" fill="#04151b" stroke="#27555c" stroke-opacity=".85" stroke-width="1"/>
    </g>

    <rect width="${W}" height="${H}" fill="url(#vignette)"/>

    ${renderCompass()}
    <text x="66" y="146" text-anchor="middle" fill="#d9e8e5" opacity=".3" font-size="8" font-weight="700" letter-spacing=".3em" style="font-family:Inter,sans-serif">${esc(def.label.toUpperCase())}</text>

    <g class="routes">${routes}</g>
    <g class="city-leaders"></g>
    <g class="cities">${cityNodes}</g>
    ${ticketLayer}
    <g class="city-labels">${cityLabels}</g>
    ${renderTunnelCapsule(def, geometry, options.tunnelReveal)}
  </svg>`;
}

export function mountBoard() {
  const root = document.querySelector('.board-svg');
  if (!root) return;
  const def = clientGame(root.dataset.game);
  const run = () => placeCityLabels(root, def);
  if (document.fonts?.status === 'loaded') {
    run();
  } else if (document.fonts?.ready) {
    document.fonts.ready.then(run).catch(run);
  } else {
    run();
  }
}
