import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, getView } from '../src/engine/game.js';
import { ROUTES, TICKETS, PLAYER_COLORS, cityById } from '../src/engine/data.js';

const makePlayers = (n) =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Giocatore ${i + 1}`,
    colorId: PLAYER_COLORS[i].id,
  }));

function newGame(n = 2, seed = 123, options = {}) {
  return createGame({
    players: makePlayers(n),
    seed,
    startingPlayer: 0,
    initialTickets: 3,
    ...options,
  });
}

function completeSetup(state, keep = 2) {
  while (state.phase === 'setup') {
    const player = state.players.find((candidate) => candidate.initialOptions.length > 0);
    applyAction(state, player.id, {
      type: 'KEEP_INITIAL_TICKETS',
      ticketIds: player.initialOptions.slice(0, keep).map((t) => t.id),
    });
  }
}

const findRoute = (a, b, color = null) =>
  ROUTES.find(
    (r) =>
      ((r.a === a && r.b === b) || (r.a === b && r.b === a)) &&
      (color === null || r.color === color),
  );

const findTicket = (a, b) =>
  TICKETS.find(
    (t) => (t.from === a && t.to === b) || (t.from === b && t.to === a),
  );

test('setup: 4 carte a testa, 5 scoperte, 3 biglietti e fase di scelta', () => {
  const state = newGame(2);
  assert.equal(state.phase, 'setup');
  assert.equal(state.faceUp.length, 5);
  assert.ok(state.faceUp.filter((c) => c === 'locomotive').length < 3);
  for (const player of state.players) {
    assert.equal(player.hand.length, 4);
    assert.equal(player.initialOptions.length, 3);
    assert.equal(player.trains, 45);
    assert.equal(player.score, 0);
  }
  assert.equal(state.trainDeck.length, 110 - 8 - 5);
  assert.equal(state.ticketDeck.length, 30 - 6);
});

test('setup: le 5 carte scoperte non partono mai con 3 locomotive', () => {
  for (let seed = 1; seed <= 80; seed++) {
    const state = newGame(2, seed);
    assert.ok(
      state.faceUp.filter((c) => c === 'locomotive').length < 3,
      `seed ${seed} ha 3 locomotive scoperte`,
    );
  }
});

test('la scelta iniziale è simultanea e richiede almeno 2 biglietti', () => {
  const state = newGame(2);
  const p1 = state.players[0];
  const [a, b, c] = p1.initialOptions;

  assert.throws(
    () => applyAction(state, p1.id, { type: 'KEEP_INITIAL_TICKETS', ticketIds: [a.id] }),
    /almeno 2/,
  );

  applyAction(state, p1.id, { type: 'KEEP_INITIAL_TICKETS', ticketIds: [a.id, b.id] });
  assert.equal(state.phase, 'setup');
  assert.deepEqual(getView(state, p1.id).you.initialOptions, []);
  assert.deepEqual(getView(state, 'p2').you.initialOptions.length, 3);
  assert.equal(getView(state, 'p2').canAct, true, 'il secondo giocatore può scegliere subito');
  assert.deepEqual(p1.tickets.map((t) => t.id), [a.id, b.id]);
  assert.equal(state.ticketDeck.length, 25, 'il biglietto scartato va in fondo');

  assert.throws(
    () => applyAction(state, p1.id, { type: 'KEEP_INITIAL_TICKETS', ticketIds: [a.id, b.id] }),
    /già scelto/i,
  );

  const p2 = state.players[1];
  applyAction(state, p2.id, {
    type: 'KEEP_INITIAL_TICKETS',
    ticketIds: p2.initialOptions.slice(0, 3).map((t) => t.id),
  });
  assert.equal(state.phase, 'playing');
  assert.equal(state.turn, 0);
  assert.equal(state.players[1].tickets.length, 3);
});

test('pescare due carte dal mazzo completa il turno, una sola no', () => {
  const state = newGame(2);
  completeSetup(state);
  const p1 = state.players[0];
  const before = p1.hand.length;

  applyAction(state, p1.id, { type: 'DRAW_TRAIN', source: 'deck' });
  assert.equal(state.turn, 0);
  assert.equal(p1.hand.length, before + 1);
  assert.equal(state.drawsThisTurn, 1);
  assert.equal(getView(state, p1.id).drawsThisTurn, 1);

  applyAction(state, p1.id, { type: 'DRAW_TRAIN', source: 'deck' });
  assert.equal(p1.hand.length, before + 2);
  assert.equal(state.turn, 1);
  assert.equal(state.players[1].hand.length, 4);
});

test('una locomotiva scoperta vale da sola il turno', () => {
  const state = newGame(2);
  completeSetup(state);
  const p1 = state.players[0];
  state.faceUp[0] = 'locomotive';
  state.faceUp[1] = 'red';
  state.faceUp[2] = 'blue';
  state.faceUp[3] = 'green';
  state.faceUp[4] = 'white';

  applyAction(state, p1.id, { type: 'DRAW_TRAIN', source: 'faceup', index: 0 });
  assert.equal(p1.hand.filter((c) => c === 'locomotive').length, 1);
  assert.equal(state.turn, 1, 'il turno passa subito');
  assert.equal(state.faceUp.length, 5, 'la carta scoperta viene rimpiazzata');
});

test('non si può prendere una locomotiva scoperta come seconda carta', () => {
  const state = newGame(2);
  completeSetup(state);
  const p1 = state.players[0];

  applyAction(state, p1.id, { type: 'DRAW_TRAIN', source: 'deck' });
  state.faceUp[0] = 'locomotive';
  assert.throws(
    () => applyAction(state, p1.id, { type: 'DRAW_TRAIN', source: 'faceup', index: 0 }),
    /prima carta|locomotiva/i,
  );
  assert.equal(state.turn, 0);
  assert.equal(state.drawsThisTurn, 1);
});

test('con 3 locomotive scoperte le 5 carte vengono rimpiazzate', () => {
  const state = newGame(2);
  completeSetup(state);
  const p1 = state.players[0];
  state.faceUp = ['locomotive', 'locomotive', 'locomotive', 'red', 'blue'];

  applyAction(state, p1.id, { type: 'DRAW_TRAIN', source: 'faceup', index: 3 });
  assert.equal(state.faceUp.length, 5);
  assert.ok(state.faceUp.filter((c) => c === 'locomotive').length < 3);
});

test('pescare biglietti ne mostra 3 e obbliga a tenerne almeno 1', () => {
  const state = newGame(2);
  completeSetup(state);
  const p1 = state.players[0];
  const p2 = state.players[1];

  applyAction(state, p1.id, { type: 'DRAW_TICKETS' });
  assert.equal(state.phase, 'ticket-choice');
  assert.equal(state.pendingTickets.length, 3);

  const view1 = getView(state, p1.id);
  const view2 = getView(state, p2.id);
  assert.equal(view1.you.pendingTickets.length, 3);
  assert.equal(view2.you.pendingTickets.length, 0, 'gli altri non vedono i biglietti pescati');

  assert.throws(
    () => applyAction(state, p1.id, { type: 'KEEP_TICKETS', ticketIds: [] }),
    /almeno 1/,
  );

  const keep = state.pendingTickets.slice(0, 2).map((t) => t.id);
  applyAction(state, p1.id, { type: 'KEEP_TICKETS', ticketIds: keep });
  assert.equal(state.phase, 'playing');
  assert.equal(p1.tickets.length, 4);
  assert.equal(state.turn, 1);
  assert.equal(state.pendingTickets.length, 0);
  assert.equal(state.ticketDeck.length, 24);
});

test('reclamare una tratta colorata paga le carte, scala i vagoni e segna i punti', () => {
  const state = newGame(2);
  completeSetup(state);
  const p1 = state.players[0];
  const route = findRoute('portland', 'salt-lake-city', 'blue');
  p1.hand = ['blue', 'blue', 'blue', 'blue', 'blue', 'locomotive', 'red'];
  state.turn = 0;
  state.trainDiscard = [];

  applyAction(state, p1.id, {
    type: 'CLAIM_ROUTE',
    routeId: route.id,
    cards: ['blue', 'blue', 'blue', 'blue', 'blue', 'locomotive'],
  });

  assert.equal(state.routes[route.id], p1.id);
  assert.equal(p1.score, 15);
  assert.equal(p1.trains, 39);
  assert.deepEqual(p1.hand, ['red']);
  assert.deepEqual(state.trainDiscard, [
    'blue',
    'blue',
    'blue',
    'blue',
    'blue',
    'locomotive',
  ]);
  assert.equal(state.turn, 1);
  assert.equal(state.log.at(-1).type, 'claim');
});

test('una tratta colorata non accetta carte di altri colori', () => {
  const state = newGame(2);
  completeSetup(state);
  const p1 = state.players[0];
  const route = findRoute('portland', 'salt-lake-city', 'blue');
  p1.hand = ['blue', 'blue', 'blue', 'blue', 'blue', 'red'];
  state.turn = 0;

  assert.throws(
    () =>
      applyAction(state, p1.id, {
        type: 'CLAIM_ROUTE',
        routeId: route.id,
        cards: ['blue', 'blue', 'blue', 'blue', 'blue', 'red'],
      }),
    /carte/i,
  );
});

test('una tratta grigia accetta un solo colore più locomotive, non colori misti', () => {
  const state = newGame(2);
  completeSetup(state);
  const p1 = state.players[0];
  const route = findRoute('duluth', 'omaha', 'grey');
  state.turn = 0;

  p1.hand = ['red', 'red'];
  applyAction(state, p1.id, {
    type: 'CLAIM_ROUTE',
    routeId: route.id,
    cards: ['red', 'red'],
  });
  assert.equal(state.routes[route.id], p1.id);

  const state2 = newGame(2);
  completeSetup(state2);
  const p2 = state2.players[0];
  state2.turn = 0;
  p2.hand = ['red', 'blue'];
  assert.throws(
    () =>
      applyAction(state2, p2.id, {
        type: 'CLAIM_ROUTE',
        routeId: route.id,
        cards: ['red', 'blue'],
      }),
    /colore|carte/i,
  );
});

test('non si può reclamare una tratta già occupata o senza vagoni sufficienti', () => {
  const state = newGame(2);
  completeSetup(state);
  const p1 = state.players[0];
  const p2 = state.players[1];
  const route = findRoute('duluth', 'omaha', 'grey');

  state.turn = 0;
  p1.hand = ['red', 'red'];
  applyAction(state, p1.id, { type: 'CLAIM_ROUTE', routeId: route.id, cards: ['red', 'red'] });

  state.turn = 1;
  p2.hand = ['red', 'red'];
  assert.throws(
    () => applyAction(state, p2.id, { type: 'CLAIM_ROUTE', routeId: route.id, cards: ['red', 'red'] }),
    /occupata|già/i,
  );

  const longRoute = findRoute('portland', 'salt-lake-city', 'blue');
  state.turn = 1;
  p2.trains = 3;
  p2.hand = Array(6).fill('blue');
  assert.throws(
    () =>
      applyAction(state, p2.id, {
        type: 'CLAIM_ROUTE',
        routeId: longRoute.id,
        cards: Array(6).fill('blue'),
      }),
    /vagoni/i,
  );
});

test('in 2-3 giocatori la seconda tratta doppia è chiusa, in 4-5 è disponibile', () => {
  const routeA = findRoute('vancouver', 'seattle', 'grey');
  const siblings = ROUTES.filter((r) => r.pairId === routeA.pairId);
  assert.equal(siblings.length, 2);
  const routeB = siblings.find((r) => r.id !== routeA.id);

  const two = newGame(2);
  completeSetup(two);
  two.players[0].hand = ['red'];
  two.turn = 0;
  applyAction(two, 'p1', {
    type: 'CLAIM_ROUTE',
    routeId: routeA.id,
    cards: ['red'],
  });
  two.turn = 1;
  two.players[1].hand = ['red'];
  assert.throws(
    () => applyAction(two, 'p2', { type: 'CLAIM_ROUTE', routeId: routeB.id, cards: ['red'] }),
    /chiusa|doppia/i,
  );

  const four = newGame(4);
  completeSetup(four);
  four.players[0].hand = ['red'];
  four.turn = 0;
  applyAction(four, 'p1', { type: 'CLAIM_ROUTE', routeId: routeA.id, cards: ['red'] });
  four.turn = 1;
  four.players[1].hand = ['red'];
  applyAction(four, 'p2', { type: 'CLAIM_ROUTE', routeId: routeB.id, cards: ['red'] });
  assert.equal(four.routes[routeA.id], 'p1');
  assert.equal(four.routes[routeB.id], 'p2');
});

test('lo stesso giocatore non può mai occupare entrambe le tratte doppie', () => {
  const routeA = findRoute('vancouver', 'seattle', 'grey');
  const routeB = ROUTES.find((r) => r.pairId === routeA.pairId && r.id !== routeA.id);
  const state = newGame(4);
  completeSetup(state);
  state.players[0].hand = ['red', 'red'];
  state.turn = 0;
  applyAction(state, 'p1', { type: 'CLAIM_ROUTE', routeId: routeA.id, cards: ['red'] });

  state.turn = 0;
  assert.throws(
    () => applyAction(state, 'p1', { type: 'CLAIM_ROUTE', routeId: routeB.id, cards: ['red'] }),
    /entrambe|stesso giocatore|doppia/i,
  );
});

test('la fine partita dà un ultimo turno a tutti e calcola biglietti e percorso più lungo', () => {
  const state = newGame(2);
  completeSetup(state);
  const [p1, p2] = state.players;

  const kcHouston = findTicket('kansas-city', 'houston');
  const laNewYork = findTicket('los-angeles', 'new-york');
  p1.tickets = [kcHouston, laNewYork];
  p2.tickets = [];

  const kcOkc = findRoute('kansas-city', 'oklahoma-city');
  const okcDallas = findRoute('oklahoma-city', 'dallas');
  const dallasHouston = findRoute('dallas', 'houston');
  state.routes[kcOkc.id] = p1.id;
  state.routes[okcDallas.id] = p1.id;
  state.routes[dallasHouston.id] = p1.id;
  p1.score = 30;
  p2.score = 20;
  p1.trains = 3;
  p2.trains = 10;
  p1.hand = ['blue', 'blue'];
  state.turn = 0;

  const shortRoute = findRoute('kansas-city', 'st-louis', 'blue');
  applyAction(state, p1.id, {
    type: 'CLAIM_ROUTE',
    routeId: shortRoute.id,
    cards: ['blue', 'blue'],
  });

  assert.equal(p1.trains, 1);
  assert.equal(state.phase, 'playing', 'la partita non finisce subito');
  assert.equal(state.finalTurnsRemaining, 2);
  assert.equal(state.turn, 1);

  applyAction(state, p2.id, { type: 'DRAW_TRAIN', source: 'deck' });
  applyAction(state, p2.id, { type: 'DRAW_TRAIN', source: 'deck' });
  assert.equal(state.phase, 'playing');
  assert.equal(state.finalTurnsRemaining, 1);
  assert.equal(state.turn, 0);

  applyAction(state, p1.id, { type: 'DRAW_TRAIN', source: 'deck' });
  applyAction(state, p1.id, { type: 'DRAW_TRAIN', source: 'deck' });
  assert.equal(state.phase, 'game-over');

  const result = state.results.players.find((p) => p.id === p1.id);
  assert.equal(result.routePoints, 32);
  assert.equal(result.ticketPoints, -16);
  assert.equal(result.completedTickets.length, 1);
  assert.equal(result.failedTickets.length, 1);
  assert.equal(result.longestPath, 7);
  assert.equal(result.longestBonus, 10);
  assert.equal(result.finalScore, 26);
  assert.equal(state.results.winners[0], p1.id);

  const view = getView(state, p2.id);
  assert.equal(view.phase, 'game-over');
  assert.equal(view.results.players.find((p) => p.id === p1.id).tickets.length, 2);
});

test('dopo aver pescato una carta non si può occupare una tratta', () => {
  const state = newGame(2);
  completeSetup(state);
  const p1 = state.players[0];
  const route = findRoute('duluth', 'omaha', 'grey');
  state.turn = 0;
  p1.hand = ['red', 'red'];

  applyAction(state, p1.id, { type: 'DRAW_TRAIN', source: 'deck' });
  assert.throws(
    () =>
      applyAction(state, p1.id, {
        type: 'CLAIM_ROUTE',
        routeId: route.id,
        cards: ['red', 'red'],
      }),
    /pescato|azione|turno/i,
  );
  assert.equal(state.routes[route.id], undefined);
  assert.equal(p1.hand.length, 3, 'le carte non vengono consumate');
});

test('dopo aver pescato una carta non si possono pescare biglietti', () => {
  const state = newGame(2);
  completeSetup(state);
  const p1 = state.players[0];
  state.turn = 0;

  applyAction(state, p1.id, { type: 'DRAW_TRAIN', source: 'deck' });
  assert.throws(
    () => applyAction(state, p1.id, { type: 'DRAW_TICKETS' }),
    /pescato|azione|turno/i,
  );
  assert.equal(state.phase, 'playing');
  assert.equal(state.pendingTickets.length, 0);
});

test('la vista nasconde mani e biglietti degli altri giocatori', () => {
  const state = newGame(2);
  completeSetup(state);
  const p1 = state.players[0];
  const p2 = state.players[1];

  const view = getView(state, p2.id);
  const other = view.players.find((p) => p.id === p1.id);
  assert.equal(other.hand, undefined);
  assert.equal(other.tickets, undefined);
  assert.equal(other.handCount, p1.hand.length);
  assert.equal(other.ticketCount, p1.tickets.length);
  assert.equal(view.you.hand.length, p2.hand.length);
  assert.equal(view.you.tickets.length, p2.tickets.length);
});

test('la vista privata segna le destinazioni completate, gli altri no', () => {
  const state = newGame(2);
  completeSetup(state);
  const p1 = state.players[0];
  const p2 = state.players[1];
  const direct = findRoute('kansas-city', 'oklahoma-city');
  state.routes[direct.id] = p2.id;
  p2.tickets = [{ id: 't-test', from: 'kansas-city', to: 'oklahoma-city', points: 5 }];

  const mine = getView(state, p2.id);
  assert.equal(mine.you.tickets[0].completed, true);
  assert.equal(mine.players.find((p) => p.id === p2.id).tickets, undefined);

  const other = getView(state, p1.id);
  assert.equal(other.players.find((p) => p.id === p2.id).tickets, undefined);
  assert.equal(other.you.tickets.length, p1.tickets.length);
});

test('non si può agire fuori dal proprio turno', () => {
  const state = newGame(2);
  completeSetup(state);
  assert.throws(
    () => applyAction(state, 'p2', { type: 'DRAW_TRAIN', source: 'deck' }),
    /turno/i,
  );
});

test('le città dei biglietti esistono tutte sulla mappa', () => {
  for (const ticket of TICKETS) {
    assert.ok(cityById(ticket.from));
    assert.ok(cityById(ticket.to));
  }
});
