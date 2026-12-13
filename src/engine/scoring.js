import { gameForState } from './games/index.js';
import { longestPathLength } from './longestPath.js';
import { optimizeStations } from './stations.js';

function buildNetwork(ownedRoutes) {
  const network = new Map();
  for (const route of ownedRoutes) {
    if (!network.has(route.a)) network.set(route.a, []);
    if (!network.has(route.b)) network.set(route.b, []);
    network.get(route.a).push(route.b);
    network.get(route.b).push(route.a);
  }
  return network;
}

function connected(network, from, to) {
  if (from === to) return true;
  const seen = new Set([from]);
  const queue = [from];
  while (queue.length > 0) {
    const city = queue.shift();
    for (const next of network.get(city) ?? []) {
      if (next === to) return true;
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}

function ownedRoutes(state, playerId, def = gameForState(state)) {
  return def.routes.filter((route) => state.routes[route.id] === playerId);
}

// Stato dei biglietti dal punto di vista di un giocatore. Il server usa questa
// funzione solo per la vista privata: gli avversari non ricevono mai `completed`.
// `extraRoutes` permette al punteggio Europa di includere le tratte prese in
// prestito con le stazioni.
export function ticketStatus(
  state,
  playerId,
  tickets = [],
  { def = gameForState(state), extraRoutes = [] } = {},
) {
  const network = buildNetwork([...ownedRoutes(state, playerId, def), ...extraRoutes]);
  return tickets.map((ticket) => ({
    ...ticket,
    completed: connected(network, ticket.from, ticket.to),
  }));
}

export function computeResults(state, def = gameForState(state)) {
  const usesStations = Boolean(def.rules?.stations);
  const europeTieBreak = def.rules?.tieBreak === 'europe';
  const ownedByPlayer = new Map();
  for (const route of def.routes) {
    const owner = state.routes[route.id];
    if (!owner) continue;
    if (!ownedByPlayer.has(owner)) ownedByPlayer.set(owner, []);
    ownedByPlayer.get(owner).push(route);
  }

  const results = state.players.map((player) => {
    const owned = ownedByPlayer.get(player.id) ?? [];
    const plan = usesStations ? optimizeStations(state, player.id, def) : null;
    const tickets = plan
      ? plan.tickets
      : ticketStatus(state, player.id, player.tickets ?? [], { def });
    const completedTickets = tickets.filter((t) => t.completed);
    const failedTickets = tickets.filter((t) => !t.completed);
    const ticketPoints = plan
      ? plan.ticketPoints
      : completedTickets.reduce((sum, t) => sum + t.points, 0) -
        failedTickets.reduce((sum, t) => sum + t.points, 0);
    const stationsUsed = plan ? plan.usedCount : 0;
    const stationsUnused = plan ? plan.unusedCount : 0;
    const stationBonus = plan ? plan.stationBonus : 0;
    const borrowed = plan ? plan.borrowed : [];

    return {
      id: player.id,
      name: player.name,
      colorId: player.colorId,
      routePoints: player.score,
      tickets,
      completedTickets,
      failedTickets,
      completedCount: completedTickets.length,
      ticketPoints,
      longestPath: longestPathLength(owned),
      longestBonus: 0,
      stationsUsed,
      stationsUnused,
      stationBonus,
      borrowed,
      finalScore: 0,
    };
  });

  const maxLongest = Math.max(0, ...results.map((p) => p.longestPath));
  for (const result of results) {
    result.longestBonus =
      maxLongest > 0 && result.longestPath === maxLongest ? 10 : 0;
    result.finalScore =
      result.routePoints + result.ticketPoints + result.stationBonus + result.longestBonus;
  }

  let bestScore = Math.max(...results.map((p) => p.finalScore));
  let winners = results.filter((p) => p.finalScore === bestScore);
  if (winners.length > 1) {
    const bestCompleted = Math.max(...winners.map((p) => p.completedCount));
    winners = winners.filter((p) => p.completedCount === bestCompleted);
  }
  if (europeTieBreak && winners.length > 1) {
    const fewestStations = Math.min(...winners.map((p) => p.stationsUsed));
    winners = winners.filter((p) => p.stationsUsed === fewestStations);
  }
  if (winners.length > 1) {
    if (europeTieBreak) {
      const express = winners.filter((p) => maxLongest > 0 && p.longestPath === maxLongest);
      if (express.length > 0) winners = express;
    } else {
      const bestPath = Math.max(...winners.map((p) => p.longestPath));
      winners = winners.filter((p) => p.longestPath === bestPath);
    }
  }

  return {
    players: results,
    winners: winners.map((p) => p.id),
    longestPath: maxLongest,
  };
}
