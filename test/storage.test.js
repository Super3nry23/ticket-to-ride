import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, createGame } from '../src/engine/game.js';
import { loadLocalGame, normalizeGame } from '../src/client/js/storage.js';

const players = [
  { id: 'p1', name: 'Enrico', colorId: 'red' },
  { id: 'p2', name: 'Anna', colorId: 'blue' },
];

test('un salvataggio senza game diventa USA senza perdere lo stato', () => {
  const old = { version: 1, phase: 'playing', players: [{ id: 'p1' }, { id: 'p2' }], routes: {} };
  const game = normalizeGame(old);
  assert.equal(game.game, 'usa');
  assert.equal(game.variant, 'base');
  assert.deepEqual(game.stationCities, {});
});

test('normalizeGame aggiunge i default dei salvataggi vecchi senza toccare il resto', () => {
  const old = {
    version: 1,
    phase: 'playing',
    players: [{ id: 'p1', trains: 31, score: 12 }, { id: 'p2' }],
    routes: { r001: 'p1' },
  };
  const game = normalizeGame(old);

  assert.equal(game.phase, 'playing');
  assert.deepEqual(game.routes, { r001: 'p1' });
  assert.equal(game.players[0].trains, 31);
  assert.equal(game.players[0].score, 12);
  assert.equal(game.pendingTunnel, null);
  assert.deepEqual(game.longTicketDeck, []);
  assert.equal(game.options.trainsPerPlayer, 45);
  assert.equal(game.options.stations, false);

  for (const player of game.players) {
    assert.equal(player.stationsLeft, 0);
    assert.deepEqual(player.stations, []);
  }
});

test('normalizeGame non sovrascrive game, variante e opzioni già presenti', () => {
  const options = { trainsPerPlayer: 45, stations: true, stationCosts: [1, 2, 3] };
  const old = {
    version: 1,
    game: 'europe',
    variant: 'base',
    phase: 'playing',
    players: [
      { id: 'p1', stationsLeft: 2, stations: [{ cityId: 'paris' }] },
      { id: 'p2', stationsLeft: 3, stations: [] },
    ],
    stationCities: { paris: 'p1' },
    pendingTunnel: { routeId: 'e094', playerId: 'p2' },
    longTicketDeck: [{ id: 't01' }],
    options,
  };
  const game = normalizeGame(old);

  assert.equal(game.game, 'europe');
  assert.equal(game.variant, 'base');
  assert.equal(game.options.trainsPerPlayer, 45);
  assert.equal(game.options.stations, true);
  assert.deepEqual(game.options.stationCosts, [1, 2, 3]);
  assert.equal(game.options.drawTickets, 3);
  assert.deepEqual(game.stationCities, { paris: 'p1' });
  assert.deepEqual(game.pendingTunnel, { routeId: 'e094', playerId: 'p2' });
  assert.deepEqual(game.longTicketDeck, [{ id: 't01' }]);
  assert.equal(game.players[0].stationsLeft, 2);
  assert.deepEqual(game.players[0].stations, [{ cityId: 'paris' }]);
});

test('un salvataggio USA con opzioni parziali recupera i default mancanti', () => {
  const state = createGame({ players, seed: 7, startingPlayer: 0, initialTickets: 3 });
  for (const player of state.players) {
    applyAction(state, player.id, {
      type: 'KEEP_INITIAL_TICKETS',
      ticketIds: player.initialOptions.slice(0, 2).map((ticket) => ticket.id),
    });
  }
  state.options = { initialTickets: 3 };

  const game = normalizeGame(state);
  assert.equal(game.options.initialTickets, 3);
  assert.equal(game.options.drawTickets, 3);
  assert.equal(game.options.drawKeepMin, 1);
  assert.equal(game.options.ticketDiscard, 'deck');
  assert.equal(game.options.faceUpCards, 5);

  applyAction(game, 'p1', { type: 'DRAW_TICKETS' });
  assert.equal(game.phase, 'ticket-choice');
  assert.equal(game.pendingTickets.length, 3);
});

test('loadLocalGame applica la migrazione al salvataggio letto', () => {
  const previous = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };

  try {
    store.set(
      'ttr:local:v1',
      JSON.stringify({
        version: 1,
        savedAt: 42,
        privacy: true,
        game: {
          version: 1,
          phase: 'playing',
          players: [{ id: 'p1' }, { id: 'p2' }],
          routes: {},
        },
      }),
    );

    const loaded = loadLocalGame();
    assert.equal(loaded.game.game, 'usa');
    assert.equal(loaded.game.variant, 'base');
    assert.deepEqual(loaded.game.stationCities, {});
    assert.equal(loaded.game.players[0].stationsLeft, 0);
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});
