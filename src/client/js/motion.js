// Motore puro delle animazioni: confronta due viste già ricevute e produce
// cue. Nessun accesso al DOM, nessun dato nascosto: le carte coperte degli
// avversari non compaiono mai.

const cardCounts = (hand) => {
  const counts = {};
  for (const card of hand ?? []) counts[card] = (counts[card] ?? 0) + 1;
  return counts;
};

const ticketChoiceKey = (view) => {
  if (view.phase !== 'setup' && view.phase !== 'ticket-choice') return '';
  const tickets = view.you?.pendingTickets?.length
    ? view.you.pendingTickets
    : view.you?.initialOptions ?? [];
  return tickets.map((ticket) => ticket.id).join('|');
};

// Biglietti già completati nella vista del giocatore locale. Il motore
// riempie `completed` solo nella vista privata, quindi questa lista non
// contiene mai informazioni sugli avversari.
export function completedTickets(view) {
  return (view?.you?.tickets ?? [])
    .filter((ticket) => ticket.completed)
    .map((ticket) => ({
      id: ticket.id,
      from: ticket.from,
      to: ticket.to,
      points: ticket.points,
    }));
}

// Nuovi completamenti tra due viste dello stesso giocatore. In hot-seat la
// vista dopo la mossa passa subito all'avversario: il chiamante usa questa
// funzione sulla vista dell'azione per celebrare prima del passaggio.
export function newTicketCompletions(beforeView, afterView) {
  if (!beforeView?.you || !afterView?.you) return [];
  if (beforeView.you.id !== afterView.you.id) return [];
  const before = new Set(completedTickets(beforeView).map((ticket) => ticket.id));
  return completedTickets(afterView).filter((ticket) => !before.has(ticket.id));
}

export function snapshotView(view) {
  if (!view) return null;
  const players = view.players ?? [];
  return {
    phase: view.phase ?? null,
    actingPlayerId: view.actingPlayerId ?? null,
    youId: view.you?.id ?? null,
    hand: cardCounts(view.you?.hand),
    handTotal: view.you?.hand?.length ?? 0,
    faceUp: [...(view.faceUp ?? [])],
    routes: { ...(view.routes ?? {}) },
    tickets: Object.fromEntries(players.map((player) => [player.id, player.ticketCount ?? 0])),
    scores: Object.fromEntries(players.map((player) => [player.id, player.score ?? 0])),
    trains: Object.fromEntries(players.map((player) => [player.id, player.trains ?? 0])),
    finalTurnsRemaining: view.finalTurnsRemaining ?? null,
    logLength: view.log?.length ?? 0,
    lastLogId: view.log?.at(-1)?.id ?? 0,
    log: [...(view.log ?? [])],
    ticketChoice: ticketChoiceKey(view),
    completedTickets: completedTickets(view),
  };
}

// Voci di log arrivate dopo lo snapshot precedente. Se il log è stato
// troncato o la vista è la prima, non si replaya nulla.
export function entriesSince(prev, log = []) {
  if (!prev) return [];
  const index = log.findIndex((entry) => entry.id === prev.lastLogId);
  if (index >= 0) return log.slice(index + 1);
  if (!prev.lastLogId) return [...log];
  return [];
}

export function newLogEntries(prevLength, log = [], limit = 2) {
  if (typeof prevLength !== 'number' || prevLength >= log.length) return [];
  return log.slice(prevLength).slice(-limit);
}

function faceUpDraws(prev, next, entries) {
  const draws = [];
  const consumed = new Set();
  const colors = entries.filter((entry) => entry.type === 'draw' && entry.color);
  for (const entry of colors) {
    let index = prev.faceUp.findIndex(
      (card, i) => card === entry.color && !consumed.has(i) && next.faceUp[i] !== card,
    );
    if (index < 0) {
      index = prev.faceUp.findIndex((card, i) => card === entry.color && !consumed.has(i));
    }
    if (index >= 0) consumed.add(index);
    draws.push({
      type: 'draw-faceup',
      playerId: entry.playerId ?? prev.actingPlayerId,
      index,
      card: entry.color,
      actorIsYou: (entry.playerId ?? prev.actingPlayerId) === next.youId,
    });
  }
  return { draws, consumed };
}

function marketRefills(prev, next, consumed) {
  const cues = [];
  for (let index = 0; index < next.faceUp.length; index += 1) {
    const before = prev.faceUp[index] ?? null;
    const after = next.faceUp[index] ?? null;
    if (before === after) continue;
    if (consumed.has(index) && after === null) continue;
    cues.push({ type: 'market-refill', index, card: after });
  }
  return cues;
}

function gainedCards(prevHand, nextHand) {
  const gained = [];
  for (const [card, count] of Object.entries(nextHand)) {
    const delta = count - (prevHand[card] ?? 0);
    for (let index = 0; index < delta; index += 1) gained.push(card);
  }
  return gained;
}

function scoreCues(prev, next) {
  const cues = [];
  for (const [playerId, score] of Object.entries(next.scores)) {
    const before = prev.scores[playerId] ?? 0;
    if (score !== before) {
      cues.push({ type: 'score', playerId, delta: score - before });
    }
  }
  return cues;
}

export function diffViews(prev, next) {
  if (!prev || !next) return [];
  const entries = entriesSince(prev, next.log);
  const cues = [];

  const { draws, consumed } = faceUpDraws(prev, next, entries);
  cues.push(...draws);

  const covered = entries.filter((entry) => entry.type === 'draw' && !entry.color);
  if (covered.length > 0) {
    const entry = covered[0];
    const playerId = entry.playerId ?? prev.actingPlayerId;
    const actorIsYou = playerId === next.youId;
    const drawn = actorIsYou ? gainedCards(prev.hand, next.hand) : [];
    const cue = {
      type: 'draw-deck',
      playerId,
      count: covered.length,
      actorIsYou,
    };
    // La carta coperta è nota solo a chi pesca: mai nel cue degli avversari.
    if (drawn.length) cue.card = drawn.at(-1);
    cues.push(cue);
  } else if (
    next.youId &&
    prev.youId === next.youId &&
    next.handTotal > prev.handTotal &&
    !entries.some((entry) => entry.type === 'draw')
  ) {
    // Fallback per una vista locale senza log aggiornato.
    const drawn = gainedCards(prev.hand, next.hand);
    const cue = {
      type: 'draw-deck',
      playerId: next.youId,
      count: next.handTotal - prev.handTotal,
      actorIsYou: true,
    };
    if (drawn.length) cue.card = drawn.at(-1);
    cues.push(cue);
  }

  cues.push(...marketRefills(prev, next, consumed));

  for (const entry of entries) {
    if (entry.type === 'tickets-draw') {
      cues.push({
        type: 'draw-tickets',
        playerId: entry.playerId,
        actorIsYou: entry.playerId === next.youId,
      });
    }
    if (entry.type === 'claim') {
      cues.push({ type: 'claim', playerId: entry.playerId, routeId: entry.routeId });
    }
    if (entry.type === 'final-round') {
      cues.push({ type: 'final-round', playerId: entry.playerId });
    }
    if (entry.type === 'game-over' || next.phase === 'game-over') {
      if (!cues.some((cue) => cue.type === 'game-over')) cues.push({ type: 'game-over' });
    }
  }

  if (prev.youId && next.youId && prev.youId === next.youId) {
    const before = new Set((prev.completedTickets ?? []).map((ticket) => ticket.id));
    for (const ticket of next.completedTickets ?? []) {
      if (!before.has(ticket.id)) {
        cues.push({
          type: 'ticket-complete',
          ticketId: ticket.id,
          from: ticket.from,
          to: ticket.to,
          points: ticket.points,
        });
      }
    }
  }

  if (
    prev.actingPlayerId &&
    next.actingPlayerId &&
    prev.actingPlayerId !== next.actingPlayerId &&
    next.phase === 'playing'
  ) {
    cues.push({
      type: 'turn',
      from: prev.actingPlayerId,
      to: next.actingPlayerId,
      toIsYou: next.actingPlayerId === next.youId,
    });
  }

  cues.push(...scoreCues(prev, next));

  if (next.ticketChoice && next.ticketChoice !== prev.ticketChoice) {
    cues.push({ type: 'tickets-open' });
  }

  return cues;
}
