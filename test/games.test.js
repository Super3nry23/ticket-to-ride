import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GAME_ID, GAME_LIST, gameById, gameForState } from '../src/engine/games/index.js';
import { CITIES, ROUTES, TICKETS } from '../src/engine/data.js';

test('il registro espone gli USA come gioco predefinito', () => {
  assert.equal(DEFAULT_GAME_ID, 'usa');
  assert.equal(gameById('usa').label, 'Stati Uniti');
  assert.equal(gameForState({}).id, 'usa');
  assert.equal(GAME_LIST.length >= 1, true);
});

test('la definizione USA conserva i dati esistenti e le sue regole', () => {
  const usa = gameById('usa');
  assert.equal(usa.cities.length, 36);
  assert.equal(usa.routes.length, 100);
  assert.equal(usa.tickets.length, 30);
  assert.equal(usa.rules.trainsPerPlayer, 45);
  assert.equal(usa.rules.initialTickets, 3);
  assert.equal(usa.rules.initialKeepMin, 2);
  assert.equal(usa.rules.ticketDiscard, 'deck');
  assert.equal(usa.rules.stations, false);
  assert.equal(CITIES.length, 36);
  assert.equal(ROUTES.length, 100);
  assert.equal(TICKETS.length, 30);
});
