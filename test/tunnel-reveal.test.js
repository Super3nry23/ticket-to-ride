import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TUNNEL_REVEAL,
  tunnelRevealKey,
  tunnelShownAt,
} from '../src/client/js/tunnel-reveal.js';

test('la rivelazione scopre una carta ogni 320 ms dopo 560 ms', () => {
  assert.equal(TUNNEL_REVEAL.done, 2600);
  assert.equal(TUNNEL_REVEAL.reducedDone, 260);
  assert.equal(tunnelShownAt(0), 0);
  assert.equal(tunnelShownAt(559), 0);
  assert.equal(tunnelShownAt(560), 1);
  assert.equal(tunnelShownAt(879), 1);
  assert.equal(tunnelShownAt(880), 2);
  assert.equal(tunnelShownAt(1199), 2);
  assert.equal(tunnelShownAt(1200), 3);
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
