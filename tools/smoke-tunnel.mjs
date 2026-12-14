import puppeteer from 'puppeteer-core';
import { createGame, applyAction } from '../src/engine/game.js';
import { PLAYER_COLORS } from '../src/engine/data.js';

const BASE = process.env.TTR_BASE_URL ?? 'http://localhost:3000';

// Partita Europa deterministica con una galleria pendente: mano base blu e
// due carte extra (blu + locomotiva) disponibili. Lo stato viene salvato in
// localStorage e ripreso dall'interfaccia come una normale partita locale.
function pendingTunnelState({ hand = ['blue', 'blue', 'blue', 'locomotive'], deck = ['red', 'blue', 'blue'] } = {}) {
  const players = [0, 1].map((i) => ({
    id: `p${i + 1}`,
    name: `Giocatore ${i + 1}`,
    colorId: PLAYER_COLORS[i].id,
  }));
  const state = createGame({ gameId: 'europe', players, seed: 7, startingPlayer: 0 });
  while (state.phase === 'setup') {
    const player = state.players.find((candidate) => candidate.initialOptions.length > 0);
    applyAction(state, player.id, {
      type: 'KEEP_INITIAL_TICKETS',
      ticketIds: player.initialOptions.slice(0, 2).map((ticket) => ticket.id),
    });
  }
  state.players[0].hand = [...hand];
  state.trainDeck = [...deck];
  state.trainDiscard = [];
  applyAction(state, 'p1', { type: 'CLAIM_ROUTE', routeId: 'e094', cards: ['blue', 'blue'] });
  return state;
}

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});

const page = await browser.newPage();
const errors = [];
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('requestfailed', (request) =>
  errors.push(`requestfailed: ${request.url()} ${request.failure()?.errorText}`),
);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const report = { game: 'europe', base: BASE, errors, failures: [], steps: [], verified: {} };
const state = pendingTunnelState();
const saved = JSON.stringify({ version: 1, savedAt: Date.now(), privacy: false, game: state });
const savedPrivate = JSON.stringify({ version: 1, savedAt: Date.now(), privacy: true, game: state });
const zeroState = pendingTunnelState({ hand: ['blue', 'blue'], deck: ['red', 'white', 'green'] });
const savedZero = JSON.stringify({ version: 1, savedAt: Date.now(), privacy: false, game: zeroState });

async function seedAndResume({ reducedMotion = false, payload = saved } = {}) {
  await page.evaluateOnNewDocument((value) => {
    localStorage.setItem('ttr:local:v1', value);
  }, payload);
  if (reducedMotion) {
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  } else {
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  }
  await page.goto(`${BASE}/?nosw`, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForSelector('[data-action="resume-local"]', { timeout: 8000 });
  await page.click('[data-action="resume-local"]');
  await page.waitForSelector('.board-svg', { timeout: 8000 });
}

async function snapshot() {
  return page.evaluate(() => ({
    modal: Boolean(document.querySelector('.modal')),
    capsule: document.querySelectorAll('.tunnel-capsule').length,
    cards: document.querySelectorAll('.tunnel-capsule .tunnel-card').length,
    cost: document.querySelector('.tunnel-capsule .tunnel-cost')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
    pay: document.querySelectorAll('[data-action="tunnel-pay"]').length,
    abandon: document.querySelectorAll('[data-action="tunnel-abandon"]').length,
    status: document.querySelectorAll('.tunnel-status').length,
    title: document.querySelector('.pay-panel-title')?.textContent.trim() ?? null,
    owned: Boolean(document.querySelector('.board-svg .route[data-route-id="e094"].is-owned')),
  }));
}

try {
  // ---------------- Rivelazione animata ----------------
  await seedAndResume();
  await wait(500);
  const during = await snapshot();
  report.steps.push({ step: 'reveal', ...during });
  if (during.modal) report.failures.push('modale galleria ancora aperto');
  if (during.capsule !== 1) report.failures.push(`capsule durante la rivelazione: ${during.capsule}`);
  if (during.cards !== 3) report.failures.push(`carte nella capsula: ${during.cards}`);
  if (!during.cost?.includes('2')) report.failures.push(`costo extra: ${during.cost}`);
  if (during.pay !== 0) report.failures.push('pannello di pagamento già visibile durante la rivelazione');
  if (during.status !== 1) report.failures.push(`pannello di stato assente: ${during.status}`);

  // Un render completo durante la rivelazione (diario) non deve rompere la capsula.
  if (await page.$('[data-action="toggle-log"]')) {
    await page.click('[data-action="toggle-log"]');
    await wait(120);
    const afterLog = await snapshot();
    report.steps.push({ step: 'reveal-after-log', ...afterLog });
    if (afterLog.capsule !== 1) report.failures.push('capsula persa dopo un render completo');
    await page.click('[data-action="toggle-log"]');
    await wait(80);
  }

  // ---------------- Pagamento nella fascia ----------------
  await page.waitForSelector('[data-action="tunnel-pay"]', { timeout: 4000 });
  const pay = await snapshot();
  report.steps.push({ step: 'pay-panel', ...pay });
  if (pay.capsule !== 1) report.failures.push(`capsula assente accanto al pannello di pagamento: ${pay.capsule}`);
  if (pay.title !== 'Completa la galleria') report.failures.push(`titolo pannello: ${pay.title}`);
  if (pay.status !== 0) report.failures.push('pannello di stato ancora visibile');

  const confirm = await page.$('[data-action="tunnel-pay"]:not([disabled])');
  if (!confirm) report.failures.push('conferma galleria disabilitata con carte sufficienti');
  else await confirm.click();
  await wait(600);
  const done = await snapshot();
  report.steps.push({ step: 'resolved', ...done });
  if (!done.owned) report.failures.push('tratta della galleria non occupata dopo il pagamento');
  if (done.capsule !== 0) report.failures.push('capsula rimasta dopo il pagamento');

  // ---------------- Ricarica a galleria aperta ----------------
  await page.evaluate((payload) => localStorage.setItem('ttr:local:v1', payload), saved);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('[data-action="resume-local"]', { timeout: 8000 });
  await page.click('[data-action="resume-local"]');
  await page.waitForSelector('.board-svg', { timeout: 8000 });
  await wait(400);
  const reload = await snapshot();
  report.steps.push({ step: 'reload', ...reload });
  if (reload.capsule !== 1 || reload.cards !== 3) {
    report.failures.push(`rivelazione non ripartita dopo la ricarica: ${JSON.stringify(reload)}`);
  }

  // ---------------- Movimento ridotto: l'animazione della galleria resta ----------------
  await seedAndResume({ reducedMotion: true });
  const reducedStart = Date.now();
  await wait(700);
  const reducedDuring = await snapshot();
  await page.waitForSelector('[data-action="tunnel-pay"]', { timeout: 5000 });
  const reducedWait = Date.now() - reducedStart;
  const reduced = await snapshot();
  report.steps.push({ step: 'reduced-motion', waitMs: reducedWait, during: reducedDuring, ...reduced });
  if (reducedWait < 2000 || reducedWait > 4200) {
    report.failures.push(`movimento ridotto: durata inattesa ${reducedWait} ms`);
  }
  if (reducedDuring.capsule !== 1 || reducedDuring.cards !== 3) {
    report.failures.push('movimento ridotto: animazione della galleria assente');
  }
  if (reduced.title !== 'Completa la galleria') report.failures.push('movimento ridotto: pannello assente');

  // ---------------- Privacy: rivelazione creata a mano nascosta ----------------
  await seedAndResume({ payload: savedPrivate });
  await page.waitForSelector('.privacy-veil [data-action="reveal"]', { timeout: 8000 });
  await page.click('.privacy-veil [data-action="reveal"]');
  await page.waitForSelector('[data-action="tunnel-pay"]', { timeout: 4000 }).catch(() => {});
  const privacy = await page.evaluate(() => ({
    veil: Boolean(document.querySelector('.privacy-veil')),
    pay: Boolean(document.querySelector('[data-action="tunnel-pay"]')),
    capsule: Boolean(document.querySelector('.tunnel-capsule')),
  }));
  report.steps.push({ step: 'privacy', ...privacy });
  if (privacy.veil) report.failures.push('velo privacy ancora visibile dopo la rivelazione');
  if (!privacy.pay) report.failures.push('dopo il velo privacy manca il pannello di pagamento galleria');

  // ---------------- Costo zero: animazione e conquista automatica ----------------
  await seedAndResume({ payload: savedZero });
  await wait(700);
  const zeroDuring = await snapshot();
  await page
    .waitForSelector('.board-svg .route[data-route-id="e094"].is-owned', { timeout: 8000 })
    .catch(() => {});
  await wait(300);
  const zeroDone = await snapshot();
  report.steps.push({ step: 'zero-extra', during: zeroDuring, done: zeroDone });
  if (zeroDuring.capsule !== 1 || zeroDuring.cards !== 3) {
    report.failures.push(`costo zero: animazione assente (${JSON.stringify(zeroDuring)})`);
  }
  if (zeroDuring.pay !== 0) report.failures.push('costo zero: pannello di pagamento mostrato');
  if (!zeroDone.owned) report.failures.push('costo zero: tratta non conquistata automaticamente');
  if (zeroDone.capsule !== 0) report.failures.push('costo zero: capsula rimasta dopo la conquista');

  report.verified = {
    capsuleDuringReveal: during.capsule === 1 && during.cards === 3,
    noModal: !during.modal,
    statusPanel: during.status === 1,
    payPanel: pay.title === 'Completa la galleria',
    capsulePersists: pay.capsule === 1,
    resolved: done.owned,
    reloadRestarts: reload.capsule === 1,
    reducedMotion: reduced.title === 'Completa la galleria',
    privacyRevealPay: privacy.pay,
    zeroExtraAnimation: zeroDuring.capsule === 1 && zeroDone.owned,
  };

  await page.screenshot({ path: '/tmp/opencode/ttr-tunnel-smoke.png', fullPage: true });
} catch (error) {
  report.failures.push(`smoke interrotto: ${error.stack ?? error.message}`);
  await page.screenshot({ path: '/tmp/opencode/ttr-tunnel-smoke-error.png' }).catch(() => {});
} finally {
  await page.evaluate(() => localStorage.clear()).catch(() => {});
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
  process.exitCode = errors.length || report.failures.length ? 1 : 0;
}
