import { applyAction, createGame, getView } from '../../engine/game.js';
import { ApiError, createRoom, getRoom, joinRoom, listRooms, sendAction, startRoom } from './api.js';
import { clampInt, toast } from './dom.js';
import {
  defaultPaymentSelection,
  defaultTicketSelection,
  renderGame,
  renderModal,
  renderTray,
  resolveTrayPay,
} from './game-ui.js';
import { clientGame } from './games.js';
import { icon } from './icons.js';
import { mountBoard } from './board.js';
import { captureAnchors, initFx, playCues } from './fx.js';
import { diffViews, newTicketCompletions, snapshotView } from './motion.js';
import {
  suggestPayment,
  suggestStationPayment,
  suggestTunnelPayment,
} from './payment.js';
import { playSound, setSoundVolume, toggleSound, unlockAudio } from './sound.js';
import { TUNNEL_REVEAL, tunnelRevealKey, tunnelShownAt } from './tunnel-reveal.js';
import { renderHome, renderLobby, renderSetup, roomsListInner } from './screens.js';
import {
  clearLocalGame,
  clearOnlineSession,
  loadLocalGame,
  loadOnlineSession,
  normalizeGame,
  saveLocalGame,
  saveOnlineSession,
} from './storage.js';

const POLL_INTERVAL = 1200;

const params = new URLSearchParams(location.search);
const inviteCode = (params.get('room') ?? '').trim().toUpperCase();
const savedLocal = loadLocalGame();
const savedOnline = loadOnlineSession();

const ctx = {
  screen: 'home',
  busy: false,
  ticketViewIds: [],
  ticketChoice: null,
  autoTicket: false,
  logOpen: false,
  home: {
    tab: inviteCode ? 'join' : 'create',
    joinCode: inviteCode,
    inviteRoom: inviteCode,
    name: '',
    gameId: 'usa',
    rooms: [],
    roomsLoaded: false,
    roomsError: false,
  },
  setup: {
    count: 2,
    names: ['', '', '', '', ''],
    privacy: true,
    gameId: 'usa',
  },
  local: null,
  online: null,
  onlineResume: null,
  save: summarizeLocal(savedLocal),
  modal: null,
  trayPay: null,
  tunnelReveal: null,
  stationMode: false,
  rulesTab: null,
  resultsDismissed: false,
  resultsTimer: null,
  resultsPending: false,
};

let pollTimer = null;
let pollInFlight = false;
let homeRoomsTimer = null;
let homeRoomsInFlight = false;
let lastModalSignature = '';
let motionBaseline = null;
let suppressCuesOnce = false;
let pendingTurnCue = null;

const modalRoot = document.createElement('div');
modalRoot.id = 'modal-root';
document.body.append(modalRoot);

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function summarizeLocal(payload) {
  if (!payload) return null;
  const game = normalizeGame(payload.game);
  return {
    names: game.players.map((player) => player.name),
    phase: game.phase,
    savedAt: payload.savedAt,
    gameId: game.game,
    gameLabel: clientGame(game.game).label,
  };
}

function currentActorId(game) {
  if (game.phase === 'setup') return null;
  if (game.phase === 'ticket-choice') return game.pendingTicketPlayer;
  if (game.phase === 'playing') return game.players[game.turn]?.id ?? null;
  return null;
}

function localSetupPlayerId(game) {
  if (game.phase !== 'setup') return null;
  const cursor = ctx.local?.setupCursor ?? 0;
  const ordered = [...game.players.slice(cursor), ...game.players.slice(0, cursor)];
  return ordered.find((player) => (player.initialOptions?.length ?? 0) > 0)?.id ?? null;
}

function gameContext() {
  if (ctx.screen !== 'game') return null;
  if (ctx.local) {
    const game = ctx.local.game;
    const actorId = currentActorId(game);
    const setupId = localSetupPlayerId(game);
    const viewerId = ctx.local.heldViewerId ?? setupId ?? actorId;
    const hidden = ctx.local.privacy && !ctx.local.revealed && game.phase !== 'game-over';
    const view = getView(game, hidden ? null : viewerId);
    return { view, hidden, youId: viewerId, local: true };
  }
  if (ctx.online?.view) {
    return {
      view: ctx.online.view,
      hidden: false,
      youId: ctx.online.playerId,
      local: false,
    };
  }
  return null;
}

function activeGameId() {
  return (
    ctx.local?.game?.game ??
    ctx.online?.view?.game ??
    ctx.online?.room?.gameId ??
    (ctx.screen === 'setup' ? ctx.setup?.gameId : null) ??
    ctx.home?.gameId ??
    'usa'
  );
}

function clearHeldView() {
  if (ctx.local?.holdTimer) clearTimeout(ctx.local.holdTimer);
  if (ctx.local) {
    ctx.local.holdTimer = null;
    ctx.local.heldViewerId = null;
  }
  pendingTurnCue = null;
}

// In hot-seat il turno passa subito al giocatore successivo. Se la mossa ha
// completato una destinazione, teniamo per un attimo la vista di chi ha agito:
// così vede il biglietto segnato, le scintille e sente il suono prima di
// passare il dispositivo. La vista resta privata e le azioni sono già bloccate
// perché non è più il suo turno.
function holdCompletedView(game, actorId, nextActorId) {
  if (ctx.local?.holdTimer) clearTimeout(ctx.local.holdTimer);
  ctx.local.heldViewerId = actorId;
  ctx.local.revealed = true;
  // Il cue di turno scatta mentre mostriamo ancora la vista di chi ha agito,
  // quindi verrebbe scartato (non è il suo turno). Lo rimandiamo al passaggio.
  pendingTurnCue = { from: actorId, to: nextActorId };
  render();
  ctx.local.holdTimer = setTimeout(() => {
    if (!ctx.local) return;
    const sameGame = ctx.local.game === game;
    ctx.local.holdTimer = null;
    ctx.local.heldViewerId = null;
    ctx.local.revealed = !ctx.local.privacy;
    if (!sameGame || ctx.screen !== 'game') {
      pendingTurnCue = null;
      return;
    }
    saveLocal();
    render();
  }, 2400);
}

function playerName(view, id) {
  return view?.players.find((player) => player.id === id)?.name ?? 'un giocatore';
}

function saveLocal() {
  if (!ctx.local) return;
  saveLocalGame({ game: ctx.local.game, privacy: ctx.local.privacy });
  ctx.save = summarizeLocal(loadLocalGame());
}

function updateOnlineResume() {
  const session = loadOnlineSession();
  ctx.onlineResume = session
    ? { code: session.code, name: session.name, playerId: session.playerId }
    : null;
}

function setRoomParam(code) {
  try {
    const url = new URL(location.href);
    url.searchParams.set('room', code);
    history.replaceState(null, '', url);
  } catch {
    // URL non modificabile: nessun problema.
  }
}

function clearRoomParam() {
  try {
    const url = new URL(location.href);
    url.searchParams.delete('room');
    history.replaceState(null, '', url);
  } catch {
    // ignora
  }
}

function closeMenus() {
  document.querySelectorAll('details.menu[open]').forEach((details) => {
    details.open = false;
  });
}

function randomSeed() {
  try {
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);
    return values[0];
  } catch {
    return Date.now() >>> 0;
  }
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function modalSignature() {
  if (!ctx.modal) return '';
  if (ctx.modal.type === 'rules') return `rules:${ctx.rulesTab ?? ''}`;
  if (ctx.modal.type === 'tickets') return 'tickets';
  return ctx.modal.type;
}

function renderTrayOnly(vc) {
  const trayEl = document.querySelector('.tray');
  if (!vc || !trayEl) {
    render();
    return;
  }
  const active = document.activeElement;
  const focusSelector =
    active instanceof HTMLElement && trayEl.contains(active)
      ? focusDescriptor(active)
      : null;
  const prevHandScroll = trayEl.querySelector('.hand-row')?.scrollLeft ?? 0;
  trayEl.outerHTML = renderTray(vc, ctx);
  const nextTray = document.querySelector('.tray');
  const nextHand = nextTray?.querySelector('.hand-row');
  if (nextHand && prevHandScroll > 0) {
    nextHand.scrollLeft = Math.min(prevHandScroll, nextHand.scrollWidth - nextHand.clientWidth);
  }
  if (focusSelector && nextTray) {
    const target = nextTray.querySelector(focusSelector);
    if (target instanceof HTMLElement && !target.matches(':disabled')) {
      target.focus({ preventScroll: true });
    } else if (active instanceof HTMLElement && active.dataset.card) {
      nextTray
        .querySelector(`[data-action="pay-card"][data-card="${CSS.escape(active.dataset.card)}"]`)
        ?.focus({ preventScroll: true });
    }
  }
}

function renderModalOnly(vc, { forceFocus = false } = {}) {
  const html = renderModal(ctx, vc);
  const signature = html ? modalSignature() : '';
  const shouldFocus = Boolean(html) && (forceFocus || signature !== lastModalSignature);
  lastModalSignature = signature;
  modalRoot.innerHTML = html;
  document.body.classList.toggle('has-modal', Boolean(html));
  if (shouldFocus) {
    requestAnimationFrame(() => {
      const focusTarget =
        modalRoot.querySelector('[data-autofocus]') ??
        modalRoot.querySelector('.sheet');
      focusTarget?.focus?.({ preventScroll: true });
    });
  }
}

function cardsToSelection(cards) {
  const selection = {};
  for (const card of cards ?? []) selection[card] = (selection[card] ?? 0) + 1;
  return selection;
}

function clearTunnelReveal() {
  for (const timer of ctx.tunnelReveal?.timers ?? []) clearTimeout(timer);
  ctx.tunnelReveal = null;
}

// La galleria rivelata dal motore diventa un'animazione sul client: le tre
// carte compaiono una alla volta e, a rivelazione finita, la fascia mostra il
// pagamento extra. I timer sono tenuti qui per poterli annullare.
function syncTunnel(vc) {
  const pending = vc?.view?.pendingTunnel ?? null;
  if (!pending) {
    clearTunnelReveal();
    ctx.trayPay = null;
    return;
  }
  const key = tunnelRevealKey(vc.view);
  if (ctx.tunnelReveal?.key !== key) {
    clearTunnelReveal();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const reveal = {
      key,
      routeId: pending.routeId,
      revealed: [...pending.revealed],
      extraNeeded: pending.extraNeeded,
      startedAt: Date.now(),
      shown: reducedMotion ? 3 : 0,
      done: false,
      autoResolved: false,
      timers: [],
    };
    ctx.tunnelReveal = reveal;

    if (reducedMotion) {
      // Movimento ridotto: le carte sono subito scoperte, la capsula resta
      // visibile solo un istante prima del pannello di pagamento.
      reveal.timers.push(
        setTimeout(() => {
          if (ctx.tunnelReveal?.key !== key) return;
          ctx.tunnelReveal.done = true;
          render();
        }, TUNNEL_REVEAL.reducedDone),
      );
    } else {
      for (const at of [TUNNEL_REVEAL.first, TUNNEL_REVEAL.first + TUNNEL_REVEAL.step, TUNNEL_REVEAL.first + TUNNEL_REVEAL.step * 2]) {
        reveal.timers.push(
          setTimeout(() => {
            if (ctx.tunnelReveal?.key !== key) return;
            ctx.tunnelReveal.shown = tunnelShownAt(at);
            renderTrayOnly(gameContext());
          }, at),
        );
      }
      reveal.timers.push(
        setTimeout(() => {
          if (ctx.tunnelReveal?.key !== key) return;
          ctx.tunnelReveal.done = true;
          render();
        }, TUNNEL_REVEAL.done),
      );
    }
  }

  // Il pannello di pagamento va creato anche quando la mano era nascosta
  // (privacy): la chiave della rivelazione non cambia, ma il giocatore ora
  // può agire e deve poter pagare o rinunciare.
  const hand = vc.view.you?.hand ?? [];
  if (pending.extraNeeded > 0 && vc.view.canAct && !vc.hidden) {
    if (!ctx.trayPay || ctx.trayPay.type !== 'tunnel' || ctx.trayPay.routeId !== pending.routeId) {
      ctx.trayPay = {
        type: 'tunnel',
        actorId: pending.playerId,
        routeId: pending.routeId,
        selection: cardsToSelection(suggestTunnelPayment(pending, hand)),
      };
    }
  } else {
    ctx.trayPay = null;
  }

  // A costo zero non c'è nulla da scegliere: a rivelazione finita (e a mano
  // scoperta) il client completa la galleria da solo.
  if (
    ctx.tunnelReveal?.done &&
    pending.extraNeeded === 0 &&
    vc.view.canAct &&
    !vc.hidden &&
    !ctx.tunnelReveal.autoResolved
  ) {
    ctx.tunnelReveal.autoResolved = true;
    ctx.trayPay = null;
    setTimeout(() => dispatchAction({ type: 'RESOLVE_TUNNEL', pay: [] }), 0);
  }
}

function syncModals(vc) {
  if (!vc) {
    if (ctx.modal && !['rules', 'confirm'].includes(ctx.modal.type)) ctx.modal = null;
    ctx.trayPay = null;
    clearTunnelReveal();
    ctx.stationMode = false;
    return;
  }
  const { view, hidden } = vc;

  if (
    ctx.modal?.type === 'tickets' &&
    !((view.phase === 'setup' || view.phase === 'ticket-choice') && view.canAct)
  ) {
    ctx.modal = null;
  }
  if (ctx.modal?.type === 'my-tickets' && !view.you) ctx.modal = null;

  if (view.pendingTunnel) {
    ctx.stationMode = false;
    if (
      ctx.modal &&
      ['tickets', 'my-tickets'].includes(ctx.modal.type)
    ) {
      ctx.modal = null;
    }
    syncTunnel(vc);
  } else {
    clearTunnelReveal();
  }

  if (
    ctx.stationMode &&
    (view.phase !== 'playing' || !view.canAct || view.drawsThisTurn > 0 || hidden)
  ) {
    ctx.stationMode = false;
  }

  const revealing = Boolean(ctx.tunnelReveal && !ctx.tunnelReveal.done);
  if (!revealing && ctx.trayPay && !resolveTrayPay(view, vc, ctx)) {
    ctx.trayPay = null;
  }

  const blocking =
    ctx.modal &&
    ['rules', 'confirm', 'my-tickets', 'results'].includes(
      ctx.modal.type,
    );

  if (!hidden && view.canAct && !blocking) {
    if (view.phase === 'setup' || view.phase === 'ticket-choice') {
      const tickets = view.you?.initialOptions ?? view.you?.pendingTickets ?? [];
      const key = tickets.map((ticket) => ticket.id).join('|');
      if (ctx.ticketChoice?.key !== key) {
        ctx.ticketChoice = { key, selection: defaultTicketSelection(view) };
      }
      if (ctx.modal?.type !== 'tickets') {
        ctx.modal = { type: 'tickets', key };
      }
    }
  } else if (view.phase !== 'setup' && view.phase !== 'ticket-choice') {
    ctx.ticketChoice = null;
  }

  if (view.phase === 'game-over' && !ctx.resultsDismissed && !ctx.modal) {
    const justFinished = motionBaseline && motionBaseline.phase !== 'game-over';
    if (justFinished && !ctx.resultsPending) {
      ctx.resultsPending = true;
      clearTimeout(ctx.resultsTimer);
      ctx.resultsTimer = setTimeout(() => {
        ctx.resultsTimer = null;
        ctx.resultsPending = false;
        if (ctx.screen === 'game') render();
      }, 950);
    } else if (!ctx.resultsPending) {
      ctx.modal = { type: 'results' };
    }
  }
  if (view.phase !== 'game-over' && ctx.resultsPending) {
    clearTimeout(ctx.resultsTimer);
    ctx.resultsTimer = null;
    ctx.resultsPending = false;
  }
}

const FOCUS_ATTRS = [
  ['data-action', (el) => el.dataset.action],
  ['data-route-id', (el) => el.dataset.routeId],
  ['data-ticket-id', (el) => el.dataset.ticketId],
  ['data-index', (el) => el.dataset.index],
  ['data-card', (el) => el.dataset.card],
  ['data-count', (el) => el.dataset.count],
  ['data-tab', (el) => el.dataset.tab],
  ['data-setup-name', (el) => el.dataset.setupName],
  ['data-game', (el) => el.dataset.game],
];

// Costruisce un selettore stabile per riportare il focus sullo stesso comando
// dopo il re-render completo (innerHTML sostituisce l'elemento attivo).
function focusDescriptor(el) {
  if (!(el instanceof HTMLElement)) return null;
  const parts = FOCUS_ATTRS.flatMap(([attr, get]) => {
    const value = get(el);
    return value == null ? [] : [`[${attr}="${CSS.escape(value)}"]`];
  });
  if (parts.length > 0) return parts.join('');
  if (el.name) return `${el.tagName.toLowerCase()}[name="${CSS.escape(el.name)}"]`;
  return null;
}

function render() {
  if (ctx.screen !== 'game') {
    ctx.ticketViewIds = [];
    ctx.ticketChoice = null;
    ctx.autoTicket = false;
    ctx.trayPay = null;
    clearTunnelReveal();
    ctx.stationMode = false;
    ctx.logOpen = false;
    motionBaseline = null;
    if (ctx.resultsTimer) {
      clearTimeout(ctx.resultsTimer);
      ctx.resultsTimer = null;
      ctx.resultsPending = false;
    }
  }
  const app = document.getElementById('app');
  const previousBoardScroll = app.querySelector('.board-scroll')?.scrollLeft ?? 0;
  const anchors = ctx.screen === 'game' ? captureAnchors(app) : null;
  const active = document.activeElement;
  const focusSelector =
    active instanceof HTMLElement && active !== app && app.contains(active)
      ? focusDescriptor(active)
      : null;
  const hadVeil = Boolean(app.querySelector('.privacy-veil'));
  let vc = null;
  let html = '';

  if (ctx.screen === 'game') {
    vc = gameContext();
    if (!vc) {
      ctx.screen = 'home';
    }
  }

  if (ctx.screen === 'game') syncModals(vc);
  if (ctx.autoTicket && vc && !vc.hidden && vc.view.you?.tickets?.length) {
    // Dopo aver tenuto dei biglietti, mostra subito l'ultimo sulla mappa
    // senza perdere le destinazioni già evidenziate.
    ctx.ticketViewIds = [
      ...new Set([...(ctx.ticketViewIds ?? []), vc.view.you.tickets.at(-1).id]),
    ];
    ctx.autoTicket = false;
  }

  if (ctx.screen === 'home') html = renderHome(ctx);
  else if (ctx.screen === 'setup') html = renderSetup(ctx);
  else if (ctx.screen === 'lobby') html = renderLobby(ctx);
  else if (ctx.screen === 'game' && vc) html = renderGame(vc, ctx);
  else html = renderHome(ctx);

  app.innerHTML = html;
  if (ctx.screen === 'game') mountBoard();
  const nextBoardScroll = app.querySelector('.board-scroll');
  if (nextBoardScroll && previousBoardScroll > 0) {
    nextBoardScroll.scrollLeft = Math.min(
      previousBoardScroll,
      nextBoardScroll.scrollWidth - nextBoardScroll.clientWidth,
    );
  }
  if (ctx.screen === 'game' && vc) {
    const nextSnapshot = snapshotView(vc.view);
    let cues = motionBaseline ? diffViews(motionBaseline, nextSnapshot) : [];
    if (ctx.local?.heldViewerId) {
      // Durante la celebrazione la vista è ancora quella di chi ha agito:
      // il cue di turno arriverebbe con l'identità sbagliata. Lo rimandiamo.
      cues = cues.filter((cue) => cue.type !== 'turn');
    }
    if (pendingTurnCue && !ctx.local?.heldViewerId) {
      cues.push({ type: 'turn', ...pendingTurnCue, toIsYou: !vc.hidden });
      pendingTurnCue = null;
    }
    motionBaseline = nextSnapshot;
    if (cues.length && !suppressCuesOnce) {
      const names = Object.fromEntries(
        vc.view.players.map((player) => [player.id, player.name]),
      );
      playCues(cues, anchors, {
        root: app,
        names,
        cityName: (id) => clientGame(vc.view.game).cityById(id)?.name ?? id,
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        veiled: Boolean(vc.hidden),
      });
    }
    suppressCuesOnce = false;
  } else {
    motionBaseline = null;
    suppressCuesOnce = false;
  }
  document.body.dataset.screen = ctx.screen;
  if (ctx.screen === 'game' && vc) {
    const def = clientGame(vc.view.game);
    document.title = `Partita in corso — Ticket to Ride ${def.label}`;
  } else if (ctx.screen === 'lobby') {
    document.title = 'Stanza privata — Ticket to Ride';
  } else if (ctx.screen === 'setup') {
    document.title =
      clientGame(ctx.setup.gameId).id === 'europe'
        ? 'Nuova partita — Ticket to Ride Europa'
        : 'Ticket to Ride — USA';
  } else {
    document.title =
      clientGame(ctx.home.gameId).id === 'europe'
        ? 'Ticket to Ride — Europa'
        : 'Ticket to Ride — USA';
  }
  if (ctx.screen === 'home') startHomeRooms();
  else stopHomeRooms();
  renderModalOnly(vc);
  if (!ctx.modal) {
    if (focusSelector) {
      const target = app.querySelector(focusSelector);
      if (target instanceof HTMLElement && !target.matches(':disabled')) {
        target.focus({ preventScroll: true });
      } else if (ctx.screen === 'game' && !vc?.hidden && vc?.view.phase === 'playing') {
        // Se il comando usato sparisce o si disabilita dopo l'azione (per
        // esempio lo slot scoperto si riempie con una locomotiva), riporta il
        // focus su un comando sempre disponibile invece di lasciarlo sul body.
        app
          .querySelector('[data-action="draw-deck"]:not([disabled])')
          ?.focus({ preventScroll: true });
      }
    }
    if (ctx.screen === 'game' && vc?.hidden) {
      const reveal = app.querySelector('.privacy-veil [data-autofocus]');
      if (reveal && (!hadVeil || document.activeElement === document.body)) {
        reveal.focus({ preventScroll: true });
      }
    }
  }
}

function openModal(modal, { focus = true } = {}) {
  closeMenus();
  ctx.modal = modal;
  renderModalOnly(gameContext(), { forceFocus: focus });
}

function openRules() {
  ctx.rulesTab = activeGameId() === 'europe' ? 'europe' : 'usa';
  openModal({ type: 'rules' });
}

function closeModal() {
  if (ctx.modal?.type === 'tickets') return;
  if (ctx.modal?.type === 'results') ctx.resultsDismissed = true;
  ctx.modal = null;
  const vc = gameContext();
  if (ctx.screen === 'game') syncModals(vc);
  renderModalOnly(vc, { forceFocus: true });
}

/* ------------------------------------------------------------------ */
/* Local game                                                          */
/* ------------------------------------------------------------------ */

function readSetupInputs() {
  document.querySelectorAll('[data-setup-name]').forEach((input) => {
    const index = Number(input.dataset.setupName);
    ctx.setup.names[index] = input.value;
  });
}

function beginLocalSetup() {
  ctx.local = null;
  ctx.modal = null;
  ctx.ticketViewIds = [];
  ctx.ticketChoice = null;
  ctx.autoTicket = false;
  ctx.resultsDismissed = false;
  ctx.setup.gameId = ctx.home.gameId;
  ctx.screen = 'setup';
  render();
}

function startLocal(form) {
  readSetupInputs();
  const count = ctx.setup.count;
  const names = ctx.setup.names.slice(0, count).map((name) => name.trim());
  if (names.some((name) => !name)) {
    toast('Dai un nome a tutti i giocatori.', 'error');
    return;
  }
  const unique = new Set(names.map((name) => name.toLowerCase()));
  if (unique.size !== names.length) {
    toast('Ogni giocatore deve avere un nome diverso.', 'error');
    return;
  }
  const privacy = Boolean(form.querySelector('[data-privacy-input]')?.checked);
  ctx.setup.privacy = privacy;

  const players = names.map((name, index) => ({
    id: `p${index + 1}`,
    name,
    colorId: ['red', 'blue', 'green', 'yellow', 'black'][index],
  }));

  const game = createGame({
    gameId: ctx.setup.gameId,
    variant: 'base',
    players,
    seed: randomSeed(),
  });
  clearHeldView();
  ctx.local = {
    game,
    privacy,
    revealed: !privacy,
    setupCursor: 0,
  };
  ctx.screen = 'game';
  ctx.modal = null;
  ctx.trayPay = null;
  ctx.stationMode = false;
  ctx.ticketViewIds = [];
  ctx.ticketChoice = null;
  ctx.autoTicket = false;
  ctx.resultsDismissed = false;
  saveLocal();
  render();
}
function resumeLocal() {
  const saved = loadLocalGame();
  if (!saved) {
    ctx.save = null;
    toast('La partita salvata non è più disponibile.', 'error');
    render();
    return;
  }
  clearHeldView();
  ctx.local = {
    game: saved.game,
    privacy: saved.privacy !== false,
    revealed: false,
    setupCursor: 0,
  };
  ctx.screen = 'game';
  ctx.modal = null;
  ctx.trayPay = null;
  ctx.stationMode = false;
  ctx.ticketViewIds = [];
  ctx.ticketChoice = null;
  ctx.autoTicket = false;
  ctx.resultsDismissed = false;
  ctx.save = summarizeLocal(saved);
  render();
}

function leaveLocal() {
  clearHeldView();
  if (ctx.local && ctx.local.game.phase !== 'game-over') saveLocal();
  else if (ctx.local) {
    clearLocalGame();
    ctx.save = null;
  }
  ctx.local = null;
  ctx.modal = null;
  ctx.screen = 'home';
  updateOnlineResume();
  render();
}

/* ------------------------------------------------------------------ */
/* Online                                                              */
/* ------------------------------------------------------------------ */

function stopHomeRooms() {
  if (homeRoomsTimer) clearInterval(homeRoomsTimer);
  homeRoomsTimer = null;
}

function startHomeRooms() {
  if (homeRoomsTimer) return;
  refreshRooms();
  homeRoomsTimer = setInterval(refreshRooms, 5000);
}

function updateRoomList() {
  const node = document.querySelector('[data-room-list]');
  if (!node) return;
  const markup = roomsListInner(ctx);
  if (node.dataset.signature === markup) return;
  node.dataset.signature = markup;
  node.innerHTML = markup;
}

async function refreshRooms() {
  if (ctx.screen !== 'home' || homeRoomsInFlight || document.hidden) return;
  if (!navigator.onLine) {
    ctx.home.roomsLoaded = true;
    ctx.home.roomsError = true;
    updateRoomList();
    return;
  }
  homeRoomsInFlight = true;
  try {
    const payload = await listRooms();
    ctx.home.rooms = Array.isArray(payload?.rooms) ? payload.rooms : [];
    ctx.home.roomsError = false;
  } catch {
    ctx.home.roomsError = true;
  } finally {
    ctx.home.roomsLoaded = true;
    homeRoomsInFlight = false;
    if (ctx.screen === 'home') updateRoomList();
  }
}

async function quickJoin(code) {
  if (ctx.busy) return;
  const typed = document.querySelector(
    'form[data-form="join-room"] input[name="name"], form[data-form="create-room"] input[name="name"]',
  );
  const name = String(ctx.home.name || typed?.value || '').trim();
  ctx.home.joinCode = code;
  if (!name) {
    ctx.home.tab = 'join';
    render();
    requestAnimationFrame(() => {
      document
        .querySelector('form[data-form="join-room"] input[name="name"]')
        ?.focus?.({ preventScroll: true });
    });
    toast('Inserisci il tuo nome per entrare nella stanza.', 'info');
    return;
  }
  ctx.home.name = name;
  ctx.busy = true;
  render();
  try {
    const result = await joinRoom(code, name);
    joinResultToSession(result, name);
    toast(`Sei entrato nella stanza ${result.code}.`, 'success');
  } catch (error) {
    toast(error.message ?? 'Impossibile entrare nella stanza.', 'error');
  } finally {
    ctx.busy = false;
    render();
  }
}

function stopPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
}

function startPolling() {
  stopPolling();
  pollTimer = setInterval(pollOnce, POLL_INTERVAL);
  pollOnce();
}

async function pollOnce() {
  if (!ctx.online || pollInFlight || ctx.busy || document.hidden) return;
  pollInFlight = true;
  const { code, token } = ctx.online;
  try {
    const payload = await getRoom(code, token);
    if (ctx.online) ctx.online.offline = false;
    const signature = JSON.stringify(payload);
    if (signature !== ctx.online.lastPayload) {
      ctx.online.lastPayload = signature;
      ingestOnlinePayload(payload);
    }
  } catch (error) {
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
      clearOnlineSession();
      ctx.online = null;
      ctx.onlineResume = null;
      stopPolling();
      ctx.modal = null;
      ctx.screen = 'home';
      clearRoomParam();
      toast(
        error.status === 404
          ? 'La stanza non esiste più. Puoi crearne una nuova.'
          : 'Sessione non più valida. Rientra con il codice.',
        'error',
      );
      render();
    } else if (error instanceof ApiError && error.status === 0) {
      if (!ctx.online?.offline) {
        if (ctx.online) ctx.online.offline = true;
        toast('Server non raggiungibile. Riprovo…', 'error');
      }
    }
  } finally {
    pollInFlight = false;
  }
}

function ingestOnlinePayload(payload) {
  if (!ctx.online) return;
  const previousPhase = ctx.online.view?.phase;
  if (payload.game) {
    if (payload.game.phase === 'game-over' && previousPhase !== 'game-over') {
      ctx.resultsDismissed = false;
    }
    ctx.online.view = payload.game;
    ctx.online.room = null;
    ctx.screen = 'game';
  } else {
    ctx.online.view = null;
    ctx.online.room = payload;
    ctx.screen = 'lobby';
  }
  ctx.online.status = payload.status;
  render();
}

function joinResultToSession(result, name) {
  stopPolling();
  const session = {
    code: result.code,
    token: result.token,
    playerId: result.playerId,
    name,
  };
  saveOnlineSession(session);
  ctx.online = {
    ...session,
    room: result.room ?? null,
    view: null,
    lastPayload: null,
  };
  ctx.onlineResume = null;
  ctx.screen = 'lobby';
  ctx.modal = null;
  ctx.resultsDismissed = false;
  setRoomParam(result.code);
  startPolling();
}

async function submitCreateRoom(form) {
  if (ctx.busy) return;
  const name = String(new FormData(form).get('name') ?? '').trim();
  if (!name) {
    toast('Inserisci il tuo nome.', 'error');
    return;
  }
  ctx.home.name = name;
  ctx.busy = true;
  render();
  try {
    const result = await createRoom(name, ctx.home.gameId, 'base');
    joinResultToSession(result, name);
    ctx.home.inviteRoom = '';
    toast(`Stanza ${result.code} creata. Condividi il codice!`, 'success');
  } catch (error) {
    toast(error.message ?? 'Impossibile creare la stanza.', 'error');
  } finally {
    ctx.busy = false;
    render();
  }
}

async function submitJoinRoom(form) {
  if (ctx.busy) return;
  const data = new FormData(form);
  const name = String(data.get('name') ?? '').trim();
  const code = String(data.get('code') ?? '').trim().toUpperCase();
  if (!name) {
    toast('Inserisci il tuo nome.', 'error');
    return;
  }
  if (code.length !== 5) {
    toast('Il codice stanza è di 5 caratteri.', 'error');
    return;
  }
  ctx.home.name = name;
  ctx.home.joinCode = code;
  ctx.busy = true;
  render();
  try {
    const result = await joinRoom(code, name);
    joinResultToSession(result, name);
    ctx.home.inviteRoom = '';
    toast(`Sei entrato nella stanza ${result.code}.`, 'success');
  } catch (error) {
    toast(error.message ?? 'Impossibile entrare nella stanza.', 'error');
  } finally {
    ctx.busy = false;
    render();
  }
}

async function startOnline() {
  if (!ctx.online || ctx.busy) return;
  ctx.busy = true;
  render();
  try {
    const payload = await startRoom(ctx.online.code, ctx.online.token);
    ctx.online.lastPayload = JSON.stringify(payload);
    ingestOnlinePayload(payload);
    toast('La partita è iniziata. Buon viaggio!', 'success');
  } catch (error) {
    toast(error.message ?? 'Impossibile avviare la partita.', 'error');
  } finally {
    ctx.busy = false;
    render();
  }
}

function suspendOnline() {
  const session = loadOnlineSession();
  stopPolling();
  ctx.online = null;
  ctx.modal = null;
  ctx.screen = 'home';
  ctx.onlineResume = session
    ? { code: session.code, name: session.name, playerId: session.playerId }
    : null;
  clearRoomParam();
  render();
}

function resumeOnline() {
  const session = loadOnlineSession();
  if (!session) {
    ctx.onlineResume = null;
    toast('Nessuna stanza da riprendere.', 'error');
    render();
    return;
  }
  ctx.online = {
    code: session.code,
    token: session.token,
    playerId: session.playerId,
    name: session.name,
    room: null,
    view: null,
    lastPayload: null,
  };
  ctx.onlineResume = null;
  ctx.screen = 'lobby';
  ctx.modal = null;
  setRoomParam(session.code);
  render();
  startPolling();
}

function discardOnlineSession() {
  stopPolling();
  clearOnlineSession();
  ctx.online = null;
  ctx.onlineResume = null;
  clearRoomParam();
  toast('Stanza dimenticata.', 'info');
  render();
}

/* ------------------------------------------------------------------ */
/* Game actions                                                        */
/* ------------------------------------------------------------------ */

async function dispatchAction(action) {
  if (ctx.busy) return;
  suppressCuesOnce = false;
  if (ctx.local) {
    const game = ctx.local.game;
    const beforeActor = currentActorId(game);
    const actorForAction = beforeActor ?? localSetupPlayerId(game);
    const beforeView = actorForAction ? getView(game, actorForAction) : null;
    try {
      applyAction(game, actorForAction, action);
    } catch (error) {
      toast(error.message ?? 'Azione non valida.', 'error');
      return;
    }
    ctx.stationMode = false;
    ctx.trayPay = null;
    if (action.type === 'KEEP_INITIAL_TICKETS' || action.type === 'KEEP_TICKETS') {
      ctx.autoTicket = game.phase !== 'setup';
    }
    const afterActor = currentActorId(game);
    const afterPhase = game.phase;
    const justCompleted =
      actorForAction && afterPhase !== 'game-over'
        ? newTicketCompletions(beforeView, getView(game, actorForAction))
        : [];
    if (afterPhase === 'game-over') {
      ctx.local.revealed = true;
      ctx.resultsDismissed = false;
    } else if (afterPhase === 'setup') {
      // Scelta simultanea: passa il dispositivo al prossimo giocatore che deve scegliere.
      const nextId = localSetupPlayerId(game);
      const nextIndex = game.players.findIndex((player) => player.id === nextId);
      if (nextIndex >= 0) ctx.local.setupCursor = nextIndex;
      ctx.local.revealed = !ctx.local.privacy;
    } else if (afterActor !== beforeActor) {
      if (justCompleted.length > 0) {
        if (ctx.modal?.type === 'tickets') ctx.modal = null;
        saveLocal();
        holdCompletedView(game, actorForAction, afterActor);
        return;
      }
      ctx.local.revealed = !ctx.local.privacy;
    }
    if (ctx.modal?.type === 'tickets') ctx.modal = null;
    saveLocal();
    render();
    return;
  }

  if (!ctx.online) return;
  ctx.busy = true;
  let painted = false;
  try {
    const payload = await sendAction(ctx.online.code, ctx.online.token, action);
    ctx.online.lastPayload = JSON.stringify(payload);
    if (action.type === 'KEEP_INITIAL_TICKETS' || action.type === 'KEEP_TICKETS') {
      ctx.autoTicket = true;
    }
    ctx.stationMode = false;
    ctx.trayPay = null;
    if (['tickets', 'tunnel'].includes(ctx.modal?.type)) ctx.modal = null;
    ingestOnlinePayload(payload);
    painted = true;
  } catch (error) {
    toast(error.message ?? 'Azione non valida.', 'error');
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
      clearOnlineSession();
      ctx.online = null;
      ctx.screen = 'home';
      ctx.modal = null;
      stopPolling();
      clearRoomParam();
      updateOnlineResume();
      render();
      painted = true;
    }
  } finally {
    ctx.busy = false;
    // ingestOnlinePayload ha già ridisegnato: niente secondo render (evita
    // rimontaggi e micro-scatti dopo ogni azione online).
    if (!painted) render();
  }
}

function handleRouteClick(routeId) {
  const vc = gameContext();
  if (!vc || vc.hidden) return;
  const { view } = vc;
  if (view.phase === 'game-over') return;
  if (view.phase !== 'playing') {
    toast('Le tratte si occupano durante il proprio turno.', 'info');
    return;
  }
  const wasStationMode = ctx.stationMode;
  ctx.stationMode = false;
  if (wasStationMode) render();
  const def = clientGame(view.game);
  const route = def.routeById(routeId);
  if (!route) return;
  const ownerId = view.routes[route.id];
  if (ownerId) {
    toast(`Tratta già occupata da ${playerName(view, ownerId)}.`, 'error');
    return;
  }
  if (!view.canAct) {
    toast(`Non è il tuo turno: gioca ${playerName(view, view.actingPlayerId)}.`, 'error');
    return;
  }
  if (view.drawsThisTurn > 0) {
    toast('Hai già pescato una carta: completa la pesca prima di occupare una tratta.', 'error');
    return;
  }
  if (route.pairId) {
    const sibling = def.routes.find(
      (candidate) => candidate.pairId === route.pairId && candidate.id !== route.id,
    );
    const siblingOwner = sibling ? view.routes[sibling.id] : null;
    if (siblingOwner) {
      if (view.rules.doubleRoutesClosed) {
        toast('Tratta doppia chiusa: in 2–3 giocatori se ne può usare una sola.', 'error');
        return;
      }
      if (siblingOwner === vc.youId) {
        toast("Hai già occupato l'altra tratta doppia: non puoi occupare entrambe.", 'error');
        return;
      }
    }
  }
  const me = view.players.find((player) => player.id === vc.youId);
  if (me && me.trains < route.length) {
    toast(`Ti servono ${route.length} vagoni, ma ne hai ${me.trains}.`, 'error');
    return;
  }
  const hand = view.you?.hand ?? [];
  if (!suggestPayment(route, hand)) {
    toast('Non hai abbastanza carte per questa tratta.', 'error');
    return;
  }
  ctx.stationMode = false;
  ctx.trayPay = {
    type: 'route',
    routeId: route.id,
    actorId: vc.youId,
    selection: defaultPaymentSelection(route, hand),
  };
  playSound('select');
  render();
}

function payCardTap(card) {
  const vc = gameContext();
  if (!vc || !ctx.trayPay) return;
  const pay = resolveTrayPay(vc.view, vc, ctx);
  if (!pay || !pay.eligible(card)) return;
  const hand = vc.view.you?.hand ?? [];
  const available = pay.available?.[card] ?? hand.filter((entry) => entry === card).length;
  const selection = { ...pay.selection };
  const colorMax = Math.max(0, pay.need - pay.locoSpaces);
  const maxForCard = card === 'locomotive' ? available : Math.min(available, colorMax);
  const singleColorOnly = pay.kind !== 'tunnel' && (pay.kind === 'station' || pay.route?.color === 'grey');

  if (singleColorOnly && card !== 'locomotive') {
    for (const other of Object.keys(selection)) {
      if (other !== 'locomotive' && other !== card) delete selection[other];
    }
  }

  const current = selection[card] ?? 0;
  if (current >= maxForCard) return;
  const total = Object.values(selection).reduce((sum, count) => sum + count, 0);

  if (total < pay.need) {
    selection[card] = current + 1;
  } else if (card === 'locomotive') {
    const otherColor = Object.keys(selection).find((key) => key !== 'locomotive' && selection[key] > 0);
    if (!otherColor) return;
    selection[otherColor] -= 1;
    if (selection[otherColor] <= 0) delete selection[otherColor];
    selection.locomotive = current + 1;
  } else if ((selection.locomotive ?? 0) > pay.locoSpaces) {
    selection.locomotive -= 1;
    if (selection.locomotive <= 0) delete selection.locomotive;
    selection[card] = current + 1;
  } else {
    return;
  }

  ctx.trayPay.selection = selection;
  playSound('select');
  renderTrayOnly(vc);
}

function payCardDec(card) {
  const vc = gameContext();
  if (!vc || !ctx.trayPay) return;
  const pay = resolveTrayPay(vc.view, vc, ctx);
  if (!pay) return;
  const selection = { ...pay.selection };
  const current = selection[card] ?? 0;
  if (current <= 0) return;
  if (current === 1) delete selection[card];
  else selection[card] = current - 1;
  ctx.trayPay.selection = selection;
  playSound('select');
  renderTrayOnly(vc);
}

function resetTrayPay() {
  const vc = gameContext();
  if (!vc || !ctx.trayPay) return;
  const pay = resolveTrayPay(vc.view, vc, ctx);
  if (!pay) return;
  const hand = vc.view.you?.hand ?? [];
  ctx.trayPay.selection =
    pay.kind === 'station'
      ? cardsToSelection(suggestStationPayment(hand, pay.cost))
      : pay.kind === 'tunnel'
        ? cardsToSelection(suggestTunnelPayment(pay.pending, hand))
        : defaultPaymentSelection(pay.route, hand);
  playSound('select');
  renderTrayOnly(vc);
}

function confirmPayment() {
  const vc = gameContext();
  if (!vc || ctx.trayPay?.type !== 'route') return;
  const pay = resolveTrayPay(vc.view, vc, ctx);
  if (!pay) return;
  if (!pay.validation.ok) {
    toast(pay.validation.error ?? 'La scelta delle carte non è valida.', 'error');
    return;
  }
  const routeId = pay.route.id;
  const cards = pay.cards;
  ctx.trayPay = null;
  dispatchAction({ type: 'CLAIM_ROUTE', routeId, cards });
}

function toggleStation() {
  const vc = gameContext();
  if (!vc || vc.hidden) return;
  const { view } = vc;
  const def = clientGame(view.game);
  if (!def.rules.stations) return;
  const me = view.players.find((player) => player.id === vc.youId);
  if (
    view.phase !== 'playing' ||
    !view.canAct ||
    view.drawsThisTurn > 0 ||
    !me ||
    me.stationsLeft <= 0
  ) {
    ctx.stationMode = false;
    render();
    return;
  }
  ctx.trayPay = null;
  ctx.stationMode = !ctx.stationMode;
  playSound('select');
  render();
}

function pickStationCity(cityId) {
  const vc = gameContext();
  if (!vc || vc.hidden || !ctx.stationMode) return;
  const { view } = vc;
  const def = clientGame(view.game);
  if (!def.rules.stations) return;
  const city = def.cityById(cityId);
  if (!city) return;
  const me = view.players.find((player) => player.id === vc.youId);
  if (view.phase !== 'playing' || !view.canAct || view.drawsThisTurn > 0) {
    ctx.stationMode = false;
    render();
    return;
  }
  if (!me || me.stationsLeft <= 0) {
    toast('Non hai più stazioni disponibili.', 'error');
    ctx.stationMode = false;
    render();
    return;
  }
  if (view.stationCities?.[cityId]) {
    toast('Questa città ha già una stazione.', 'error');
    return;
  }
  const cost = def.rules.stationCosts[def.rules.stationsPerPlayer - me.stationsLeft] ?? 1;
  const hand = view.you?.hand ?? [];
  const suggested = suggestStationPayment(hand, cost);
  if (!suggested) {
    toast(`Ti ${cost === 1 ? 'serve almeno 1 carta' : `servono ${cost} carte dello stesso colore`} per costruire una stazione.`, 'error');
    ctx.stationMode = false;
    render();
    return;
  }
  ctx.stationMode = false;
  ctx.trayPay = {
    type: 'station',
    cityId,
    cost,
    actorId: me.id,
    selection: cardsToSelection(suggested),
  };
  playSound('select');
  render();
}

function confirmStation() {
  const vc = gameContext();
  if (!vc || ctx.trayPay?.type !== 'station') return;
  const pay = resolveTrayPay(vc.view, vc, ctx);
  if (!pay) return;
  if (!pay.validation.ok) {
    toast(pay.validation.error ?? 'La scelta delle carte non è valida.', 'error');
    return;
  }
  const cityId = pay.city.id;
  const cards = pay.cards;
  ctx.trayPay = null;
  playSound('keep');
  dispatchAction({ type: 'BUILD_STATION', cityId, cards });
}

function confirmTunnel() {
  const vc = gameContext();
  if (!vc || ctx.trayPay?.type !== 'tunnel') return;
  const pay = resolveTrayPay(vc.view, vc, ctx);
  if (!pay) return;
  if (!pay.validation.ok) {
    toast(pay.validation.error ?? 'La scelta delle carte non è valida.', 'error');
    return;
  }
  const cards = pay.cards;
  ctx.trayPay = null;
  clearTunnelReveal();
  dispatchAction({ type: 'RESOLVE_TUNNEL', pay: cards });
}

function abandonTunnel() {
  const vc = gameContext();
  if (!vc || ctx.trayPay?.type !== 'tunnel') return;
  ctx.trayPay = null;
  clearTunnelReveal();
  dispatchAction({ type: 'RESOLVE_TUNNEL', abandon: true });
}

function toggleTicket(ticketId) {
  const vc = gameContext();
  if (!vc || ctx.modal?.type !== 'tickets' || !ctx.ticketChoice) return;
  const selection = new Set(ctx.ticketChoice.selection ?? []);
  if (selection.has(ticketId)) selection.delete(ticketId);
  else selection.add(ticketId);
  ctx.ticketChoice.selection = [...selection];
  playSound('select');
  render();
}

function confirmTickets() {
  const vc = gameContext();
  if (!vc || ctx.modal?.type !== 'tickets') return;
  const initial = vc.view.phase === 'setup';
  const min = initial ? 2 : 1;
  const ids = ctx.ticketChoice?.selection ?? [];
  if (ids.length < min) {
    toast(initial ? 'Devi tenere almeno 2 biglietti.' : 'Devi tenere almeno 1 biglietto.', 'error');
    return;
  }
  ctx.modal = null;
  ctx.ticketChoice = null;
  playSound('keep');
  dispatchAction({
    type: initial ? 'KEEP_INITIAL_TICKETS' : 'KEEP_TICKETS',
    ticketIds: ids,
  });
}

async function copyText(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    toast(message, 'success');
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      toast(message, 'success');
    } catch {
      toast('Copia non riuscita: seleziona il testo a mano.', 'error');
    }
  }
}

/* ------------------------------------------------------------------ */
/* Events                                                              */
/* ------------------------------------------------------------------ */

document.addEventListener('click', async (event) => {
  const actionEl = event.target.closest('[data-action], [data-route-id], [data-city-id]');
  if (!actionEl) {
    if (!event.target.closest('details.menu')) closeMenus();
    if (ctx.logOpen && !event.target.closest('.log-wrap')) {
      ctx.logOpen = false;
      render();
    }
    return;
  }

  const routeId = actionEl.dataset.routeId;
  if (routeId) {
    handleRouteClick(routeId);
    return;
  }

  if (actionEl.dataset.cityId) {
    pickStationCity(actionEl.dataset.cityId);
    return;
  }

  const action = actionEl.dataset.action;
  if (!action) return;

  switch (action) {
    case 'nav-home':
      if (ctx.screen === 'game') {
        if (ctx.local) leaveLocal();
        else suspendOnline();
      } else {
        ctx.screen = 'home';
        ctx.modal = null;
        ctx.home.inviteRoom = '';
        updateOnlineResume();
        render();
      }
      break;
    case 'open-rules':
      openRules();
      break;
    case 'toggle-log':
      ctx.logOpen = !ctx.logOpen;
      playSound('select');
      render();
      break;
    case 'rules-tab': {
      const tab = actionEl.dataset.tab === 'europe' ? 'europe' : 'usa';
      ctx.rulesTab = tab;
      playSound('select');
      renderModalOnly(gameContext());
      break;
    }
    case 'close-modal':
      closeModal();
      break;
    case 'local-setup':
      beginLocalSetup();
      break;
    case 'pick-game': {
      const gameId = actionEl.dataset.game === 'europe' ? 'europe' : 'usa';
      if (ctx.home.gameId === gameId) break;
      ctx.home.gameId = gameId;
      playSound('select');
      render();
      break;
    }
    case 'setup-game': {
      const gameId = actionEl.dataset.game === 'europe' ? 'europe' : 'usa';
      if (ctx.setup.gameId === gameId) break;
      ctx.setup.gameId = gameId;
      playSound('select');
      render();
      break;
    }
    case 'resume-local':
      resumeLocal();
      break;
    case 'resume-online':
      resumeOnline();
      break;
    case 'discard-online':
      openModal({
        type: 'confirm',
        title: 'Dimenticare la stanza?',
        message:
          'Il salvataggio locale della stanza verrà rimosso. Se la partita è ancora in corso, non potrai più rientrare da questo dispositivo.',
        confirmLabel: 'Dimentica',
        confirmAction: 'confirm-discard-online',
        danger: true,
      });
      break;
    case 'confirm-discard-online':
      ctx.modal = null;
      discardOnlineSession();
      break;
    case 'home-tab': {
      const activeForm = document.querySelector('form[data-form="create-room"], form[data-form="join-room"]');
      if (activeForm) {
        const data = new FormData(activeForm);
        ctx.home.name = String(data.get('name') ?? '');
        if (data.get('code')) ctx.home.joinCode = String(data.get('code')).toUpperCase();
      }
      ctx.home.tab = actionEl.dataset.tab === 'join' ? 'join' : 'create';
      render();
      break;
    }
    case 'refresh-rooms':
      refreshRooms();
      break;
    case 'quick-join':
      await quickJoin(actionEl.dataset.code);
      break;
    case 'toggle-sound': {
      const enabled = toggleSound();
      if (enabled) playSound('ui');
      toast(enabled ? 'Suoni attivati.' : 'Suoni disattivati.', 'info');
      render();
      break;
    }
    case 'setup-count':
      readSetupInputs();
      ctx.setup.count = clampInt(actionEl.dataset.count, 2, 5);
      render();
      break;
    case 'copy-code':
      if (ctx.online?.room?.code) copyText(ctx.online.room.code, 'Codice copiato.');
      break;
    case 'copy-link':
      if (ctx.online?.room?.code) {
        copyText(
          `${location.origin}${location.pathname}?room=${ctx.online.room.code}`,
          'Link d’invito copiato.',
        );
      }
      break;
    case 'start-online':
      await startOnline();
      break;
    case 'leave-room':
      if (ctx.online?.view?.phase === 'game-over') {
        suspendOnline();
        clearOnlineSession();
        updateOnlineResume();
        render();
        break;
      }
      openModal({
        type: 'confirm',
        title: 'Tornare alla home?',
        message: ctx.online?.view
          ? 'La partita resterà in attesa del tuo rientro. Potrai tornare dalla home finché la stanza esiste.'
          : 'La stanza resterà aperta e potrai rientrare dalla home con il tuo invito.',
        confirmLabel: 'Torna alla home',
        confirmAction: 'confirm-suspend-online',
      });
      break;
    case 'confirm-suspend-online':
      ctx.modal = null;
      suspendOnline();
      break;
    case 'reveal':
      if (ctx.local) {
        ctx.local.revealed = true;
        render();
        requestAnimationFrame(() => {
          if (document.querySelector('#modal-root .modal')) return;
          document
            .querySelector('[data-action="draw-deck"]:not([disabled])')
            ?.focus?.({ preventScroll: true });
        });
      }
      break;
    case 'disable-privacy':
      if (ctx.local) {
        ctx.local.privacy = false;
        ctx.local.revealed = true;
        saveLocal();
        render();
      }
      break;
    case 'toggle-privacy':
      if (ctx.local) {
        ctx.local.privacy = !ctx.local.privacy;
        ctx.local.revealed = ctx.local.privacy ? false : true;
        saveLocal();
        render();
      }
      break;
    case 'toggle-fullscreen':
      closeMenus();
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        toast('Schermo intero non disponibile in questo browser.', 'error');
      }
      break;
    case 'draw-deck':
      await dispatchAction({ type: 'DRAW_TRAIN', source: 'deck' });
      break;
    case 'draw-faceup':
      await dispatchAction({
        type: 'DRAW_TRAIN',
        source: 'faceup',
        index: Number(actionEl.dataset.index),
      });
      break;
    case 'draw-tickets': {
      const vc = gameContext();
      if (
        !vc ||
        vc.hidden ||
        vc.view.phase !== 'playing' ||
        !vc.view.canAct ||
        vc.view.drawsThisTurn > 0
      ) {
        break;
      }
      openModal({
        type: 'confirm',
        title: 'Pescare i biglietti destinazione?',
        message:
          'Pescherai 3 biglietti e dovrai tenerne almeno 1: la pesca conta come il tuo turno.',
        confirmLabel: 'Pesca biglietti',
        confirmAction: 'confirm-draw-tickets',
      });
      break;
    }
    case 'confirm-draw-tickets': {
      ctx.modal = null;
      const vc = gameContext();
      if (
        !vc ||
        vc.hidden ||
        vc.view.phase !== 'playing' ||
        !vc.view.canAct ||
        vc.view.drawsThisTurn > 0
      ) {
        render();
        break;
      }
      await dispatchAction({ type: 'DRAW_TICKETS' });
      break;
    }
    case 'toggle-station':
      toggleStation();
      break;
    case 'pick-station-city':
      pickStationCity(actionEl.dataset.cityId);
      break;
    case 'station-confirm':
      confirmStation();
      break;
    case 'station-cancel':
      ctx.trayPay = null;
      ctx.stationMode = false;
      playSound('select');
      render();
      break;
    case 'tunnel-pay':
      confirmTunnel();
      break;
    case 'tunnel-abandon':
      abandonTunnel();
      break;
    case 'open-tickets':
      openModal({ type: 'my-tickets' });
      break;
    case 'ticket-view': {
      ctx.autoTicket = false;
      const ids = new Set(ctx.ticketViewIds ?? []);
      const ticketId = actionEl.dataset.ticketId;
      if (ids.has(ticketId)) ids.delete(ticketId);
      else ids.add(ticketId);
      ctx.ticketViewIds = [...ids];
      render();
      if (ids.has(ticketId) && window.matchMedia('(max-width: 940px)').matches) {
        document
          .querySelector('.board-stage')
          ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      }
      break;
    }
    case 'ticket-show': {
      ctx.autoTicket = false;
      const ids = new Set(ctx.ticketViewIds ?? []);
      const ticketId = actionEl.dataset.ticketId;
      if (ids.has(ticketId)) ids.delete(ticketId);
      else ids.add(ticketId);
      ctx.ticketViewIds = [...ids];
      render();
      requestAnimationFrame(() => {
        document
          .querySelector(`.ticket-chip[data-ticket-id="${ticketId}"]`)
          ?.focus?.({ preventScroll: true });
        if (ids.has(ticketId)) {
          document
            .querySelector('.board-stage')
            ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        }
      });
      break;
    }
    case 'ticket-toggle':
      toggleTicket(actionEl.dataset.ticketId);
      break;
    case 'ticket-confirm':
      confirmTickets();
      break;
    case 'pay-card':
      payCardTap(actionEl.dataset.card);
      break;
    case 'pay-card-dec':
      payCardDec(actionEl.dataset.card);
      break;
    case 'payment-auto':
      resetTrayPay();
      break;
    case 'payment-confirm':
      confirmPayment();
      break;
    case 'payment-cancel':
      ctx.trayPay = null;
      playSound('select');
      render();
      break;
    case 'show-results':
      openModal({ type: 'results' });
      break;
    case 'exit-local':
      leaveLocal();
      break;
    case 'new-local':
      if (ctx.local && ctx.local.game.phase !== 'game-over') {
        openModal({
          type: 'confirm',
          title: 'Iniziare una nuova partita?',
          message: 'La partita locale in corso verrà abbandonata. Il salvataggio attuale sarà cancellato.',
          confirmLabel: 'Nuova partita',
          confirmAction: 'confirm-new-local',
          danger: true,
        });
      } else {
        beginLocalSetup();
      }
      break;
    case 'confirm-new-local':
      ctx.modal = null;
      beginLocalSetup();
      break;
    default:
      break;
  }
});

document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !form.dataset.form) return;
  event.preventDefault();
  if (form.dataset.form === 'start-local') {
    startLocal(form);
  } else if (form.dataset.form === 'create-room') {
    await submitCreateRoom(form);
  } else if (form.dataset.form === 'join-room') {
    await submitJoinRoom(form);
  }
});

document.addEventListener('input', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  if (target.matches('[data-setup-name]')) {
    const index = Number(target.dataset.setupName);
    ctx.setup.names[index] = target.value;
    return;
  }
  if (target.matches('[data-privacy-input]')) {
    ctx.setup.privacy = target.checked;
    return;
  }
  if (target.matches('[data-code-input]')) {
    target.value = target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    ctx.home.joinCode = target.value;
    return;
  }
  if (target.matches('form[data-form="create-room"] input[name="name"], form[data-form="join-room"] input[name="name"]')) {
    ctx.home.name = target.value;
  }
});

document.addEventListener('keydown', (event) => {
  const typing =
    event.target instanceof HTMLElement &&
    (event.target.matches('input, textarea, select') || event.target.isContentEditable);

  if (event.key === 'Escape') {
    if (ctx.modal) {
      closeModal();
    } else if (ctx.trayPay) {
      ctx.trayPay = null;
      playSound('select');
      render();
    } else if (ctx.stationMode) {
      ctx.stationMode = false;
      playSound('select');
      render();
    } else if (ctx.logOpen) {
      ctx.logOpen = false;
      playSound('select');
      render();
    } else {
      closeMenus();
    }
    return;
  }

  if (typing) return;

  if ((event.key === 'r' || event.key === 'R') && !ctx.modal) {
    const veiled = ctx.screen === 'game' && gameContext()?.hidden;
    if (veiled) return;
    event.preventDefault();
    openRules();
    return;
  }

  if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof Element) {
    const route = event.target.closest('[data-route-id]');
    if (route) {
      event.preventDefault();
      handleRouteClick(route.dataset.routeId);
      return;
    }
    const city = event.target.closest('[data-action="pick-station-city"]');
    if (city) {
      event.preventDefault();
      pickStationCity(city.dataset.cityId);
    }
  }
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && ctx.screen === 'home') refreshRooms();
  if (!document.hidden && ctx.online) {
    // Al rientro niente raffica di animazioni per le azioni perse: la vista
    // si aggiorna in silenzio, poi i cue ripartono dalla baseline nuova.
    suppressCuesOnce = true;
    pollOnce();
  }
});

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

function syncVolumeUi(value, source = null) {
  for (const slider of document.querySelectorAll('[data-sound-volume]')) {
    if (slider !== source) slider.value = String(value);
    slider.title = `Volume ${value}%`;
    slider.style.setProperty('--vol', `${value}%`);
    slider.setAttribute('aria-valuetext', `${value}%`);
  }
  for (const label of document.querySelectorAll('[data-volume-value]')) {
    label.textContent = `${value}%`;
  }
}

function boot() {
  initFx();
  document.addEventListener('pointerdown', unlockAudio, { passive: true });
  document.addEventListener('keydown', unlockAudio);
  document.addEventListener('input', (event) => {
    const slider = event.target;
    if (!slider?.matches?.('[data-sound-volume]')) return;
    syncVolumeUi(setSoundVolume(slider.value), slider);
  });
  window.addEventListener('online', () => {
    if (ctx.screen === 'home') {
      ctx.home.roomsError = false;
      refreshRooms();
    }
  });
  window.addEventListener('offline', () => {
    if (ctx.screen === 'home') {
      ctx.home.roomsError = true;
      updateRoomList();
    }
  });
  updateOnlineResume();

  if (savedOnline && (!inviteCode || inviteCode === savedOnline.code)) {
    ctx.online = {
      code: savedOnline.code,
      token: savedOnline.token,
      playerId: savedOnline.playerId,
      name: savedOnline.name,
      room: null,
      view: null,
      lastPayload: null,
    };
    ctx.onlineResume = null;
    ctx.screen = 'lobby';
    render();
    startPolling();
    return;
  }

  if (inviteCode) {
    ctx.home.tab = 'join';
    ctx.home.joinCode = inviteCode;
    ctx.home.inviteRoom = inviteCode;
  }
  render();
}

boot();

if ('serviceWorker' in navigator) {
  // Se un service worker aggiornato prende il controllo (per esempio dopo un
  // deploy con dati di gioco nuovi), ricarica una volta sola: altrimenti la
  // pagina resta sulla versione vecchia finché non si ricarica a mano.
  let firstControl = !navigator.serviceWorker.controller;
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // La prima presa di controllo è l'installazione iniziale: niente ricarica.
    if (firstControl) {
      firstControl = false;
      return;
    }
    if (refreshing) return;
    refreshing = true;
    location.reload();
  });
  window.addEventListener('load', () => {
    const disabled = new URLSearchParams(location.search).has('nosw');
    if (disabled) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Offline opzionale: se il browser non lo supporta il gioco funziona comunque.
    });
  });
}
