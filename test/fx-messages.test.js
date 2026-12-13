import test from 'node:test';
import assert from 'node:assert/strict';
import { cueMessages } from '../src/client/js/fx.js';
import { clientGame } from '../src/client/js/games.js';

test('banner text speaks in first person for the actor', () => {
  const cues = [{ type: 'draw-deck', playerId: 'p1', count: 1, actorIsYou: true }];
  assert.deepEqual(cueMessages(cues, { p1: 'Enrico' }), ['Peschi una carta coperta']);
});

test('the drawn card is named only for its owner', () => {
  const cues = [{ type: 'draw-deck', playerId: 'p1', count: 1, actorIsYou: true, card: 'red' }];
  assert.deepEqual(cueMessages(cues, { p1: 'Enrico' }), ['Peschi una carta rossa coperta']);
  assert.deepEqual(
    cueMessages(cues, { p1: 'Enrico' }, { veiled: true }),
    ['Enrico pesca una carta coperta'],
  );
});

test('banner text names the actor when the privacy veil is up', () => {
  const cues = [{ type: 'draw-deck', playerId: 'p1', count: 1, actorIsYou: true }];
  assert.deepEqual(
    cueMessages(cues, { p1: 'Enrico' }, { veiled: true }),
    ['Enrico pesca una carta coperta'],
  );
});

test('il banner usa i nomi delle città del tabellone attivo', () => {
  const cues = [{ type: 'ticket-complete', from: 'paris', to: 'dieppe', points: 10 }];
  const cityName = (id) => clientGame('europe').cityById(id)?.name ?? id;
  const [message] = cueMessages(cues, {}, { cityName });

  assert.match(message, /Paris/);
  assert.match(message, /Dieppe/);
});

test('claims and turns are announced with names', () => {
  const cues = [
    { type: 'claim', playerId: 'p1', routeId: 'r1', actorIsYou: false },
    { type: 'turn', from: 'p1', to: 'p2' },
  ];
  assert.deepEqual(cueMessages(cues, { p1: 'Enrico', p2: 'Anna' }), [
    'Enrico occupa una tratta',
    'Tocca a Anna',
  ]);
});
