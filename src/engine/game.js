import { ROUTE_POINTS, COLOR_NAMES } from './data.js';
import { gameById, gameForState } from './games/index.js';
import { randomInt, shuffleInPlace } from './random.js';
import { computeResults, ticketStatus } from './scoring.js';

export class GameError extends Error {
  constructor(message, code = 'invalid_action') {
    super(message);
    this.name = 'GameError';
    this.code = code;
  }
}

function routeById(def, id) {
  return def.routeById(id);
}

function addLog(state, entry) {
  state.log.push({ id: state.nextLogId++, ...entry });
  if (state.log.length > 300) state.log.shift();
}

function trainDeckTake(state) {
  if (state.trainDeck.length === 0 && state.trainDiscard.length > 0) {
    state.trainDeck = shuffleInPlace(state, state.trainDiscard.splice(0));
  }
  return state.trainDeck.pop() ?? null;
}

function refillFaceUp(state) {
  const faceUpSize = state.options.faceUpCards;
  let guard = 0;
  while (
    state.faceUp.filter((card) => card === 'locomotive').length >= 3 &&
    guard++ < 200
  ) {
    state.trainDiscard.push(...state.faceUp.filter(Boolean));
    state.faceUp = [];
    for (let i = 0; i < faceUpSize; i++) {
      const card = trainDeckTake(state);
      if (card) state.faceUp.push(card);
    }
  }
}

function drawInitialFaceUp(state) {
  state.faceUp = [];
  for (let i = 0; i < state.options.faceUpCards; i++) {
    const card = trainDeckTake(state);
    if (card) state.faceUp.push(card);
  }
  refillFaceUp(state);
}

function drawFromDeck(deck, count) {
  const drawn = [];
  for (let i = 0; i < count && deck.length > 0; i++) {
    drawn.push(deck.pop());
  }
  return drawn;
}

function drawTicketsFromDeck(state, count) {
  return drawFromDeck(state.ticketDeck, count);
}

function returnTicketsToBottom(state, tickets) {
  if (state.options.ticketDiscard !== 'deck') return;
  const copy = [...tickets];
  shuffleInPlace(state, copy);
  state.ticketDeck.unshift(...copy);
}

function currentActorId(state) {
  // In preparazione tutti scelgono insieme: non esiste un solo attore.
  if (state.phase === 'setup') return null;
  if (state.phase === 'ticket-choice') {
    return state.pendingTicketPlayer;
  }
  if (state.phase === 'playing') {
    return state.players[state.turn]?.id ?? null;
  }
  return null;
}

function assertActor(state, playerId) {
  const actor = currentActorId(state);
  if (actor !== playerId) {
    throw new GameError('Non è il tuo turno.', 'not_your_turn');
  }
}

function assertNoCardsDrawn(state) {
  if ((state.drawsThisTurn ?? 0) > 0) {
    throw new GameError(
      'Hai già pescato una carta: in questo turno puoi solo completare la pesca.',
      'action_already_started',
    );
  }
}

function assertNoPendingTunnel(state) {
  if (state.pendingTunnel) {
    throw new GameError('Prima devi risolvere la galleria.', 'pending_tunnel');
  }
}

function playerById(state, playerId) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new GameError('Giocatore sconosciuto.', 'unknown_player');
  return player;
}

function validateKeptTickets(offered, ticketIds, minimum) {
  if (!Array.isArray(ticketIds)) {
    throw new GameError('Scelta biglietti non valida.', 'bad_tickets');
  }
  const unique = new Set(ticketIds);
  if (unique.size !== ticketIds.length) {
    throw new GameError('Biglietti duplicati nella scelta.', 'bad_tickets');
  }
  const selected = offered.filter((ticket) => unique.has(ticket.id));
  if (selected.length !== unique.size) {
    throw new GameError('Hai scelto un biglietto che non era tra quelli pescati.', 'bad_tickets');
  }
  if (selected.length < minimum) {
    throw new GameError(
      minimum === 1
        ? 'Devi tenere almeno 1 biglietto.'
        : `Devi tenere almeno ${minimum} biglietti.`,
      'bad_tickets',
    );
  }
  return selected;
}

function removeCards(hand, cards) {
  const remaining = [...hand];
  for (const card of cards) {
    const index = remaining.indexOf(card);
    if (index === -1) {
      throw new GameError('Non hai quelle carte in mano.', 'bad_payment');
    }
    remaining.splice(index, 1);
  }
  return remaining;
}

function validatePayment(state, player, route, cards) {
  if (!Array.isArray(cards) || cards.length !== route.length) {
    throw new GameError(`Servono esattamente ${route.length} carte per questa tratta.`, 'bad_payment');
  }

  const remaining = removeCards(player.hand, cards);

  const locoSpaces = route.locoSpaces ?? 0;
  const locomotives = cards.filter((card) => card === 'locomotive').length;
  if (locomotives < locoSpaces) {
    throw new GameError(
      `Questo traghetto richiede almeno ${locoSpaces} ${locoSpaces === 1 ? 'locomotiva' : 'locomotive'}.`,
      'bad_payment',
    );
  }

  if (route.color === 'grey') {
    const nonWild = new Set(cards.filter((card) => card !== 'locomotive'));
    if (nonWild.size > 1) {
      throw new GameError('Per una tratta grigia devi usare un solo colore.', 'bad_payment');
    }
  } else if (cards.some((card) => card !== route.color && card !== 'locomotive')) {
    throw new GameError(
      `Per questa tratta servono carte ${COLOR_NAMES[route.color].toLowerCase()} o locomotive.`,
      'bad_payment',
    );
  }

  return remaining;
}

function validateStationPayment(player, cost, cards) {
  if (!Array.isArray(cards) || cards.length !== cost) {
    throw new GameError(
      `Una stazione costa esattamente ${cost} ${cost === 1 ? 'carta' : 'carte'}.`,
      'bad_payment',
    );
  }

  const remaining = removeCards(player.hand, cards);

  if (cost > 1) {
    const nonWild = new Set(cards.filter((card) => card !== 'locomotive'));
    if (nonWild.size > 1) {
      throw new GameError(
        'Per una stazione con più carte serve un solo colore; le locomotive sono jolly.',
        'bad_payment',
      );
    }
  }

  return remaining;
}

function validateDoubleRoute(state, def, player, route) {
  if (!route.pairId) return;
  const siblings = def.routes.filter(
    (candidate) => candidate.pairId === route.pairId && candidate.id !== route.id,
  );
  if (state.players.length <= 3) {
    if (siblings.some((sibling) => state.routes[sibling.id])) {
      throw new GameError(
        'Questa tratta doppia è chiusa: in 2 o 3 giocatori se ne può usare solo una.',
        'double_route_closed',
      );
    }
  } else if (siblings.some((sibling) => state.routes[sibling.id] === player.id)) {
    throw new GameError(
      'Non puoi occupare entrambe le tratte di una tratta doppia.',
      'double_route_same_player',
    );
  }
}

function endTurn(state) {
  const player = state.players[state.turn];
  state.drawsThisTurn = 0;
  state.pendingTickets = [];
  state.pendingTicketPlayer = null;
  state.pendingTunnel = null;

  if (state.finalTurnsRemaining === null && player.trains <= 2) {
    state.finalTurnsRemaining = state.players.length;
    state.endTriggeredBy = player.id;
    addLog(state, {
      type: 'final-round',
      playerId: player.id,
      text: `Ultimo giro! A ${player.name} ${player.trains === 1 ? 'resta 1 vagone' : `restano ${player.trains} vagoni`}.`,
    });
  } else if (state.finalTurnsRemaining !== null) {
    state.finalTurnsRemaining -= 1;
  }

  if (state.finalTurnsRemaining === 0) {
    state.phase = 'game-over';
    state.results = computeResults(state);
    addLog(state, {
      type: 'game-over',
      text: 'Partita conclusa. Si contano i biglietti e il percorso più lungo.',
    });
    return;
  }

  state.turn = (state.turn + 1) % state.players.length;
  state.phase = 'playing';
}

function handleKeepInitialTickets(state, playerId, action) {
  if (state.phase !== 'setup') {
    throw new GameError('La scelta iniziale è già terminata.', 'wrong_phase');
  }
  const player = state.players.find((candidate) => candidate.id === playerId);
  if (!player) throw new GameError('Giocatore non valido.', 'not_your_turn');
  if ((player.initialOptions?.length ?? 0) === 0) {
    throw new GameError('Hai già scelto i biglietti iniziali.', 'initial_tickets_done');
  }

  const kept = validateKeptTickets(
    player.initialOptions,
    action.ticketIds,
    state.options.initialKeepMin,
  );
  const keptIds = new Set(kept.map((ticket) => ticket.id));
  const returned = player.initialOptions.filter((ticket) => !keptIds.has(ticket.id));

  player.tickets.push(...kept);
  player.initialOptions = [];
  returnTicketsToBottom(state, returned);
  addLog(state, {
    type: 'initial-tickets',
    playerId: player.id,
    text: `${player.name} sceglie i biglietti iniziali e ne tiene ${kept.length}.`,
  });

  // Scelta simultanea: la partita parte solo quando tutti hanno confermato.
  if (state.players.every((candidate) => (candidate.initialOptions?.length ?? 0) === 0)) {
    state.phase = 'playing';
    state.setupIndex = 0;
    state.drawsThisTurn = 0;
    addLog(state, {
      type: 'start',
      text: `Inizia ${state.players[state.turn].name}. Buon viaggio!`,
    });
  }
}

function handleDrawTrain(state, playerId, action) {
  assertActor(state, playerId);
  assertNoPendingTunnel(state);
  const player = state.players[state.turn];
  const draws = state.drawsThisTurn ?? 0;
  let card = null;
  let source = 'deck';

  if (action.source === 'faceup') {
    const index = Number(action.index);
    if (!Number.isInteger(index) || index < 0 || index >= state.faceUp.length) {
      throw new GameError('Carta scoperta non valida.', 'bad_card');
    }
    card = state.faceUp[index];
    if (!card) throw new GameError('Carta scoperta non disponibile.', 'bad_card');
    if (card === 'locomotive' && draws > 0) {
      throw new GameError(
        'La locomotiva scoperta deve essere la prima carta pescata del turno.',
        'locomotive_not_first',
      );
    }
    source = 'faceup';
    player.hand.push(card);
    state.faceUp[index] = trainDeckTake(state);
    refillFaceUp(state);
    if (card === 'locomotive') {
      addLog(state, {
        type: 'draw',
        playerId: player.id,
        text: `${player.name} prende una locomotiva scoperta e chiude il turno.`,
        color: 'locomotive',
      });
    } else {
      addLog(state, {
        type: 'draw',
        playerId: player.id,
        text: `${player.name} prende una carta ${COLOR_NAMES[card].toLowerCase()} scoperta.`,
        color: card,
      });
    }
  } else if (action.source === 'deck') {
    card = trainDeckTake(state);
    if (!card) {
      throw new GameError('Non ci sono carte treno da pescare.', 'no_cards');
    }
    player.hand.push(card);
    addLog(state, {
      type: 'draw',
      playerId: player.id,
      text: `${player.name} pesca una carta coperta.`,
    });
  } else {
    throw new GameError('Sorgente carta non valida.', 'bad_card');
  }

  state.drawsThisTurn = draws + 1;
  if ((source === 'faceup' && card === 'locomotive') || state.drawsThisTurn >= 2) {
    endTurn(state);
  }
}

function handleDrawTickets(state, playerId) {
  assertActor(state, playerId);
  assertNoPendingTunnel(state);
  assertNoCardsDrawn(state);
  const player = state.players[state.turn];
  const drawn = drawTicketsFromDeck(state, state.options.drawTickets);
  if (drawn.length === 0) {
    throw new GameError('Non ci sono biglietti da pescare.', 'no_tickets');
  }
  state.phase = 'ticket-choice';
  state.pendingTickets = drawn;
  state.pendingTicketPlayer = player.id;
  addLog(state, {
    type: 'tickets-draw',
    playerId: player.id,
    text: `${player.name} pesca ${drawn.length} biglietti destinazione.`,
  });
}

function handleKeepTickets(state, playerId, action) {
  if (state.phase !== 'ticket-choice') {
    throw new GameError('Non ci sono biglietti da scegliere.', 'wrong_phase');
  }
  assertActor(state, playerId);
  assertNoPendingTunnel(state);
  const player = playerById(state, playerId);
  const kept = validateKeptTickets(
    state.pendingTickets,
    action.ticketIds,
    state.options.drawKeepMin,
  );
  const keptIds = new Set(kept.map((ticket) => ticket.id));
  const returned = state.pendingTickets.filter((ticket) => !keptIds.has(ticket.id));

  player.tickets.push(...kept);
  returnTicketsToBottom(state, returned);
  addLog(state, {
    type: 'tickets-keep',
    playerId: player.id,
    text: `${player.name} tiene ${kept.length} biglietti e rimette gli altri ${
      state.options.ticketDiscard === 'deck' ? 'in fondo al mazzo' : 'nella scatola'
    }.`,
  });
  state.pendingTickets = [];
  state.pendingTicketPlayer = null;
  endTurn(state);
}

function awardRoute(state, def, player, route) {
  state.routes[route.id] = player.id;
  player.trains -= route.length;
  player.score += ROUTE_POINTS[route.length];

  const from = def.cityById(route.a).name;
  const to = def.cityById(route.b).name;
  addLog(state, {
    type: 'claim',
    playerId: player.id,
    routeId: route.id,
    text: `${player.name} collega ${from}–${to} (${route.length}) e segna ${ROUTE_POINTS[route.length]} punti.`,
  });
}

function revealTunnelCards(state) {
  const revealed = [];
  for (let i = 0; i < 3; i++) {
    const card = trainDeckTake(state);
    if (card) revealed.push(card);
  }
  return revealed;
}

function tunnelMatchColor(baseColor, card) {
  if (baseColor === 'locomotive') return card === 'locomotive';
  return card === baseColor || card === 'locomotive';
}

function handleTunnelClaim(state, player, route, baseCards) {
  const baseColor = baseCards.find((card) => card !== 'locomotive') ?? 'locomotive';
  const revealed = revealTunnelCards(state);
  const extraNeeded = revealed.filter((card) => tunnelMatchColor(baseColor, card)).length;

  // Anche a costo zero la galleria resta in sospeso: il client mostra le carte
  // rivelate e poi risolve da solo, così l'animazione è visibile in ogni caso.
  state.pendingTunnel = {
    playerId: player.id,
    routeId: route.id,
    baseCards: [...baseCards],
    baseColor,
    extraNeeded,
    revealed,
  };
  addLog(state, {
    type: 'tunnel',
    playerId: player.id,
    routeId: route.id,
    text:
      extraNeeded === 0
        ? `${player.name} entra in una galleria: nessuna carta in più.`
        : `${player.name} entra in una galleria: servono ${extraNeeded} carte in più.`,
  });
}

function handleClaimRoute(state, playerId, action) {
  assertActor(state, playerId);
  assertNoPendingTunnel(state);
  assertNoCardsDrawn(state);
  const def = gameForState(state);
  const player = state.players[state.turn];
  const route = routeById(def, action.routeId);
  if (!route) throw new GameError('Tratta sconosciuta.', 'unknown_route');
  if (state.routes[route.id]) {
    throw new GameError('Questa tratta è già occupata.', 'route_taken');
  }
  validateDoubleRoute(state, def, player, route);
  if (player.trains < route.length) {
    throw new GameError(
      `Non hai abbastanza vagoni: servono ${route.length}, ne hai ${player.trains}.`,
      'not_enough_trains',
    );
  }

  const remainingHand = validatePayment(state, player, route, action.cards);
  if (def.rules.tunnels && route.type === 'tunnel') {
    handleTunnelClaim(state, player, route, action.cards);
    return;
  }

  player.hand = remainingHand;
  state.trainDiscard.push(...action.cards);
  awardRoute(state, def, player, route);
  endTurn(state);
}

function handleResolveTunnel(state, playerId, action) {
  const pending = state.pendingTunnel;
  if (!pending) {
    throw new GameError('Nessuna galleria da risolvere.', 'no_pending_tunnel');
  }
  if (pending.playerId !== playerId) {
    throw new GameError('Non è il tuo turno.', 'not_your_turn');
  }

  const def = gameForState(state);
  const player = playerById(state, playerId);
  const route = routeById(def, pending.routeId);
  if (!route) throw new GameError('Tratta sconosciuta.', 'unknown_route');

  if (action.abandon === true) {
    state.trainDiscard.push(...pending.revealed);
    addLog(state, {
      type: 'tunnel-abandon',
      playerId: player.id,
      routeId: route.id,
      text: `${player.name} rinuncia alla galleria.`,
    });
    endTurn(state);
    return;
  }

  if (!Array.isArray(action.pay) || action.pay.length !== pending.extraNeeded) {
    throw new GameError(
      `Servono esattamente ${pending.extraNeeded} carte per completare la galleria.`,
      'bad_payment',
    );
  }
  if (action.pay.some((card) => !tunnelMatchColor(pending.baseColor, card))) {
    throw new GameError(
      pending.baseColor === 'locomotive'
        ? 'Per questa galleria servono solo locomotive.'
        : 'Per la galleria servono carte del colore base o locomotive.',
      'bad_payment',
    );
  }

  const removed = removeCards(player.hand, [...pending.baseCards, ...action.pay]);
  player.hand = removed;
  state.trainDiscard.push(...pending.baseCards, ...action.pay, ...pending.revealed);
  addLog(state, {
    type: 'tunnel-paid',
    playerId: player.id,
    routeId: route.id,
    text: `${player.name} paga ${action.pay.length} carte in più e completa la galleria.`,
  });
  awardRoute(state, def, player, route);
  endTurn(state);
}

function handleBuildStation(state, playerId, action) {
  const def = gameForState(state);
  if (!def.rules.stations) {
    throw new GameError('Le stazioni non sono previste in questo gioco.', 'stations_disabled');
  }
  assertActor(state, playerId);
  assertNoPendingTunnel(state);
  assertNoCardsDrawn(state);

  const player = state.players[state.turn];
  if (player.stationsLeft <= 0) {
    throw new GameError('Non hai più stazioni disponibili.', 'no_stations_left');
  }

  const city = def.cityById(action.cityId);
  if (!city) throw new GameError('Città sconosciuta.', 'unknown_city');
  if (state.stationCities[city.id]) {
    throw new GameError('Questa città ha già una stazione.', 'station_taken');
  }

  const cost = state.options.stationCosts[def.rules.stationsPerPlayer - player.stationsLeft];
  const remainingHand = validateStationPayment(player, cost, action.cards);
  player.hand = remainingHand;
  state.trainDiscard.push(...action.cards);
  state.stationCities[city.id] = player.id;
  player.stations.push(city.id);
  player.stationsLeft -= 1;

  addLog(state, {
    type: 'station',
    playerId: player.id,
    text: `${player.name} costruisce una stazione a ${city.name}.`,
  });
  endTurn(state);
}

export function createGame({
  gameId = 'usa',
  variant = 'base',
  players,
  seed = Date.now(),
  startingPlayer = null,
  initialTickets,
} = {}) {
  const def = gameById(gameId);
  if (!def) throw new GameError('Gioco sconosciuto.', 'unknown_game');
  const { minPlayers, maxPlayers } = def.rules;

  if (!Array.isArray(players) || players.length < minPlayers || players.length > maxPlayers) {
    throw new GameError(
      `Servono da ${minPlayers} a ${maxPlayers} giocatori.`,
      'bad_player_count',
    );
  }
  const ids = new Set(players.map((player) => player.id));
  if (ids.size !== players.length) {
    throw new GameError('Gli id dei giocatori devono essere unici.', 'duplicate_player');
  }

  const state = {
    version: 1,
    game: def.id,
    variant,
    phase: 'setup',
    players: players.map((player) => ({
      id: player.id,
      name: player.name?.trim() || 'Giocatore',
      colorId: player.colorId,
      trains: def.rules.trainsPerPlayer,
      stationsLeft: def.rules.stationsPerPlayer,
      stations: [],
      score: 0,
      hand: [],
      tickets: [],
      initialOptions: [],
    })),
    turn: 0,
    setupIndex: 0,
    rngState: seed >>> 0,
    trainDeck: [],
    trainDiscard: [],
    faceUp: [],
    ticketDeck: [],
    longTicketDeck: [],
    stationCities: {},
    pendingTunnel: null,
    pendingTickets: [],
    pendingTicketPlayer: null,
    routes: {},
    log: [],
    nextLogId: 1,
    drawsThisTurn: 0,
    finalTurnsRemaining: null,
    endTriggeredBy: null,
    results: null,
    options: { ...def.rules },
  };

  if (initialTickets !== undefined && def.rules.initialLongTickets === 0) {
    state.options.initialTickets = initialTickets;
  }

  state.trainDeck = shuffleInPlace(state, [...def.trainCards]);

  for (let round = 0; round < def.rules.initialTrainCards; round++) {
    for (const player of state.players) {
      const card = trainDeckTake(state);
      if (card) player.hand.push(card);
    }
  }
  drawInitialFaceUp(state);

  if (def.rules.initialLongTickets > 0) {
    state.longTicketDeck = shuffleInPlace(state, [...def.longTickets]);
    for (const player of state.players) {
      player.initialOptions.push(
        ...drawFromDeck(state.longTicketDeck, def.rules.initialLongTickets),
      );
    }
  }

  const regularPool = def.rules.initialLongTickets > 0 ? def.regularTickets : def.tickets;
  const regularCount =
    def.rules.initialLongTickets > 0
      ? def.rules.initialTickets
      : Math.max(2, state.options.initialTickets);
  state.ticketDeck = shuffleInPlace(state, [...regularPool]);
  for (const player of state.players) {
    player.initialOptions.push(...drawTicketsFromDeck(state, regularCount));
  }
  if (def.rules.initialLongTickets > 0) state.longTicketDeck = [];

  state.turn =
    startingPlayer === null || startingPlayer === undefined
      ? randomInt(state, state.players.length)
      : Math.max(0, Math.min(state.players.length - 1, startingPlayer));

  addLog(state, {
    type: 'setup',
    text: `Il tabellone è pronto: ${def.rules.trainsPerPlayer} vagoni a testa, ${state.players[0].initialOptions.length} biglietti iniziali da scegliere.`,
  });
  return state;
}

export function applyAction(state, playerId, action) {
  if (!state || !action || typeof action.type !== 'string') {
    throw new GameError('Azione non valida.', 'bad_action');
  }
  if (state.phase === 'game-over') {
    throw new GameError('La partita è già terminata.', 'game_over');
  }

  switch (action.type) {
    case 'KEEP_INITIAL_TICKETS':
      handleKeepInitialTickets(state, playerId, action);
      break;
    case 'DRAW_TRAIN':
      if (state.phase !== 'playing') {
        throw new GameError('Non puoi pescare carte in questa fase.', 'wrong_phase');
      }
      handleDrawTrain(state, playerId, action);
      break;
    case 'DRAW_TICKETS':
      if (state.phase !== 'playing') {
        throw new GameError('Non puoi pescare biglietti in questa fase.', 'wrong_phase');
      }
      handleDrawTickets(state, playerId);
      break;
    case 'KEEP_TICKETS':
      handleKeepTickets(state, playerId, action);
      break;
    case 'CLAIM_ROUTE':
      if (state.phase !== 'playing') {
        throw new GameError('Non puoi occupare tratte in questa fase.', 'wrong_phase');
      }
      handleClaimRoute(state, playerId, action);
      break;
    case 'RESOLVE_TUNNEL':
      if (state.phase !== 'playing') {
        throw new GameError('Non ci sono gallerie da risolvere in questa fase.', 'wrong_phase');
      }
      handleResolveTunnel(state, playerId, action);
      break;
    case 'BUILD_STATION':
      if (state.phase !== 'playing') {
        throw new GameError('Non puoi costruire stazioni in questa fase.', 'wrong_phase');
      }
      handleBuildStation(state, playerId, action);
      break;
    default:
      throw new GameError('Azione sconosciuta.', 'unknown_action');
  }

  return state;
}

function publicPendingTunnel(pendingTunnel, viewerId) {
  if (!pendingTunnel) return null;
  const { playerId, routeId, baseColor, extraNeeded, revealed } = pendingTunnel;
  const view = { playerId, routeId, baseColor, extraNeeded, revealed: [...revealed] };
  // Le carte base sono già impegnate nella mano dell'attore: servono al client
  // per non riproporle nel pagamento extra. Gli avversari non le ricevono.
  if (viewerId && playerId === viewerId) view.baseCards = [...pendingTunnel.baseCards];
  return view;
}

export function getView(state, viewerId) {
  const viewer = state.players.find((player) => player.id === viewerId) ?? null;
  const actorId = currentActorId(state);
  const routes = { ...state.routes };
  const setupPending =
    state.phase === 'setup' ? state.players.filter((player) => player.initialOptions.length > 0) : [];
  const viewerChoosing =
    state.phase === 'setup' && Boolean(viewer && viewer.initialOptions.length > 0);
  const actingId =
    state.phase === 'setup'
      ? viewerChoosing
        ? viewer.id
        : setupPending[0]?.id ?? null
      : actorId;
  const viewerCanAct =
    state.phase === 'setup' ? viewerChoosing : Boolean(viewer && actorId === viewer.id);
  const viewerTickets = viewer ? ticketStatus(state, viewer.id, viewer.tickets) : [];

  return {
    version: state.version,
    game: state.game,
    variant: state.variant,
    phase: state.phase,
    turnPlayerId: state.phase === 'playing' ? state.players[state.turn]?.id : null,
    actingPlayerId: actingId,
    setupPlayerId: state.phase === 'setup' ? setupPending[0]?.id ?? null : null,
    setupPendingIds: setupPending.map((player) => player.id),
    ticketChoicePlayerId: state.pendingTicketPlayer,
    players: state.players.map((player) => ({
      id: player.id,
      name: player.name,
      colorId: player.colorId,
      trains: player.trains,
      stationsLeft: player.stationsLeft,
      score: player.score,
      handCount: player.hand.length,
      ticketCount: player.tickets.length,
    })),
    you: viewer
      ? {
          id: viewer.id,
          hand: [...viewer.hand],
          tickets: viewerTickets.map((ticket) => ({ ...ticket })),
          initialOptions: viewer.initialOptions.map((ticket) => ({ ...ticket })),
          pendingTickets:
            state.pendingTicketPlayer === viewer.id
              ? state.pendingTickets.map((ticket) => ({ ...ticket }))
              : [],
        }
      : null,
    canAct: Boolean(viewerCanAct),
    faceUp: [...state.faceUp],
    drawsThisTurn: state.drawsThisTurn ?? 0,
    trainDeckCount: state.trainDeck.length,
    trainDiscardCount: state.trainDiscard.length,
    ticketDeckCount: state.ticketDeck.length,
    stationCities: { ...state.stationCities },
    pendingTunnel: publicPendingTunnel(state.pendingTunnel, viewer?.id ?? null),
    routes,
    log: state.log.slice(-80),
    finalTurnsRemaining: state.finalTurnsRemaining,
    endTriggeredBy: state.endTriggeredBy,
    results: state.results,
    rules: {
      playerCount: state.players.length,
      doubleRoutesClosed: state.players.length <= 3,
      initialTickets: state.options.initialTickets,
      stations: state.options.stations,
    },
  };
}
