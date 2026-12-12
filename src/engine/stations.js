import { gameForState } from './games/index.js';
import { ticketStatus } from './scoring.js';

const byId = (a, b) => {
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
};

const byCityId = (a, b) => {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
};

function scoreTickets(tickets) {
  const completed = tickets.filter((ticket) => ticket.completed);
  const failed = tickets.filter((ticket) => !ticket.completed);
  return {
    completedCount: completed.length,
    ticketPoints:
      completed.reduce((sum, ticket) => sum + ticket.points, 0) -
      failed.reduce((sum, ticket) => sum + ticket.points, 0),
  };
}

// Il regolamento lascia scegliere quale tratta avversaria prendere in prestito
// con ogni stazione. Qui la scelta è automatica: si massimizzano i punti netti
// (biglietti meno 4 punti per stazione usata), poi si preferiscono meno
// stazioni, più biglietti completati e infine la combinazione lessicografica.
export function optimizeStations(state, playerId, def = gameForState(state)) {
  const player = state.players.find((candidate) => candidate.id === playerId);
  const tickets = player?.tickets ?? [];
  const stationCities = [...(player?.stations ?? [])].sort(byCityId);
  const opponentRoutes = def.routes.filter((route) => {
    const owner = state.routes[route.id];
    return Boolean(owner) && owner !== playerId;
  });

  const options = stationCities.map((cityId) => [
    null,
    ...opponentRoutes
      .filter((route) => route.a === cityId || route.b === cityId)
      .sort(byId),
  ]);

  let best = null;
  const assignment = [];
  const usedRouteIds = new Set();
  const stationPenalty = def.rules?.unusedStationBonus ?? 4;

  const considerAssignment = () => {
    const borrowedRoutes = assignment.filter(Boolean);
    const ticketsWithBorrowed = ticketStatus(state, playerId, tickets, {
      def,
      extraRoutes: borrowedRoutes,
    });
    const { completedCount, ticketPoints } = scoreTickets(ticketsWithBorrowed);
    const usedCount = borrowedRoutes.length;
    const net = ticketPoints - stationPenalty * usedCount;

    const better =
      !best ||
      net > best.net ||
      (net === best.net && usedCount < best.usedCount) ||
      (net === best.net &&
        usedCount === best.usedCount &&
        completedCount > best.completedCount);
    if (!better) return;

    best = {
      net,
      usedCount,
      completedCount,
      ticketPoints,
      tickets: ticketsWithBorrowed,
      borrowed: assignment
        .map((route, index) =>
          route ? { stationCityId: stationCities[index], routeId: route.id } : null,
        )
        .filter(Boolean),
    };
  };

  const search = (index) => {
    if (index === stationCities.length) {
      considerAssignment();
      return;
    }
    for (const route of options[index]) {
      if (route === null) {
        assignment.push(null);
        search(index + 1);
        assignment.pop();
        continue;
      }
      if (usedRouteIds.has(route.id)) continue;
      usedRouteIds.add(route.id);
      assignment.push(route);
      search(index + 1);
      assignment.pop();
      usedRouteIds.delete(route.id);
    }
  };

  search(0);

  const totalStations = def.rules?.stationsPerPlayer ?? 0;
  const unusedCount = Math.max(0, totalStations - best.usedCount);

  return {
    tickets: best.tickets,
    borrowed: best.borrowed,
    usedCount: best.usedCount,
    unusedCount,
    stationBonus: unusedCount * stationPenalty,
    ticketPoints: best.ticketPoints,
    completedCount: best.completedCount,
  };
}
