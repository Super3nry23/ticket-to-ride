import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import os from 'node:os';
import crypto from 'node:crypto';
import { createGame, applyAction, getView, GameError } from '../engine/game.js';
import { DEFAULT_GAME_ID, gameById } from '../engine/games/index.js';
import { PLAYER_COLORS } from '../engine/data.js';

const MAX_PLAYERS = 5;
const ROOM_TTL_MS = 12 * 60 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_VARIANT_ID = 'base';
const VARIANT_NAMES = { base: 'Base' };
const SERVER_FILE = fileURLToPath(import.meta.url);
const DEFAULT_CLIENT_DIR = path.resolve(path.dirname(SERVER_FILE), '../client');
const ENGINE_DIR = path.resolve(path.dirname(SERVER_FILE), '../engine');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function sendJSON(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  response.end(body);
}

function readJSON(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > 100_000) {
        reject(httpError(413, 'Richiesta troppo grande.'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        reject(httpError(400, 'JSON non valido.'));
      }
    });
    request.on('error', reject);
  });
}

function cleanName(raw) {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
}

function roomCode(existingRooms) {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    }
    if (!existingRooms.has(code)) return code;
  }
  throw httpError(500, 'Impossibile generare un codice stanza.');
}

function playerToken() {
  return crypto.randomBytes(24).toString('hex');
}

function tokenFrom(request, url) {
  const header = request.headers['x-player-token'];
  if (typeof header === 'string' && header.length > 0) return header;
  return url.searchParams.get('token');
}

function playerFor(room, token) {
  if (!token) return null;
  return room.players.find((player) => player.token === token) ?? null;
}

function roomGameId(room) {
  return room.gameId ?? DEFAULT_GAME_ID;
}

function roomVariantId(room) {
  return room.variantId ?? DEFAULT_VARIANT_ID;
}

function gameSummary(room) {
  const game = gameById(roomGameId(room)) ?? gameById(DEFAULT_GAME_ID);
  const variantId = roomVariantId(room);
  return {
    gameId: game.id,
    gameName: game.label,
    variantId,
    variantName: VARIANT_NAMES[variantId] ?? variantId,
  };
}

function lobbyView(room, viewer) {
  return {
    code: room.code,
    status: room.status,
    ...gameSummary(room),
    hostId: room.hostId,
    maxPlayers: MAX_PLAYERS,
    playerCount: room.players.length,
    joinable: room.status === 'lobby' && room.players.length < MAX_PLAYERS,
    players: room.players.map((player) => ({
      id: player.id,
      name: player.name,
      colorId: player.colorId,
      isHost: player.id === room.hostId,
    })),
    you: viewer
      ? { id: viewer.id, name: viewer.name, isHost: viewer.id === room.hostId }
      : null,
    canStart: Boolean(
      viewer && viewer.id === room.hostId && room.players.length >= 2,
    ),
  };
}

function publicRoomView(room) {
  return {
    code: room.code,
    status: room.status,
    ...gameSummary(room),
    playerCount: room.players.length,
    maxPlayers: MAX_PLAYERS,
    joinable: room.status === 'lobby' && room.players.length < MAX_PLAYERS,
  };
}

function openRoomList(rooms) {
  return [...rooms.values()]
    .filter((room) => room.status === 'lobby' && room.players.length < MAX_PLAYERS)
    .sort((left, right) => right.createdAt - left.createdAt)
    .slice(0, 12)
    .map((room) => ({
      code: room.code,
      ...gameSummary(room),
      hostName: room.players[0]?.name ?? '',
      playerCount: room.players.length,
      maxPlayers: MAX_PLAYERS,
      joinable: true,
    }));
}

function roomPayload(room, viewer) {
  if (room.state) {
    return {
      code: room.code,
      status: room.status,
      you: { id: viewer.id, name: viewer.name },
      game: getView(room.state, viewer.id),
    };
  }
  return lobbyView(room, viewer);
}

async function serveFile(response, root, relativePath, { immutable = false } = {}) {
  const safeRelative = decodeURIComponent(relativePath).replace(/\\/g, '/');
  if (safeRelative.includes('\0')) throw httpError(404, 'File non trovato.');
  const filePath = path.resolve(root, `.${safeRelative.startsWith('/') ? '' : '/'}${safeRelative}`);
  const relative = path.relative(root, filePath);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw httpError(404, 'File non trovato.');
  }
  let info;
  try {
    info = await stat(filePath);
  } catch {
    throw httpError(404, 'File non trovato.');
  }
  if (!info.isFile()) throw httpError(404, 'File non trovato.');
  const data = await readFile(filePath);
  response.writeHead(200, {
    'content-type': MIME_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
    'content-length': data.length,
    'cache-control': immutable ? 'public, max-age=3600' : 'no-cache',
  });
  response.end(data);
}

export function createApp({
  staticDir = DEFAULT_CLIENT_DIR,
  roomTtlMs = ROOM_TTL_MS,
  now = () => Date.now(),
} = {}) {
  const rooms = new Map();
  const clientRoot = path.resolve(staticDir);

  const cleanup = setInterval(() => {
    const timestamp = now();
    for (const [code, room] of rooms) {
      if (timestamp - room.lastActivity > roomTtlMs) rooms.delete(code);
    }
  }, 60_000);
  cleanup.unref?.();

  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const parts = url.pathname.split('/').filter(Boolean);

      if (parts[0] === 'api') {
        if (request.method === 'GET' && parts[1] === 'health') {
          sendJSON(response, 200, { ok: true });
          return;
        }

        if (request.method === 'GET' && parts[1] === 'rooms' && parts.length === 2) {
          sendJSON(response, 200, { rooms: openRoomList(rooms) });
          return;
        }

        if (request.method === 'POST' && parts[1] === 'rooms' && parts.length === 2) {
          const body = await readJSON(request);
          const name = cleanName(body.name);
          if (!name) throw httpError(400, 'Inserisci un nome.');
          const game = gameById(body.gameId ?? DEFAULT_GAME_ID);
          if (!game) throw httpError(400, 'Gioco sconosciuto.');
          const variantId = body.variantId ?? DEFAULT_VARIANT_ID;
          if (variantId !== DEFAULT_VARIANT_ID) {
            throw httpError(400, 'Variante sconosciuta.');
          }
          const code = roomCode(rooms);
          const room = {
            code,
            status: 'lobby',
            gameId: game.id,
            variantId,
            hostId: 'p1',
            players: [
              {
                id: 'p1',
                name,
                colorId: PLAYER_COLORS[0].id,
                token: playerToken(),
              },
            ],
            state: null,
            createdAt: now(),
            lastActivity: now(),
          };
          rooms.set(code, room);
          const host = room.players[0];
          sendJSON(response, 201, {
            code,
            playerId: host.id,
            token: host.token,
            room: lobbyView(room, host),
          });
          return;
        }

        if (parts[1] !== 'rooms' || !parts[2]) {
          throw httpError(404, 'Endpoint non trovato.');
        }

        const code = decodeURIComponent(parts[2]).toUpperCase();
        const room = rooms.get(code);
        if (!room) throw httpError(404, 'Stanza non trovata.');
        room.lastActivity = now();
        const token = tokenFrom(request, url);
        const viewer = playerFor(room, token);

        if (request.method === 'GET' && parts.length === 3) {
          if (!token) {
            sendJSON(response, 200, publicRoomView(room));
            return;
          }
          if (!viewer) throw httpError(403, 'Token non valido.');
          sendJSON(response, 200, roomPayload(room, viewer));
          return;
        }

        if (request.method === 'POST' && parts[3] === 'join' && parts.length === 4) {
          const body = await readJSON(request);
          const name = cleanName(body.name);
          if (!name) throw httpError(400, 'Inserisci un nome.');
          if (room.status !== 'lobby') {
            throw httpError(409, 'La partita è già iniziata.');
          }
          if (room.players.length >= MAX_PLAYERS) {
            throw httpError(409, 'La stanza è piena.');
          }
          const player = {
            id: `p${room.players.length + 1}`,
            name,
            colorId: PLAYER_COLORS[room.players.length].id,
            token: playerToken(),
          };
          room.players.push(player);
          sendJSON(response, 200, {
            code,
            playerId: player.id,
            token: player.token,
            room: lobbyView(room, player),
          });
          return;
        }

        if (request.method === 'POST' && parts[3] === 'start' && parts.length === 4) {
          if (!viewer) throw httpError(403, 'Token non valido.');
          if (viewer.id !== room.hostId) {
            throw httpError(403, 'Solo chi ha creato la stanza può avviare la partita.');
          }
          if (room.status !== 'lobby') {
            throw httpError(409, 'La partita è già iniziata.');
          }
          if (room.players.length < 2) {
            throw httpError(409, 'Servono almeno 2 giocatori.');
          }
          room.state = createGame({
            gameId: roomGameId(room),
            variant: roomVariantId(room),
            players: room.players.map(({ id, name, colorId }) => ({ id, name, colorId })),
            seed: crypto.randomInt(0, 2 ** 31),
          });
          room.status = 'playing';
          room.lastActivity = now();
          sendJSON(response, 200, roomPayload(room, viewer));
          return;
        }

        if (request.method === 'POST' && parts[3] === 'action' && parts.length === 4) {
          if (!viewer) throw httpError(403, 'Token non valido.');
          if (!room.state) throw httpError(409, 'La partita non è ancora iniziata.');
          if (room.status === 'finished') throw httpError(409, 'La partita è terminata.');
          const body = await readJSON(request);
          try {
            applyAction(room.state, viewer.id, body.action);
          } catch (error) {
            if (error instanceof GameError) throw httpError(400, error.message);
            throw error;
          }
          if (room.state.phase === 'game-over') room.status = 'finished';
          room.lastActivity = now();
          sendJSON(response, 200, roomPayload(room, viewer));
          return;
        }

        throw httpError(404, 'Endpoint non trovato.');
      }

      if (request.method !== 'GET' && request.method !== 'HEAD') {
        throw httpError(405, 'Metodo non consentito.');
      }

      if (url.pathname.startsWith('/engine/')) {
        await serveFile(response, ENGINE_DIR, url.pathname.slice('/engine'.length), {
          immutable: true,
        });
        return;
      }

      const relative = url.pathname === '/' ? '/index.html' : url.pathname;
      await serveFile(response, clientRoot, relative);
    } catch (error) {
      if (response.headersSent) {
        response.end();
        return;
      }
      const status = error.status ?? 500;
      if (status >= 500) console.error(error);
      sendJSON(response, status, {
        error: error.status ? error.message : 'Errore interno del server.',
      });
    }
  });

  return {
    server,
    rooms,
    close() {
      clearInterval(cleanup);
      return new Promise((resolve) => {
        if (!server.listening) {
          resolve();
          return;
        }
        server.close(() => resolve());
      });
    },
  };
}

export function startServer({ port = Number(process.env.PORT) || 3000, host = '0.0.0.0' } = {}) {
  const app = createApp();
  app.server.listen(port, host, () => {
    const actualPort = app.server.address().port;
    console.log('');
    console.log('  Ticket to Ride — versione offline');
    console.log(`  In locale:   http://localhost:${actualPort}`);
    for (const interfaces of Object.values(os.networkInterfaces())) {
      for (const iface of interfaces ?? []) {
        if (iface.family === 'IPv4' && !iface.internal) {
          console.log(`  In rete:     http://${iface.address}:${actualPort}`);
        }
      }
    }
    console.log('');
    console.log('  Le stanze sono private: si entra solo con il codice.');
    console.log('  Premi Ctrl+C per fermare il server.');
    console.log('');
  });
  return app;
}

const isDirectRun =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectRun) {
  startServer();
}
