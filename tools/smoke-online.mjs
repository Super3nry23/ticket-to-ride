import puppeteer from 'puppeteer-core';

const requested = process.argv.find((arg) => arg.startsWith('--game='))?.slice('--game='.length) ?? 'usa';
const gameId = requested === 'europe' ? 'europe' : requested === 'usa' ? 'usa' : null;
if (!gameId) {
  console.error(`Gioco sconosciuto: ${requested}. Usa --game=usa o --game=europe.`);
  process.exit(2);
}
const BASE = process.env.TTR_BASE_URL ?? 'http://localhost:3000';

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  defaultViewport: { width: 1380, height: 880, deviceScaleFactor: 1 },
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const report = { game: gameId, base: BASE, errors: [], failures: [], steps: [] };

async function setupPage(context) {
  const page = await context.newPage();
  await page.evaluateOnNewDocument(() => {
    window.__ttrFreqs = [];
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    const original = AudioCtor.prototype.createOscillator;
    AudioCtor.prototype.createOscillator = function (...args) {
      const osc = original.apply(this, args);
      const setAt = osc.frequency.setValueAtTime.bind(osc.frequency);
      osc.frequency.setValueAtTime = (value, ...rest) => {
        window.__ttrFreqs.push(Math.round(value));
        return setAt(value, ...rest);
      };
      return osc;
    };
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') report.errors.push(`console: ${msg.text()}`);
  });
  page.on('pageerror', (error) => report.errors.push(`pageerror: ${error.message}`));
  page.on('requestfailed', (req) => report.errors.push(`requestfailed: ${req.url()} ${req.failure()?.errorText}`));
  return page;
}

async function waitFor(page, selector, timeout = 9000) {
  await page.waitForSelector(selector, { timeout });
}

async function pressTicketConfirm(page, name) {
  if (!(await page.$('[data-action="ticket-confirm"]'))) return null;
  await page.screenshot({ path: `/tmp/opencode/ttr-online-tickets-${name}.png` });
  const text = await page.$eval('.selection-count', (el) => el.textContent.replace(/\s+/g, ' ').trim());
  await page.click('[data-action="ticket-confirm"]');
  await wait(600);
  return text;
}

const contextA = await browser.createBrowserContext();
const contextB = await browser.createBrowserContext();
const contextRooms = await browser.createBrowserContext();
const pageA = await setupPage(contextA);
const pageB = await setupPage(contextB);
const pageRooms = await setupPage(contextRooms);

// La home di un amico resta aperta e deve vedere la stanza comparire da sola.
await pageRooms.goto(`${BASE}/?nosw`, { waitUntil: 'networkidle0' });
await wait(500);

// Host creates room
await pageA.goto(`${BASE}/?nosw`, { waitUntil: 'networkidle0' });
await pageA.evaluate(() => localStorage.clear());
await pageA.reload({ waitUntil: 'networkidle0' });
if (gameId === 'europe') {
  await pageA.click('[data-action="pick-game"][data-game="europe"]');
  await wait(350);
}
await pageA.type('form[data-form="create-room"] input[name="name"]', 'Enrico');
await pageA.click('form[data-form="create-room"] button[type="submit"]');
await waitFor(pageA, '.lobby-code h1');
const code = await pageA.$eval('.lobby-code h1', (el) => el.textContent.trim());
report.steps.push({ step: 'room-created', code, url: pageA.url() });
await pageA.screenshot({ path: '/tmp/opencode/ttr-online-lobby-host.png' });

await pageRooms.waitForSelector(`.room-row[data-code="${code}"]`, { timeout: 12000 });
await pageRooms.click(`.room-row[data-code="${code}"]`);
await wait(250);
const roomList = {
  step: 'room-list-auto',
  row: await pageRooms.$eval(`.room-row[data-code="${code}"]`, (el) =>
    el.textContent.replace(/\s+/g, ' ').trim(),
  ),
  tab: await pageRooms.$eval('.tab.is-active', (el) => el.textContent.trim()),
  codeValue: await pageRooms.$eval('form[data-form="join-room"] input[name="code"]', (el) => el.value),
  focus: await pageRooms.evaluate(() => document.activeElement?.getAttribute('name')),
};
report.steps.push(roomList);
if (!roomList.row.includes('Enrico')) report.failures.push('room list misses the host name');
if (roomList.tab !== 'Entra con un codice') report.failures.push('room click did not open the join form');
if (roomList.codeValue !== code) report.failures.push('room click did not prefill the code');
if (roomList.focus !== 'name') report.failures.push('room click did not focus the name field');
await pageRooms.screenshot({ path: '/tmp/opencode/ttr-online-room-list.png' });
await contextRooms.close();

// Invite link prefill in second context
await pageB.goto(`${BASE}/?nosw&room=${code}`, { waitUntil: 'networkidle0' });
report.steps.push({
  step: 'invite-prefill',
  codeValue: await pageB.$eval('form[data-form="join-room"] input[name="code"]', (el) => el.value),
  banner: await pageB.$eval('.invite-banner', (el) => el.textContent.replace(/\s+/g, ' ').trim()).catch(() => null),
});
await pageB.type('form[data-form="join-room"] input[name="name"]', 'Anna');
await pageB.click('form[data-form="join-room"] button[type="submit"]');
await waitFor(pageB, '.lobby-code h1');
await wait(2200);
report.steps.push({
  step: 'guest-joined',
  guestSeats: await pageB.$$eval('.seat', (els) => els.map((el) => el.textContent.replace(/\s+/g, ' ').trim())),
  hostCanStart: await pageA.$eval('[data-action="start-online"]', (el) => !el.disabled).catch(() => null),
  guestWaiting: await pageB.$eval('.lobby-waiting', (el) => el.textContent.replace(/\s+/g, ' ').trim()).catch(() => null),
});
await pageB.screenshot({ path: '/tmp/opencode/ttr-online-lobby-guest.png' });

// Start game
await pageA.click('[data-action="start-online"]');
await waitFor(pageA, '.board-svg', 12000);
await waitFor(pageB, '.board-svg', 12000);
const boards = await pageA.evaluate(() => ({
  game: document.querySelector('.board-svg')?.dataset.game ?? null,
  cities: document.querySelectorAll('.board-svg .city').length,
  routes: document.querySelectorAll('.board-svg .route').length,
}));
report.steps.push({ step: 'online-board', ...boards });
if (boards.game !== gameId) report.failures.push(`tabellone online: ${boards.game} (atteso ${gameId})`);

const ticketsA = [];
const ticketsB = [];
for (let attempt = 0; attempt < 30; attempt++) {
  const a = await pressTicketConfirm(pageA, 'host');
  if (a) ticketsA.push(a);
  const b = await pressTicketConfirm(pageB, 'guest');
  if (b) ticketsB.push(b);
  const ready = await pageA.evaluate(
    () => !document.querySelector('.modal') && document.querySelector('.gamebar-status')?.textContent.includes('In viaggio'),
  );
  if (ready && ticketsA.length + ticketsB.length >= 2) break;
  await wait(700);
}
await wait(2200);
report.steps.push({
  step: 'setup-done',
  ticketsA,
  ticketsB,
  statusA: await pageA.$eval('.gamebar-status', (el) => el.textContent.replace(/\s+/g, ' ').trim()),
  statusB: await pageB.$eval('.gamebar-status', (el) => el.textContent.replace(/\s+/g, ' ').trim()),
  modalA: Boolean(await pageA.$('.modal')),
  modalB: Boolean(await pageB.$('.modal')),
});

// Il server in esecuzione deve già calcolare `completed` nella vista privata.
// Se il processo è stato avviato prima di un aggiornamento del motore, l'avviso
// di destinazione completata non può funzionare in online: meglio accorgersene
// qui che in partita.
const ticketFlags = await pageA.evaluate(async (roomCode) => {
  const session = JSON.parse(localStorage.getItem('ttr:online:v1') ?? 'null');
  if (!session?.token) return { error: 'no session' };
  const res = await fetch(`/api/rooms/${roomCode}`, {
    headers: { 'x-player-token': session.token },
  });
  const payload = await res.json();
  return {
    status: res.status,
    tickets: (payload.game?.you?.tickets ?? []).map((ticket) => typeof ticket.completed),
  };
}, code);
report.steps.push({ step: 'server-ticket-flags', ticketFlags });
if (
  ticketFlags.error ||
  ticketFlags.tickets.length === 0 ||
  ticketFlags.tickets.some((type) => type !== 'boolean')
) {
  report.failures.push(
    'the running server does not expose ticket completion flags (restart the server)',
  );
}

const stateA = await pageA.evaluate(() => ({
  actor: document.querySelector('.turn-copy h2')?.textContent.trim(),
  handCount: document.querySelectorAll('.hand-row .hand-card').length,
  handText: document.querySelector('.hand-row')?.textContent.replace(/\s+/g, ' ').trim(),
  status: document.querySelector('.gamebar-status')?.textContent.replace(/\s+/g, ' ').trim(),
  players: [...document.querySelectorAll('.player-row')].map((el) => el.textContent.replace(/\s+/g, ' ').trim()),
  hasVeil: Boolean(document.querySelector('.privacy-veil')),
}));
const stateB = await pageB.evaluate(() => ({
  actor: document.querySelector('.turn-copy h2')?.textContent.trim(),
  handCount: document.querySelectorAll('.hand-row .hand-card').length,
  handText: document.querySelector('.hand-row')?.textContent.replace(/\s+/g, ' ').trim(),
  status: document.querySelector('.gamebar-status')?.textContent.replace(/\s+/g, ' ').trim(),
  players: [...document.querySelectorAll('.player-row')].map((el) => el.textContent.replace(/\s+/g, ' ').trim()),
  hasVeil: Boolean(document.querySelector('.privacy-veil')),
}));
report.steps.push({ step: 'online-start', ticketsA, ticketsB, stateA, stateB });
await pageA.screenshot({ path: '/tmp/opencode/ttr-online-game-host.png' });
await pageB.screenshot({ path: '/tmp/opencode/ttr-online-game-guest.png' });

// Whoever is acting draws two cards; both observe the log.
const actorPage = stateA.actor === 'Enrico' ? pageA : pageB;
const otherPage = actorPage === pageA ? pageB : pageA;
await pageA.evaluate(() => {
  window.__ttrFreqs = [];
});
await pageB.evaluate(() => {
  window.__ttrFreqs = [];
});
const drawCountBefore = await actorPage.$$eval('.log-item', (els) => els.length);
for (let i = 0; i < 2; i++) {
  const button = await actorPage.$('[data-action="draw-faceup"]:not([disabled]), [data-action="draw-deck"]:not([disabled])');
  if (button) {
    await button.evaluate((el) => el.click());
    await wait(900);
  }
}
await wait(2600);
const turnBell = {
  oldActor: await actorPage.evaluate(() => window.__ttrFreqs.filter((freq) => freq === 1568).length),
  nextActor: await otherPage.evaluate(() => window.__ttrFreqs.filter((freq) => freq === 1568).length),
};
report.steps.push({
  step: 'online-draw',
  actorLog: await actorPage.$$eval('.log-item p', (els) => els.slice(0, 5).map((el) => el.textContent.trim())),
  otherLog: await otherPage.$$eval('.log-item p', (els) => els.slice(0, 5).map((el) => el.textContent.trim())),
  actorDisabledAfter: await actorPage.$eval('.deck-stack', (el) => el.disabled).catch(() => null),
  logCountBefore: drawCountBefore,
  otherActor: await otherPage.$eval('.turn-copy h2', (el) => el.textContent.trim()).catch(() => null),
  turnBell,
});
if (turnBell.nextActor < 1) report.failures.push('the next player did not hear the turn bell');
if (turnBell.oldActor !== 0) report.failures.push('the turn bell played for the player who just ended the turn');
await otherPage.screenshot({ path: '/tmp/opencode/ttr-online-after-draw.png' });

// Assert no private data leaked into the other page's DOM
const leak = await otherPage.evaluate(() => {
  const text = document.body.innerText;
  return {
    hasHandDetails: /Nessuna carta in mano/.test(text),
    hasOtherHandCards: document.querySelectorAll('.hand-row .hand-card').length,
  };
});
report.steps.push({ step: 'privacy', leak });

console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exitCode = report.errors.length || report.failures.length ? 1 : 0;
