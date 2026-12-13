// Dati ufficiali del tabellone Ticket to Ride Europa (edizione base).

import {
  CITIES,
  ROUTES,
  TICKETS,
  TRAIN_CARDS,
  LONG_TICKETS,
  REGULAR_TICKETS,
} from './europe-data.js';

const CITY_MAP = new Map(CITIES.map((city) => [city.id, city]));
const ROUTE_MAP = new Map(ROUTES.map((route) => [route.id, route]));

export const EUROPE = {
  id: 'europe',
  label: 'Europa',
  board: { width: 1400, height: 820 },
  // Le tratte partono più vicine alle città per lasciare spazio ai vagoni.
  // Vagoni a grandezza piena e fan più stretto nel nord affollato.
  geometry: { trim: 20, carInset: 24, minCarWidth: 23.5, maxFan: 12 },
  cities: CITIES,
  routes: ROUTES,
  tickets: TICKETS,
  longTickets: LONG_TICKETS,
  regularTickets: REGULAR_TICKETS,
  trainCards: TRAIN_CARDS,
  cityById: (id) => CITY_MAP.get(id),
  routeById: (id) => ROUTE_MAP.get(id),
  rules: {
    minPlayers: 2, maxPlayers: 5,
    trainsPerPlayer: 45, stationsPerPlayer: 3,
    initialTrainCards: 4, faceUpCards: 5,
    initialLongTickets: 1, initialTickets: 3, initialKeepMin: 2,
    drawTickets: 3, drawKeepMin: 1, ticketDiscard: 'box',
    longestBonus: 10, unusedStationBonus: 4,
    tunnels: true, ferries: true, stations: true,
    stationCosts: [1, 2, 3], tieBreak: 'europe',
  },
};
