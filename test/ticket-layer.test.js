import test from 'node:test';
import assert from 'node:assert/strict';
import { ticketArc, TICKET_COLORS } from '../src/client/js/ticket-layer.js';
import { CITY_POINTS } from '../src/client/js/route-geometry.js';

test('arc endpoints are the city points', () => {
  const arc = ticketArc('new-york', 'chicago');
  const a = CITY_POINTS.get('new-york');
  const b = CITY_POINTS.get('chicago');
  assert.equal(Number(arc.x1), Number(a.x.toFixed(1)));
  assert.equal(Number(arc.y1), Number(a.y.toFixed(1)));
  assert.equal(Number(arc.x2), Number(b.x.toFixed(1)));
  assert.equal(Number(arc.y2), Number(b.y.toFixed(1)));
  assert.match(arc.d, /^M .+ Q .+$/);
});

test('arc control point bows 6% perpendicular at the midpoint', () => {
  const arc = ticketArc('new-york', 'chicago');
  const mx = arc.x1 + (arc.x2 - arc.x1) / 2;
  const my = arc.y1 + (arc.y2 - arc.y1) / 2;
  const length = Math.hypot(arc.x2 - arc.x1, arc.y2 - arc.y1);
  const bow = Math.hypot(arc.cx - mx, arc.cy - my);
  assert.ok(Math.abs(bow - length * 0.06) < 0.01 * length);
  // la direzione della curva è dominata dalla perpendicolare alla congiungente
  const dot = (arc.cx - mx) * (arc.x2 - arc.x1) + (arc.cy - my) * (arc.y2 - arc.y1);
  assert.ok(Math.abs(dot) < 0.02 * bow * length);
});

test('midpoint of the curve sits on the bow', () => {
  const arc = ticketArc('new-york', 'chicago');
  const expected = {
    x: arc.x1 / 4 + arc.cx / 2 + arc.x2 / 4,
    y: arc.y1 / 4 + arc.cy / 2 + arc.y2 / 4,
  };
  assert.ok(Math.abs(arc.mx - expected.x) < 0.5);
  assert.ok(Math.abs(arc.my - expected.y) < 0.5);
  assert.equal(TICKET_COLORS.length, 3);
});