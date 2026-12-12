// Dati ufficiali del tabellone Ticket to Ride USA (edizione base).
// Coordinate delle città normalizzate (0..1) sulla mappa.

import { COLORS } from './shared.js';

const CITY_TABLE = [
  ['atlanta', 'Atlanta', 0.7805523828, 0.3668687599],
  ['boston', 'Boston', 0.9451729102, 0.7935577643],
  ['calgary', 'Calgary', 0.2347237793, 0.8714704143],
  ['charleston', 'Charleston', 0.8719307227, 0.3564106925],
  ['chicago', 'Chicago', 0.6839424414, 0.5964232694],
  ['dallas', 'Dallas', 0.5545479688, 0.2209788331],
  ['denver', 'Denver', 0.3902761621, 0.4510562123],
  ['duluth', 'Duluth', 0.5636160352, 0.6858397408],
  ['el-paso', 'El Paso', 0.3777203906, 0.1854214246],
  ['helena', 'Helena', 0.3327287695, 0.6774732694],
  ['houston', 'Houston', 0.5953543164, 0.1629365344],
  ['kansas-city', 'Kansas City', 0.5548967090, 0.4772013807],
  ['las-vegas', 'Las Vegas', 0.2075195117, 0.3354946310],
  ['little-rock', 'Little Rock', 0.6232560840, 0.3443839136],
  ['los-angeles', 'Los Angeles', 0.1447404883, 0.2502614100],
  ['miami', 'Miami', 0.9036690039, 0.1252875007],
  ['montreal', 'Montréal', 0.8754184863, 0.8777451728],
  ['nashville', 'Nashville', 0.7310267090, 0.4186361684],
  ['new-orleans', 'New Orleans', 0.6860350977, 0.1801923324],
  ['new-york', 'New York', 0.8939033789, 0.6837481010],
  ['oklahoma-city', 'Oklahoma City', 0.5353654590, 0.3501359195],
  ['omaha', 'Omaha', 0.5346679102, 0.5514536354],
  ['phoenix', 'Phoenix', 0.2615792188, 0.2403262562],
  ['pittsburgh', 'Pittsburgh', 0.8115931152, 0.6178623031],
  ['portland', 'Portland', 0.0823102666, 0.6905459195],
  ['raleigh', 'Raleigh', 0.8447265039, 0.4521019810],
  ['st-louis', 'St. Louis', 0.6382532715, 0.4745868712],
  ['salt-lake-city', 'Salt Lake City', 0.2626255469, 0.4965488477],
  ['san-francisco', 'San Francisco', 0.0683593750, 0.4024262855],
  ['santa-fe', 'Santa Fe', 0.3829519727, 0.3182388331],
  ['sault-ste-marie', 'Sault Ste. Marie', 0.6884765039, 0.7825767980],
  ['seattle', 'Seattle', 0.1035853809, 0.7668897701],
  ['toronto', 'Toronto', 0.7952008203, 0.7517255095],
  ['vancouver', 'Vancouver', 0.1081194238, 0.8458481596],
  ['washington', 'Washington', 0.9015763965, 0.5509306779],
  ['winnipeg', 'Winnipeg', 0.4534040137, 0.8552603411],
];

export const CITIES = CITY_TABLE.map(([id, name, x, y]) => ({ id, name, x, y }));

const CITY_MAP = new Map(CITIES.map((city) => [city.id, city]));

export function cityById(id) {
  return CITY_MAP.get(id);
}

// [città A, città B, lunghezza, colore]
const ROUTE_TABLE = [
  ['vancouver', 'calgary', 3, 'grey'],
  ['vancouver', 'seattle', 1, 'grey'],
  ['vancouver', 'seattle', 1, 'grey'],
  ['seattle', 'calgary', 4, 'grey'],
  ['seattle', 'helena', 6, 'yellow'],
  ['seattle', 'portland', 1, 'grey'],
  ['seattle', 'portland', 1, 'grey'],
  ['portland', 'salt-lake-city', 6, 'blue'],
  ['portland', 'san-francisco', 5, 'green'],
  ['portland', 'san-francisco', 5, 'purple'],
  ['san-francisco', 'salt-lake-city', 5, 'orange'],
  ['san-francisco', 'salt-lake-city', 5, 'white'],
  ['san-francisco', 'los-angeles', 3, 'yellow'],
  ['san-francisco', 'los-angeles', 3, 'purple'],
  ['los-angeles', 'las-vegas', 2, 'grey'],
  ['los-angeles', 'phoenix', 3, 'grey'],
  ['los-angeles', 'el-paso', 6, 'black'],
  ['calgary', 'winnipeg', 6, 'white'],
  ['calgary', 'helena', 4, 'grey'],
  ['helena', 'winnipeg', 4, 'blue'],
  ['helena', 'salt-lake-city', 3, 'purple'],
  ['helena', 'denver', 4, 'green'],
  ['helena', 'duluth', 6, 'orange'],
  ['helena', 'omaha', 5, 'red'],
  ['salt-lake-city', 'denver', 3, 'red'],
  ['salt-lake-city', 'denver', 3, 'yellow'],
  ['las-vegas', 'salt-lake-city', 3, 'orange'],
  ['phoenix', 'denver', 5, 'white'],
  ['phoenix', 'santa-fe', 3, 'grey'],
  ['phoenix', 'el-paso', 3, 'grey'],
  ['winnipeg', 'sault-ste-marie', 6, 'grey'],
  ['winnipeg', 'duluth', 4, 'black'],
  ['duluth', 'sault-ste-marie', 3, 'grey'],
  ['duluth', 'toronto', 6, 'purple'],
  ['duluth', 'chicago', 3, 'red'],
  ['duluth', 'omaha', 2, 'grey'],
  ['duluth', 'omaha', 2, 'grey'],
  ['omaha', 'chicago', 4, 'blue'],
  ['omaha', 'kansas-city', 1, 'grey'],
  ['omaha', 'kansas-city', 1, 'grey'],
  ['kansas-city', 'st-louis', 2, 'blue'],
  ['kansas-city', 'st-louis', 2, 'purple'],
  ['kansas-city', 'oklahoma-city', 2, 'grey'],
  ['kansas-city', 'oklahoma-city', 2, 'grey'],
  ['oklahoma-city', 'little-rock', 2, 'grey'],
  ['oklahoma-city', 'dallas', 2, 'grey'],
  ['oklahoma-city', 'dallas', 2, 'grey'],
  ['dallas', 'little-rock', 2, 'grey'],
  ['dallas', 'houston', 1, 'grey'],
  ['dallas', 'houston', 1, 'grey'],
  ['houston', 'new-orleans', 2, 'grey'],
  ['el-paso', 'houston', 6, 'green'],
  ['el-paso', 'dallas', 4, 'red'],
  ['el-paso', 'oklahoma-city', 5, 'yellow'],
  ['el-paso', 'santa-fe', 2, 'grey'],
  ['santa-fe', 'oklahoma-city', 3, 'blue'],
  ['oklahoma-city', 'denver', 4, 'red'],
  ['santa-fe', 'denver', 2, 'grey'],
  ['denver', 'kansas-city', 4, 'black'],
  ['denver', 'kansas-city', 4, 'orange'],
  ['denver', 'omaha', 4, 'purple'],
  ['new-orleans', 'miami', 6, 'red'],
  ['new-orleans', 'atlanta', 4, 'orange'],
  ['new-orleans', 'atlanta', 4, 'yellow'],
  ['new-orleans', 'little-rock', 3, 'green'],
  ['little-rock', 'nashville', 3, 'white'],
  ['little-rock', 'st-louis', 2, 'grey'],
  ['st-louis', 'nashville', 2, 'grey'],
  ['st-louis', 'pittsburgh', 5, 'green'],
  ['st-louis', 'chicago', 2, 'green'],
  ['st-louis', 'chicago', 2, 'white'],
  ['chicago', 'pittsburgh', 3, 'black'],
  ['chicago', 'pittsburgh', 3, 'orange'],
  ['chicago', 'toronto', 4, 'white'],
  ['sault-ste-marie', 'montreal', 5, 'black'],
  ['toronto', 'montreal', 3, 'grey'],
  ['sault-ste-marie', 'toronto', 2, 'grey'],
  ['toronto', 'pittsburgh', 2, 'grey'],
  ['pittsburgh', 'new-york', 2, 'white'],
  ['pittsburgh', 'new-york', 2, 'green'],
  ['pittsburgh', 'washington', 2, 'grey'],
  ['pittsburgh', 'raleigh', 2, 'grey'],
  ['nashville', 'raleigh', 3, 'black'],
  ['nashville', 'atlanta', 1, 'grey'],
  ['nashville', 'pittsburgh', 4, 'yellow'],
  ['atlanta', 'miami', 5, 'blue'],
  ['atlanta', 'charleston', 2, 'grey'],
  ['atlanta', 'raleigh', 2, 'grey'],
  ['atlanta', 'raleigh', 2, 'grey'],
  ['charleston', 'miami', 4, 'purple'],
  ['raleigh', 'charleston', 2, 'grey'],
  ['raleigh', 'washington', 2, 'grey'],
  ['raleigh', 'washington', 2, 'grey'],
  ['washington', 'new-york', 2, 'orange'],
  ['washington', 'new-york', 2, 'black'],
  ['new-york', 'boston', 2, 'yellow'],
  ['new-york', 'boston', 2, 'red'],
  ['new-york', 'montreal', 3, 'blue'],
  ['boston', 'montreal', 2, 'grey'],
  ['boston', 'montreal', 2, 'grey'],
];

const pairGroups = new Map();
for (const [a, b] of ROUTE_TABLE) {
  const key = [a, b].sort().join('|');
  pairGroups.set(key, (pairGroups.get(key) ?? 0) + 1);
}

export const ROUTES = (() => {
  const pairIds = new Map();
  let pairCounter = 0;
  const seen = new Map();
  return ROUTE_TABLE.map(([a, b, length, color], index) => {
    const key = [a, b].sort().join('|');
    let pairId = null;
    let lane = 0;
    if (pairGroups.get(key) === 2) {
      if (!pairIds.has(key)) pairIds.set(key, `p${String(++pairCounter).padStart(2, '0')}`);
      pairId = pairIds.get(key);
      lane = seen.get(key) ?? 0;
      seen.set(key, lane + 1);
    }
    return {
      id: `r${String(index + 1).padStart(3, '0')}`,
      a,
      b,
      length,
      color,
      pairId,
      lane,
    };
  });
})();

const ROUTE_BY_ID = new Map(ROUTES.map((route) => [route.id, route]));

const town = (id) => id;

// [città A, città B, punti]
const TICKET_TABLE = [
  [town('los-angeles'), town('new-york'), 21],
  [town('duluth'), town('houston'), 8],
  [town('sault-ste-marie'), town('nashville'), 8],
  [town('new-york'), town('atlanta'), 6],
  [town('portland'), town('nashville'), 17],
  [town('vancouver'), town('montreal'), 20],
  [town('duluth'), town('el-paso'), 10],
  [town('toronto'), town('miami'), 10],
  [town('portland'), town('phoenix'), 11],
  [town('dallas'), town('new-york'), 11],
  [town('calgary'), town('salt-lake-city'), 7],
  [town('calgary'), town('phoenix'), 13],
  [town('los-angeles'), town('miami'), 20],
  [town('winnipeg'), town('little-rock'), 11],
  [town('san-francisco'), town('atlanta'), 17],
  [town('kansas-city'), town('houston'), 5],
  [town('los-angeles'), town('chicago'), 16],
  [town('denver'), town('pittsburgh'), 11],
  [town('chicago'), town('santa-fe'), 9],
  [town('vancouver'), town('santa-fe'), 13],
  [town('boston'), town('miami'), 12],
  [town('chicago'), town('new-orleans'), 7],
  [town('montreal'), town('atlanta'), 9],
  [town('seattle'), town('new-york'), 22],
  [town('denver'), town('el-paso'), 4],
  [town('helena'), town('los-angeles'), 8],
  [town('winnipeg'), town('houston'), 12],
  [town('montreal'), town('new-orleans'), 13],
  [town('sault-ste-marie'), town('oklahoma-city'), 9],
  [town('seattle'), town('los-angeles'), 9],
];

export const TICKETS = TICKET_TABLE.map(([from, to, points], index) => ({
  id: `t${String(index + 1).padStart(2, '0')}`,
  from,
  to,
  points,
}));

export const TRAIN_CARDS = [
  ...COLORS.flatMap((color) => Array.from({ length: 12 }, () => color)),
  ...Array.from({ length: 14 }, () => 'locomotive'),
];

export const BOARD = { width: 1400, height: 820 };

export const USA = {
  id: 'usa',
  label: 'Stati Uniti',
  board: BOARD,
  cities: CITIES,
  routes: ROUTES,
  tickets: TICKETS,
  longTickets: [],
  regularTickets: TICKETS,
  trainCards: TRAIN_CARDS,
  cityById,
  routeById: (id) => ROUTE_BY_ID.get(id),
  rules: {
    minPlayers: 2, maxPlayers: 5,
    trainsPerPlayer: 45, stationsPerPlayer: 0,
    initialTrainCards: 4, faceUpCards: 5,
    initialLongTickets: 0, initialTickets: 3, initialKeepMin: 2,
    drawTickets: 3, drawKeepMin: 1, ticketDiscard: 'deck',
    longestBonus: 10, unusedStationBonus: 4,
    tunnels: false, ferries: false, stations: false,
    stationCosts: [], tieBreak: 'usa',
  },
};
