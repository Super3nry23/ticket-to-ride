import test from 'node:test';
import assert from 'node:assert/strict';
import { createTps, checkFolds } from '../tools/thin-plate-spline.mjs';

test('la TPS passa esattamente per i punti di controllo', () => {
  const controls = [
    { id: 'a', fromX: 10, fromY: 10, toX: 12, toY: 8 },
    { id: 'b', fromX: 90, fromY: 10, toX: 92, toY: 8 },
    { id: 'c', fromX: 50, fromY: 90, toX: 55, toY: 95 },
  ];
  const tps = createTps(controls);
  for (const control of controls) {
    const point = tps.warp(control.fromX, control.fromY);
    assert.ok(
      Math.hypot(point.x - control.toX, point.y - control.toY) < 1e-9,
      control.id,
    );
  }
  const folds = checkFolds(tps, { width: 100, height: 100, step: 5 });
  assert.equal(folds.negative, 0);
  assert.ok(folds.minDet > 0);
});

test('checkFolds riconosce una piega', () => {
  // x' = 50 + (x - 50)^2 / 400 ha derivata negativa a sinistra di 50.
  const folded = {
    warp(x, y) {
      return { x: 50 + ((x - 50) ** 2) / 400, y };
    },
  };
  const folds = checkFolds(folded, { width: 100, height: 100, step: 5 });
  assert.ok(folds.negative > 0);
  assert.ok(folds.minDet <= 0);
});
