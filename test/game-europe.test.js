import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, getView } from '../src/engine/game.js';
import { PLAYER_COLORS } from '../src/engine/data.js';
import { EUROPE } from '../src/engine/games/europe.js';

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

const routeById = (id) => EUROPE.routeById(id);

function newEuropeGame(n = 2, seed = 7) {
  const state = createGame({
    gameId: 'europe',
    players: makePlayers(n),
    seed,
    startingPlayer: 0,
  });
  completeSetup(state);
  return state;
}

function setActor(state, playerId) {
  state.turn = state.players.findIndex((player) => player.id === playerId);
  state.drawsThisTurn = 0;
}

function claim(state, playerId, routeId, cards) {
  setActor(state, playerId);
  applyAction(state, playerId, { type: 'CLAIM_ROUTE', routeId, cards });
}

function buildStation(state, playerId, cityId, cards) {
  setActor(state, playerId);
  applyAction(state, playerId, { type: 'BUILD_STATION', cityId, cards });
}

function pendingTunnelState(routeId = 'e094') {
  const state = newEuropeGame();
  const p1 = state.players[0];
  p1.hand = ['blue', 'blue', 'blue', 'locomotive'];
  state.trainDeck = ['red', 'blue', 'blue'];
  state.trainDiscard = [];
  claim(state, 'p1', routeId, ['blue', 'blue']);
  return state;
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

test('un traghetto richiede le locomotive obbligatorie', () => {
  const state = newEuropeGame();
  const route = routeById('e016');
  const p1 = state.players[0];
  p1.hand = ['red', 'red', 'red', 'locomotive'];

  assert.throws(() => claim(state, 'p1', route.id, ['red', 'red']), /locomotiv/i);
  assert.equal(state.routes[route.id], undefined);
  assert.equal(p1.hand.length, 4, 'il pagamento rifiutato non consuma carte');

  claim(state, 'p1', route.id, ['red', 'locomotive']);
  assert.equal(state.routes[route.id], 'p1');
  assert.deepEqual(p1.hand, ['red', 'red']);
  assert.equal(p1.score, 2);
  assert.equal(state.turn, 1);
});

test('una galleria senza carte del colore resta in sospeso a costo zero', () => {
  const state = newEuropeGame();
  const tunnel = routeById('e094');
  const p1 = state.players[0];
  p1.hand = ['blue', 'blue', 'red'];
  state.trainDeck = ['white', 'white', 'white'];
  state.trainDiscard = [];

  claim(state, 'p1', tunnel.id, ['blue', 'blue']);

  assert.equal(state.pendingTunnel.extraNeeded, 0);
  assert.deepEqual(state.pendingTunnel.revealed, ['white', 'white', 'white']);
  assert.equal(state.routes[tunnel.id], undefined);
  assert.equal(state.turn, 0, 'il turno resta fermo durante la rivelazione');
  assert.deepEqual(p1.hand, ['blue', 'blue', 'red'], 'le carte base restano in mano');

  applyAction(state, 'p1', { type: 'RESOLVE_TUNNEL', pay: [] });

  assert.equal(state.routes[tunnel.id], 'p1');
  assert.equal(state.pendingTunnel, null);
  assert.equal(state.turn, 1);
  assert.deepEqual(p1.hand, ['red']);
  assert.deepEqual(state.trainDiscard, ['blue', 'blue', 'white', 'white', 'white']);
});

test('una galleria con 2 carte del colore chiede 2 carte extra', () => {
  const state = newEuropeGame();
  const tunnel = routeById('e094');
  const p1 = state.players[0];
  p1.hand = ['blue', 'blue', 'blue', 'locomotive'];
  state.trainDeck = ['red', 'blue', 'blue'];
  state.trainDiscard = [];

  claim(state, 'p1', tunnel.id, ['blue', 'blue']);

  assert.equal(state.pendingTunnel.extraNeeded, 2);
  assert.deepEqual(state.pendingTunnel.revealed, ['blue', 'blue', 'red']);
  assert.equal(state.routes[tunnel.id], undefined);
  assert.equal(p1.hand.length, 4, 'le carte base restano in mano finché la galleria è aperta');

  const view = getView(state, 'p1');
  assert.equal(view.pendingTunnel.extraNeeded, 2);
  assert.deepEqual(view.pendingTunnel.revealed, ['blue', 'blue', 'red']);
  assert.deepEqual(view.pendingTunnel.baseCards, ['blue', 'blue']);
  assert.equal(
    getView(state, 'p2').pendingTunnel.baseCards,
    undefined,
    'gli avversari non vedono le carte base impegnate',
  );

  applyAction(state, 'p1', { type: 'RESOLVE_TUNNEL', pay: ['blue', 'locomotive'] });

  assert.equal(state.routes[tunnel.id], 'p1');
  assert.equal(state.pendingTunnel, null);
  assert.equal(p1.score, 2);
  assert.equal(p1.hand.length, 0);
  assert.deepEqual(state.trainDiscard, [
    'blue',
    'blue',
    'blue',
    'locomotive',
    'blue',
    'blue',
    'red',
  ]);
  assert.equal(state.turn, 1);
});

test('rinunciare a una galleria restituisce le carte e chiude il turno', () => {
  const state = pendingTunnelState();
  const tunnel = routeById('e094');
  const p1 = state.players[0];
  const before = [...p1.hand];

  applyAction(state, 'p1', { type: 'RESOLVE_TUNNEL', abandon: true });

  assert.deepEqual(p1.hand, before);
  assert.equal(state.routes[tunnel.id], undefined);
  assert.equal(state.pendingTunnel, null);
  assert.equal(state.turn, 1);
  assert.deepEqual(state.trainDiscard, ['blue', 'blue', 'red'], 'solo le carte rivelate vanno scartate');
});

test('una galleria pagata solo con locomotive resta in sospeso a costo zero', () => {
  const state = newEuropeGame();
  const tunnel = routeById('e094');
  const p1 = state.players[0];
  p1.hand = ['locomotive', 'locomotive', 'red'];
  state.trainDeck = ['blue', 'red', 'red'];
  state.trainDiscard = [];

  claim(state, 'p1', tunnel.id, ['locomotive', 'locomotive']);

  assert.equal(state.pendingTunnel.extraNeeded, 0);
  assert.equal(state.routes[tunnel.id], undefined);
  applyAction(state, 'p1', { type: 'RESOLVE_TUNNEL', pay: [] });
  assert.equal(state.routes[tunnel.id], 'p1');
  assert.deepEqual(p1.hand, ['red']);
});

test('una galleria con mazzo e scarti vuoti resta in sospeso a costo zero', () => {
  const state = newEuropeGame();
  const tunnel = routeById('e094');
  const p1 = state.players[0];
  p1.hand = ['blue', 'blue'];
  state.trainDeck = [];
  state.trainDiscard = [];

  claim(state, 'p1', tunnel.id, ['blue', 'blue']);

  assert.equal(state.pendingTunnel.extraNeeded, 0);
  assert.deepEqual(state.pendingTunnel.revealed, []);

  applyAction(state, 'p1', { type: 'RESOLVE_TUNNEL', pay: [] });

  assert.equal(state.routes[tunnel.id], 'p1');
  assert.equal(state.pendingTunnel, null);
  assert.equal(p1.hand.length, 0);
  assert.deepEqual(state.trainDiscard, ['blue', 'blue']);
});

test('la galleria rifiuta un pagamento extra del colore sbagliato', () => {
  const state = pendingTunnelState();

  assert.throws(
    () => applyAction(state, 'p1', { type: 'RESOLVE_TUNNEL', pay: ['red', 'red'] }),
    /colore|locomotiv/i,
  );
  assert.notEqual(state.pendingTunnel, null);
  assert.equal(state.routes[routeById('e094').id], undefined);

  applyAction(state, 'p1', { type: 'RESOLVE_TUNNEL', pay: ['blue', 'locomotive'] });
  assert.equal(state.routes[routeById('e094').id], 'p1');
});

test('una galleria pesca dagli scarti quando il mazzo è vuoto', () => {
  const state = newEuropeGame();
  const tunnel = routeById('e094');
  const p1 = state.players[0];
  p1.hand = ['blue', 'blue'];
  state.trainDeck = [];
  state.trainDiscard = ['white', 'white', 'white'];

  claim(state, 'p1', tunnel.id, ['blue', 'blue']);

  assert.equal(state.pendingTunnel.extraNeeded, 0);
  assert.deepEqual(state.pendingTunnel.revealed, ['white', 'white', 'white']);

  applyAction(state, 'p1', { type: 'RESOLVE_TUNNEL', pay: [] });

  assert.equal(state.routes[tunnel.id], 'p1');
  assert.equal(state.pendingTunnel, null);
  assert.equal(p1.hand.length, 0);
});

test('solo il giocatore in sospeso può risolvere la galleria', () => {
  const state = pendingTunnelState();

  assert.throws(
    () => applyAction(state, 'p2', { type: 'RESOLVE_TUNNEL', abandon: true }),
    /turno|galleria/i,
  );
  assert.notEqual(state.pendingTunnel, null);

  applyAction(state, 'p1', { type: 'RESOLVE_TUNNEL', abandon: true });
  assert.equal(state.pendingTunnel, null);
});

test('mentre una galleria è in sospeso le altre azioni sono rifiutate', () => {
  const state = pendingTunnelState();

  assert.throws(
    () => applyAction(state, 'p1', { type: 'DRAW_TRAIN', source: 'deck' }),
    /galleria/i,
  );
  assert.throws(
    () => applyAction(state, 'p1', { type: 'DRAW_TICKETS' }),
    /galleria/i,
  );
  assert.throws(
    () => applyAction(state, 'p1', { type: 'CLAIM_ROUTE', routeId: 'e004', cards: ['yellow', 'yellow'] }),
    /galleria/i,
  );
  assert.throws(
    () => applyAction(state, 'p1', { type: 'BUILD_STATION', cityId: 'paris', cards: ['red'] }),
    /galleria/i,
  );
  assert.notEqual(state.pendingTunnel, null);
});

test('in Europa i biglietti scartati finiscono nella scatola', () => {
  const state = newEuropeGame();
  setActor(state, 'p1');

  applyAction(state, 'p1', { type: 'DRAW_TICKETS' });
  const drawn = state.pendingTickets;
  applyAction(state, 'p1', { type: 'KEEP_TICKETS', ticketIds: [drawn[0].id] });

  const entry = state.log.findLast((item) => item.type === 'tickets-keep');
  assert.match(entry.text, /nella scatola/);
  assert.doesNotMatch(entry.text, /mazzo/);
});

test('la stazione costa 1, 2 e 3 carte e chiude il turno', () => {
  const state = newEuropeGame();
  const p1 = state.players[0];

  p1.hand = ['red'];
  buildStation(state, 'p1', 'paris', ['red']);
  assert.equal(p1.stationsLeft, 2);
  assert.equal(state.stationCities.paris, 'p1');
  assert.deepEqual(p1.stations, ['paris']);
  assert.equal(state.turn, 1);

  p1.hand = ['red', 'blue'];
  assert.throws(() => buildStation(state, 'p1', 'berlin', ['red', 'blue']), /colore/i);
  assert.equal(p1.stationsLeft, 2, 'il pagamento rifiutato non scala stazioni');

  p1.hand = ['red', 'red'];
  buildStation(state, 'p1', 'berlin', ['red', 'red']);
  assert.equal(p1.stationsLeft, 1);

  p1.hand = ['blue', 'blue', 'blue'];
  buildStation(state, 'p1', 'wien', ['blue', 'blue', 'blue']);
  assert.equal(p1.stationsLeft, 0);
  assert.deepEqual(p1.stations, ['paris', 'berlin', 'wien']);
  assert.equal(state.turn, 1);
});

test('una stazione accetta locomotive come jolly nelle città con più carte', () => {
  const state = newEuropeGame();
  const p1 = state.players[0];
  p1.hand = ['red'];
  buildStation(state, 'p1', 'paris', ['red']);

  p1.hand = ['red', 'locomotive'];
  buildStation(state, 'p1', 'berlin', ['red', 'locomotive']);
  assert.equal(state.stationCities.berlin, 'p1');
  assert.equal(p1.stationsLeft, 1);
});

test('non si può costruire una stazione in una città già occupata', () => {
  const state = newEuropeGame();
  const p1 = state.players[0];
  p1.hand = ['red'];
  buildStation(state, 'p1', 'paris', ['red']);

  const p2 = state.players[1];
  p2.hand = ['blue'];
  assert.throws(() => buildStation(state, 'p2', 'paris', ['blue']), /occupata|stazione/i);
  assert.equal(state.stationCities.paris, 'p1');
});

test('una quarta stazione viene rifiutata', () => {
  const state = newEuropeGame();
  const p1 = state.players[0];
  p1.stationsLeft = 0;
  p1.hand = ['red'];

  assert.throws(() => buildStation(state, 'p1', 'paris', ['red']), /stazion/i);
  assert.equal(state.stationCities.paris, undefined);
});

test('le stazioni non sono disponibili negli USA', () => {
  const state = createGame({ players: makePlayers(2), seed: 7, startingPlayer: 0, initialTickets: 3 });
  completeSetup(state);
  state.players[0].hand = ['red'];

  assert.throws(
    () => applyAction(state, 'p1', { type: 'BUILD_STATION', cityId: 'duluth', cards: ['red'] }),
    /stazion/i,
  );
});

test('non si può costruire una stazione dopo aver pescato', () => {
  const state = newEuropeGame();
  const p1 = state.players[0];
  p1.hand = ['red', 'blue'];

  applyAction(state, 'p1', { type: 'DRAW_TRAIN', source: 'deck' });
  assert.throws(
    () => applyAction(state, 'p1', { type: 'BUILD_STATION', cityId: 'paris', cards: ['red'] }),
    /pescato|azione|turno/i,
  );
  assert.equal(state.stationCities.paris, undefined);
});

test('in Europa la doppia è chiusa in 2 e 3 giocatori', () => {
  for (const count of [2, 3]) {
    const state = newEuropeGame(count);
    state.players[0].hand = ['yellow', 'yellow'];
    claim(state, 'p1', 'e019', ['yellow', 'yellow']);
    state.players[1].hand = ['red', 'red'];

    assert.throws(() => claim(state, 'p2', 'e020', ['red', 'red']), /doppia|chiusa/i);
    assert.equal(state.routes.e020, undefined, `chiusa con ${count} giocatori`);
  }
});

test('in Europa la doppia è disponibile a giocatori diversi con 4 e 5 giocatori', () => {
  for (const count of [4, 5]) {
    const state = newEuropeGame(count);
    state.players[0].hand = ['yellow', 'yellow'];
    claim(state, 'p1', 'e019', ['yellow', 'yellow']);
    state.players[1].hand = ['red', 'red'];
    claim(state, 'p2', 'e020', ['red', 'red']);

    assert.equal(state.routes.e019, 'p1');
    assert.equal(state.routes.e020, 'p2');
  }
});

test('lo stesso giocatore non può occupare entrambe le tratte doppie in Europa', () => {
  const state = newEuropeGame(4);
  const p1 = state.players[0];
  p1.hand = ['yellow', 'yellow'];
  claim(state, 'p1', 'e019', ['yellow', 'yellow']);

  p1.hand = ['red', 'red'];
  assert.throws(() => claim(state, 'p1', 'e020', ['red', 'red']), /entrambe|stesso|doppia/i);
  assert.equal(state.routes.e020, undefined);
});
