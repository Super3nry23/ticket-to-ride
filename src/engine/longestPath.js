// Calcolo del percorso continuo più lungo (regola ufficiale):
// si possono attraversare più volte le stesse città, ma ogni tratta
// può essere usata una sola volta. Il punteggio è la somma delle
// lunghezze delle tratte percorse.

export function longestPathLength(edges) {
  const n = edges.length;
  if (n === 0) return 0;

  const adjacency = new Map();
  const addEdge = (from, to, index) => {
    if (!adjacency.has(from)) adjacency.set(from, []);
    adjacency.get(from).push({ to, index });
  };

  let totalWeight = 0;
  const weights = new Array(n);
  for (let i = 0; i < n; i++) {
    const edge = edges[i];
    weights[i] = edge.length;
    totalWeight += edge.length;
    addEdge(edge.a, edge.b, i);
    addEdge(edge.b, edge.a, i);
  }

  let best = 0;
  const seen = new Map();

  const visit = (vertex, usedMask, usedWeight) => {
    if (usedWeight > best) best = usedWeight;
    if (usedWeight + (totalWeight - usedWeight) <= best) return;

    const key = `${vertex}|${usedMask.toString(36)}`;
    const previous = seen.get(key);
    if (previous !== undefined && previous >= usedWeight) return;
    seen.set(key, usedWeight);

    for (const { to, index } of adjacency.get(vertex) ?? []) {
      const bit = 1n << BigInt(index);
      if (usedMask & bit) continue;
      visit(to, usedMask | bit, usedWeight + weights[index]);
    }
  };

  for (const vertex of adjacency.keys()) {
    visit(vertex, 0n, 0);
  }

  return best;
}
