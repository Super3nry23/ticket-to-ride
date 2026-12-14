import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, getView } from '../src/engine/game.js';
import { PLAYER_COLORS } from '../src/engine/data.js';
import { EUROPE } from '../src/engine/games/europe.js';
import { renderBoard } from '../src/client/js/board.js';

const makePlayers = (n) =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Giocatore ${i + 1}`,
    colorId: PLAYER_COLORS[i].id,
  }));

function pendingView() {
  const state = createGame({ gameId: 'europe', players: makePlayers(2), seed: 7, startingPlayer: 0 });
  while (state.phase === 'setup') {
    const player = state.players.find((candidate) => candidate.initialOptions.length > 0);
    applyAction(state, player.id, {
      type: 'KEEP_INITIAL_TICKETS',
      ticketIds: player.initialOptions.slice(0, 2).map((ticket) => ticket.id),
    });
  }
  const p1 = state.players[0];
  p1.hand = ['blue', 'blue', 'blue', 'locomotive'];
  state.trainDeck = ['red', 'blue', 'blue'];
  state.trainDiscard = [];
  applyAction(state, 'p1', { type: 'CLAIM_ROUTE', routeId: 'e094', cards: ['blue', 'blue'] });
  return getView(state, 'p1');
}

const reveal = {
  routeId: 'e094',
  revealed: ['blue', 'red', 'blue'],
  baseColor: 'blue',
  extraNeeded: 2,
  done: false,
};

test('la capsula mostra tre carte e il costo extra', () => {
  const svg = renderBoard(pendingView(), { tunnelReveal: reveal });
  assert.match(svg, /class="tunnel-capsule/);
  assert.equal((svg.match(/class="tunnel-card/g) ?? []).length, 3);
  assert.match(svg, /class="tunnel-cost"[^>]*>[\s\S]*?2[\s\S]*?carte in più/);
});

test('senza rivelazione non c\'è capsula, a rivelazione finita resta', () => {
  const view = pendingView();
  assert.doesNotMatch(renderBoard(view, {}), /class="tunnel-capsule/);
  const done = renderBoard(view, { tunnelReveal: { ...reveal, done: true } });
  assert.match(done, /class="tunnel-capsule[^"]*is-done/);
  assert.equal((done.match(/class="tunnel-card/g) ?? []).length, 3);
});

test('la capsula resta dentro il tabellone per tutte le gallerie', () => {
  const view = pendingView();
  for (const route of EUROPE.routes.filter((route) => route.type === 'tunnel')) {
    const svg = renderBoard(view, { tunnelReveal: { ...reveal, routeId: route.id } });
    const match = svg.match(
      /<foreignObject[^>]*x="([\d.-]+)"[^>]*y="([\d.-]+)"[^>]*width="([\d.-]+)"[^>]*height="([\d.-]+)"/,
    );
    assert.ok(match, `capsula assente su ${route.id}`);
    const [x, y, width, height] = match.slice(1).map(Number);
    assert.ok(x >= 0 && x + width <= EUROPE.board.width, `capsula fuori in X su ${route.id}`);
    assert.ok(y >= 0 && y + height <= EUROPE.board.height, `capsula fuori in Y su ${route.id}`);
  }
});
