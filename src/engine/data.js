// Re-export compatibile dei dati condivisi e della definizione USA.
// I moduli esistenti continuano a importare da qui.

export { COLORS, COLOR_NAMES, ROUTE_POINTS, PLAYER_COLORS } from './games/shared.js';

export { BOARD, CITIES, ROUTES, TICKETS, TRAIN_CARDS, cityById } from './games/usa.js';
