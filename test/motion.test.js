import test from 'node:test';
import assert from 'node:assert/strict';
import {
  diffViews,
  entriesSince,
  newLogEntries,
  newTicketCompletions,
  snapshotView,
} from '../src/client/js/motion.js';

const players = () => [
  { id: 'p1', name: 'Enrico', colorId: 'red', trains: 45, score: 0, ticketCount: 2 },
  { id: 'p2', name: 'Anna', colorId: 'blue', trains: 45, score: 0, ticketCount: 2 },
];

function makeView(overrides = {}) {
  const youId = overrides.youId ?? 'p1';
  const log = overrides.log ?? [{ id: 1, type: 'start', text: 'Inizia Enrico.' }];
  const you = {
    id: youId,
    hand: [],
    tickets: [],
    initialOptions: [],
    pendingTickets: [],
    ...(overrides.you ?? {}),
    id: overrides.you?.id ?? youId,
  };
  return {
    phase: 'playing',
    actingPlayerId: 'p1',
    youId,
    players: players(),
    faceUp: ['red', 'blue', 'green', 'yellow', 'black'],
    routes: {},
    log,
    finalTurnsRemaining: null,
    ...overrides,
    you,
  };
}

const diff = (before, after) => diffViews(snapshotView(before), snapshotView(after));

test('covered draw produces a deck cue without card identity', () => {
  const before = makeView();
  const after = makeView({
    you: { ...before.you, hand: ['red'] },
    log: [...before.log, { id: 2, type: 'draw', playerId: 'p1', text: 'Enrico pesca una carta coperta.' }],
  });
  const cues = diff(before, after);
  const deck = cues.filter((cue) => cue.type === 'draw-deck');
  assert.equal(deck.length, 1);
  assert.equal(deck[0].count, 1);
  assert.equal(deck[0].actorIsYou, true);
  assert.equal(deck[0].card, 'red');
  assert.equal(cues.filter((cue) => cue.type === 'market-refill').length, 0);
});

test('face-up draw reports the slot and the refill', () => {
  const before = makeView();
  const after = makeView({
    faceUp: ['purple', 'blue', 'green', 'yellow', 'black'],
    you: { ...before.you, hand: ['red'] },
    log: [
      ...before.log,
      { id: 2, type: 'draw', playerId: 'p1', color: 'red', text: 'Enrico prende rossa.' },
    ],
  });
  const cues = diff(before, after);
  const faceUp = cues.find((cue) => cue.type === 'draw-faceup');
  assert.deepEqual(faceUp, {
    type: 'draw-faceup',
    playerId: 'p1',
    index: 0,
    card: 'red',
    actorIsYou: true,
  });
  assert.deepEqual(
    cues.find((cue) => cue.type === 'market-refill'),
    { type: 'market-refill', index: 0, card: 'purple' },
  );
});

test('second face-up draw in the same turn still finds the right slot', () => {
  const before = makeView({
    actingPlayerId: 'p1',
    faceUp: ['red', 'blue', 'green', 'yellow', 'black'],
  });
  const after = makeView({
    faceUp: ['red', 'purple', 'green', 'yellow', 'black'],
    log: [
      ...before.log,
      { id: 2, type: 'draw', playerId: 'p1', color: 'blue', text: 'Enrico prende blu.' },
    ],
  });
  const cues = diff(before, after);
  assert.equal(cues.find((cue) => cue.type === 'draw-faceup').index, 1);
  assert.equal(cues.find((cue) => cue.type === 'market-refill').card, 'purple');
});

test('ticket draw is announced', () => {
  const before = makeView();
  const after = makeView({
    you: { ...before.you, pendingTickets: [{ id: 't1' }, { id: 't2' }, { id: 't3' }] },
    log: [
      ...before.log,
      { id: 2, type: 'tickets-draw', playerId: 'p1', text: 'Enrico pesca 3 biglietti.' },
    ],
  });
  const cues = diff(before, after);
  assert.ok(cues.some((cue) => cue.type === 'draw-tickets' && cue.actorIsYou));
});

test('claim produces claim and score cues', () => {
  const before = makeView();
  const after = makeView({
    routes: { r025: 'p1' },
    players: players().map((player) =>
      player.id === 'p1' ? { ...player, score: 10 } : player,
    ),
    log: [
      ...before.log,
      {
        id: 2,
        type: 'claim',
        playerId: 'p1',
        routeId: 'r025',
        text: 'Enrico collega...',
      },
    ],
  });
  const cues = diff(before, after);
  assert.ok(cues.some((cue) => cue.type === 'claim' && cue.routeId === 'r025'));
  assert.ok(cues.some((cue) => cue.type === 'score' && cue.delta === 10));
});

test('newTicketCompletions finds tickets closed by the move, even after the turn passes', () => {
  const mine = { id: 't1', from: 'new-york', to: 'los-angeles', points: 21, completed: false };
  const before = makeView({ you: { tickets: [mine] } });
  const after = makeView({ you: { tickets: [{ ...mine, completed: true }] } });
  assert.deepEqual(newTicketCompletions(before, after), [
    { id: 't1', from: 'new-york', to: 'los-angeles', points: 21 },
  ]);
  assert.deepEqual(newTicketCompletions(after, after), []);
  // Viste di giocatori diversi: nessun confronto, nessuna informazione privata.
  const other = makeView({ youId: 'p2', you: { tickets: [] } });
  assert.deepEqual(newTicketCompletions(before, other), []);
});

test('ticket completion is celebrated only for the viewer whose ticket closed', () => {
  const mine = { id: 't1', from: 'new-york', to: 'los-angeles', points: 21, completed: false };
  const before = makeView({ you: { tickets: [mine] } });
  const after = makeView({ you: { tickets: [{ ...mine, completed: true }] } });
  const cues = diff(before, after).filter((cue) => cue.type === 'ticket-complete');
  assert.deepEqual(cues, [
    {
      type: 'ticket-complete',
      ticketId: 't1',
      from: 'new-york',
      to: 'los-angeles',
      points: 21,
    },
  ]);

  // Nessun nuovo completamento: niente cue ripetuto.
  assert.equal(diff(after, after).filter((cue) => cue.type === 'ticket-complete').length, 0);

  // Il client dell'avversario non vede i biglietti altrui: la tratta occupata da
  // p1 non fa scattare nessuna celebrazione nella vista di p2.
  const beforeOther = makeView({ youId: 'p2' });
  const afterOther = makeView({
    youId: 'p2',
    routes: { r025: 'p1' },
    log: [
      ...beforeOther.log,
      { id: 2, type: 'claim', playerId: 'p1', routeId: 'r025', text: 'Enrico collega...' },
    ],
  });
  const otherCues = diff(beforeOther, afterOther);
  assert.ok(otherCues.some((cue) => cue.type === 'claim'));
  assert.equal(otherCues.filter((cue) => cue.type === 'ticket-complete').length, 0);
});

test('turn handoff is detected when the acting player changes', () => {
  const before = makeView();
  const after = makeView({ actingPlayerId: 'p2' });
  const cues = diff(before, after);
  assert.deepEqual(cues.filter((cue) => cue.type === 'turn'), [
    { type: 'turn', from: 'p1', to: 'p2', toIsYou: false },
  ]);

  const waiting = makeView({ actingPlayerId: 'p1', youId: 'p2' });
  const mine = makeView({ actingPlayerId: 'p2', youId: 'p2' });
  const myTurn = diff(waiting, mine).find((cue) => cue.type === 'turn');
  assert.equal(myTurn.toIsYou, true);
});

test('final round and game over are separate cues', () => {
  const before = makeView();
  const after = makeView({
    phase: 'game-over',
    finalTurnsRemaining: 0,
    log: [
      ...before.log,
      { id: 2, type: 'final-round', playerId: 'p1', text: 'Ultimo giro!' },
      { id: 3, type: 'game-over', text: 'Partita conclusa.' },
    ],
  });
  const cues = diff(before, after);
  assert.ok(cues.some((cue) => cue.type === 'final-round'));
  assert.ok(cues.some((cue) => cue.type === 'game-over'));
});

test('identical or first views produce no cues', () => {
  const view = makeView();
  assert.deepEqual(diff(view, view), []);
  assert.deepEqual(diffViews(null, snapshotView(view)), []);
});

test('opponent covered draw never reveals a card', () => {
  const before = makeView({ youId: 'p2', actingPlayerId: 'p1' });
  const after = makeView({
    youId: 'p2',
    actingPlayerId: 'p1',
    log: [
      ...before.log,
      { id: 2, type: 'draw', playerId: 'p1', text: 'Anna pesca una carta coperta.' },
    ],
  });
  const cues = diff(before, after).filter((cue) => cue.type === 'draw-deck');
  assert.equal(cues.length, 1);
  assert.equal(cues[0].actorIsYou, false);
  assert.ok(!('card' in cues[0]));
});

test('log helpers only return entries after the previous snapshot', () => {
  const log = [
    { id: 1, type: 'start' },
    { id: 2, type: 'draw' },
    { id: 3, type: 'claim' },
  ];
  assert.deepEqual(entriesSince({ lastLogId: 1 }, log), log.slice(1));
  assert.deepEqual(entriesSince({ lastLogId: 99 }, log), []);
  assert.deepEqual(newLogEntries(0, log), [{ id: 2, type: 'draw' }, { id: 3, type: 'claim' }]);
  assert.deepEqual(newLogEntries(3, log), []);
});
