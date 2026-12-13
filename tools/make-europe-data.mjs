// Genera src/engine/games/europe-data.js dai dati verificati in tools/data/.
// Esecuzione: node tools/make-europe-data.mjs

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOARD } from './europe-projection.mjs';
import { applyNudges, EUROPE_EXPANSION, expandFromOrigin, relaxLayout } from './europe-layout.mjs';
import { cityName, loadProjectedCities } from './europe-cities.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(HERE, 'data');
const OUTPUT = join(HERE, '..', 'src', 'engine', 'games', 'europe-data.js');

const COLORS = {
  pink: 'purple',
  gray: 'grey',
  whote: 'white',
};

const ROUTE_TYPES = new Set(['train', 'tunnel', 'ferry']);

function colorName(color) {
  return COLORS[color] ?? color;
}

const round5 = (value) => Number(value.toFixed(5));
const quote = (value) => `'${String(value).replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;

const projectedCities = await loadProjectedCities();
const routeRows = JSON.parse(await readFile(join(DATA_DIR, 'europe-routes.json'), 'utf8'));
const ticketRows = JSON.parse(await readFile(join(DATA_DIR, 'tickets-1912.json'), 'utf8'));

const cityIdByName = new Map(projectedCities.map((city) => [city.name, city.id]));
if (cityIdByName.size !== projectedCities.length) throw new Error('id città duplicati');

const routeCityId = (name) => {
  const canonical = cityName(name);
  const id = cityIdByName.get(canonical);
  if (!id) throw new Error(`città sconosciuta: ${name}`);
  return id;
};

const normalizedRoutes = routeRows.map((row) => {
  const a = routeCityId(row.a);
  const b = routeCityId(row.b);
  const type = (a === 'erzurum' && b === 'sochi') || (a === 'sochi' && b === 'erzurum') ? 'tunnel' : row.type;
  if (!ROUTE_TYPES.has(type)) throw new Error(`tipo di tratta sconosciuto: ${row.type}`);
  return {
    a,
    b,
    length: row.len,
    color: colorName(row.color),
    type,
    loco: row.loco,
    bend: row.bend ?? 0,
  };
});

// La geografia reale non rispetta il numero di vagoni delle tratte: la
// disposizione viene rilassata per lasciare spazio a tutti i vagoni senza
// comprimerli. Vedi tools/europe-layout.mjs.
const relaxedCities = relaxLayout(
  projectedCities.map((city) => ({
    id: city.id,
    x: city.x * BOARD.width,
    y: (1 - city.y) * BOARD.height,
  })),
  normalizedRoutes,
  { width: BOARD.width, height: BOARD.height },
);
const expandedCities = applyNudges(expandFromOrigin(relaxedCities));
// L'espansione può accorciare tratte corte (Francoforte–Monaco, Dieppe–Londra):
// una seconda rilassatura tiene ferme le città appena sistemate e lascia
// muovere le altre quanto basta perché i vagoni restino dentro la tratta.
const settledCities = relaxLayout(
  [...expandedCities].map(([id, point]) => ({ id, x: point.x, y: point.y })),
  normalizedRoutes,
  {
    width: BOARD.width,
    height: BOARD.height,
    pinned: ['paris', ...EUROPE_EXPANSION.targets, 'budapest'],
  },
);

const cities = projectedCities.map((city) => {
  const point = settledCities.get(city.id);
  return {
    ...city,
    x: round5(point.x / BOARD.width),
    y: round5(1 - point.y / BOARD.height),
  };
});

const pairGroups = new Map();
for (const route of normalizedRoutes) {
  const key = [route.a, route.b].sort().join('|');
  pairGroups.set(key, (pairGroups.get(key) ?? 0) + 1);
}

const pairIds = new Map();
const pairLanes = new Map();
let pairCounter = 0;

const routes = normalizedRoutes.map((route, index) => {
  const key = [route.a, route.b].sort().join('|');
  let pairId = null;
  let lane = 0;
  if (pairGroups.get(key) === 2) {
    if (!pairIds.has(key)) pairIds.set(key, `p${String(++pairCounter).padStart(2, '0')}`);
    pairId = pairIds.get(key);
    lane = pairLanes.get(key) ?? 0;
    pairLanes.set(key, lane + 1);
  }
  return {
    id: `e${String(index + 1).padStart(3, '0')}`,
    a: route.a,
    b: route.b,
    length: route.length,
    color: route.color,
    type: route.type,
    locoSpaces: route.type === 'ferry' ? route.loco : 0,
    pairId,
    lane,
    bend: route.bend,
  };
});

const tickets = ticketRows
  .filter((ticket) => ticket.y1912 === false)
  .map((ticket, index) => ({
    id: `t${String(index + 1).padStart(2, '0')}`,
    from: routeCityId(ticket.from),
    to: routeCityId(ticket.to),
    points: ticket.points,
    long: ticket.long,
    bigCity: ticket.bigCity,
  }));

const output = [
  '// File generato da tools/make-europe-data.mjs: non modificarlo a mano.',
  '// Dati verificati del tabellone Ticket to Ride Europa (edizione base).',
  '// Coordinate rilassate da tools/europe-layout.mjs: vagoni a grandezza piena.',
  '',
  "import { COLORS } from './shared.js';",
  '',
  'export const CITIES = [',
  ...cities.map((city) => `  { id: ${quote(city.id)}, name: ${quote(city.name)}, x: ${city.x}, y: ${city.y} },`),
  '];',
  '',
  'export const ROUTES = [',
  ...routes.map((route) => `  { id: ${quote(route.id)}, a: ${quote(route.a)}, b: ${quote(route.b)}, length: ${route.length}, color: ${quote(route.color)}, type: ${quote(route.type)}, locoSpaces: ${route.locoSpaces}, pairId: ${route.pairId ? quote(route.pairId) : 'null'}, lane: ${route.lane}${route.bend ? `, bend: ${route.bend}` : ''} },`),
  '];',
  '',
  'export const TICKETS = [',
  ...tickets.map((ticket) => `  { id: ${quote(ticket.id)}, from: ${quote(ticket.from)}, to: ${quote(ticket.to)}, points: ${ticket.points}, long: ${ticket.long}, bigCity: ${ticket.bigCity} },`),
  '];',
  '',
  'export const LONG_TICKETS = TICKETS.filter((ticket) => ticket.long);',
  'export const REGULAR_TICKETS = TICKETS.filter((ticket) => !ticket.long);',
  '',
  'export const TRAIN_CARDS = [',
  '  ...COLORS.flatMap((color) => Array.from({ length: 12 }, () => color)),',
  "  ...Array.from({ length: 14 }, () => 'locomotive'),",
  '];',
  '',
  'export const EUROPE_DATA = {',
  '  CITIES,',
  '  ROUTES,',
  '  TICKETS,',
  '  TRAIN_CARDS,',
  '  LONG_TICKETS,',
  '  REGULAR_TICKETS,',
  '};',
  '',
].join('\n');

await writeFile(OUTPUT, output);
