// Smoke delle animazioni: fantasmi, banner e rispetto di reduced-motion.

import puppeteer from 'puppeteer-core';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const failures = [];
const errors = [];

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});

const seed = async () => {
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
    game.players[0].hand = ['red', 'red', 'blue', 'green', 'yellow'];
    localStorage.setItem(
      'ttr:local:v1',
      JSON.stringify({ version: 1, savedAt: Date.now(), privacy: false, game }),
    );
  });
  await page.reload({ waitUntil: 'networkidle0' });
  if (await page.$('[data-action="resume-local"]')) {
    await page.click('[data-action="resume-local"]');
    await wait(650);
  }
};

const ghosts = () => page.$$eval('.fx-ghost', (els) => els.length).catch(() => 0);
const bannerState = () =>
  page
    .$eval('.fx-banner', (el) => ({
      text: el.textContent.trim(),
      visible: el.classList.contains('is-visible'),
      role: el.getAttribute('role'),
    }))
    .catch(() => null);

await page.goto('http://localhost:3000/?nosw', { waitUntil: 'networkidle0' });
await seed();

// 1. Pesca coperta: fantasma entro 150 ms e banner di pesca.
await page.click('[data-fx="deck"]');
await wait(120);
const deckGhosts = await ghosts();
const deckBanner = await bannerState();
if (deckGhosts < 1) failures.push(`no ghost after deck draw: ${deckGhosts}`);
if (!deckBanner?.visible) failures.push(`deck banner not visible: ${JSON.stringify(deckBanner)}`);
if (!/pesc/i.test(deckBanner?.text ?? '')) failures.push(`deck banner text: ${deckBanner?.text}`);
if (deckBanner?.role !== 'status') failures.push(`banner role: ${deckBanner?.role}`);
await wait(160);
await page.screenshot({ path: '/tmp/opencode/ttr-draw-fx.png' });
await wait(1600);
const ghostsAfter = await ghosts();
if (ghostsAfter !== 0) failures.push(`ghosts remain after 1.8 s: ${ghostsAfter}`);

// 2. Pesca scoperta: fantasma e flip nello slot.
const faceUp = await page.$('.card--faceup:not(:disabled)');
if (!faceUp) {
  failures.push('no enabled face-up card');
} else {
  await faceUp.click();
  await wait(120);
  const faceGhosts = await ghosts();
  const flips = await page.$$eval('.fx-flip', (els) => els.length);
  if (faceGhosts < 1) failures.push(`no ghost after face-up draw: ${faceGhosts}`);
  if (flips < 1) failures.push(`no slot flip after face-up draw: ${flips}`);
}

// 3. Reduced motion: nessun fantasma.
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
await seed();
await page.click('[data-fx="deck"]');
await wait(120);
const reducedGhosts = await ghosts();
if (reducedGhosts !== 0) failures.push(`ghosts under reduced motion: ${reducedGhosts}`);

// 4. Reduced motion non rompe il flusso: la carta arriva comunque.
const reducedHand = await page
  .$$eval('.hand-card .card-count', (els) => els.map((el) => Number(el.textContent)))
  .catch(() => []);
if (!reducedHand.length) failures.push('hand empty after reduced-motion draw');

console.log(JSON.stringify({ failures, errors, steps: { deckGhosts, deckBanner, ghostsAfter, reducedGhosts } }, null, 2));
await browser.close();
process.exitCode = failures.length || errors.length ? 1 : 0;
