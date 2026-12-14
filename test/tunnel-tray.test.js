import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, getView } from '../src/engine/game.js';
import { PLAYER_COLORS } from '../src/engine/data.js';
import { renderTray, resolveTrayPay } from '../src/client/js/game-ui.js';

const makePlayers = (n) =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Giocatore ${i + 1}`,
    colorId: PLAYER_COLORS[i].id,
  }));

function completeSetup(state) {
  while (state.phase === 'setup') {
    const player = state.players.find((candidate) => candidate.initialOptions.length > 0);
    applyAction(state, player.id, {
      type: 'KEEP_INITIAL_TICKETS',
      ticketIds: player.initialOptions.slice(0, 2).map((ticket) => ticket.id),
    });
  }
}

function pendingTunnel({ hand = ['blue', 'blue', 'blue', 'locomotive'], deck = ['red', 'blue', 'blue'], cards = ['blue', 'blue'] } = {}) {
  const state = createGame({ gameId: 'europe', players: makePlayers(2), seed: 7, startingPlayer: 0 });
  completeSetup(state);
  const p1 = state.players[0];
  p1.hand = [...hand];
  state.trainDeck = [...deck];
  state.trainDiscard = [];
  applyAction(state, 'p1', { type: 'CLAIM_ROUTE', routeId: 'e094', cards });
  return state;
}

const actorCtx = {
  trayPay: { type: 'tunnel', actorId: 'p1', routeId: 'e094', selection: { blue: 1, locomotive: 1 } },
  tunnelReveal: { done: true, shown: 3 },
};

test('la galleria usa il colore base e le locomotive non impegnate', () => {
  const state = pendingTunnel();
  const view = getView(state, 'p1');
  const pay = resolveTrayPay(view, { view, hidden: false }, actorCtx);
  assert.equal(pay.kind, 'tunnel');
  assert.equal(pay.need, 2);
  assert.equal(pay.validation.ok, true);
  assert.equal(pay.eligible('blue'), true);
  assert.equal(pay.eligible('locomotive'), true);
  assert.equal(pay.eligible('red'), false);
});

test('durante la rivelazione non si paga e non si pesca', () => {
  const view = getView(pendingTunnel(), 'p1');
  const ctx = { ...actorCtx, tunnelReveal: { done: false, shown: 1 } };
  assert.equal(resolveTrayPay(view, { view, hidden: false }, ctx), null);
  const html = renderTray({ view, hidden: false }, ctx);
  assert.match(html, /tunnel-status/);
  assert.doesNotMatch(html, /data-action="tunnel-pay"/);
  assert.doesNotMatch(html, /data-action="draw-deck"/);
  assert.doesNotMatch(html, /data-action="draw-tickets"/);
});

test('a rivelazione finita compare il pannello di pagamento', () => {
  const view = getView(pendingTunnel(), 'p1');
  const html = renderTray({ view, hidden: false }, actorCtx);
  assert.match(html, /Completa la galleria/);
  assert.match(html, /pay-panel--tunnel/);
  assert.match(html, /data-action="tunnel-pay"/);
  assert.match(html, /data-action="tunnel-abandon"/);
  assert.doesNotMatch(html, /tunnel-status/);
});

test('senza carte extra valide resta solo la rinuncia', () => {
  const view = getView(pendingTunnel({ hand: ['blue', 'blue', 'locomotive'] }), 'p1');
  const ctx = {
    trayPay: { type: 'tunnel', actorId: 'p1', routeId: 'e094', selection: {} },
    tunnelReveal: { done: true, shown: 3 },
  };
  const pay = resolveTrayPay(view, { view, hidden: false }, ctx);
  assert.equal(pay.eligible('blue'), false);
  assert.equal(pay.eligible('locomotive'), true);
  const html = renderTray({ view, hidden: false }, ctx);
  assert.match(html, /Non hai abbastanza carte/);
  assert.match(html, /data-action="tunnel-pay"[^>]*disabled/);
});

test('una galleria con base locomotiva accetta solo locomotive', () => {
  const state = pendingTunnel({
    hand: ['locomotive', 'locomotive', 'locomotive'],
    deck: ['red', 'blue', 'locomotive'],
    cards: ['locomotive', 'locomotive'],
  });
  const view = getView(state, 'p1');
  assert.equal(view.pendingTunnel.baseColor, 'locomotive');
  const ctx = {
    trayPay: { type: 'tunnel', actorId: 'p1', routeId: 'e094', selection: { locomotive: 1 } },
    tunnelReveal: { done: true, shown: 3 },
  };
  const pay = resolveTrayPay(view, { view, hidden: false }, ctx);
  assert.equal(pay.eligible('locomotive'), true);
  assert.equal(pay.eligible('blue'), false);
});

test('chi non agisce vede lo stato ma non i comandi', () => {
  const state = pendingTunnel();
  state.turn = 1;
  const view = getView(state, 'p1');
  const html = renderTray({ view, hidden: false }, { tunnelReveal: { done: true, shown: 3 } });
  assert.match(html, /tunnel-status/);
  assert.doesNotMatch(html, /data-action="tunnel-pay"/);
});

test('una galleria a costo zero non mostra il pannello di pagamento', () => {
  const state = createGame({ gameId: 'europe', players: makePlayers(2), seed: 7, startingPlayer: 0 });
  completeSetup(state);
  const p1 = state.players[0];
  p1.hand = ['blue', 'blue'];
  state.trainDeck = ['red', 'white', 'green'];
  state.trainDiscard = [];
  applyAction(state, 'p1', { type: 'CLAIM_ROUTE', routeId: 'e094', cards: ['blue', 'blue'] });
  const view = getView(state, 'p1');
  assert.equal(view.pendingTunnel.extraNeeded, 0);
  const ctx = {
    trayPay: { type: 'tunnel', actorId: 'p1', routeId: 'e094', selection: {} },
    tunnelReveal: { done: true, shown: 3 },
  };
  assert.equal(resolveTrayPay(view, { view, hidden: false }, ctx), null);
  const html = renderTray({ view, hidden: false }, ctx);
  assert.doesNotMatch(html, /data-action="tunnel-pay"/);
  assert.match(html, /tunnel-status/);
});

test('una galleria grigia usa il colore base e la lunghezza della tratta', () => {
  const state = createGame({ gameId: 'europe', players: makePlayers(2), seed: 7, startingPlayer: 0 });
  completeSetup(state);
  const p1 = state.players[0];
  p1.hand = ['blue', 'blue', 'blue', 'blue', 'blue', 'blue', 'blue'];
  state.trainDeck = ['red', 'red', 'blue'];
  state.trainDiscard = [];
  applyAction(state, 'p1', {
    type: 'CLAIM_ROUTE',
    routeId: 'e043',
    cards: ['blue', 'blue', 'blue', 'blue', 'blue', 'blue'],
  });
  const view = getView(state, 'p1');
  assert.equal(view.pendingTunnel.baseColor, 'blue');
  assert.equal(view.pendingTunnel.extraNeeded, 1);
  const ctx = {
    trayPay: { type: 'tunnel', actorId: 'p1', routeId: 'e043', selection: { blue: 1 } },
    tunnelReveal: { done: true, shown: 3 },
  };
  const html = renderTray({ view, hidden: false }, ctx);
  assert.match(html, /Carte blu o locomotive/);
  assert.doesNotMatch(html, /grigia/i);
  assert.match(html, /Galleria · 6/);
  assert.match(html, /\+15 punti/);
});
