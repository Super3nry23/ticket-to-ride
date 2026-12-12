// Registro client: definizioni di gioco arricchite con l'arte della plancia.

import { USA } from '../../engine/games/usa.js';
import { EUROPE } from '../../engine/games/europe.js';
import {
  LAND_PATH as LAND_PATH_USA,
  LAKES_PATH as LAKES_PATH_USA,
  STATES_PATH,
} from './map-art.js';
import {
  LAND_PATH as LAND_PATH_EUROPE,
  LAKES_PATH as LAKES_PATH_EUROPE,
  BORDERS_PATH,
} from './map-art-europe.js';

const USA_SCENIC_ROUTES = [
  ['seattle', 'helena', 'duluth', 'chicago', 'new-york'],
  ['los-angeles', 'denver', 'kansas-city', 'st-louis', 'atlanta', 'miami'],
  ['vancouver', 'calgary', 'winnipeg', 'sault-ste-marie', 'montreal'],
  ['san-francisco', 'salt-lake-city', 'denver', 'omaha', 'chicago'],
];

const EUROPE_SCENIC_ROUTES = [
  ['lisboa', 'madrid', 'barcelona', 'paris', 'berlin', 'warszawa', 'moskva'],
  ['edinburgh', 'london', 'paris', 'marseille', 'roma', 'palermo'],
  ['amsterdam', 'bruxelles', 'frankfurt', 'wien', 'budapest', 'bucuresti', 'constantinople'],
];

export const CLIENT_GAMES = [
  {
    ...USA,
    art: {
      land: LAND_PATH_USA,
      lakes: LAKES_PATH_USA,
      borders: STATES_PATH,
      scenicRoutes: USA_SCENIC_ROUTES,
    },
  },
  {
    ...EUROPE,
    art: {
      land: LAND_PATH_EUROPE,
      lakes: LAKES_PATH_EUROPE,
      borders: BORDERS_PATH,
      scenicRoutes: EUROPE_SCENIC_ROUTES,
    },
  },
];

export function clientGame(id) {
  return CLIENT_GAMES.find((game) => game.id === id) ?? CLIENT_GAMES[0];
}
