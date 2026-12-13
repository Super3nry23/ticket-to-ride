// Disposizione del tabellone Europa.
//
// Le città partono dalle coordinate geografiche reali, ma la geografia non
// rispetta il numero di vagoni delle tratte: Rotterdam–Amsterdam dista pochi
// chilometri ma ha bisogno di spazio per tre vagoni, mentre tratte lunghe e
// scarsamente abitate ne hanno in abbondanza. Il tabellone ufficiale deforma
// la mappa per questo motivo; qui la deformazione è calcolata in modo
// deterministico con una rilassatura a molle:
//
// - ogni tratta corta viene allungata fino a contenere i suoi vagoni;
// - le tratte già lunghe non vengono accorciate;
// - ogni città resta ancorata alla propria posizione geografica;
// - le città non si avvicinano oltre una distanza minima (etichette e stazioni).
//
// Il risultato è stabile: stessi input, stesse coordinate.

export const EUROPE_LAYOUT = {
  carWidth: 24,
  carGap: 3.2,
  trim: 20,
  minCityGap: 44,
  anchor: 0.03,
  edgeStiffness: 8,
  repulsionStiffness: 1.5,
  iterations: 8000,
  step: 0.12,
  stepHorizon: 300,
  margin: 30,
};

export function relaxLayout(points, routes, options = {}) {
  const tuning = { ...EUROPE_LAYOUT, ...options };
  const width = tuning.width ?? 1400;
  const height = tuning.height ?? 820;

  const ids = points.map((point) => point.id);
  const index = new Map(ids.map((id, i) => [id, i]));
  const start = points.map((point) => ({ x: point.x, y: point.y }));
  const position = start.map((point) => ({ ...point }));

  const unique = new Map();
  for (const route of routes) {
    const key = [route.a, route.b].sort().join('|');
    if (!unique.has(key)) unique.set(key, route);
  }
  const edges = [...unique.values()].map((route) => ({
    a: index.get(route.a),
    b: index.get(route.b),
    length: route.length,
  }));

  const wanted = (length) =>
    length * tuning.carWidth + (length - 1) * tuning.carGap + 2 * tuning.trim;

  for (let iteration = 0; iteration < tuning.iterations; iteration++) {
    const force = position.map(() => ({ x: 0, y: 0 }));

    for (const edge of edges) {
      const a = position[edge.a];
      const b = position[edge.b];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.hypot(dx, dy) || 0.001;
      const target = wanted(edge.length);
      if (distance >= target) continue;
      const magnitude = tuning.edgeStiffness * (target - distance);
      const ux = dx / distance;
      const uy = dy / distance;
      force[edge.a].x -= ux * magnitude;
      force[edge.a].y -= uy * magnitude;
      force[edge.b].x += ux * magnitude;
      force[edge.b].y += uy * magnitude;
    }

    for (let i = 0; i < position.length; i++) {
      force[i].x += tuning.anchor * (start[i].x - position[i].x);
      force[i].y += tuning.anchor * (start[i].y - position[i].y);
    }

    for (let i = 0; i < position.length; i++) {
      for (let j = i + 1; j < position.length; j++) {
        const dx = position[j].x - position[i].x;
        const dy = position[j].y - position[i].y;
        const distance = Math.hypot(dx, dy) || 0.001;
        if (distance >= tuning.minCityGap) continue;
        const magnitude = tuning.repulsionStiffness * (tuning.minCityGap - distance);
        const ux = dx / distance;
        const uy = dy / distance;
        force[i].x -= ux * magnitude;
        force[i].y -= uy * magnitude;
        force[j].x += ux * magnitude;
        force[j].y += uy * magnitude;
      }
    }

    const rate = tuning.step / (1 + iteration / tuning.stepHorizon);
    for (let i = 0; i < position.length; i++) {
      position[i].x = Math.max(
        tuning.margin,
        Math.min(width - tuning.margin, position[i].x + force[i].x * rate),
      );
      position[i].y = Math.max(
        tuning.margin,
        Math.min(height - tuning.margin, position[i].y + force[i].y * rate),
      );
    }
  }

  return new Map(ids.map((id, i) => [id, { ...position[i] }]));
}
