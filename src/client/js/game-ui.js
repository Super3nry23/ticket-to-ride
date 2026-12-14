import {
  COLOR_NAMES,
  PLAYER_COLORS,
  ROUTE_POINTS,
} from '../../engine/data.js';
import { clientGame } from './games.js';
import { renderBoard } from './board.js';
import { cardArtMarkup, cardBackSvg, wagonSvg } from './card-art.js';
import { TICKET_COLORS } from './ticket-layer.js';
import { esc, plural } from './dom.js';
import { icon } from './icons.js';
import { getSoundVolume, isSoundEnabled } from './sound.js';
import {
  suggestPayment,
  suggestTunnelPayment,
  tunnelAvailableCounts,
  tunnelCardTypes,
  validatePaymentChoice,
  validateStationChoice,
  validateTunnelChoice,
} from './payment.js';

const COLOR_HEX = {
  purple: '#7d4b9e',
  white: '#efe3c4',
  blue: '#2f6fb2',
  yellow: '#e0b528',
  orange: '#d97932',
  black: '#343432',
  red: '#c7443e',
  green: '#3e8b52',
  locomotive: '#283633',
  grey: '#98a39d',
};

const PLAYER_HEX = new Map(PLAYER_COLORS.map((color) => [color.id, color.hex]));
const PLAYER_NAME = new Map(PLAYER_COLORS.map((color) => [color.id, color.name]));
// Il jolly sta davanti: è la carta più importante e deve restare visibile
// anche quando la mano supera la larghezza del vassoio.
const CARD_ORDER = ['locomotive', 'purple', 'white', 'blue', 'yellow', 'orange', 'black', 'red', 'green'];

const playerOf = (view, id) => view.players.find((player) => player.id === id) ?? null;
const defOf = (view) => clientGame(view?.game);
const cityName = (view, id) => defOf(view).cityById(id)?.name ?? id;
const gameMark = (view) => (defOf(view).id === 'usa' ? 'USA' : defOf(view).label);
const playerColor = (player) => PLAYER_HEX.get(player?.colorId) ?? '#d95c48';
const playerColorName = (player) => PLAYER_NAME.get(player?.colorId) ?? 'Giocatore';
const cardLabel = (card) => (card === 'locomotive' ? 'Locomotiva' : COLOR_NAMES[card] ?? card);

function cardTile(card, count, { small = false, title = '' } = {}) {
  const label = card === 'locomotive' ? 'Loco' : COLOR_NAMES[card] ?? card;
  const classes = ['card', `card--${card}`, small ? 'card--sm' : 'hand-card'];
  const badge = count > 1 ? `<span class="card-count">${count}</span>` : '';
  return `<div class="${classes.join(' ')}" ${title ? `title="${esc(title)}"` : ''}>
    ${badge}
    ${cardArtMarkup(card)}
    <span class="card-name">${esc(label)}</span>
  </div>`;
}

// Negli slot di pagamento mettiamo prima il colore scelto e poi le locomotive,
// così la lettura da sinistra a destra resta naturale.
const SLOT_ORDER = ['purple', 'white', 'blue', 'yellow', 'orange', 'black', 'red', 'green', 'locomotive'];

function selectionCards(selection) {
  const cards = [];
  for (const card of SLOT_ORDER) {
    const amount = selection?.[card] ?? 0;
    for (let index = 0; index < amount; index++) cards.push(card);
  }
  return cards;
}

export function resolveTrayPay(view, vc, ctx) {
  const pay = ctx?.trayPay;
  if (!pay || !view?.you || vc?.hidden || !view.canAct || view.phase !== 'playing' || view.drawsThisTurn > 0) {
    return null;
  }
  if (pay.actorId && pay.actorId !== view.actingPlayerId) return null;
  const def = defOf(view);
  const hand = view.you.hand ?? [];
  const selection = pay.selection ?? {};
  const cards = selectionCards(selection);

  if (pay.type === 'tunnel') {
    // Durante la rivelazione la galleria non è ancora pagabile.
    if (ctx.tunnelReveal && !ctx.tunnelReveal.done) return null;
    const pending = view.pendingTunnel;
    if (!pending) return null;
    const route = def.routeById(pending.routeId);
    if (!route) return null;
    const available = tunnelAvailableCounts(pending, hand);
    const eligible = (card) =>
      (available[card] ?? 0) > 0 && (pending.baseColor === card || card === 'locomotive');
    return {
      kind: 'tunnel',
      pending,
      route,
      need: pending.extraNeeded,
      locoSpaces: 0,
      selection,
      cards,
      available,
      validation: validateTunnelChoice(pending, hand, cards),
      eligible,
    };
  }

  if (pay.type === 'route') {
    const route = def.routeById(pay.routeId);
    if (!route || view.routes[route.id]) return null;
    const locoSpaces = route.locoSpaces ?? 0;
    const eligible = (card) => {
      if (locoSpaces >= route.length) return card === 'locomotive';
      if (route.color === 'grey') return true;
      return card === route.color || card === 'locomotive';
    };
    return {
      kind: 'route',
      route,
      need: route.length,
      locoSpaces,
      selection,
      cards,
      validation: validatePaymentChoice(route, hand, cards),
      eligible,
    };
  }

  if (pay.type === 'station') {
    const city = def.cityById(pay.cityId);
    if (!city || view.stationCities?.[city.id]) return null;
    const cost = pay.cost ?? 1;
    return {
      kind: 'station',
      city,
      cost,
      need: cost,
      locoSpaces: 0,
      selection,
      cards,
      validation: validateStationChoice(hand, cost, cards),
      eligible: () => true,
    };
  }

  return null;
}

function handGroups(hand, pay = null) {
  if (!hand || hand.length === 0) {
    return `<p class="empty-hand">${icon('cards', 17)} Nessuna carta in mano.</p>`;
  }
  const counts = new Map();
  for (const card of hand) counts.set(card, (counts.get(card) ?? 0) + 1);
  return CARD_ORDER.filter((card) => counts.has(card))
    .map((card) => {
      const count = counts.get(card);
      const layers = Math.min(Math.max(count - 1, 0), 2);
      const under = Array.from(
        { length: layers },
        (_, index) =>
          `<span class="hand-stack-layer hand-stack-layer--${layers - index}" aria-hidden="true"></span>`,
      ).join('');
      if (!pay) {
        return `<div class="hand-stack" title="${count} ${cardLabel(card)}">${under}${cardTile(card, count)}</div>`;
      }
      const eligible = pay.eligible(card);
      const selectedCount = pay.selection[card] ?? 0;
      const stackClasses = [
        'hand-stack',
        'is-pay-mode',
        eligible ? 'is-eligible' : 'is-ineligible',
        selectedCount > 0 ? 'is-selected' : '',
      ]
        .filter(Boolean)
        .join(' ');
      if (!eligible) {
        return `<div class="${stackClasses}" title="${cardLabel(card)} non utilizzabile per questa scelta">${under}${cardTile(card, count)}</div>`;
      }
      const title =
        selectedCount > 0
          ? `${cardLabel(card)}: ${selectedCount} ${plural(selectedCount, 'scelta', 'scelte')} · tocca per aggiungere`
          : `Tocca per usare 1 ${cardLabel(card)}`;
      return `<div class="${stackClasses}">
        ${under}
        <button type="button" class="hand-card-btn" data-action="pay-card" data-card="${card}" title="${esc(title)}" aria-label="${esc(title)}">
          ${cardTile(card, count)}
        </button>
        ${selectedCount > 0
          ? `<span class="hand-pick-badge" aria-hidden="true">${selectedCount}</span>
             <button type="button" class="hand-pick-dec" data-action="pay-card-dec" data-card="${card}" aria-label="Togli 1 ${esc(cardLabel(card))}" title="Togli 1">−</button>`
          : ''}
      </div>`;
    })
    .join('');
}

function actorHint(view, vc, ctx, pay) {
  if (view.phase === 'game-over') return 'Il viaggio è concluso.';
  if (vc.hidden) return 'Passa il dispositivo al prossimo giocatore.';
  if (view.phase === 'setup') {
    return view.canAct
      ? 'Scegli i biglietti iniziali: tienine almeno 2.'
      : 'In attesa degli altri giocatori…';
  }
  if (view.phase === 'ticket-choice') return 'Scegli quali biglietti tenere.';
  if (!view.canAct) {
    const actor = playerOf(view, view.actingPlayerId);
    return actor ? `In attesa di ${actor.name}…` : 'In attesa del prossimo turno.';
  }
  if (pay?.kind === 'station') return 'Tocca le carte per costruire la stazione.';
  if (pay?.kind === 'tunnel') return 'Tocca le carte extra per completare la galleria.';
  if (pay?.kind === 'route') return 'Tocca le carte per occupare la tratta.';
  if (view.pendingTunnel) {
    return ctx?.tunnelReveal && !ctx.tunnelReveal.done
      ? 'La galleria sta rivelando le carte.'
      : 'Scegli le carte extra o rinuncia.';
  }
  if (ctx?.stationMode) return 'Tocca una città libera sulla mappa.';
  if (view.drawsThisTurn === 1) return 'Hai pescato una carta: pescane ancora una.';
  return 'Pesca 2 carte, pesca biglietti o occupa una tratta.';
}

function soundToggle() {
  const enabled = isSoundEnabled();
  return `<button class="iconbtn sound-toggle" data-action="toggle-sound" aria-pressed="${enabled}" aria-label="${enabled ? 'Disattiva i suoni' : 'Attiva i suoni'}" title="${enabled ? 'Suoni attivi' : 'Suoni disattivati'}">${icon(enabled ? 'volume' : 'volumeOff', 19)}</button>`;
}

function menuVolume() {
  const volume = getSoundVolume();
  return `<label class="menu-volume">
    <span>${icon('volume', 16)} Volume</span>
    <input type="range" min="5" max="100" step="5" value="${volume}" data-sound-volume aria-label="Volume dei suoni" title="Volume ${volume}%" style="--vol:${volume}%" />
    <b data-volume-value>${volume}%</b>
  </label>`;
}

function gamebar(view, vc, ctx) {
  const def = defOf(view);
  const actor = playerOf(view, view.actingPlayerId);
  const me = view.you ? playerOf(view, view.you.id) : null;
  const phase =
    view.phase === 'game-over'
      ? 'Partita conclusa'
      : view.phase === 'setup'
        ? 'Preparazione'
        : view.phase === 'ticket-choice'
          ? 'Scelta biglietti'
          : 'In viaggio';
  const mode = vc.local ? 'Partita locale' : `Stanza ${ctx.online?.code ?? ''}`;
  return `<header class="gamebar">
    <div class="brand brand--small">
      <span class="brand-mark">${icon('train', 19)}</span>
      <span class="brand-text">Ticket to Ride <em>${esc(def.label)}</em></span>
    </div>
    <div class="gamebar-status">
      <span class="status-chip">${icon(vc.local ? 'users' : 'wifi', 14)} ${esc(mode)}</span>
      <span class="status-chip status-chip--phase">${esc(phase)}</span>
      ${actor ? `<span class="status-chip status-chip--turn" style="--pc:${playerColor(actor)}"><i></i>${esc(actor.name)}</span>` : ''}
      ${view.finalTurnsRemaining !== null && view.phase !== 'game-over'
        ? `<span class="status-chip status-chip--final">${icon('clock', 14)} Ultimo giro · ${view.finalTurnsRemaining}</span>`
        : ''}
    </div>
    ${travelLog(view, ctx)}
    <div class="gamebar-actions">
      ${view.phase === 'game-over' ? `<button class="btn btn--small btn--gold" data-action="show-results">${icon('trophy', 15)} Risultati</button>` : ''}
      ${soundToggle()}
      <button class="iconbtn" data-action="open-rules" aria-label="Regole" title="Regole">${icon('book', 19)}</button>
      <details class="menu">
        <summary class="iconbtn" aria-label="Menu partita" title="Menu">${icon('menu', 20)}</summary>
        <div class="menu-panel">
          <button data-action="open-rules">${icon('book', 16)} Regole <kbd>R</kbd></button>
          ${menuVolume()}
          <button data-action="toggle-sound">${icon(isSoundEnabled() ? 'volumeOff' : 'volume', 16)} ${isSoundEnabled() ? 'Disattiva suoni' : 'Attiva suoni'}</button>
          <button data-action="toggle-fullscreen">${icon('spark', 16)} Schermo intero</button>
          ${vc.local ? `<button data-action="toggle-privacy">${icon('lock', 16)} ${ctx.local?.privacy ? 'Disattiva privacy' : 'Attiva privacy'}</button>` : ''}
          <hr />
          ${vc.local
            ? `<button data-action="exit-local">${icon('home', 16)} Salva ed esci</button>
               <button class="danger" data-action="new-local">${icon('flag', 16)} Nuova partita</button>`
            : `<button class="danger" data-action="leave-room">${icon('flag', 16)} Abbandona la stanza</button>`}
        </div>
      </details>
    </div>
  </header>`;
}

function playerStat(name, value, label, kind) {
  return `<span class="player-stat player-stat--${kind}" title="${esc(label)}" aria-label="${esc(label)}">${icon(name, 12)}<b>${value}</b></span>`;
}

function playersPanel(view, vc) {
  const def = defOf(view);
  const resultsById = new Map((view.results?.players ?? []).map((p) => [p.id, p]));
  const rows = view.players
    .map((player) => {
      const active = view.actingPlayerId === player.id;
      const result = resultsById.get(player.id);
      const isWinner = view.results?.winners?.includes(player.id);
      const mine = vc.youId === player.id;
      const shownScore = result ? result.finalScore : player.score;
      const trainPct = Math.max(
        0,
        Math.min(100, (player.trains / def.rules.trainsPerPlayer) * 100),
      );
      return `<div class="player-row ${active ? 'is-active' : ''} ${isWinner ? 'is-winner' : ''}" data-fx="player-${player.id}" style="--pc:${playerColor(player)}">
        <span class="player-avatar" title="${esc(playerColorName(player))}">${icon('train', 16)}</span>
        <div class="player-meta">
          <div class="player-name">
            <span class="player-name-text">${esc(player.name)}</span>
            ${mine ? '<span class="you-badge">tu</span>' : ''}
            ${active ? '<span class="turn-badge">Turno</span>' : ''}
            ${isWinner ? `<span class="player-crown">${icon('crown', 14, 'crown-icon')}</span>` : ''}
          </div>
          <div class="player-stats">
            ${playerStat('train', player.trains, `${player.trains} ${plural(player.trains, 'vagone rimasto', 'vagoni rimasti')}`, 'trains')}
            ${playerStat('cards', player.handCount, `${player.handCount} ${plural(player.handCount, 'carta in mano', 'carte in mano')}`, 'cards')}
            ${playerStat('ticket', player.ticketCount, `${player.ticketCount} ${plural(player.ticketCount, 'biglietto destinazione', 'biglietti destinazione')}`, 'tickets')}
            ${def.rules.stations ? playerStat('home', player.stationsLeft, `${player.stationsLeft} ${plural(player.stationsLeft, 'stazione disponibile', 'stazioni disponibili')}`, 'stations') : ''}
          </div>
        </div>
        <div class="player-score-box">
          <div class="player-score" data-fx="score-${player.id}">${shownScore}</div>
          <span class="train-meter" title="${player.trains} ${plural(player.trains, 'vagone', 'vagoni')} su ${def.rules.trainsPerPlayer}" aria-hidden="true"><i style="width:${trainPct}%"></i></span>
        </div>
      </div>`;
    })
    .join('');

  return `<section class="rail-panel players-panel">
    <header class="rail-head"><h2>${icon('users', 14)} Giocatori</h2><span>${view.players.length} in viaggio</span></header>
    <div class="player-list">${rows}</div>
  </section>`;
}

function logIcon(type) {
  if (type === 'claim') return 'train';
  if (type === 'draw') return 'cards';
  if (type === 'tickets-draw' || type === 'tickets-keep') return 'ticket';
  if (type === 'game-over') return 'trophy';
  if (type === 'final-round') return 'clock';
  if (type === 'start' || type === 'setup') return 'flag';
  return 'route';
}

function ticketArc() {
  return `<svg class="ticket-chip-arc" viewBox="0 0 26 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M2 9.5Q13 1.2 24 9.5"/><circle cx="2" cy="9.5" r="1.4" fill="currentColor"/><circle cx="24" cy="9.5" r="1.4" fill="currentColor"/></svg>`;
}

function ticketRow(ctx, view, ticket, index) {
  const active = (ctx.ticketViewIds ?? []).includes(ticket.id);
  const complete = Boolean(ticket.completed);
  const color = TICKET_COLORS[index % TICKET_COLORS.length];
  const meta = complete ? 'Completato' : active ? 'In mappa' : 'Tocca per vedere';
  return `<button type="button" class="ticket-chip ${active ? 'is-active' : ''} ${complete ? 'is-complete' : ''}" data-action="ticket-view" data-ticket-id="${ticket.id}" aria-pressed="${active}" title="${active ? 'Nascondi dalla mappa' : 'Mostra sulla mappa'}${complete ? ' · Destinazione completata' : ''}" style="--tc:${color}">
    <span class="ticket-chip-main">
      <span class="ticket-chip-cities"><span>${esc(cityName(view, ticket.from))}</span>${ticketArc()}<span>${esc(cityName(view, ticket.to))}</span></span>
      <span class="ticket-chip-meta">${esc(meta)}${ticket.long ? ' · Lungo' : ''}</span>
    </span>
    <span class="ticket-chip-side">
      ${complete ? `<span class="ticket-chip-done" title="Destinazione completata" aria-label="Destinazione completata">${icon('check', 10)} fatta</span>` : ''}
      <span class="ticket-chip-pts">${ticket.points}<small>pt</small></span>
    </span>
  </button>`;
}

function ticketsViewer(ctx, vc) {
  const { view } = vc;
  const tickets = view.you?.tickets ?? [];
  if (!tickets.length) return '';
  const indexed = tickets.map((ticket, index) => ({ ticket, index }));
  const incomplete = indexed.filter(({ ticket }) => !ticket.completed);
  const completed = indexed.filter(({ ticket }) => ticket.completed);
  const total = tickets.reduce((sum, ticket) => sum + ticket.points, 0);
  const group = (label, items, done) =>
    items.length
      ? `<div class="tgroup ${done ? 'tgroup--done' : ''}" data-tgroup="${done ? 'done' : 'todo'}">
          <div class="tgroup-head"><span>${label}</span><b>${items.length}</b></div>
          ${items.map(({ ticket, index }) => ticketRow(ctx, view, ticket, index)).join('')}
        </div>`
      : '';
  const doneLabel = completed.length
    ? ` · ${completed.length} ${plural(completed.length, 'fatto', 'fatti')}`
    : '';
  return `<section class="rail-panel tickets-panel" aria-label="I tuoi biglietti">
    <header class="rail-head"><h2>${icon('ticket', 14)} I tuoi biglietti</h2><span class="tickets-summary" title="${tickets.length} ${plural(tickets.length, 'destinazione', 'destinazioni')} · ${total} punti in gioco">${incomplete.length} da fare${doneLabel} · ${total} pt</span></header>
    <div class="tgroups">
      ${group('Da completare', incomplete, false)}
      ${group('Completati', completed, true)}
    </div>
    ${(ctx.ticketViewIds ?? []).length ? '' : '<p class="tickets-hint">Tocca un biglietto per vederlo sulla mappa.</p>'}
  </section>`;
}

function travelLog(view, ctx) {
  const entries = view.log.slice(-60).reverse();
  const latest = entries[0];
  const open = Boolean(ctx?.logOpen);
  const items = entries
    .map((entry) => {
      const player = entry.playerId ? playerOf(view, entry.playerId) : null;
      return `<li class="log-item log--${esc(entry.type)}" style="--pc:${player ? playerColor(player) : '#d9cba9'}">
        <span class="log-icon">${icon(logIcon(entry.type), 14)}</span>
        <p>${esc(entry.text)}</p>
      </li>`;
    })
    .join('');
  return `<div class="log-wrap">
    <button type="button" class="log-trigger ${open ? 'is-open' : ''}" data-action="toggle-log" aria-expanded="${open}" aria-controls="travel-log" title="Diario di viaggio">
      ${icon('book', 15)}
      <span class="log-trigger-label">Diario</span>
      ${latest ? `<em>Ultima:</em><span class="log-trigger-last">${esc(latest.text)}</span>` : '<span class="log-trigger-last">Nessuna mossa</span>'}
      ${icon('chevronDown', 13, 'log-trigger-chevron')}
    </button>
    <div class="log-dropdown" id="travel-log" ${open ? '' : 'hidden'}>
      <header class="log-dropdown-head"><b>Diario di viaggio</b><span>Ultime ${entries.length} mosse</span></header>
      <ol class="log-list" aria-label="Cronaca della partita">${items || '<li class="log-empty">Il viaggio comincia…</li>'}</ol>
    </div>
  </div>`;
}

function faceUpCards(view, vc) {
  return view.faceUp
    .map((card, index) => {
      const blockedLocomotive = card === 'locomotive' && view.drawsThisTurn > 0;
      const disabled = !view.canAct || view.phase !== 'playing' || blockedLocomotive;
      const label = cardLabel(card);
      return `<button class="card card--sm card--faceup card--${card} ${blockedLocomotive ? 'is-blocked' : ''}" data-action="draw-faceup" data-index="${index}" data-fx="market-${index}" ${disabled ? 'disabled' : ''} aria-label="Prendi ${esc(label)} scoperta" title="${blockedLocomotive ? 'La locomotiva scoperta si può prendere solo come prima carta' : `Prendi ${label}`}">
        ${cardArtMarkup(card)}
        <span class="card-name">${esc(card === 'locomotive' ? 'Loco' : label)}</span>
      </button>`;
    })
    .join('');
}

function stationDock(view, ctx, me, def) {
  if (!def.rules.stations || view.phase !== 'playing' || !me) return '';
  const canUse = view.canAct && view.drawsThisTurn === 0 && me.stationsLeft > 0 && !view.pendingTunnel;
  const active = Boolean(ctx.stationMode && canUse);
  const nextCost =
    me.stationsLeft > 0
      ? def.rules.stationCosts[def.rules.stationsPerPlayer - me.stationsLeft] ?? 1
      : null;
  const note = active
    ? 'Tocca una città'
    : me.stationsLeft <= 0
      ? 'Esaurite'
      : view.drawsThisTurn > 0
        ? 'Dopo la pesca'
        : !view.canAct
          ? 'Attendi il turno'
          : `${nextCost} ${plural(nextCost, 'carta', 'carte')}`;
  const title = active
    ? 'Annulla modalità stazione'
    : me.stationsLeft <= 0
      ? 'Hai già costruito tutte le stazioni'
      : view.drawsThisTurn > 0
        ? 'Completa la pesca prima di costruire una stazione'
        : !view.canAct
          ? 'Puoi costruire una stazione solo durante il tuo turno'
          : `Costruisci una stazione (${nextCost} ${plural(nextCost, 'carta', 'carte')})`;
  return `<div class="station-dock">
    <button
      type="button"
      class="btn btn--small station-btn ${active ? 'btn--gold' : 'station-btn--tray'}"
      data-action="toggle-station"
      aria-pressed="${active}"
      ${canUse ? '' : 'disabled'}
      title="${esc(title)}"
    >
      ${icon('station', 15)} Stazione <b>${me.stationsLeft}</b>
    </button>
    <small class="station-dock-note">${esc(note)}</small>
  </div>`;
}

function tunnelStatusPanel(view, ctx) {
  const pending = view.pendingTunnel;
  const def = defOf(view);
  const route = def.routeById(pending.routeId);
  const reveal = ctx?.tunnelReveal;
  const shown = reveal?.shown ?? 0;
  const revealed = pending.revealed ?? [];
  const baseLabel =
    pending.baseColor === 'locomotive'
      ? 'locomotive'
      : (COLOR_NAMES[pending.baseColor] ?? pending.baseColor).toLowerCase();
  const segments = [0, 1, 2]
    .map((index) => `<span class="tunnel-seg ${index < shown ? 'is-on' : ''}"></span>`)
    .join('');
  const rows = [0, 1, 2]
    .map((index) => {
      const card = revealed[index];
      const open = index < shown && card;
      const bonus = card === pending.baseColor || card === 'locomotive';
      return `<div class="tunnel-status-row ${open ? 'is-open' : ''}">
        <span class="mini-card ${open ? '' : 'is-hidden'}" style="--c:${open ? COLOR_HEX[card] : ''}">${open ? wagonSvg(card, { className: 'mini-wagon' }) : icon('cards', 14)}</span>
        <span class="pay-name">${open ? esc(cardLabel(card)) : `Carta ${index + 1}`}</span>
        ${open ? `<span class="tunnel-status-tag ${bonus ? 'is-bonus' : 'is-lost'}">${bonus ? '+1' : 'scartata'}</span>` : ''}
      </div>`;
    })
    .join('');
  const actor = playerOf(view, pending.playerId);
  const waitNote = view.canAct
    ? ''
    : `<p class="pay-panel-reserved">${icon('clock', 12)} In attesa di ${esc(actor?.name ?? 'un giocatore')}…</p>`;
  return `<aside class="pay-panel pay-panel--tunnel pay-panel--reveal tunnel-status" aria-label="Galleria in rivelazione">
    <div class="pay-panel-head">
      <span class="pay-panel-title">Galleria</span>
      <span class="tunnel-status-count"><b>${shown}</b>/3</span>
    </div>
    <div class="pay-panel-route">
      <span class="pay-panel-name"><b>${esc(cityName(view, route?.a))}</b> ${icon('arrowRight', 13)} <b>${esc(cityName(view, route?.b))}</b></span>
      <span class="route-pill" style="--c:${COLOR_HEX[route?.color] ?? ''}">Galleria · ${route?.length ?? ''}</span>
    </div>
    <div class="tunnel-segments">${segments}</div>
    <div class="pay-list tunnel-status-list">${rows}</div>
    <p class="pay-panel-reserved">${icon('info', 12)} Servono carte ${esc(baseLabel)} o locomotive per completare.</p>
    ${waitNote}
  </aside>`;
}

function payPanel(view, pay) {
  const isStation = pay.kind === 'station';
  const isTunnel = pay.kind === 'tunnel';
  const cancelAction = isStation ? 'station-cancel' : isTunnel ? 'tunnel-abandon' : 'payment-cancel';
  const confirmAction = isStation ? 'station-confirm' : isTunnel ? 'tunnel-pay' : 'payment-confirm';
  const confirmLabel = isStation
    ? 'Costruisci stazione'
    : isTunnel
      ? `Conquista la galleria`
      : 'Occupa la tratta';
  const title = isStation ? 'Costruisci stazione' : isTunnel ? 'Completa la galleria' : 'Paga la tratta';

  const route = pay.route;
  const colorLabel = route
    ? route.color === 'grey'
      ? 'Grigia'
      : COLOR_NAMES[route.color]
    : 'Stazione';
  const kind = route
    ? route.type === 'tunnel'
      ? 'Galleria'
      : route.type === 'ferry'
        ? 'Traghetto'
        : ''
    : '';

  const headerRoute = isStation
    ? `<span class="pay-panel-name">${icon('station', 14)} <b>${esc(pay.city.name)}</b></span>
       <span class="route-pill route-pill--station">Stazione · ${pay.need}</span>`
    : `<span class="pay-panel-name"><b>${esc(cityName(view, route.a))}</b> ${icon('arrowRight', 13)} <b>${esc(cityName(view, route.b))}</b></span>
       <span class="route-pill" style="--c:${COLOR_HEX[route.color]}">${esc(kind || colorLabel)} · ${pay.need}</span>`;

  const missingLocos = Math.max(0, pay.locoSpaces - (pay.selection.locomotive ?? 0));
  const slots = [];
  for (let index = 0; index < pay.need; index++) {
    if (index < pay.cards.length) {
      const card = pay.cards[index];
      slots.push(
        `<button type="button" class="pay-slot is-filled card--${card}" data-action="pay-card-dec" data-card="${card}" title="Togli 1 ${esc(cardLabel(card))}" aria-label="Togli 1 ${esc(cardLabel(card))}">
          ${wagonSvg(card, { className: 'pay-slot-wagon' })}
          <span class="pay-slot-x" aria-hidden="true">×</span>
        </button>`,
      );
    } else {
      const locoReq = index - pay.cards.length < missingLocos;
      slots.push(
        `<span class="pay-slot is-empty ${locoReq ? 'is-loco-req' : ''}" ${locoReq ? 'title="Locomotiva obbligatoria"' : 'aria-hidden="true"'}>${locoReq ? '<span>★</span>' : ''}</span>`,
      );
    }
  }

  const ruleText = isStation
    ? pay.need > 1
      ? '1 colore + locomotive'
      : 'Qualsiasi carta'
    : isTunnel
      ? pay.pending.baseColor === 'locomotive'
        ? 'Solo locomotive'
        : `Carte ${colorLabel.toLowerCase()} o locomotive`
      : pay.locoSpaces >= pay.need
        ? 'Solo locomotive'
        : route.color === 'grey'
          ? pay.locoSpaces > 0
            ? '1 colore + loco obbligatorie'
            : '1 colore + locomotive'
          : `Carte ${colorLabel.toLowerCase()} o loco`;
  const tunnelSuffix = !isTunnel && route?.type === 'tunnel' ? ' · Galleria (+3 carte)' : '';
  const canComplete = pay.validation.ok;
  const showWarn = !canComplete && (isTunnel || (pay.cards.length > 0 && (pay.cards.length === pay.need || missingLocos > 0)));
  const warnText = isTunnel && !pay.validation.ok && pay.cards.length < pay.need
    ? 'Non hai abbastanza carte per completare la galleria.'
    : pay.validation.error;
  const footNote = showWarn
    ? `<span class="pay-panel-warn">${esc(warnText)}</span>`
    : `<span class="pay-panel-rule">${esc(ruleText + tunnelSuffix)}</span>`;
  const rightStat = isStation
    ? `${pay.need} ${plural(pay.need, 'carta', 'carte')}`
    : `+${ROUTE_POINTS[pay.need]} ${plural(ROUTE_POINTS[pay.need], 'punto', 'punti')}`;

  const baseSummary = isTunnel
    ? (() => {
        const counts = new Map();
        for (const card of pay.pending.baseCards ?? []) {
          counts.set(card, (counts.get(card) ?? 0) + 1);
        }
        return [...counts.entries()].map(([card, count]) => `${count} ${cardLabel(card)}`).join(', ');
      })()
    : '';
  const reservedNote = baseSummary
    ? `<p class="pay-panel-reserved">${icon('lock', 12)} Carte base già impegnate: <b>${esc(baseSummary)}</b></p>`
    : '';

  return `<aside class="pay-panel ${isStation ? 'pay-panel--station' : ''} ${isTunnel ? 'pay-panel--tunnel' : ''}" aria-label="${title}">
    <div class="pay-panel-head">
      <span class="pay-panel-title">${title}</span>
      ${isTunnel ? '' : `<button type="button" class="pay-panel-close" data-action="${cancelAction}" aria-label="Annulla">${icon('close', 14)}</button>`}
    </div>
    <div class="pay-panel-route">${headerRoute}</div>
    ${reservedNote}
    <div class="pay-panel-mid">
      <div class="pay-slots">
        ${slots.join('')}
        <span class="pay-panel-count ${pay.validation.ok ? 'is-ok' : ''}"><b>${pay.cards.length}</b>/${pay.need}</span>
      </div>
      <span class="pay-panel-pts">${rightStat}</span>
    </div>
    <div class="pay-panel-foot">
      ${footNote}
      <div class="pay-panel-actions">
        <button type="button" class="btn btn--quiet btn--xs" data-action="payment-auto" title="Ripristina la combinazione consigliata">Auto</button>
        <button type="button" class="btn btn--quiet btn--xs" data-action="${cancelAction}">${isTunnel ? 'Rinuncia' : 'Annulla'}</button>
        <button type="button" class="btn btn--primary btn--sm" data-action="${confirmAction}" ${canComplete ? '' : 'disabled'}>${confirmLabel}</button>
      </div>
    </div>
  </aside>`;
}

export function renderTray(vc, ctx) {
  const { view } = vc;
  if (view.phase === 'game-over') {
    const winners = (view.results?.winners ?? [])
      .map((id) => playerOf(view, id)?.name)
      .filter(Boolean);
    const title = winners.length === 1 ? `${winners[0]} vince!` : `Vittoria condivisa: ${winners.join(' e ')}`;
    return `<footer class="tray tray--over">
      <div class="over-cta">
        <span class="over-trophy">${icon('trophy', 30)}</span>
        <div class="over-copy">
          <p class="eyebrow">Viaggio concluso</p>
          <h2>${esc(title || 'Partita conclusa')}</h2>
          <p>Tratte, biglietti e percorso più lungo sono stati contati.</p>
        </div>
        <button class="btn btn--primary" data-action="show-results">${icon('trophy', 17)} Vedi i risultati</button>
        ${vc.local
          ? `<button class="btn btn--quiet" data-action="new-local">Nuova partita</button>`
          : `<button class="btn btn--quiet" data-action="leave-room">Torna alla home</button>`}
      </div>
    </footer>`;
  }

  const def = defOf(view);
  const actor = playerOf(view, view.actingPlayerId);
  const me = view.you ? playerOf(view, view.you.id) : null;
  const hand = view.you?.hand ?? [];
  const myTickets = view.you?.tickets ?? [];
  const canAct = view.canAct;
  const canPlay = canAct && view.phase === 'playing';
  const tunnelPending = Boolean(view.pendingTunnel);
  const secondCard = view.drawsThisTurn === 1;
  const ticketsBlocked = !canPlay || secondCard || tunnelPending;
  const deckDisabled = !canPlay || tunnelPending;
  const pay = resolveTrayPay(view, vc, ctx);

  return `<footer class="tray ${pay ? 'is-paying' : ''}">
    <div class="tray-turn" style="--pc:${playerColor(actor)}">
      <span class="turn-orb">${icon('train', 24)}</span>
      <div class="turn-copy">
        <p class="eyebrow">${view.phase === 'setup' ? 'Preparazione' : view.phase === 'ticket-choice' ? 'Biglietti' : 'Tocca a'}</p>
        <h2>${esc(view.phase === 'setup' && !canAct ? 'In attesa' : actor?.name ?? '—')}</h2>
        <p class="turn-hint">${esc(actorHint(view, vc, ctx, pay))}</p>
        ${view.finalTurnsRemaining !== null
          ? `<span class="final-note">${icon('clock', 13)} Ultimo giro: ${plural(view.finalTurnsRemaining, 'turno rimasto', 'turni rimasti')}</span>`
          : ''}
        ${stationDock(view, ctx, me, def)}
      </div>
    </div>

    <div class="tray-hand">
      <div class="tray-head">
        <span class="tray-title">La tua mano <b>${hand.length}</b>${pay ? ` <em class="hand-pay-tag">· tocca per scegliere (${pay.cards.length}/${pay.need})</em>` : ''}</span>
        <button class="chip" data-action="open-tickets">${icon('ticket', 15)} Biglietti <b>${myTickets.length}</b></button>
      </div>
      <div class="hand-row" data-fx="hand">${handGroups(view.you?.hand, pay)}</div>
    </div>

    ${pay
      ? payPanel(view, pay)
      : tunnelPending
        ? tunnelStatusPanel(view, ctx)
        : `<div class="tray-market">
          <div class="tray-head">
            <span class="tray-title">Carte scoperte</span>
            <span class="tray-sub">${view.trainDeckCount} nel mazzo · ${view.ticketDeckCount} biglietti</span>
          </div>
          <div class="market-row">
            <div class="faceup-row">${faceUpCards(view, vc)}</div>
            <div class="market-actions">
              <button class="deck-stack" data-action="draw-deck" data-fx="deck" ${deckDisabled ? 'disabled' : ''} aria-label="Pesca una carta coperta">
                <span class="deck-visual" aria-hidden="true">${cardBackSvg({ className: 'card-back deck-back' })}</span>
                <span class="deck-meta"><small>Mazzo</small><b>${view.trainDeckCount}</b></span>
              </button>
              <button class="btn btn--soft btn--small" data-action="draw-tickets" data-fx="tickets" ${ticketsBlocked ? 'disabled' : ''} title="${secondCard ? 'Prima completa la pesca delle carte' : 'Pesca 3 biglietti e tienine almeno 1'}">
                ${icon('ticket', 16)} Pesca biglietti
              </button>
            </div>
          </div>
          ${secondCard ? `<p class="market-note">${icon('info', 13)} Ancora una carta. La locomotiva scoperta ora non è disponibile.</p>` : ''}
        </div>`}
  </footer>`;
}

function privacyVeil(view, ctx) {
  const actor = playerOf(view, view.actingPlayerId);
  const name = actor?.name ?? 'il prossimo giocatore';
  const phaseText =
    view.phase === 'setup'
      ? 'La scelta dei biglietti iniziali è riservata. Quando sei pronto, scopri la tua mano.'
      : 'La tua mano e i tuoi biglietti sono nascosti agli altri. Quando sei pronto, scoprili.';
  return `<div class="privacy-veil" style="--pc:${playerColor(actor)}" role="dialog" aria-modal="true" aria-labelledby="privacy-title">
    <div class="privacy-card">
      <span class="privacy-emblem">${icon('lock', 27)}</span>
      <p class="eyebrow">Modalità tavolo condiviso</p>
      <h2 id="privacy-title">Passa il dispositivo a<br /><em>${esc(name)}</em></h2>
      <p>${phaseText}</p>
      <button class="btn btn--primary btn--lg" data-action="reveal" data-autofocus>Sono ${esc(name)}, mostra la mia mano</button>
      <button class="btn btn--quiet btn--small" data-action="disable-privacy">Disattiva la privacy per questa partita</button>
    </div>
  </div>`;
}

function boardLegend(view) {
  if (view.game !== 'europe') return '';
  return `<div class="board-legend" aria-label="Legenda del tabellone">
    <span class="board-legend__item"><i class="board-legend__tunnel" aria-hidden="true"></i>Galleria</span>
    <span class="board-legend__item"><i class="board-legend__loco" aria-hidden="true"></i>Loco obbligatoria</span>
  </div>`;
}

export function renderGame(vc, ctx) {
  const { view } = vc;
  const choiceActive = ctx.modal?.type === 'tickets' && !vc.hidden;
  const choiceTickets = choiceActive
    ? view.phase === 'setup'
      ? view.you?.initialOptions ?? []
      : view.you?.pendingTickets ?? []
    : [];
  const pay = resolveTrayPay(view, vc, ctx);
  const boardOptions = {
    hidden: vc.hidden,
    stationMode: Boolean(ctx.stationMode && !vc.hidden && view.canAct),
    selectedRouteId: pay?.kind === 'route' ? pay.route.id : null,
    selectedCityId: pay?.kind === 'station' ? pay.city.id : null,
  };
  if (view.pendingTunnel && ctx.tunnelReveal && !ctx.tunnelReveal.done && !vc.hidden) {
    boardOptions.tunnelReveal = {
      routeId: view.pendingTunnel.routeId,
      revealed: ctx.tunnelReveal.revealed,
      baseColor: view.pendingTunnel.baseColor,
      extraNeeded: view.pendingTunnel.extraNeeded,
      done: false,
    };
  }
  if (choiceTickets.length) {
    boardOptions.ticketChoice = {
      tickets: choiceTickets,
      selected: ctx.ticketChoice?.selection ?? [],
    };
  } else {
    const owned = view.you?.tickets ?? [];
    const viewed = new Set(ctx.ticketViewIds ?? []);
    if (owned.length && viewed.size) {
      boardOptions.ticketViews = owned
        .map((ticket, index) => ({
          ticket,
          color: TICKET_COLORS[index % TICKET_COLORS.length],
        }))
        .filter((entry) => viewed.has(entry.ticket.id));
    }
  }
  return `<div class="game">
    ${gamebar(view, vc, ctx)}
    <main class="table">
      <section class="board-stage ${choiceTickets.length ? 'has-choice' : ''}" aria-label="Tabellone">
        <div class="board-scroll">${renderBoard(view, boardOptions)}</div>
        ${choiceTickets.length ? ticketStrip(ctx, view, choiceTickets) : ''}
        ${boardLegend(view)}
        <div class="board-pan-tip" aria-hidden="true">${icon('arrowRight', 13)} Scorri la mappa</div>
        ${view.finalTurnsRemaining !== null && view.phase !== 'game-over'
          ? `<div class="final-flag">${icon('clock', 15)} Ultimo giro · ${view.finalTurnsRemaining} ${plural(view.finalTurnsRemaining, 'turno', 'turni')}</div>`
          : ''}
      </section>
      <aside class="rail">
        ${playersPanel(view, vc)}
        ${ticketsViewer(ctx, vc)}
      </aside>
    </main>
    ${renderTray(vc, ctx)}
    ${vc.hidden ? privacyVeil(view, ctx) : ''}
  </div>`;
}

function modalShell({ title, eyebrow = '', body, footer = '', wide = false, tone = '', close = true }) {
  return `<div class="modal" data-modal>
    <div class="modal-backdrop" data-action="close-modal"></div>
    <div class="sheet ${wide ? 'sheet--wide' : ''} ${tone ? `sheet--${tone}` : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1">
      <header class="sheet-head">
        <div>
          ${eyebrow ? `<p class="eyebrow">${eyebrow}</p>` : ''}
          <h2 id="modal-title">${title}</h2>
        </div>
        ${close ? `<button class="iconbtn" data-action="close-modal" aria-label="Chiudi">${icon('close', 20)}</button>` : ''}
      </header>
      <div class="sheet-body">${body}</div>
      ${footer ? `<footer class="sheet-foot">${footer}</footer>` : ''}
    </div>
  </div>`;
}

function ticketCard(view, ticket, selected, interactive = true, color = '#d95c48') {
  const tag = interactive ? 'button' : 'div';
  const attrs = interactive
    ? `type="button" data-action="ticket-toggle" data-ticket-id="${ticket.id}" aria-pressed="${selected}"`
    : '';
  return `<${tag} class="ticket-card ${selected ? 'is-selected' : ''} ${interactive ? '' : 'is-static'}" ${attrs} style="--tc:${color}">
    <span class="ticket-card-face">
      <span class="ticket-card-head"><span>Ticket to Ride</span><span>${esc(gameMark(view))}</span></span>
      <span class="ticket-card-route">
        <b>${esc(cityName(view, ticket.from))}</b>
        <svg class="ticket-card-link" viewBox="0 0 96 22" aria-hidden="true">
          <path d="M7 16 Q48 -6 89 16"/>
          <circle cx="7" cy="16" r="2.6"/>
          <circle cx="89" cy="16" r="2.6"/>
        </svg>
        <b>${esc(cityName(view, ticket.to))}</b>
      </span>
      <span class="ticket-card-foot">
        <span class="ticket-card-pts">${ticket.points}<small>pt</small></span>
        <span class="ticket-card-label">Destinazione</span>
      </span>
      <span class="ticket-card-mark" aria-hidden="true">${selected ? icon('check', 12) : ''}</span>
    </span>
  </${tag}>`;
}

function ticketStrip(ctx, view, tickets) {
  const initial = view.phase === 'setup';
  const min = initial ? 2 : 1;
  const selected = new Set(ctx.ticketChoice?.selection ?? tickets.map((ticket) => ticket.id));
  const count = selected.size;
  const canConfirm = count >= min;
  const cards = tickets
    .map((ticket, index) =>
      ticketCard(
        view,
        ticket,
        selected.has(ticket.id),
        true,
        TICKET_COLORS[index % TICKET_COLORS.length],
      ),
    )
    .join('');
  return `<div class="ticket-strip" data-ticket-choice>
    <div class="ticket-strip-main" role="group" aria-label="Biglietti destinazione da scegliere">${cards}</div>
    <div class="ticket-strip-foot">
      <span class="selection-count"><b>${count}</b> ${plural(count, 'biglietto scelto', 'biglietti scelti')} · minimo ${min}</span>
      <button class="btn btn--primary" data-action="ticket-confirm" data-autofocus ${canConfirm ? '' : 'disabled'}>
        ${initial ? 'Conferma i biglietti iniziali' : 'Tieni i biglietti scelti'}
      </button>
    </div>
  </div>`;
}

function myTicketsModal(ctx, vc) {
  const tickets = vc.view?.you?.tickets ?? [];
  if (tickets.length === 0) {
    return modalShell({
      title: 'I tuoi biglietti',
      eyebrow: 'Destinazioni',
      body: `<p class="empty-state">${icon('ticket', 28)}<br />Non hai ancora biglietti destinazione.<br /><span>Pesca biglietti durante il tuo turno per aggiungerne.</span></p>`,
    });
  }
  const rows = vc.view.you.tickets
    .map((ticket, index) => {
      const active = (ctx.ticketViewIds ?? []).includes(ticket.id);
      const color = TICKET_COLORS[index % TICKET_COLORS.length];
      return `<button type="button" class="ticket-chip ticket-chip--modal ${active ? 'is-active' : ''}" data-action="ticket-show" data-ticket-id="${ticket.id}" aria-pressed="${active}" style="--tc:${color}">
        <span class="ticket-chip-cities">${esc(cityName(vc.view, ticket.from))} ${icon('arrowRight', 13)} ${esc(cityName(vc.view, ticket.to))}</span>
        <span class="ticket-chip-side">
          <span class="ticket-chip-pts">${ticket.points} pt</span>
          <span class="ticket-chip-map">${icon(active ? 'eye' : 'route', 13)} ${active ? 'In mappa' : 'Mappa'}</span>
        </span>
      </button>`;
    })
    .join('');
  return modalShell({
    title: 'I tuoi biglietti',
    eyebrow: `${tickets.length} ${plural(tickets.length, 'destinazione', 'destinazioni')}`,
    body: `<div class="ticket-list">${rows}</div>
      <p class="modal-note">${icon('info', 14)} Tocca una destinazione per evidenziarla sulla mappa. I biglietti si verificano a fine partita: ogni destinazione completata aggiunge punti, ogni destinazione mancata li toglie.</p>`,
    footer: `<button class="btn btn--primary" data-action="close-modal" data-autofocus>Chiudi</button>`,
  });
}

function tunnelModal(ctx, vc) {
  const { view } = vc;
  const pending = view.pendingTunnel;
  if (!pending) return '';
  const def = defOf(view);
  const route = def.routeById(pending.routeId);
  if (!route) return '';
  const actor = playerOf(view, pending.playerId);
  const hand = view.canAct ? view.you?.hand ?? [] : [];
  const types = tunnelCardTypes(pending, hand);
  const selection = ctx.modal.selection ?? {};
  const cards = [];
  for (const type of types) {
    const amount = selection[type.card] ?? 0;
    for (let index = 0; index < amount; index++) cards.push(type.card);
  }
  const validation = validateTunnelChoice(pending, hand, cards);
  const total = cards.length;
  const baseLabel =
    pending.baseColor === 'locomotive'
      ? 'locomotiva'
      : (COLOR_NAMES[pending.baseColor] ?? pending.baseColor).toLowerCase();
  const baseCounts = new Map();
  for (const card of pending.baseCards ?? []) {
    baseCounts.set(card, (baseCounts.get(card) ?? 0) + 1);
  }
  const baseSummary = [...baseCounts.entries()]
    .map(([card, count]) => `${count} ${cardLabel(card)}`)
    .join(', ');
  const reserved = baseSummary
    ? `<p class="tunnel-reserved">${icon('lock', 13)}<span>Carte base già impegnate: <b>${esc(baseSummary)}</b>. Il pagamento extra usa solo le carte rimaste.</span></p>`
    : '';
  const revealed = pending.revealed
    .map(
      (card) => `<span class="mini-card tunnel-card" style="--c:${COLOR_HEX[card]}" title="${esc(cardLabel(card))}">${wagonSvg(card, { className: 'mini-wagon' })}</span>`,
    )
    .join('');
  const rows = types
    .map(({ card, available }) => {
      const amount = selection[card] ?? 0;
      const plusDisabled = total >= pending.extraNeeded || amount >= available;
      return `<div class="pay-row">
        <span class="mini-card" style="--c:${COLOR_HEX[card]}">${wagonSvg(card, { className: 'mini-wagon' })}</span>
        <span class="pay-name">${esc(cardLabel(card))}<small>${available} disponibili</small></span>
        <div class="stepper">
          <button class="stepper-btn" data-action="tunnel-dec" data-card="${card}" ${amount === 0 ? 'disabled' : ''} aria-label="Rimuovi ${esc(cardLabel(card))}">${icon('minus', 14)}</button>
          <b>${amount}</b>
          <button class="stepper-btn" data-action="tunnel-inc" data-card="${card}" ${plusDisabled ? 'disabled' : ''} aria-label="Aggiungi ${esc(cardLabel(card))}">${icon('plus', 14)}</button>
        </div>
      </div>`;
    })
    .join('');

  const controls = view.canAct
    ? `<div class="pay-list">${rows || '<p class="empty-hand">Non hai le carte necessarie per completare la galleria.</p>'}</div>
       <p class="modal-note">${icon('info', 14)}<span>Servono carte ${baseLabel} o locomotive. Se rinunci, le carte base restano in mano e il turno termina.</span></p>`
    : `<p class="tunnel-wait">${icon('clock', 16)} In attesa di ${esc(actor?.name ?? 'un giocatore')}…</p>`;

  const body = `<div class="pay-route">
      <div class="pay-route-main">
        <span class="route-pill" style="--c:${COLOR_HEX[route.color]}">Galleria</span>
        <h3>${esc(cityName(view, route.a))} ${icon('arrowRight', 17)} ${esc(cityName(view, route.b))}</h3>
        <p>${route.length} ${plural(route.length, 'vagone', 'vagoni')} · pagamento base già scelto</p>
      </div>
      <div class="tunnel-revealed" aria-label="Carte rivelate dalla galleria">${revealed || '<span class="tunnel-empty">Mazzo esaurito</span>'}</div>
    </div>
    <div class="tunnel-cost">
      <span>Carte rivelate</span>
      <b>${pending.revealed.length}</b>
      <span>da pagare in più</span>
      <strong>${pending.extraNeeded}</strong>
    </div>
    ${reserved}
    ${controls}`;

  const footer = view.canAct
    ? `<span class="selection-count"><b>${total}</b> / ${pending.extraNeeded} carte ${validation.ok ? icon('check', 14) : ''}</span>
       <div class="sheet-actions">
         <button class="btn btn--quiet" data-action="tunnel-abandon">Rinuncia</button>
         <button class="btn btn--primary" data-action="tunnel-pay" ${validation.ok ? '' : 'disabled'}>Paga ${pending.extraNeeded} ${plural(pending.extraNeeded, 'carta', 'carte')}</button>
       </div>`
    : '';

  return modalShell({
    title: 'Galleria',
    eyebrow: 'Carte rivelate',
    body,
    footer,
    tone: 'payment',
    close: false,
  });
}

function resultsModal(ctx, vc) {
  const view = vc.view;
  const results = view?.results;
  if (!results) return '';
  const def = defOf(view);
  const usesStations = Boolean(def.rules.stations);
  const europeTieBreak = def.rules.tieBreak === 'europe';
  const networkFor = (playerId) => {
    const network = new Map();
    for (const route of def.routes) {
      if (view.routes[route.id] !== playerId) continue;
      if (!network.has(route.a)) network.set(route.a, []);
      if (!network.has(route.b)) network.set(route.b, []);
      network.get(route.a).push(route.b);
      network.get(route.b).push(route.a);
    }
    return network;
  };
  const connected = (network, from, to) => {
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
  };

  const sorted = [...results.players].sort(
    (a, b) =>
      b.finalScore - a.finalScore ||
      b.completedCount - a.completedCount ||
      (europeTieBreak ? a.stationsUsed - b.stationsUsed : 0) ||
      b.longestPath - a.longestPath,
  );
  const winnerNames = results.winners.map((id) => sorted.find((p) => p.id === id)?.name).filter(Boolean);
  const title =
    winnerNames.length === 1
      ? `${esc(winnerNames[0])} vince!`
      : `Vittoria condivisa: ${winnerNames.map(esc).join(' e ')}`;
  const rows = sorted
    .map((result, index) => {
      const player = playerOf(view, result.id);
      const isWinner = results.winners.includes(result.id);
      const ownNetwork = networkFor(result.id);
      const ticketList = result.tickets
        .map((ticket) => {
          const viaStation =
            usesStations && ticket.completed && !connected(ownNetwork, ticket.from, ticket.to);
          return `<li class="result-ticket ${ticket.completed ? 'is-ok' : 'is-ko'}">
            <span>${icon(ticket.completed ? 'check' : 'close', 13)}</span>
            <span>${esc(cityName(view, ticket.from))} → ${esc(cityName(view, ticket.to))}</span>
            ${viaStation ? `<span class="result-ticket-station" title="Completato grazie a una stazione">${icon('home', 11)} stazione</span>` : ''}
            <b>${ticket.completed ? '+' : '−'}${ticket.points}</b>
          </li>`;
        })
        .join('');
      const borrowedRows = (result.borrowed ?? [])
        .map((borrow) => {
          const route = def.routeById(borrow.routeId);
          const station = def.cityById(borrow.stationCityId);
          if (!route) return '';
          return `<li class="result-borrow">${icon('home', 12)} <span>${esc(
            station?.name ?? borrow.stationCityId,
          )} · ${esc(cityName(view, route.a))} → ${esc(cityName(view, route.b))}</span></li>`;
        })
        .filter(Boolean)
        .join('');
      const stationChips = usesStations
        ? `<span>Stazioni non usate <b>+${result.stationBonus}</b></span>
           <span>Stazioni usate <b>${result.stationsUsed}</b></span>`
        : '';
      return `<article class="result-row ${isWinner ? 'is-winner' : ''}" style="--pc:${playerColor(player)}">
        <header class="result-head">
          <span class="result-place">${index + 1}</span>
          <span class="player-dot">${icon('train', 15)}</span>
          <div class="result-name">
            <h3>${esc(result.name)} ${isWinner ? icon('crown', 15) : ''}</h3>
            <p>${result.completedCount} ${plural(result.completedCount, 'biglietto completato', 'biglietti completati')} · percorso ${result.longestPath}${usesStations ? ` · ${result.stationsUsed} ${plural(result.stationsUsed, 'stazione usata', 'stazioni usate')}` : ''}</p>
          </div>
          <strong class="result-total">${result.finalScore}</strong>
        </header>
        <div class="result-breakdown">
          <span>Tratte <b>${result.routePoints}</b></span>
          <span>Biglietti <b>${result.ticketPoints >= 0 ? '+' : ''}${result.ticketPoints}</b></span>
          <span>Percorso più lungo <b>+${result.longestBonus}</b></span>
          ${stationChips}
        </div>
        ${usesStations
          ? `<div class="result-stations">
              <span class="result-stations-title">${icon('home', 13)} Stazioni</span>
              <span>Non usate <b>+${result.stationBonus}</b></span>
              <span>Prese in prestito <b>${result.borrowed?.length ?? 0}</b></span>
            </div>`
          : ''}
        <details class="result-tickets">
          <summary>Biglietti (${result.tickets.length})</summary>
          <ul>${ticketList || '<li class="result-ticket">Nessun biglietto.</li>'}</ul>
        </details>
        ${borrowedRows ? `<details class="result-tickets result-borrowed">
          <summary>Tratte prese in prestito (${result.borrowed.length})</summary>
          <ul>${borrowedRows}</ul>
        </details>` : ''}
      </article>`;
    })
    .join('');

  const footer = `<div class="sheet-actions">
      ${vc.local
        ? `<button class="btn btn--quiet" data-action="exit-local">Torna alla home</button>
           <button class="btn btn--primary" data-action="new-local" data-autofocus>Nuova partita</button>`
        : `<button class="btn btn--quiet" data-action="leave-room">Torna alla home</button>
           <button class="btn btn--primary" data-action="close-modal" data-autofocus>Chiudi</button>`}
    </div>`;

  return modalShell({
    title,
    eyebrow: 'Risultati finali',
    body: `<div class="podium-note">${icon('trophy', 17)} ${winnerNames.length === 1
      ? 'Il viaggio più redditizio è stato completato.'
      : 'Più viaggiatori arrivano primi: la vittoria è condivisa.'}</div>
      <div class="results-list">${rows}</div>`,
    footer,
    wide: true,
    tone: 'results',
  });
}

const USA_RULES = `<div class="rules-copy">
  <section>
    <h3>Obiettivo</h3>
    <p>Collega le città dei tuoi biglietti destinazione e costruisci la rete ferroviaria più redditizia. Il punteggio finale somma i punti delle tratte, i biglietti completati (e sottrae quelli mancati) e il bonus per il percorso continuo più lungo.</p>
  </section>
  <section>
    <h3>Preparazione</h3>
    <ul>
      <li>Ogni giocatore parte con <b>45 vagoni</b> del proprio colore e <b>4 carte treno</b>.</li>
      <li>Si pescano <b>3 biglietti destinazione</b>: se ne tengono almeno <b>2</b>; gli scarti tornano in fondo al mazzo.</li>
      <li>Cinque carte treno restano scoperte. Se ci sono <b>3 locomotive scoperte</b>, vengono subito scartate tutte e cinque e rimpiazzate.</li>
    </ul>
  </section>
  <section>
    <h3>Il turno</h3>
    <p>Scegli <b>una</b> delle tre azioni:</p>
    <ul>
      <li><b>Pescare 2 carte treno</b> — dal mazzo o tra quelle scoperte. Una locomotiva scoperta vale da sola il turno e può essere presa solo come prima carta.</li>
      <li><b>Pescare 3 biglietti destinazione</b> — se ne tiene almeno <b>1</b>; gli altri tornano in fondo al mazzo.</li>
      <li><b>Occupare una tratta</b> — paga il numero di carte indicato dal numero di vagoni, usando il colore della tratta o locomotive. Una tratta grigia accetta un solo colore (più locomotive).</li>
    </ul>
  </section>
  <section>
    <h3>Tratte doppie</h3>
    <p>Con <b>2–3 giocatori</b> si può usare solo una delle due tratte parallele. Con <b>4–5 giocatori</b> sono entrambe disponibili, ma mai entrambe allo stesso giocatore.</p>
  </section>
  <section>
    <h3>Punti delle tratte</h3>
    <div class="rules-table">
      <span>1 vagone <b>1</b></span><span>2 vagoni <b>2</b></span><span>3 vagoni <b>4</b></span>
      <span>4 vagoni <b>7</b></span><span>5 vagoni <b>10</b></span><span>6 vagoni <b>15</b></span>
    </div>
  </section>
  <section>
    <h3>Fine della partita</h3>
    <p>Quando un giocatore termina il proprio turno con <b>2 vagoni o meno</b>, scatta l'ultimo giro: tutti, compreso chi l'ha fatto partire, giocano ancora una volta. Poi si contano i biglietti e il <b>percorso continuo più lungo</b> (10 punti; in caso di parità li ricevono tutti i pari merito). Il percorso può passare più volte dalla stessa città ma non riusare la stessa tratta.</p>
    <p>A parità di punti vince chi ha completato più biglietti. Se restano pari, decide il percorso più lungo. In caso di ulteriore parità la vittoria è condivisa.</p>
  </section>
  <section>
    <h3>Privacy e partite locali</h3>
    <p>In locale il gioco mostra una schermata di passaggio tra i turni, così ogni giocatore può vedere la propria mano senza svelarla. Puoi disattivarla dal menu della partita.</p>
  </section>
</div>`;

const EUROPE_RULES = `<div class="rules-copy">
  <section>
    <h3>Obiettivo</h3>
    <p>Collega le destinazioni del tuo biglietto e costruisci la rete più redditizia d'Europa. Somma i punti delle tratte, i biglietti completati (sottraendo quelli mancati), il percorso più lungo e le stazioni non usate.</p>
  </section>
  <section>
    <h3>Preparazione</h3>
    <ul>
      <li>Ogni giocatore riceve <b>45 vagoni</b>, <b>4 carte treno</b> e <b>3 stazioni</b>.</li>
      <li>Si pescano <b>1 biglietto lungo e 3 biglietti normali</b>: se ne tengono almeno <b>2</b>. I biglietti scartati vengono rimossi dal gioco.</li>
      <li>Cinque carte restano scoperte; con <b>3 locomotive scoperte</b> vengono scartate e rimpiazzate.</li>
    </ul>
  </section>
  <section>
    <h3>Il turno</h3>
    <ul>
      <li><b>Pescare 2 carte treno</b> — dal mazzo o tra quelle scoperte; una locomotiva scoperta chiude il turno e va presa come prima carta.</li>
      <li><b>Pescare 3 biglietti destinazione</b> — se ne tiene almeno <b>1</b>.</li>
      <li><b>Occupare una tratta</b> — paga il numero di vagoni indicato. Una tratta grigia accetta un solo colore, più locomotive.</li>
      <li><b>Costruire una stazione</b> — in una città libera, pagando <b>1, 2 o 3 carte</b> a seconda della stazione (la prima costa 1, poi 2, poi 3).</li>
    </ul>
  </section>
  <section>
    <h3>Traghetti</h3>
    <p>I simboli locomotiva sul percorso sono <b>obbligatori</b>: vanno pagati con locomotive vere. Gli spazi restanti seguono il colore della tratta o, se grigia, un solo colore.</p>
  </section>
  <section>
    <h3>Gallerie</h3>
    <p>Dopo aver scelto il pagamento base si rivelano <b>3 carte</b>. Per ogni carta del colore base (o locomotiva) serve una carta in più dello stesso colore o una locomotiva. Puoi pagare l'extra e completare la tratta, oppure <b>rinunciare</b>: le carte base restano in mano e il turno finisce.</p>
  </section>
  <section>
    <h3>Stazioni</h3>
    <p>Una stazione permette di usare una tratta avversaria che tocca la sua città. Ogni tratta presa in prestito richiede una stazione; la stazione non può essere riusata per un'altra tratta. A fine partita ogni stazione <b>non usata vale +4 punti</b>; ogni stazione usata non dà bonus.</p>
  </section>
  <section>
    <h3>Tratte doppie</h3>
    <p>Con <b>2–3 giocatori</b> si usa una sola tratta parallela. Con <b>4–5 giocatori</b> sono entrambe disponibili, ma mai entrambe allo stesso giocatore.</p>
  </section>
  <section>
    <h3>Punti delle tratte</h3>
    <div class="rules-table">
      <span>1 vagone <b>1</b></span><span>2 vagoni <b>2</b></span><span>3 vagoni <b>4</b></span>
      <span>4 vagoni <b>7</b></span><span>5 vagoni <b>10</b></span><span>6 vagoni <b>15</b></span>
    </div>
  </section>
  <section>
    <h3>Fine della partita</h3>
    <p>Quando un giocatore termina il turno con <b>2 vagoni o meno</b> scatta l'ultimo giro. Si sommano tratte, biglietti, bonus stazioni e <b>percorso più lungo</b> (10 punti, condiviso in caso di parità).</p>
    <p>Spareggio: più biglietti completati, poi <b>meno stazioni usate</b>, poi percorso più lungo. Se resta la parità, la vittoria è condivisa.</p>
  </section>
</div>`;

function rulesModal(ctx, vc) {
  const active =
    ctx.rulesTab === 'europe' || ctx.rulesTab === 'usa'
      ? ctx.rulesTab
      : vc?.view?.game ?? 'usa';
  const tab = active === 'europe' ? 'europe' : 'usa';
  return modalShell({
    title: 'Come si gioca',
    eyebrow: `Regole classiche · ${tab === 'europe' ? 'Europa' : 'USA'}`,
    body: `<div class="rules-tabs" role="tablist" aria-label="Regolamento">
      <button class="rules-tab ${tab === 'usa' ? 'is-active' : ''}" data-action="rules-tab" data-tab="usa" role="tab" aria-selected="${tab === 'usa'}">Stati Uniti</button>
      <button class="rules-tab ${tab === 'europe' ? 'is-active' : ''}" data-action="rules-tab" data-tab="europe" role="tab" aria-selected="${tab === 'europe'}">Europa</button>
    </div>
    ${tab === 'europe' ? EUROPE_RULES : USA_RULES}`,
    footer: `<button class="btn btn--primary" data-action="close-modal" data-autofocus>Ho capito</button>`,
    wide: true,
  });
}

function confirmModal(ctx) {
  const modal = ctx.modal;
  return modalShell({
    title: esc(modal.title),
    eyebrow: 'Conferma',
    body: `<p class="confirm-copy">${esc(modal.message)}</p>`,
    footer: `<div class="sheet-actions">
      <button class="btn btn--quiet" data-action="close-modal">Annulla</button>
      <button class="btn ${modal.danger ? 'btn--danger' : 'btn--primary'}" data-action="${modal.confirmAction}" data-autofocus>${esc(modal.confirmLabel ?? 'Conferma')}</button>
    </div>`,
  });
}

export function renderModal(ctx, vc) {
  const modal = ctx.modal;
  if (!modal) return '';
  if (modal.type === 'rules') return rulesModal(ctx, vc);
  if (modal.type === 'confirm') return confirmModal(ctx);
  if (modal.type === 'tickets') return '';
  if (modal.type === 'tunnel') return tunnelModal(ctx, vc);
  if (modal.type === 'my-tickets') return myTicketsModal(ctx, vc);
  if (modal.type === 'results') return resultsModal(ctx, vc);
  return '';
}

export function defaultTicketSelection(view) {
  const initial = view.phase === 'setup';
  const tickets = initial ? view.you?.initialOptions ?? [] : view.you?.pendingTickets ?? [];
  return tickets.map((ticket) => ticket.id);
}

export function defaultPaymentSelection(route, hand) {
  const suggested = suggestPayment(route, hand);
  const selection = {};
  for (const card of suggested ?? []) selection[card] = (selection[card] ?? 0) + 1;
  return selection;
}
