import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TUNNEL_REVEAL,
  tunnelRevealKey,
  tunnelShownAt,
} from '../src/client/js/tunnel-reveal.js';

test('la rivelazione scopre una carta ogni 240 ms dopo 460 ms', () => {
  assert.equal(TUNNEL_REVEAL.done, 1900);
  assert.equal(TUNNEL_REVEAL.reducedDone, 220);
  assert.equal(tunnelShownAt(0), 0);
  assert.equal(tunnelShownAt(459), 0);
  assert.equal(tunnelShownAt(460), 1);
  assert.equal(tunnelShownAt(699), 1);
  assert.equal(tunnelShownAt(700), 2);
  assert.equal(tunnelShownAt(939), 2);
  assert.equal(tunnelShownAt(940), 3);
  assert.equal(tunnelShownAt(5000), 3);
});

test('con movimento ridotto tutte le carte sono subito scoperte', () => {
  assert.equal(tunnelShownAt(0, true), 3);
});

test('la chiave cambia con versione, giocatore o tratta', () => {
  const view = { version: 12, pendingTunnel: { playerId: 'p1', routeId: 'e094' } };
  assert.equal(tunnelRevealKey(view), '12:p1:e094');
  assert.notEqual(tunnelRevealKey(view), tunnelRevealKey({ ...view, version: 13 }));
  assert.notEqual(
    tunnelRevealKey(view),
    tunnelRevealKey({ ...view, pendingTunnel: { playerId: 'p1', routeId: 'e080' } }),
  );
  assert.equal(tunnelRevealKey({ version: 1, pendingTunnel: null }), null);
});
