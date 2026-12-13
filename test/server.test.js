import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server/server.js';

let app;
let base;
let staticDir;

before(async () => {
  staticDir = await mkdtemp(path.join(tmpdir(), 'ttr-static-'));
  await writeFile(path.join(staticDir, 'index.html'), '<!doctype html><title>Prova</title>');
  app = createApp({ staticDir });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${app.server.address().port}`;
});

after(async () => {
  await app.close();
  await rm(staticDir, { recursive: true, force: true });
});

async function call(urlPath, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers['x-player-token'] = token;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(base + urlPath, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { status: response.status, data };
}

async function createRoom(name = 'Enrico', options = {}) {
  const result = await call('/api/rooms', { method: 'POST', body: { name, ...options } });
  assert.equal(result.status, 201);
  return result.data;
}

test('la pagina statica viene servita e il path traversal è bloccato', async () => {
  const page = await fetch(base + '/');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Prova/);

  const attack = await fetch(base + '/%2e%2e/package.json');
  assert.equal(attack.status, 404);
});

test('i file del motore non vengono mai serviti come immutabili', async () => {
  // La cache "immutabile" di un'ora ha già nascosto un aggiornamento dei dati
  // di gioco: i file del motore devono essere sempre rivalidati.
  const response = await fetch(base + '/engine/games/europe-data.js');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-cache');
});

test('creare una stanza restituisce codice, id e token senza esporli agli altri', async () => {
  const room = await createRoom();
  assert.equal(room.code.length, 5);
  assert.equal(room.playerId, 'p1');
  assert.ok(room.token.length >= 20);
  assert.equal(room.room.status, 'lobby');
  assert.equal(room.room.playerCount, 1);
  assert.equal(room.room.gameId, 'usa');
  assert.equal(room.room.gameName, 'Stati Uniti');
  assert.equal(room.room.variantId, 'base');
  assert.equal(room.room.variantName, 'Base');

  const publicView = await call(`/api/rooms/${room.code}`);
  assert.equal(publicView.status, 200);
  assert.equal(publicView.data.playerCount, 1);
  assert.equal(publicView.data.joinable, true);
  assert.equal(publicView.data.players, undefined);
  assert.equal(JSON.stringify(publicView.data).includes(room.token), false);
});

test('le stanze aperte sono elencate senza token e solo se si può entrare', async () => {
  const room = await createRoom('Elena');
  const list = await call('/api/rooms');
  assert.equal(list.status, 200);
  const entry = list.data.rooms.find((item) => item.code === room.code);
  assert.ok(entry, 'la stanza appena creata compare nell’elenco');
  assert.equal(entry.hostName, 'Elena');
  assert.equal(entry.playerCount, 1);
  assert.equal(entry.maxPlayers, 5);
  assert.equal(entry.joinable, true);
  assert.equal(JSON.stringify(entry).includes(room.token), false);
  assert.equal(Object.hasOwn(entry, 'players'), false);
});

test('si entra con il codice, la stanza è privata e il massimo è 5', async () => {
  const room = await createRoom();
  const joined = await call(`/api/rooms/${room.code}/join`, {
    method: 'POST',
    body: { name: 'Anna' },
  });
  assert.equal(joined.status, 200);
  assert.equal(joined.data.playerId, 'p2');

  for (const name of ['Luca', 'Sara', 'Marco']) {
    const extra = await call(`/api/rooms/${room.code}/join`, {
      method: 'POST',
      body: { name },
    });
    assert.equal(extra.status, 200);
  }
  const sixth = await call(`/api/rooms/${room.code}/join`, {
    method: 'POST',
    body: { name: 'Piero' },
  });
  assert.equal(sixth.status, 409);
  assert.match(sixth.data.error, /piena/i);
});

test('solo il padrone può avviare e le azioni sono validate', async () => {
  const room = await createRoom();
  const guest = await call(`/api/rooms/${room.code}/join`, {
    method: 'POST',
    body: { name: 'Anna' },
  });

  const guestStart = await call(`/api/rooms/${room.code}/start`, {
    method: 'POST',
    token: guest.data.token,
  });
  assert.equal(guestStart.status, 403);

  const started = await call(`/api/rooms/${room.code}/start`, {
    method: 'POST',
    token: room.token,
  });
  assert.equal(started.status, 200);
  assert.equal(started.data.game.phase, 'setup');
  assert.equal(started.data.game.you.initialOptions.length, 3);

  const p1View = started.data.game;
  const p1Keep = p1View.you.initialOptions.slice(0, 2).map((ticket) => ticket.id);
  const keepP1 = await call(`/api/rooms/${room.code}/action`, {
    method: 'POST',
    token: room.token,
    body: { action: { type: 'KEEP_INITIAL_TICKETS', ticketIds: p1Keep } },
  });
  assert.equal(keepP1.status, 200);
  assert.equal(keepP1.data.game.setupPlayerId, 'p2');

  const wrongTurn = await call(`/api/rooms/${room.code}/action`, {
    method: 'POST',
    token: room.token,
    body: { action: { type: 'KEEP_INITIAL_TICKETS', ticketIds: p1Keep } },
  });
  assert.equal(wrongTurn.status, 400);
  assert.match(wrongTurn.data.error, /turno|scelta|scelto/i);

  const p2View = await call(`/api/rooms/${room.code}`, { token: guest.data.token });
  const p2Keep = p2View.data.game.you.initialOptions.slice(0, 2).map((ticket) => ticket.id);
  const keepP2 = await call(`/api/rooms/${room.code}/action`, {
    method: 'POST',
    token: guest.data.token,
    body: { action: { type: 'KEEP_INITIAL_TICKETS', ticketIds: p2Keep } },
  });
  assert.equal(keepP2.status, 200);
  assert.equal(keepP2.data.game.phase, 'playing');

  const hidden = await call(`/api/rooms/${room.code}`, { token: room.token });
  const p2Public = hidden.data.game.players.find((p) => p.id === 'p2');
  assert.equal(p2Public.hand, undefined);
  assert.equal(p2Public.tickets, undefined);
  assert.equal(typeof p2Public.handCount, 'number');

  const lateJoin = await call(`/api/rooms/${room.code}/join`, {
    method: 'POST',
    body: { name: 'Ritardatario' },
  });
  assert.equal(lateJoin.status, 409);
});

test('token sbagliato e stanza inesistente danno errori chiari', async () => {
  const room = await createRoom();
  const badToken = await call(`/api/rooms/${room.code}`, { token: 'nope' });
  assert.equal(badToken.status, 403);

  const missing = await call('/api/rooms/ZZZZZ');
  assert.equal(missing.status, 404);
});

test('gli errori del motore diventano 400 senza rompere la stanza', async () => {
  const room = await createRoom();
  const guest = await call(`/api/rooms/${room.code}/join`, {
    method: 'POST',
    body: { name: 'Anna' },
  });
  await call(`/api/rooms/${room.code}/start`, { method: 'POST', token: room.token });

  const bad = await call(`/api/rooms/${room.code}/action`, {
    method: 'POST',
    token: room.token,
    body: { action: { type: 'DRAW_TRAIN', source: 'deck' } },
  });
  assert.equal(bad.status, 400);
  assert.match(bad.data.error, /fase|turno/i);

  const stillAlive = await call(`/api/rooms/${room.code}`, { token: guest.data.token });
  assert.equal(stillAlive.status, 200);
  assert.equal(stillAlive.data.game.phase, 'setup');
});

test('creare una stanza Europa conserva la scelta e la mostra', async () => {
  const room = await createRoom('Enrico', { gameId: 'europe', variantId: 'base' });
  assert.equal(room.room.gameId, 'europe');
  assert.equal(room.room.gameName, 'Europa');
  assert.equal(room.room.variantId, 'base');
  assert.equal(room.room.variantName, 'Base');

  const publicView = await call(`/api/rooms/${room.code}`);
  assert.equal(publicView.status, 200);
  assert.equal(publicView.data.gameId, 'europe');
  assert.equal(publicView.data.gameName, 'Europa');
  assert.equal(publicView.data.variantId, 'base');
  assert.equal(publicView.data.variantName, 'Base');

  const list = await call('/api/rooms');
  const entry = list.data.rooms.find((item) => item.code === room.code);
  assert.equal(entry.gameId, 'europe');
  assert.equal(entry.gameName, 'Europa');
  assert.equal(entry.variantId, 'base');
  assert.equal(entry.variantName, 'Base');
});

test('un gioco o una variante sconosciuti vengono rifiutati', async () => {
  const unknownGame = await call('/api/rooms', {
    method: 'POST',
    body: { name: 'X', gameId: 'marte' },
  });
  assert.equal(unknownGame.status, 400);
  assert.match(unknownGame.data.error, /gioco/i);

  const unknownVariant = await call('/api/rooms', {
    method: 'POST',
    body: { name: 'X', gameId: 'europe', variantId: '1912' },
  });
  assert.equal(unknownVariant.status, 400);
  assert.match(unknownVariant.data.error, /variante/i);
});

test('avviare una stanza Europa crea lo stato Europa', async () => {
  const room = await createRoom('Enrico', { gameId: 'europe', variantId: 'base' });
  const guest = await call(`/api/rooms/${room.code}/join`, {
    method: 'POST',
    body: { name: 'Anna' },
  });
  assert.equal(guest.status, 200);

  const started = await call(`/api/rooms/${room.code}/start`, {
    method: 'POST',
    token: room.token,
  });
  assert.equal(started.status, 200);
  assert.equal(started.data.game.game, 'europe');
  assert.equal(started.data.game.variant, 'base');
  assert.equal(started.data.game.phase, 'setup');
  assert.equal(started.data.game.you.initialOptions.length, 4);
  assert.equal(started.data.game.you.initialOptions.filter((ticket) => ticket.long).length, 1);

  const guestView = await call(`/api/rooms/${room.code}`, { token: guest.data.token });
  assert.equal(guestView.status, 200);
  assert.equal(guestView.data.game.you.initialOptions.length, 4);
  assert.equal(guestView.data.game.you.initialOptions.filter((ticket) => ticket.long).length, 1);
});

test('le stanze esistenti senza gioco salvato restano Stati Uniti base', async () => {
  const room = await createRoom();
  const stored = app.rooms.get(room.code);
  delete stored.gameId;
  delete stored.variantId;

  const publicView = await call(`/api/rooms/${room.code}`);
  assert.equal(publicView.data.gameId, 'usa');
  assert.equal(publicView.data.gameName, 'Stati Uniti');
  assert.equal(publicView.data.variantId, 'base');
  assert.equal(publicView.data.variantName, 'Base');

  const guest = await call(`/api/rooms/${room.code}/join`, {
    method: 'POST',
    body: { name: 'Anna' },
  });
  const started = await call(`/api/rooms/${room.code}/start`, {
    method: 'POST',
    token: room.token,
  });
  assert.equal(started.status, 200);
  assert.equal(started.data.game.game, 'usa');
  assert.equal(started.data.game.variant, 'base');

  const guestView = await call(`/api/rooms/${room.code}`, { token: guest.data.token });
  assert.equal(guestView.status, 200);
  assert.equal(guestView.data.game.you.initialOptions.length, 3);
});
