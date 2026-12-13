import puppeteer from 'puppeteer-core';

const BASE = process.env.TTR_BASE_URL ?? 'http://localhost:3000';

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});

const page = await browser.newPage();
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
});
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('requestfailed', (req) => errors.push(`requestfailed: ${req.url()} ${req.failure()?.errorText}`));

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const report = { errors, steps: [] };
const failures = [];

async function revealIfNeeded() {
  if (await page.$('.privacy-veil')) {
    await page.click('[data-action="reveal"]');
    await wait(350);
    return true;
  }
  return false;
}

async function ticketStep() {
  if (!(await page.$('[data-action="ticket-confirm"]'))) return false;
  const minText = await page.$eval('.selection-count', (el) => el.textContent.replace(/\s+/g, ' ').trim());
  const tickets = await page.$$eval('.ticket-card', (els) =>
    els.map((el) => el.textContent.replace(/\s+/g, ' ').trim()),
  );
  const faces = await page.$$eval('.ticket-card .ticket-card-face', (els) => els.length);
  const selected = await page.$$eval('.ticket-card.is-selected', (els) => els.length);
  const markers = await page.$$eval('.ticket-layer .tline', (els) => els.length);
  const strip = Boolean(await page.$('.ticket-strip'));
  const hasModal = await page.evaluate(() => document.body.classList.contains('has-modal'));
  const mapClear = await page.evaluate(() => {
    const board = document.querySelector('.board-scroll')?.getBoundingClientRect();
    const stripBox = document.querySelector('.ticket-strip')?.getBoundingClientRect();
    if (!board || !stripBox) return false;
    return stripBox.top >= board.bottom - 1;
  });
  const min = Number(minText.match(/minimo (\d+)/)?.[1] ?? 2);
  const uncheck = async (count) => {
    for (let index = 0; index < count; index++) {
      const el = await page.$('.ticket-card.is-selected');
      if (!el) break;
      await el.click();
      await wait(120);
    }
  };
  await uncheck(tickets.length - min + 1);
  const belowMinDisabled = await page.$eval('[data-action="ticket-confirm"]', (el) => el.disabled);
  const belowMinCount = await page.$eval('.selection-count b', (el) => el.textContent.trim());
  const free = await page.$('.ticket-card:not(.is-selected)');
  if (free) await free.click();
  await wait(150);
  const confirmEnabledAgain = await page.$eval('[data-action="ticket-confirm"]', (el) => !el.disabled);
  await page.click('[data-action="ticket-confirm"]');
  await wait(450);
  return { minText, tickets, faces, selected, markers, strip, hasModal, mapClear, belowMinDisabled, belowMinCount, confirmEnabledAgain };
}

await page.goto(`${BASE}/?nosw`, { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle0' });
await page.evaluate(() => document.fonts.ready);
await wait(500);
report.home = await page.evaluate(() => ({
  heroCards: document.querySelectorAll('.hero-card').length,
  heroArt: document.querySelectorAll('.hero-card .card-wagon').length,
  heroNames: [...document.querySelectorAll('.hero-card .card-name')].map((el) => el.textContent.trim()),
  roomsPanel: Boolean(document.querySelector('[data-room-list]')),
  roomRows: document.querySelectorAll('.room-row').length,
  roomEmpty: document.querySelector('.room-empty')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
  soundPressed: document.querySelector('.sound-toggle')?.getAttribute('aria-pressed'),
  overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
}));
if (report.home.heroCards !== 3) failures.push(`home hero cards: ${report.home.heroCards}`);
if (report.home.heroArt !== 3) failures.push(`home hero card art: ${report.home.heroArt}`);
if (!report.home.roomsPanel) failures.push('home has no open-room list');
if (report.home.roomRows === 0 && !report.home.roomEmpty) failures.push('home room list is blank');
if (report.home.soundPressed !== 'true') failures.push('sound is not enabled by default');
if (report.home.overflow) failures.push('home overflows horizontally');
await page.screenshot({ path: '/tmp/opencode/ttr-home.png', fullPage: true });

await page.click('[data-action="toggle-sound"]');
await wait(200);
const soundOff = await page.evaluate(() => ({
  pressed: document.querySelector('.sound-toggle')?.getAttribute('aria-pressed'),
  stored: localStorage.getItem('ttr:sound:v1'),
}));
await page.click('[data-action="toggle-sound"]');
await wait(200);
const soundOn = await page.evaluate(() => ({
  pressed: document.querySelector('.sound-toggle')?.getAttribute('aria-pressed'),
  stored: localStorage.getItem('ttr:sound:v1'),
}));
report.steps.push({ step: 'home-controls', soundOff, soundOn, roomRows: report.home.roomRows });
if (soundOff.pressed !== 'false' || soundOff.stored !== 'off') failures.push(`sound off failed: ${JSON.stringify(soundOff)}`);
if (soundOn.pressed !== 'true' || soundOn.stored !== 'on') failures.push(`sound on failed: ${JSON.stringify(soundOn)}`);

const volumeBefore = await page.evaluate(() => ({
  value: document.querySelector('[data-sound-volume]')?.value,
  max: document.querySelector('[data-sound-volume]')?.max,
  stored: localStorage.getItem('ttr:volume:v2'),
}));
await page.evaluate(() => {
  const slider = document.querySelector('[data-sound-volume]');
  slider.value = '40';
  slider.dispatchEvent(new Event('input', { bubbles: true }));
});
await wait(150);
const volumeAfter = await page.evaluate(() => ({
  value: document.querySelector('[data-sound-volume]')?.value,
  stored: localStorage.getItem('ttr:volume:v2'),
  title: document.querySelector('[data-sound-volume]')?.title,
}));
await page.evaluate(() => {
  const slider = document.querySelector('[data-sound-volume]');
  slider.value = '100';
  slider.dispatchEvent(new Event('input', { bubbles: true }));
});
await wait(150);
report.steps.push({ step: 'home-volume', volumeBefore, volumeAfter });
if (volumeBefore.value !== '100' || volumeBefore.max !== '100') {
  failures.push(`volume should start at its maximum: ${JSON.stringify(volumeBefore)}`);
}
if (volumeAfter.stored !== '40' || volumeAfter.value !== '40') {
  failures.push(`volume slider did not persist: ${JSON.stringify(volumeAfter)}`);
}
if (!volumeAfter.title?.includes('40%')) failures.push('volume slider has no accessible label update');

await page.evaluate(() => {
  window.__ttrOscillators = 0;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return;
  const original = AudioCtor.prototype.createOscillator;
  AudioCtor.prototype.createOscillator = function (...args) {
    window.__ttrOscillators += 1;
    return original.apply(this, args);
  };
});

await page.click('[data-action="local-setup"]');
await wait(250);
const inputs = await page.$$('[data-setup-name]');
for (const [index, name] of ['Enrico', 'Anna'].entries()) {
  await inputs[index].click({ clickCount: 3 });
  await inputs[index].type(name);
}
await page.click('form[data-form="start-local"] button[type="submit"]');
await wait(400);

await revealIfNeeded();
report.steps.push({ step: 'tickets-p1', ...(await ticketStep()) });
const stripBehindVeilP2 = Boolean(await page.$('.ticket-strip'));
await revealIfNeeded();
const ticketsP2 = await ticketStep();
if (ticketsP2) ticketsP2.stripBehindVeil = stripBehindVeilP2;
report.steps.push({ step: 'tickets-p2', ...ticketsP2 });
const revealedStart = await revealIfNeeded();
await wait(400);

report.steps.push({
  step: 'playing-start',
  revealedStart,
  actor: await page.$eval('.turn-copy h2', (el) => el.textContent.trim()).catch(() => null),
  status: await page.$eval('.gamebar-status', (el) => el.textContent.replace(/\s+/g, ' ').trim()),
  oscillators: await page.evaluate(() => window.__ttrOscillators ?? 0),
});
if (report.steps.at(-1).oscillators < 1) failures.push('ticket confirmation did not trigger a sound');

// Pescare biglietti è un'azione che consuma il turno: deve chiedere conferma.
const drawState = () =>
  page.evaluate(() => ({
    actor: document.querySelector('.turn-copy h2')?.textContent.trim() ?? null,
    deck: document.querySelector('.tray-sub')?.textContent.replace(/\s+/g, ' ').trim() ?? '',
    pending: Boolean(document.querySelector('[data-action="ticket-confirm"]')),
  }));
const drawBefore = await drawState();
await page.click('[data-action="draw-tickets"]');
await wait(250);
const drawConfirm = await page.evaluate(() => ({
  modal: Boolean(document.querySelector('#modal-root .modal')),
  title: document.querySelector('#modal-root #modal-title')?.textContent.replace(/\s+/g, ' ').trim() ?? '',
  cancel: Boolean(document.querySelector('#modal-root [data-action="close-modal"]')),
  confirm: Boolean(document.querySelector('#modal-root [data-action="confirm-draw-tickets"]')),
  pending: Boolean(document.querySelector('[data-action="ticket-confirm"]')),
}));
report.steps.push({ step: 'draw-tickets-confirm', startup: drawBefore, confirm: drawConfirm });
if (!drawConfirm.modal || !drawConfirm.cancel || !drawConfirm.confirm) {
  failures.push(`draw-tickets did not ask for confirmation: ${JSON.stringify(drawConfirm)}`);
}
if (drawConfirm.pending) failures.push('draw-tickets skipped the confirmation step');
if (drawConfirm.cancel) {
  await page.click('#modal-root .sheet-foot [data-action="close-modal"]');
  await wait(250);
}
const drawAfterCancel = await drawState();
report.steps.push({ step: 'draw-tickets-cancel', state: drawAfterCancel });
if (drawAfterCancel.pending) failures.push('cancelling the confirmation still drew tickets');
if (drawAfterCancel.actor !== drawBefore.actor) failures.push('cancelling the confirmation changed the turn');
if (drawAfterCancel.deck !== drawBefore.deck) failures.push('cancelling the confirmation changed the ticket deck');

await page.click('.menu summary');
await wait(150);
const gameVolume = await page.evaluate(() => ({
  open: document.querySelector('.menu')?.open,
  value: document.querySelector('.menu-volume [data-sound-volume]')?.value,
  label: document.querySelector('[data-volume-value]')?.textContent,
}));
await page.click('.menu summary');
await wait(100);
report.steps.push({ step: 'game-volume', ...gameVolume });
if (!gameVolume.open) failures.push('game menu did not open');
if (gameVolume.value !== '100' || gameVolume.label !== '100%') {
  failures.push(`game volume control lost the setting: ${JSON.stringify(gameVolume)}`);
}

const statChips = await page.$$eval('.player-row:first-child .player-stat', (els) =>
  els.map((el) => ({
    kind: [...el.classList].find((name) => name.startsWith('player-stat--')) ?? null,
    value: el.textContent.trim(),
    title: el.title,
    hasIcon: Boolean(el.querySelector('svg.icon')),
  })),
);
report.steps.push({ step: 'player-stats', statChips });
if (statChips.length !== 3) failures.push(`player stat chips: ${statChips.length}`);
if (statChips.some((chip) => !chip.hasIcon)) failures.push('a player stat chip is missing its icon');
for (const [kind, word] of [
  ['trains', 'vagon'],
  ['cards', 'carte'],
  ['tickets', 'biglietti'],
]) {
  const chip = statChips.find((item) => item.kind === `player-stat--${kind}`);
  if (!chip) failures.push(`missing ${kind} stat chip`);
  else if (!chip.title.toLowerCase().includes(word)) failures.push(`${kind} stat has a vague tooltip: ${chip.title}`);
}

// ---------------- Barra laterale: schede giocatore, biglietti, diario in navbar ----------------
const sidebar = await page.evaluate(() => {
  const players = [...document.querySelectorAll('.players-panel .player-row')];
  const groups = [...document.querySelectorAll('.tickets-panel .tgroup')].map((group) => ({
    label: group.querySelector('.tgroup-head span')?.textContent.trim() ?? '',
    count: group.querySelector('.tgroup-head b')?.textContent.trim() ?? '',
    rows: group.querySelectorAll('.ticket-chip').length,
  }));
  const trigger = document.querySelector('.log-trigger');
  return {
    playerCards: players.length,
    avatars: document.querySelectorAll('.players-panel .player-avatar').length,
    turnBadges: document.querySelectorAll('.players-panel .turn-badge').length,
    youBadges: document.querySelectorAll('.players-panel .you-badge').length,
    scores: document.querySelectorAll('.players-panel .player-score').length,
    meters: document.querySelectorAll('.players-panel .train-meter').length,
    ticketRows: document.querySelectorAll('.tickets-panel .ticket-chip').length,
    arcs: document.querySelectorAll('.tickets-panel .ticket-chip-arc').length,
    groups,
    summary: document.querySelector('.tickets-summary')?.textContent.replace(/\s+/g, ' ').trim() ?? '',
    triggerText: trigger?.textContent.replace(/\s+/g, ' ').trim() ?? '',
    triggerExpanded: trigger?.getAttribute('aria-expanded') ?? null,
    dropdownPresent: Boolean(document.querySelector('.log-dropdown')),
    dropdownHidden: document.querySelector('.log-dropdown')?.hidden ?? null,
    railLogPanel: Boolean(document.querySelector('.rail .log-panel')),
  };
});
report.steps.push({ step: 'sidebar', ...sidebar });
if (sidebar.playerCards !== 2) failures.push(`sidebar player cards: ${sidebar.playerCards}`);
if (sidebar.avatars !== 2) failures.push(`sidebar player avatars: ${sidebar.avatars}`);
if (sidebar.turnBadges < 1) failures.push('sidebar has no turn badge');
if (sidebar.scores !== 2 || sidebar.meters !== 2) {
  failures.push(`sidebar score/meter missing: ${JSON.stringify(sidebar)}`);
}
if (sidebar.ticketRows < 2) failures.push(`sidebar ticket rows: ${sidebar.ticketRows}`);
if (sidebar.arcs !== sidebar.ticketRows) failures.push(`sidebar ticket arcs: ${sidebar.arcs}/${sidebar.ticketRows}`);
if (sidebar.groups.length < 1) failures.push('sidebar tickets are not grouped');
if (!sidebar.groups.some((group) => /da completare/i.test(group.label))) {
  failures.push(`sidebar missing incomplete group: ${JSON.stringify(sidebar.groups)}`);
}
if (!/da fare/i.test(sidebar.summary)) failures.push(`sidebar ticket summary: ${sidebar.summary}`);
if (!sidebar.triggerText.includes('Diario')) failures.push(`sidebar log trigger: ${sidebar.triggerText}`);
if (!sidebar.dropdownPresent || sidebar.dropdownHidden !== true) {
  failures.push(`log dropdown should start closed: ${JSON.stringify(sidebar)}`);
}
if (sidebar.railLogPanel) failures.push('travel log still takes a rail panel');

await page.click('.log-trigger');
await wait(200);
const logOpen = await page.evaluate(() => {
  const bar = document.querySelector('.gamebar')?.getBoundingClientRect();
  const dropdown = document.querySelector('.log-dropdown')?.getBoundingClientRect();
  const trigger = document.querySelector('.log-trigger');
  return {
    open: document.querySelector('.log-dropdown')?.hidden === false,
    expanded: trigger?.getAttribute('aria-expanded') ?? null,
    items: document.querySelectorAll('.log-dropdown .log-item').length,
    withinBar:
      Boolean(bar && dropdown) &&
      dropdown.top >= bar.bottom - 1 &&
      dropdown.left >= 0 &&
      dropdown.right <= window.innerWidth,
  };
});
report.steps.push({ step: 'log-dropdown', ...logOpen });
if (!logOpen.open || logOpen.expanded !== 'true') failures.push(`log dropdown did not open: ${JSON.stringify(logOpen)}`);
if (logOpen.items < 1) failures.push('log dropdown is empty');
if (!logOpen.withinBar) failures.push(`log dropdown is not anchored under the navbar: ${JSON.stringify(logOpen)}`);
await page.screenshot({ path: '/tmp/opencode/ttr-sidebar-open.png' });
await page.click('.log-trigger');
await wait(200);
const logClosed = await page.evaluate(() => ({
  open: document.querySelector('.log-dropdown')?.hidden === false,
  expanded: document.querySelector('.log-trigger')?.getAttribute('aria-expanded') ?? null,
}));
report.steps.push({ step: 'log-dropdown-closed', ...logClosed });
if (logClosed.open || logClosed.expanded !== 'false') failures.push(`log dropdown did not close: ${JSON.stringify(logClosed)}`);

for (const step of report.steps.filter((item) => item.step === 'tickets-p1' || item.step === 'tickets-p2')) {
  if (!step) failures.push('ticketStep skipped');
  else {
    if (!step.strip) failures.push(`${step.step}: no ticket strip`);
    if (!step.faces) failures.push(`${step.step}: no physical ticket faces`);
    if (step.hasModal) failures.push(`${step.step}: modal still covers the board`);
    if (!step.mapClear) failures.push(`${step.step}: ticket strip covers the map`);
    if (step.markers !== 3) failures.push(`${step.step}: map markers ${step.markers}`);
    if (step.belowMinDisabled !== true) failures.push(`${step.step}: confirm not disabled below min`);
    if (step.confirmEnabledAgain !== true) failures.push(`${step.step}: confirm not re-enabled at min`);
    if (step.minText) {
      const expectedMin = Number(step.minText.match(/minimo (\d+)/)?.[1] ?? 2);
      if (step.belowMinCount !== String(expectedMin - 1)) failures.push(`${step.step}: wrong count ${step.belowMinCount}`);
    }
  }
}
if (stripBehindVeilP2) failures.push('tickets-p2: strip visible behind privacy veil');

await page.screenshot({ path: '/tmp/opencode/ttr-board.png' });

// Selezione multipla: più destinazioni possono restare evidenziate insieme.
const chipCount = await page.$$eval('.ticket-chip', (els) => els.length);
if (chipCount >= 2) {
  const chips = await page.$$('.ticket-chip');
  let active = await page.$$eval('.ticket-chip.is-active', (els) => els.length);
  for (const chip of chips) {
    if (active >= 2) break;
    await chip.click();
    await wait(200);
    active = await page.$$eval('.ticket-chip.is-active', (els) => els.length);
  }
  await wait(200);
  const multi = await page.evaluate(() => ({
    active: [...document.querySelectorAll('.ticket-chip.is-active')].map((el) => el.dataset.ticketId).sort(),
    lines: document.querySelectorAll('.tline.is-view').length,
  }));
  report.steps.push({ step: 'multi-ticket-view', ...multi });
  if (multi.active.length < 2) failures.push(`multi ticket view: ${JSON.stringify(multi)}`);
  if (multi.lines < multi.active.length) failures.push(`multi ticket lines: ${JSON.stringify(multi)}`);
}

const ticketView = await page.evaluate(() => ({
  active: [...document.querySelectorAll('.ticket-chip.is-active')].map((el) => el.dataset.ticketId).sort(),
  lines: document.querySelectorAll('.tline.is-view').length,
}));
if (ticketView.active.length < 1 || ticketView.lines < 1) {
  failures.push(`ticket view not shown: ${JSON.stringify(ticketView)}`);
}

// Draw first card, ensure second-card guard is shown
const oscillatorsBeforeDraw = await page.evaluate(() => window.__ttrOscillators ?? 0);
const firstCard =
  (await page.$('.card--faceup:not(.card--locomotive):not(:disabled)')) ??
  (await page.$('[data-action="draw-deck"]:not([disabled])'));
if (firstCard) {
  await firstCard.click();
  await wait(500);
}
const veilAfterFirstDraw = Boolean(await page.$('.privacy-veil'));
if (veilAfterFirstDraw) await revealIfNeeded();
const ticketAfterDraw = await page.evaluate(() => ({
  active: [...document.querySelectorAll('.ticket-chip.is-active')].map((el) => el.dataset.ticketId).sort(),
  lines: document.querySelectorAll('.tline.is-view').length,
}));
if (
  JSON.stringify(ticketAfterDraw.active) !== JSON.stringify(ticketView.active) ||
  ticketAfterDraw.lines < ticketView.active.length
) {
  failures.push(`ticket view lost after draw: ${JSON.stringify(ticketAfterDraw)}`);
}
report.steps.push({
  step: 'ticket-view',
  before: ticketView,
  afterDraw: ticketAfterDraw,
  veilAfterFirstDraw,
});
report.steps.push({
  step: 'first-draw',
  actor: await page.$eval('.turn-copy h2', (el) => el.textContent.trim()).catch(() => null),
  hint: await page.$eval('.turn-hint', (el) => el.textContent.trim()).catch(() => null),
  note: await page.$eval('.market-note', (el) => el.textContent.replace(/\s+/g, ' ').trim()).catch(() => null),
  ticketsDisabled: await page.$eval('[data-action="draw-tickets"]', (el) => el.disabled).catch(() => null),
  focus: await page.evaluate(() => document.activeElement?.dataset?.action ?? document.activeElement?.tagName ?? null),
  veilAfterFirstDraw,
  oscillatorsBeforeDraw,
  oscillatorsAfterDraw: await page.evaluate(() => window.__ttrOscillators ?? 0),
});
if (!veilAfterFirstDraw && !['draw-faceup', 'draw-deck'].includes(report.steps.at(-1).focus)) {
  failures.push(`first draw loses focus: ${report.steps.at(-1).focus}`);
}
if (report.steps.at(-1).oscillatorsAfterDraw <= oscillatorsBeforeDraw) {
  failures.push('draw did not trigger a sound');
}
await page.screenshot({ path: '/tmp/opencode/ttr-first-draw.png' });

const secondCard = await page.$('[data-action="draw-faceup"]:not([disabled]), [data-action="draw-deck"]:not([disabled])');
if (secondCard) {
  await secondCard.click();
  await wait(500);
}
const veilAfterTurn = Boolean(await page.$('.privacy-veil'));
const veilFocus = veilAfterTurn
  ? await page.evaluate(() => document.activeElement?.dataset?.action ?? null)
  : null;
await revealIfNeeded();
const afterRevealFocus = await page.evaluate(
  () => document.activeElement?.dataset?.action ?? null,
);
if (veilAfterTurn && veilFocus !== 'reveal') failures.push(`veil focus: ${veilFocus}`);
if (veilAfterTurn && afterRevealFocus !== 'draw-deck') {
  failures.push(`focus after reveal: ${afterRevealFocus}`);
}
report.steps.push({
  step: 'after-draw-turn',
  veilAfterTurn,
  veilFocus,
  afterRevealFocus,
  actor: await page.$eval('.turn-copy h2', (el) => el.textContent.trim()).catch(() => null),
  log: await page.$$eval('.log-item p', (els) => els.slice(0, 5).map((el) => el.textContent.trim())),
});
await page.screenshot({ path: '/tmp/opencode/ttr-turn2-board.png' });

// ---------------- Rigged save for payment / claim / final round ----------------
await page.evaluate(async () => {
  localStorage.clear();
  const { createGame, applyAction } = await import('/engine/game.js');
  const game = createGame({
    players: [
      { id: 'p1', name: 'Enrico', colorId: 'red' },
      { id: 'p2', name: 'Anna', colorId: 'blue' },
    ],
    seed: 987654,
    startingPlayer: 0,
  });
  for (const player of game.players) {
    applyAction(game, player.id, {
      type: 'KEEP_INITIAL_TICKETS',
      ticketIds: player.initialOptions.slice(0, 2).map((ticket) => ticket.id),
    });
  }
  // Give player 1 a hand that can pay several reddish routes, and set up the final round.
  game.players[0].hand = ['red', 'red', 'red', 'red', 'red', 'red', 'blue', 'blue'];
  game.players[0].trains = 4;
  game.players[1].trains = 40;
  localStorage.setItem(
    'ttr:local:v1',
    JSON.stringify({ version: 1, savedAt: Date.now(), privacy: false, game }),
  );
});
await page.goto(`${BASE}/?nosw`, { waitUntil: 'networkidle0' });
await wait(300);
await page.click('[data-action="resume-local"]');
await wait(500);
report.steps.push({
  step: 'rigged-board',
  actor: await page.$eval('.turn-copy h2', (el) => el.textContent.trim()).catch(() => null),
  hand: await page.$eval('.hand-row', (el) => el.textContent.replace(/\s+/g, ' ').trim()).catch(() => null),
  readyRoutes: await page.$$eval('.route.is-ready', (els) => els.length),
});
await page.screenshot({ path: '/tmp/opencode/ttr-rigged-board.png' });

// Find a ready route of length <= 4 that can be paid with red
const targetRoute = await page.evaluate(() => {
  const routes = [...document.querySelectorAll('.route.is-ready')];
  const route = routes.find((el) => {
    const label = el.getAttribute('aria-label') ?? '';
    const length = Number(label.match(/· (\d+) vagoni? ·/)?.[1] ?? 0);
    return length <= 4 && /· Rosso ·|· Rossa ·/.test(label);
  });
  return route?.dataset.routeId ?? null;
});
report.steps.push({ step: 'target-route', targetRoute });
if (targetRoute) {
  // La tratta è curva: il centro del bounding box può cadere fuori dalla
  // carreggiata. Clicchiamo un punto reale sul tracciato.
  const targetPoint = await page.evaluate((routeId) => {
    const hit = document.querySelector(`[data-route-id="${routeId}"] .route-hit`);
    const point = hit.getPointAtLength(hit.getTotalLength() / 2);
    const screen = new DOMPoint(point.x, point.y).matrixTransform(hit.getScreenCTM());
    return { x: screen.x, y: screen.y };
  }, targetRoute);
  await page.mouse.click(targetPoint.x, targetPoint.y);
  await wait(400);
  report.steps.push({
    step: 'payment-tray',
    modalOpen: Boolean(await page.$('.modal')),
    title: await page.$eval('.pay-panel-title', (el) => el.textContent.trim()).catch(() => null),
    route: await page.$eval('.pay-panel-route', (el) => el.textContent.replace(/\s+/g, ' ').trim()).catch(() => null),
    slots: await page.$$eval('.pay-slot.is-filled', (els) => els.length).catch(() => null),
    selectedStacks: await page.$$eval('.hand-stack.is-selected', (els) => els.length).catch(() => null),
  });
  const payStep = report.steps.at(-1);
  if (payStep.modalOpen) failures.push('payment-tray: opened modal instead of inline tray');
  if (!payStep.slots || payStep.selectedStacks < 1) failures.push(`payment-tray invalid: ${JSON.stringify(payStep)}`);
  await page.screenshot({ path: '/tmp/opencode/ttr-payment.png' });
  await page.click('[data-action="payment-confirm"]');
  await wait(600);
  report.steps.push({
    step: 'after-claim',
    score: await page.$eval('.player-row .player-score', (el) => el.textContent.trim()).catch(() => null),
    trains: await page.$eval('.player-row .player-stats', (el) => el.textContent.replace(/\s+/g, ' ').trim()).catch(() => null),
    finalFlag: await page.$eval('.final-flag', (el) => el.textContent.replace(/\s+/g, ' ').trim()).catch(() => null),
    log: await page.$$eval('.log-item p', (els) => els.slice(0, 4).map((el) => el.textContent.trim())),
  });
  await page.screenshot({ path: '/tmp/opencode/ttr-after-claim.png' });
}

// ---------------- Results screen ----------------
await page.evaluate(async () => {
  const payload = JSON.parse(localStorage.getItem('ttr:local:v1'));
  const { computeResults } = await import('/engine/scoring.js');
  payload.game.phase = 'game-over';
  payload.game.finalTurnsRemaining = 0;
  payload.game.results = computeResults(payload.game);
  payload.game.log.push({
    id: 'test',
    type: 'game-over',
    text: 'Partita di prova conclusa.',
    at: Date.now(),
  });
  localStorage.setItem('ttr:local:v1', JSON.stringify(payload));
});
await page.reload({ waitUntil: 'networkidle0' });
await wait(300);
if (await page.$('[data-action="resume-local"]')) {
  await page.click('[data-action="resume-local"]');
  await wait(700);
}
report.steps.push({
  step: 'results',
  modalTitle: await page.$eval('.sheet-head h2', (el) => el.textContent.trim()).catch(() => null),
  rows: await page.$$eval('.result-row', (els) => els.map((el) => el.textContent.replace(/\s+/g, ' ').trim())).catch(() => []),
  totals: await page.$$eval('.result-total', (els) => els.map((el) => el.textContent.trim())).catch(() => []),
});
const resultsStep = report.steps.at(-1);
if (resultsStep.totals.length < 2) failures.push(`results totals: ${resultsStep.totals.length}`);
if (resultsStep.totals.some((total) => !/^-?\d+$/.test(total))) {
  failures.push(`results totals are not numeric: ${resultsStep.totals.join('|')}`);
}
const resultsFocus = await page.evaluate(
  () => document.activeElement?.dataset?.action ?? null,
);
if (resultsFocus !== 'new-local') failures.push(`results focus: ${resultsFocus}`);
await page.screenshot({ path: '/tmp/opencode/ttr-results.png' });

// ---------------- Colonna destra a misura fissa ----------------
// Il diario non occupa più la colonna: vive nella navbar. Con un diario
// lunghissimo la tendina scorre al proprio interno e il pannello biglietti
// mantiene la sua altezza.
async function loadRailGame(entries) {
  await page.evaluate(async (entries) => {
    localStorage.clear();
    const { createGame, applyAction } = await import('/engine/game.js');
    const game = createGame({
      players: [
        { id: 'p1', name: 'Enrico', colorId: 'red' },
        { id: 'p2', name: 'Anna', colorId: 'blue' },
      ],
      seed: 31415,
      startingPlayer: 0,
    });
    for (const player of game.players) {
      applyAction(game, player.id, {
        type: 'KEEP_INITIAL_TICKETS',
        ticketIds: player.initialOptions.slice(0, 2).map((ticket) => ticket.id),
      });
    }
    game.players[0].hand = ['red', 'red', 'blue', 'green', 'yellow'];
    game.log = Array.from({ length: entries }, (_, index) => ({
      id: index + 1,
      type: 'draw',
      playerId: index % 2 ? 'p2' : 'p1',
      text: `Voce ${index + 1} del diario: un giocatore pesca una carta e prosegue il viaggio.`,
    }));
    game.nextLogId = entries + 1;
    localStorage.setItem(
      'ttr:local:v1',
      JSON.stringify({ version: 1, savedAt: Date.now(), privacy: false, game }),
    );
  }, entries);
  await page.reload({ waitUntil: 'networkidle0' });
  await wait(300);
  await page.click('[data-action="resume-local"]');
  await wait(500);
  return page.evaluate(() => {
    const rect = (selector) => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      return box ? { top: box.top, bottom: box.bottom, height: box.height } : null;
    };
    const players = rect('.players-panel');
    const tickets = rect('.tickets-panel');
    return {
      players,
      tickets,
      trigger: rect('.log-trigger'),
      noOverlap: Boolean(players && tickets && tickets.top >= players.bottom - 1),
    };
  });
}

async function readLogDropdown() {
  await page.click('.log-trigger');
  await wait(200);
  return page.evaluate(() => {
    const bar = document.querySelector('.gamebar')?.getBoundingClientRect();
    const dropdown = document.querySelector('.log-dropdown')?.getBoundingClientRect();
    const list = document.querySelector('.log-list');
    return {
      open: document.querySelector('.log-dropdown')?.hidden === false,
      withinBar:
        Boolean(bar && dropdown) &&
        dropdown.top >= bar.bottom - 1 &&
        dropdown.left >= 0 &&
        dropdown.right <= window.innerWidth,
      scrolls: Boolean(list && list.scrollHeight > list.clientHeight + 1),
      items: document.querySelectorAll('.log-dropdown .log-item').length,
    };
  });
}

const railShort = await loadRailGame(2);
const logShort = await readLogDropdown();
const railLong = await loadRailGame(80);
const logLong = await readLogDropdown();
report.steps.push({ step: 'rail-fixed', short: railShort, long: railLong, logShort, logLong });
if (!railShort.tickets || railShort.tickets.height < 140) {
  failures.push(`rail tickets too short: ${JSON.stringify(railShort.tickets)}`);
}
if (Math.abs(railShort.tickets.height - railLong.tickets.height) > 2) {
  failures.push(`rail tickets change size: ${railShort.tickets.height} -> ${railLong.tickets.height}`);
}
if (!railShort.players || railShort.players.height < 60) {
  failures.push(`rail players too short: ${JSON.stringify(railShort.players)}`);
}
if (!railShort.trigger) failures.push('rail test: log trigger missing from the navbar');
if (!railShort.noOverlap || !railLong.noOverlap) {
  failures.push(`rail panels overlap: ${JSON.stringify({ short: railShort, long: railLong })}`);
}
if (!logShort.open || !logLong.open) failures.push('log dropdown does not open after resuming');
if (!logShort.withinBar || !logLong.withinBar) {
  failures.push(`log dropdown escapes the navbar: ${JSON.stringify({ logShort, logLong })}`);
}
if (!logLong.scrolls) failures.push('log dropdown does not scroll internally');
if (logLong.items < logShort.items) {
  failures.push(`log dropdown lost entries: ${logShort.items} -> ${logLong.items}`);
}

// ---------------- Hot-seat: celebrazione al momento della tratta ----------------
await page.evaluate(async () => {
  localStorage.clear();
  const { createGame, applyAction } = await import('/engine/game.js');
  const game = createGame({
    players: [
      { id: 'p1', name: 'Enrico', colorId: 'red' },
      { id: 'p2', name: 'Anna', colorId: 'blue' },
    ],
    seed: 8,
    startingPlayer: 0,
  });
  for (const player of game.players) {
    applyAction(game, player.id, {
      type: 'KEEP_INITIAL_TICKETS',
      ticketIds: player.initialOptions.slice(0, 2).map((ticket) => ticket.id),
    });
  }
  game.players[0].tickets = [
    { id: 't-kc-okc', from: 'kansas-city', to: 'oklahoma-city', points: 5 },
  ];
  game.players[0].hand = ['red', 'blue', 'red', 'blue'];
  game.players[0].trains = 45;
  game.turn = 0;
  localStorage.setItem(
    'ttr:local:v1',
    JSON.stringify({ version: 1, savedAt: Date.now(), privacy: false, game }),
  );
});
await page.reload({ waitUntil: 'networkidle0' });
await wait(300);
await page.click('[data-action="resume-local"]');
await wait(500);
const closeRoute = await page.evaluate(() => {
  const route = [...document.querySelectorAll('.route.is-ready')].find((el) => {
    const label = el.getAttribute('aria-label') ?? '';
    return /Kansas City/.test(label) && /Oklahoma City/.test(label);
  });
  const hit = route?.querySelector('.route-hit');
  if (!hit) return null;
  const rect = hit.getBoundingClientRect();
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
});
if (!closeRoute) failures.push('hot-seat: KC–OKC route not ready');
else await page.mouse.click(closeRoute.x, closeRoute.y);
await wait(350);
await page.click('[data-action="payment-confirm"]');
await wait(700);
const heldView = await page.evaluate(() => ({
  chip: document.querySelector('.ticket-chip')?.textContent.replace(/\s+/g, ' ').trim() ?? '',
  complete: Boolean(document.querySelector('.ticket-chip.is-complete')),
  done: document.querySelector('.ticket-chip-done')?.textContent.trim() ?? '',
  banner: document.querySelector('.fx-banner')?.textContent.trim() ?? '',
  sparks: document.querySelectorAll('.fx-spark').length,
}));
await wait(2600);
const afterHold = await page.evaluate(() => ({
  actor: document.querySelector('.turn-copy h2')?.textContent.trim() ?? '',
  hasClosedTicket: (document.querySelector('.tickets-panel')?.textContent ?? '').includes('Kansas City'),
  chips: [...document.querySelectorAll('.ticket-chip')].map((el) =>
    el.textContent.replace(/\s+/g, ' ').trim(),
  ),
}));
report.steps.push({ step: 'hotseat-ticket-complete', heldView, afterHold });
if (!heldView.complete || !heldView.done) {
  failures.push(`hot-seat: biglietto non segnato al momento della tratta: ${JSON.stringify(heldView)}`);
}
if (!heldView.banner.includes('Destinazione completata')) {
  failures.push(`hot-seat: banner assente: ${JSON.stringify(heldView)}`);
}
if (heldView.sparks < 1) failures.push(`hot-seat: nessuna scintilla: ${heldView.sparks}`);
if (heldView.chip.includes('Duluth') || !heldView.chip.includes('Kansas City')) {
  failures.push(`hot-seat: la vista è passata subito all'avversario: ${JSON.stringify(heldView)}`);
}
if (afterHold.hasClosedTicket) {
  failures.push(`hot-seat: la vista non è passata dopo la celebrazione: ${JSON.stringify(afterHold)}`);
}
// Lascia svuotare la coda dei banner prima del controllo successivo.
await wait(1800);

// ---------------- Biglietto completato: stato, banner, scintille ----------------
const ticketComplete = await page.evaluate(async () => {
  const { createGame, applyAction, getView } = await import('/engine/game.js');
  const { ROUTES } = await import('/engine/data.js');
  const { renderGame } = await import('/js/game-ui.js');
  const { initFx, playCues, cueMessages } = await import('/js/fx.js');
  const game = createGame({
    players: [
      { id: 'p1', name: 'Enrico', colorId: 'red' },
      { id: 'p2', name: 'Anna', colorId: 'blue' },
    ],
    seed: 8,
    startingPlayer: 0,
  });
  for (const player of game.players) {
    applyAction(game, player.id, {
      type: 'KEEP_INITIAL_TICKETS',
      ticketIds: player.initialOptions.slice(0, 2).map((ticket) => ticket.id),
    });
  }
  const direct = ROUTES.find((r) => r.a === 'kansas-city' && r.b === 'oklahoma-city');
  game.routes[direct.id] = 'p1';
  game.players[0].tickets = [
    { id: 't-kc-okc', from: 'kansas-city', to: 'oklahoma-city', points: 5 },
  ];
  game.turn = 0;
  const view = getView(game, 'p1');
  const host = document.createElement('div');
  host.id = 'ticket-complete-probe';
  host.innerHTML = renderGame(
    { view, hidden: false, youId: 'p1', local: true },
    { modal: null, ticketViewIds: [], ticketChoice: null },
  );
  document.body.append(host);
  const chip = host.querySelector('.ticket-chip');
  const before = {
    text: chip?.textContent.replace(/\s+/g, ' ').trim(),
    complete: Boolean(chip?.classList.contains('is-complete')),
    done: Boolean(chip?.querySelector('.ticket-chip-done')),
  };
  initFx();
  const cue = {
    type: 'ticket-complete',
    ticketId: 't-kc-okc',
    from: 'kansas-city',
    to: 'oklahoma-city',
    points: 5,
  };
  playCues([cue], { hand: null }, { root: host, reducedMotion: false });
  const message = cueMessages([cue], {}, { veiled: false });
  await new Promise((resolve) => setTimeout(resolve, 120));
  const played = {
    banner: document.querySelector('.fx-banner')?.textContent.trim() ?? '',
    sparks: document.querySelectorAll('.fx-spark').length,
    message,
  };
  host.remove();
  return { before, played };
});
report.steps.push({ step: 'ticket-complete', ...ticketComplete });
if (!ticketComplete.before.complete || !ticketComplete.before.done) {
  failures.push(`completata non segnata: ${JSON.stringify(ticketComplete.before)}`);
}
if (!ticketComplete.played.banner.includes('Destinazione completata')) {
  failures.push(`banner destinazione mancante: ${JSON.stringify(ticketComplete.played)}`);
}
if (!ticketComplete.played.message[0]?.includes('+5 pt')) {
  failures.push(`messaggio destinazione incompleto: ${JSON.stringify(ticketComplete.played.message)}`);
}
if (ticketComplete.played.sparks < 1) {
  failures.push(`nessuna scintilla per la destinazione: ${ticketComplete.played.sparks}`);
}

console.log(JSON.stringify({ errors, failures, home: report.home, steps: report.steps }, null, 2));
await browser.close();
process.exitCode = errors.length || failures.length ? 1 : 0;
