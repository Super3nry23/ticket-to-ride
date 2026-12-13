import { clientGame } from './games.js';

const LOCAL_KEY = 'ttr:local:v1';
const ONLINE_KEY = 'ttr:online:v1';

function read(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function remove(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage can be disabilitato: il gioco resta usabile in memoria.
  }
}

// Porta i salvataggi precedenti al contratto attuale senza alterare lo stato
// della partita: i campi già presenti restano com'erano.
export function normalizeGame(game) {
  if (!game || typeof game !== 'object') return game;
  const def = clientGame(game.game);
  return {
    ...game,
    game: def.id,
    variant: game.variant ?? 'base',
    players: Array.isArray(game.players)
      ? game.players.map((player) => ({
          ...player,
          stationsLeft: player.stationsLeft ?? 0,
          stations: player.stations ?? [],
        }))
      : game.players,
    stationCities: game.stationCities ?? {},
    pendingTunnel: game.pendingTunnel ?? null,
    longTicketDeck: game.longTicketDeck ?? [],
    options: { ...def.rules, ...(game.options ?? {}) },
  };
}

export function saveLocalGame({ game, privacy }) {
  if (!game) return false;
  return write(LOCAL_KEY, {
    version: 1,
    savedAt: Date.now(),
    privacy: Boolean(privacy),
    game,
  });
}

export function loadLocalGame() {
  const payload = read(LOCAL_KEY);
  if (!payload || payload.version !== 1) return null;
  const game = payload.game;
  if (!game || game.version !== 1 || !Array.isArray(game.players) || game.players.length < 2) {
    remove(LOCAL_KEY);
    return null;
  }
  return { ...payload, game: normalizeGame(game) };
}

export function clearLocalGame() {
  remove(LOCAL_KEY);
}

export function saveOnlineSession(session) {
  if (!session?.code || !session?.token || !session?.playerId) return false;
  return write(ONLINE_KEY, { version: 1, savedAt: Date.now(), ...session });
}

export function loadOnlineSession() {
  const payload = read(ONLINE_KEY);
  if (!payload || payload.version !== 1 || !payload.code || !payload.token) {
    remove(ONLINE_KEY);
    return null;
  }
  return payload;
}

export function clearOnlineSession() {
  remove(ONLINE_KEY);
}
