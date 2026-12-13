import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EUROPE_EXPANSION,
  applyNudges,
  expandFromOrigin,
} from '../tools/europe-layout.mjs';

const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test('l’espansione radiale parte da Parigi e rispetta il clamp 10–18 px', () => {
  const points = new Map([
    ['paris', { x: 400, y: 400 }],
    ['near', { x: 450, y: 400 }],
    ['mid', { x: 500, y: 400 }],
    ['far', { x: 700, y: 400 }],
    ['other', { x: 100, y: 100 }],
  ]);
  const expanded = expandFromOrigin(points, {
    origin: 'paris',
    targets: ['near', 'mid', 'far'],
  });
  assert.deepEqual(expanded.get('paris'), { x: 400, y: 400 });
  assert.deepEqual(expanded.get('other'), { x: 100, y: 100 });
  close(expanded.get('near').x, 460);
  close(expanded.get('mid').x, 512);
  close(expanded.get('far').x, 718);
  for (const id of ['near', 'mid', 'far']) close(expanded.get(id).y, 400);
});

test('l’aggiustamento di Budapest sposta solo la città indicata', () => {
  const points = new Map([
    ['wien', { x: 700, y: 400 }],
    ['budapest', { x: 776.2, y: 478.1 }],
  ]);
  const nudged = applyNudges(points, EUROPE_EXPANSION.nudges);
  assert.deepEqual(nudged.get('wien'), { x: 700, y: 400 });
  close(nudged.get('budapest').x, 782.2);
  close(nudged.get('budapest').y, 470.1);
});

test('la configurazione Europa usa il fattore 1,12 e i cinque obiettivi', () => {
  assert.equal(EUROPE_EXPANSION.factor, 1.12);
  assert.deepEqual(EUROPE_EXPANSION.targets, [
    'bruxelles',
    'amsterdam',
    'dieppe',
    'essen',
    'frankfurt',
  ]);
  assert.deepEqual(EUROPE_EXPANSION.nudges, { budapest: { dx: 6, dy: -8 } });
});
