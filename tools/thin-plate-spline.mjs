// Thin-plate spline esatta per deformare la cartografia sulle città del gioco.
//
// I punti di controllo associano una coordinata sorgente (proiezione
// geografica) a una destinazione (coordinate del tabellone). Con lambda = 0 la
// spline interpola esattamente ogni controllo; i termini affini assorbono la
// traslazione e la rotazione globale. Le coordinate sorgente sono normalizzate
// su una scala fissa per mantenere stabile il sistema lineare.

const PHI_EPSILON = 1e-9;

function phi(r) {
  if (r < PHI_EPSILON) return 0;
  return r * r * Math.log(r);
}

function solve(matrix, vector) {
  const n = matrix.length;
  const a = matrix.map((row, index) => [...row, vector[index]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (Math.abs(a[pivot][col]) < 1e-12) throw new Error('sistema TPS singolare');
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const divisor = a[col][col];
    for (let j = col; j <= n; j++) a[col][j] /= divisor;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = a[row][col];
      if (!factor) continue;
      for (let j = col; j <= n; j++) a[row][j] -= factor * a[col][j];
    }
  }
  return a.map((row) => row[n]);
}

export function createTps(controls, options = {}) {
  const lambda = options.lambda ?? 0;
  const scale = options.scale ?? 1000;
  const count = controls.length;

  const sources = controls.map((control) => ({
    x: control.fromX / scale,
    y: control.fromY / scale,
  }));

  const size = count + 3;
  const matrix = Array.from({ length: size }, () => Array(size).fill(0));
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < count; j++) {
      matrix[i][j] = phi(
        Math.hypot(sources[i].x - sources[j].x, sources[i].y - sources[j].y),
      );
    }
    matrix[i][i] += lambda;
    matrix[i][count] = 1;
    matrix[i][count + 1] = sources[i].x;
    matrix[i][count + 2] = sources[i].y;
    matrix[count][i] = 1;
    matrix[count + 1][i] = sources[i].x;
    matrix[count + 2][i] = sources[i].y;
  }

  const deltasX = controls.map((control) => control.toX - control.fromX).concat([0, 0, 0]);
  const deltasY = controls.map((control) => control.toY - control.fromY).concat([0, 0, 0]);
  const weightsX = solve(matrix, deltasX);
  const weightsY = solve(matrix, deltasY);

  return {
    warp(x, y) {
      const cx = x / scale;
      const cy = y / scale;
      let dx = weightsX[count] + weightsX[count + 1] * cx + weightsX[count + 2] * cy;
      let dy = weightsY[count] + weightsY[count + 1] * cx + weightsY[count + 2] * cy;
      for (let i = 0; i < count; i++) {
        const weight = phi(Math.hypot(cx - sources[i].x, cy - sources[i].y));
        dx += weightsX[i] * weight;
        dy += weightsY[i] * weight;
      }
      return { x: x + dx, y: y + dy };
    },
  };
}

export function checkFolds(tps, { width, height, step = 4, derivativeStep = 0.5 }) {
  let minDet = Infinity;
  let negative = 0;
  let at = null;
  for (let y = 0; y <= height; y += step) {
    for (let x = 0; x <= width; x += step) {
      const point = tps.warp(x, y);
      const pointX = tps.warp(x + derivativeStep, y);
      const pointY = tps.warp(x, y + derivativeStep);
      const det =
        (pointX.x - point.x) * (pointY.y - point.y) -
        (pointY.x - point.x) * (pointX.y - point.y);
      if (det < minDet) {
        minDet = det;
        at = [x, y];
      }
      if (det <= 0) negative++;
    }
  }
  return { minDet, negative, at };
}
