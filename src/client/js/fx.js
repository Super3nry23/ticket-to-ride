// Animazioni a schermo: cattura gli ancoraggi prima del re-render e riproduce
// i cue come fantasmi sopra il tabellone. Solo DOM e Web Animations API.

import { COLOR_NAMES, cityById } from '../../engine/data.js';
import { cardArtMarkup } from './card-art.js';
import { playSound, soundForCues } from './sound.js';

// Nomi femminili per parlare di "carta" (il nome sulla carta resta "Rosso").
const CARD_FEMININE = {
  purple: 'viola',
  white: 'bianca',
  blue: 'blu',
  yellow: 'gialla',
  orange: 'arancione',
  black: 'nera',
  red: 'rossa',
  green: 'verde',
  locomotive: 'locomotiva',
  grey: 'grigia',
};

const GHOST_COLORS = {
  purple: '#ad7fe0',
  white: '#f7f0df',
  blue: '#5cb2f2',
  yellow: '#f4cf5b',
  orange: '#f19a58',
  black: '#4a4d4b',
  red: '#f0685c',
  green: '#6ccf84',
  locomotive: '#f2c75a',
  deck: '#e2b34a',
};

const MAX_GHOSTS = 8;

let layer = null;
let stage = null;
let banner = null;
let bannerQueue = [];
let bannerTimer = null;

const copyRect = (rect) => ({
  left: rect.left,
  top: rect.top,
  width: rect.width,
  height: rect.height,
});

export function captureAnchors(root) {
  if (!root) return { deck: null, hand: null, tickets: null, market: [], players: new Map(), scores: new Map() };
  const one = (selector) => {
    const el = root.querySelector(selector);
    return el ? copyRect(el.getBoundingClientRect()) : null;
  };
  const market = [...root.querySelectorAll('[data-fx^="market-"]')].map((el) => ({
    index: Number(el.dataset.fx.split('-')[1]),
    rect: copyRect(el.getBoundingClientRect()),
  }));
  const players = new Map();
  for (const el of root.querySelectorAll('[data-fx^="player-"]')) {
    players.set(el.dataset.fx.slice('player-'.length), copyRect(el.getBoundingClientRect()));
  }
  const scores = new Map();
  for (const el of root.querySelectorAll('[data-fx^="score-"]')) {
    scores.set(el.dataset.fx.slice('score-'.length), copyRect(el.getBoundingClientRect()));
  }
  return {
    deck: one('[data-fx="deck"]'),
    hand: one('[data-fx="hand"]'),
    tickets: one('[data-fx="tickets"]'),
    market,
    players,
    scores,
  };
}

export function initFx() {
  ensureLayer();
}

function ensureLayer() {
  if (layer?.isConnected) return;
  layer = document.createElement('div');
  layer.id = 'fx-layer';
  stage = document.createElement('div');
  stage.className = 'fx-stage';
  stage.setAttribute('aria-hidden', 'true');
  banner = document.createElement('div');
  banner.className = 'fx-banner';
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');
  banner.setAttribute('aria-atomic', 'true');
  layer.append(stage, banner);
  document.body.append(layer);
}

function nextBanner() {
  if (!banner || bannerTimer) return;
  const text = bannerQueue.shift();
  if (!text) return;
  banner.textContent = text;
  banner.classList.add('is-visible');
  bannerTimer = setTimeout(() => {
    banner.classList.remove('is-visible');
    bannerTimer = setTimeout(() => {
      bannerTimer = null;
      nextBanner();
    }, 180);
  }, 950);
}

function say(text) {
  if (!text) return;
  ensureLayer();
  bannerQueue.push(text);
  if (bannerQueue.length > 4) bannerQueue = bannerQueue.slice(-4);
  nextBanner();
}

function spawnGhost(from, to, color, reduced, card = null) {
  if (reduced || !from || !to) return;
  ensureLayer();
  if (stage.children.length >= MAX_GHOSTS) return;
  const ghost = document.createElement('span');
  ghost.className = 'fx-ghost';
  ghost.style.setProperty('--ghost', color);
  if (card) {
    ghost.classList.add('is-face', `card--${card}`);
    ghost.innerHTML = `${cardArtMarkup(card)}<span class="fx-ghost-name">${COLOR_NAMES[card] ?? card}</span>`;
  } else {
    ghost.classList.add('is-back');
  }
  ghost.style.left = `${from.left + from.width / 2 - 34}px`;
  ghost.style.top = `${from.top + from.height / 2 - 45}px`;
  stage.append(ghost);
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const animation = ghost.animate(
    [
      { transform: 'translate(0, 0) scale(0.44) rotate(-12deg)', opacity: 0 },
      { transform: 'translate(0, -18px) scale(1.2) rotate(0deg)', opacity: 1, offset: 0.1 },
      { transform: 'translate(0, -18px) scale(1.2) rotate(0deg)', opacity: 1, offset: 0.42 },
      {
        transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 38}px) scale(1.06) rotate(2deg)`,
        opacity: 1,
        offset: 0.68,
      },
      { transform: `translate(${dx}px, ${dy}px) scale(0.66) rotate(7deg)`, opacity: 0 },
    ],
    { duration: 1050, easing: 'cubic-bezier(.18, .86, .28, 1)' },
  );
  const done = () => ghost.remove();
  animation.finished.then(done).catch(done);
}

function arriveInHand(root, card, reduced) {
  if (reduced || !card) return;
  setTimeout(() => {
    const tile = root?.querySelector(`.hand-row .card--${card}`);
    if (!tile) return;
    tile.classList.add('fx-arrive');
    setTimeout(() => tile.classList.remove('fx-arrive'), 1000);
  }, 800);
}

function spawnFloat(rect, text, reduced) {
  if (reduced || !rect) return;
  ensureLayer();
  if (stage.children.length >= MAX_GHOSTS) return;
  const float = document.createElement('span');
  float.className = 'fx-float';
  float.textContent = text;
  float.style.left = `${rect.left + rect.width / 2}px`;
  float.style.top = `${rect.top}px`;
  stage.append(float);
  const animation = float.animate(
    [
      { transform: 'translate(-50%, 4px)', opacity: 0 },
      { transform: 'translate(-50%, -8px)', opacity: 1, offset: 0.3 },
      { transform: 'translate(-50%, -34px)', opacity: 0 },
    ],
    { duration: 900, easing: 'ease-out' },
  );
  const done = () => float.remove();
  animation.finished.then(done).catch(done);
}

function pulseReview(root, routeId) {
  const route = root?.querySelector(`.route[data-route-id="${routeId}"]`);
  if (!route) return;
  route.classList.add('is-claiming');
  [...route.querySelectorAll('.car')].forEach((car, index) => {
    car.style.setProperty('--i', String(index));
  });
  setTimeout(() => route.classList.remove('is-claiming'), 700);
}

function flipSlot(root, index) {
  const slot = root?.querySelector(`[data-fx="market-${index}"]`);
  if (!slot) return;
  slot.classList.add('fx-flip');
  setTimeout(() => slot.classList.remove('fx-flip'), 560);
}

function markTurn(root, playerId) {
  const row = root?.querySelector(`[data-fx="player-${playerId}"]`);
  if (!row) return;
  row.classList.add('fx-turn');
  setTimeout(() => row.classList.remove('fx-turn'), 650);
}

function pulseTickets(root) {
  const target = root?.querySelector('[data-fx="tickets"]');
  if (!target) return;
  target.classList.add('fx-tickets');
  setTimeout(() => target.classList.remove('fx-tickets'), 800);
}

// Destinazione completata: il biglietto si illumina e una piccola pioggia di
// scintille parte dal chip. Il cue arriva solo al giocatore interessato, quindi
// la celebrazione non rivela nulla agli avversari.
function celebrateTicket(root, cue, reduced) {
  const chip = root?.querySelector(`.ticket-chip[data-ticket-id="${cue.ticketId}"]`);
  if (chip) {
    chip.classList.add('fx-complete');
    setTimeout(() => chip.classList.remove('fx-complete'), 1600);
  }
  if (reduced) return;
  ensureLayer();
  const target = chip ?? root?.querySelector('[data-fx="tickets"]');
  const from = target ? copyRect(target.getBoundingClientRect()) : null;
  if (!from || !stage) return;
  const count = 12;
  for (let i = 0; i < count; i += 1) {
    const spark = document.createElement('span');
    spark.className = 'fx-spark';
    spark.style.left = `${from.left + from.width / 2}px`;
    spark.style.top = `${from.top + from.height / 2}px`;
    stage.append(spark);
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const distance = 42 + Math.random() * 54;
    const animation = spark.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0.4)', opacity: 0 },
        { opacity: 1, offset: 0.18 },
        {
          transform: `translate(calc(-50% + ${Math.cos(angle) * distance}px), calc(-50% + ${Math.sin(angle) * distance}px)) scale(1)`,
          opacity: 0,
        },
      ],
      { duration: 900 + Math.random() * 260, easing: 'cubic-bezier(.2, .8, .3, 1)' },
    );
    const done = () => spark.remove();
    animation.finished.then(done).catch(done);
  }
}

const cityLabel = (id) => cityById(id)?.name ?? id;

function whoIs(cue, names, veiled) {
  if (cue.actorIsYou && !veiled) return null;
  return names?.[cue.playerId] ?? 'Un giocatore';
}

function colorName(card) {
  return CARD_FEMININE[card] ?? COLOR_NAMES[card]?.toLowerCase() ?? card;
}

export function cueMessages(cues, names = {}, { veiled = false, cityName = cityLabel } = {}) {
  const messages = [];
  for (const cue of cues) {
    if (cue.type === 'draw-deck') {
      const who = whoIs(cue, names, veiled);
      const many = cue.count > 1 ? `${cue.count} carte coperte` : 'una carta coperta';
      if (!who && !veiled && cue.card) {
        messages.push(`Peschi una carta ${colorName(cue.card)} coperta`);
      } else {
        messages.push(who ? `${who} pesca ${many}` : `Peschi ${many}`);
      }
    } else if (cue.type === 'draw-faceup') {
      const who = whoIs(cue, names, veiled);
      const card = colorName(cue.card);
      messages.push(who ? `${who} prende una carta ${card} scoperta` : `Prendi una carta ${card} scoperta`);
    } else if (cue.type === 'draw-tickets') {
      const who = whoIs(cue, names, veiled);
      messages.push(who ? `${who} pesca biglietti` : 'Peschi biglietti destinazione');
    } else if (cue.type === 'claim') {
      const who = whoIs(cue, names, veiled);
      messages.push(who ? `${who} occupa una tratta` : 'Occupi una tratta');
    } else if (cue.type === 'ticket-complete' && !veiled) {
      messages.push(
        `Destinazione completata: ${cityName(cue.from)} → ${cityName(cue.to)} · +${cue.points} pt`,
      );
    } else if (cue.type === 'tickets-open') {
      messages.push('Scegli i biglietti da tenere');
    } else if (cue.type === 'final-round') {
      messages.push('Ultimo giro!');
    } else if (cue.type === 'game-over') {
      messages.push('Partita conclusa');
    }
  }
  const turn = cues.find((cue) => cue.type === 'turn');
  if (turn) messages.push(`Tocca a ${names[turn.to] ?? 'un giocatore'}`);
  // Se la mossa ha completato una destinazione, il banner importante è quello
  // del completamento: non farlo aspettare dietro al generico "occupa tratta".
  const completed = cues.some((cue) => cue.type === 'ticket-complete');
  const visible = completed && !veiled
    ? messages.filter((message) => !message.includes('occupa una tratta'))
    : messages;
  return visible.slice(-2);
}

function cardTarget(root, card, fallback) {
  if (!card) return fallback;
  const tile = root?.querySelector(`.hand-row .card--${card}`);
  return tile ? copyRect(tile.getBoundingClientRect()) : fallback;
}

export function playCues(cues, anchors, options = {}) {
  if (!Array.isArray(cues) || cues.length === 0) return;
  const { root, names = {}, reducedMotion = false, veiled = false, cityName } = options;
  const sound = soundForCues(cues);
  if (sound) playSound(sound);
  const hand = anchors?.hand ?? anchors?.deck ?? null;
  const drawnSlots = new Set(
    cues.filter((cue) => cue.type === 'draw-faceup').map((cue) => cue.index),
  );
  for (const cue of cues) {
    if (cue.type === 'draw-deck') {
      const target = cue.actorIsYou ? hand : anchors?.players?.get(cue.playerId) ?? hand;
      const known = !veiled && cue.actorIsYou ? cue.card ?? null : null;
      const arrival = known ? cardTarget(root, known, target) : target;
      spawnGhost(anchors?.deck, arrival, GHOST_COLORS[known] ?? GHOST_COLORS.deck, reducedMotion, known);
      arriveInHand(root, known, reducedMotion);
    } else if (cue.type === 'draw-faceup') {
      const source = anchors?.market?.find((slot) => slot.index === cue.index)?.rect ?? anchors?.deck;
      const target = cue.actorIsYou ? hand : anchors?.players?.get(cue.playerId) ?? hand;
      const arrival = cue.actorIsYou ? cardTarget(root, cue.card, target) : target;
      spawnGhost(source, arrival, GHOST_COLORS[cue.card] ?? GHOST_COLORS.deck, reducedMotion, cue.card);
      flipSlot(root, cue.index);
      if (cue.actorIsYou) arriveInHand(root, cue.card, reducedMotion);
    } else if (cue.type === 'market-refill' && !drawnSlots.has(cue.index)) {
      const slot = root?.querySelector(`[data-fx="market-${cue.index}"]`);
      if (slot) slot.classList.add('fx-flip');
      setTimeout(() => slot?.classList.remove('fx-flip'), 700);
    } else if (cue.type === 'claim') {
      pulseReview(root, cue.routeId);
    } else if (cue.type === 'ticket-complete') {
      celebrateTicket(root, cue, reducedMotion);
    } else if (cue.type === 'turn') {
      markTurn(root, cue.to);
    } else if (cue.type === 'score' && cue.delta > 0) {
      spawnFloat(anchors?.scores?.get(cue.playerId), `+${cue.delta}`, reducedMotion);
    } else if (cue.type === 'tickets-open') {
      pulseTickets(root);
    }
  }
  for (const text of cueMessages(cues, names, { veiled, cityName })) say(text);
}
