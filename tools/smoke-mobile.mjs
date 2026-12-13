import puppeteer from 'puppeteer-core';

const BASE = process.env.TTR_BASE_URL ?? 'http://localhost:3000';

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
});

const page = await browser.newPage();
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
});
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
await page.goto(`${BASE}/?nosw`, { waitUntil: 'networkidle0' });
await page.evaluate(async () => {
  localStorage.clear();
  const { createGame, applyAction } = await import('/engine/game.js');
  const game = createGame({
    players: [
      { id: 'p1', name: 'Enrico', colorId: 'red' },
      { id: 'p2', name: 'Anna', colorId: 'blue' },
    ],
    seed: 424242,
    startingPlayer: 0,
  });
  for (const player of game.players) {
    applyAction(game, player.id, {
      type: 'KEEP_INITIAL_TICKETS',
      ticketIds: player.initialOptions.slice(0, 2).map((ticket) => ticket.id),
    });
  }
  game.players[0].hand = ['red', 'red', 'red', 'red', 'blue', 'blue', 'green', 'locomotive'];
  localStorage.setItem(
    'ttr:local:v1',
    JSON.stringify({ version: 1, savedAt: Date.now(), privacy: false, game }),
  );
});
await page.reload({ waitUntil: 'networkidle0' });
await page.click('[data-action="resume-local"]');
await wait(600);
await page.screenshot({ path: '/tmp/opencode/ttr-mobile-game-top.png' });

const metrics = await page.evaluate(() => ({
  innerWidth: innerWidth,
  scrollWidth: document.documentElement.scrollWidth,
  innerHeight: innerHeight,
  scrollHeight: document.documentElement.scrollHeight,
  boardRect: document.querySelector('.board-stage')?.getBoundingClientRect().toJSON(),
  trayRect: document.querySelector('.tray')?.getBoundingClientRect().toJSON(),
  handOverflow: (() => {
    const el = document.querySelector('.hand-row');
    return el ? { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth } : null;
  })(),
}));

const failures = [];
const narrow = {};
for (const width of [375, 360, 320]) {
  await page.setViewport({ width, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await wait(250);
  const row = await page.evaluate(() => ({
    innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    market: document.querySelector('.market-row')?.getBoundingClientRect().toJSON(),
  }));
  narrow[width] = row;
  if (row.scrollWidth > row.innerWidth + 1) {
    failures.push(`${width}px: horizontal overflow ${row.scrollWidth} > ${row.innerWidth}`);
  }
}
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await wait(250);

await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await wait(300);
await page.screenshot({ path: '/tmp/opencode/ttr-mobile-game-bottom.png' });

// Tap a ready route and check inline tray payment fits
const route = await page.$('.route.is-ready');
if (route) {
  await route.evaluate((el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await wait(450);
  await page.screenshot({ path: '/tmp/opencode/ttr-mobile-payment.png' });
}
const payMetrics = await page.evaluate(() => {
  const panel = document.querySelector('.pay-panel');
  const confirm = document.querySelector('[data-action="payment-confirm"]');
  return panel
    ? {
        modalOpen: Boolean(document.querySelector('.modal')),
        rect: panel.getBoundingClientRect().toJSON(),
        confirmVisible: Boolean(confirm),
        confirmRect: confirm?.getBoundingClientRect().toJSON() ?? null,
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
      }
    : null;
});
if (payMetrics?.modalOpen) failures.push('mobile payment opened a modal');
if (payMetrics?.overflowX) failures.push('mobile payment overflowed horizontally');

console.log(JSON.stringify({ errors, failures, metrics, narrow, payMetrics }, null, 2));
await browser.close();
process.exitCode = errors.length || failures.length ? 1 : 0;
