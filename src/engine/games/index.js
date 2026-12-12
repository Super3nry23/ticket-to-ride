// Registro delle definizioni di gioco disponibili.

import { USA } from './usa.js';
import { EUROPE } from './europe.js';

export const DEFAULT_GAME_ID = 'usa';

export const GAME_LIST = [USA, EUROPE];

export function gameById(id) {
  return GAME_LIST.find((game) => game.id === id);
}

export function gameForState(state) {
  return gameById(state?.game ?? DEFAULT_GAME_ID);
}
