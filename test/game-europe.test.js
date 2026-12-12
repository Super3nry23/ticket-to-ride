import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, getView } from '../src/engine/game.js';
import { PLAYER_COLORS } from '../src/engine/data.js';

const makePlayers = (n) =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Giocatore ${i + 1}`,
    colorId: PLAYER_COLORS[i].id,
  }));

function completeSetup(state, keep = 2) {
  while (state.phase === 'setup') {
    const player = state.players.find((candidate) => candidate.initialOptions.length > 0);
    applyAction(state, player.id, {
      type: 'KEEP_INITIAL_TICKETS',
      ticketIds: player.initialOptions.slice(0, keep).map((t) => t.id),
    });
  }
}

test('la preparazione Europa distribuisce 4 carte, 1 lungo e 3 normali', () => {
  const state = createGame({ gameId: 'europe', players: makePlayers(2), seed: 7, startingPlayer: 0 });
  assert.equal(state.game, 'europe');
  assert.equal(state.options.trainsPerPlayer, 45);
  for (const player of state.players) {
    assert.equal(player.trains, 45);
    assert.equal(player.stationsLeft, 3);
    assert.equal(player.hand.length, 4);
    assert.equal(player.initialOptions.length, 4);
    assert.equal(player.initialOptions.filter((t) => t.long).length, 1);
  }
  assert.equal(state.faceUp.length, 5);
  assert.equal(state.longTicketDeck.length, 0);
  assert.equal(state.ticketDeck.length, 34); // 40 normali - 3 a testa
});

test('gli USA restano invariati', () => {
  const state = createGame({ players: makePlayers(2), seed: 7, startingPlayer: 0, initialTickets: 3 });
  assert.equal(state.game, 'usa');
  assert.equal(state.players[0].stationsLeft, 0);
  assert.equal(state.players[0].initialOptions.length, 3);
  assert.equal(state.ticketDeck.length, 24);
});

test('lo stato Europa espone variante, stazioni e tunnel iniziali', () => {
  const state = createGame({ gameId: 'europe', players: makePlayers(2), seed: 7, startingPlayer: 0 });
  assert.equal(state.variant, 'base');
  assert.deepEqual(state.stationCities, {});
  assert.equal(state.pendingTunnel, null);
  assert.equal(state.longTicketDeck.length, 0);
  for (const player of state.players) {
    assert.deepEqual(player.stations, []);
  }
});

test('la vista Europa espone gioco, stazioni e stato pubblico', () => {
  const state = createGame({ gameId: 'europe', players: makePlayers(2), seed: 7, startingPlayer: 0 });
  const view = getView(state, 'p1');
  assert.equal(view.game, 'europe');
  assert.equal(view.variant, 'base');
  assert.deepEqual(view.stationCities, {});
  assert.equal(view.pendingTunnel, null);
  assert.equal(view.rules.stations, true);
  assert.equal(view.players[0].stationsLeft, 3);
  assert.equal(view.players[1].stationsLeft, 3);
});

test('in Europa i biglietti scartati non tornano nel mazzo', () => {
  const state = createGame({ gameId: 'europe', players: makePlayers(2), seed: 7, startingPlayer: 0 });
  completeSetup(state, 2);
  assert.equal(state.phase, 'playing');
  assert.equal(state.ticketDeck.length, 34);
  assert.equal(state.longTicketDeck.length, 0);
});
