import puppeteer from 'puppeteer-core';

const BASE = process.env.TTR_BASE_URL ?? 'http://localhost:3000';

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
  defaultViewport: { width: 1280, height: 820, deviceScaleFactor: 1 },
});

const page = await browser.newPage();
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
});
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
const swReady = await page.evaluate(async () => {
  if (!('serviceWorker' in navigator)) return { supported: false };
  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((resolve) => setTimeout(() => resolve(null), 8000)),
  ]);
  return {
    supported: true,
    active: Boolean(registration?.active),
    scriptURL: registration?.active?.scriptURL ?? null,
  };
});
await wait(1000);
const cachesBefore = await page.evaluate(async () => {
  const names = await caches.keys();
  const entries = {};
  for (const name of names) {
    const cache = await caches.open(name);
    entries[name] = (await cache.keys()).length;
  }
  return { names, entries };
});

await page.setOfflineMode(true);
await page.reload({ waitUntil: 'domcontentloaded' });
await wait(1200);
const offline = {
  title: await page.title(),
  screen: await page.evaluate(() => document.body.dataset.screen),
  hero: await page.$eval('.hero h1', (el) => el.textContent.replace(/\s+/g, ' ').trim()).catch(() => null),
  stylesLoaded: await page.evaluate(() => getComputedStyle(document.body).fontFamily),
  fontLoaded: await page.evaluate(() => document.fonts.check('16px Fraunces')),
};
await page.screenshot({ path: '/tmp/opencode/ttr-offline-home.png' });

// Start an offline local game end-to-end.
await page.click('[data-action="local-setup"]');
await wait(300);
const inputs = await page.$$('[data-setup-name]');
for (const [index, name] of ['Enrico', 'Anna'].entries()) {
  await inputs[index].click({ clickCount: 3 });
  await inputs[index].type(name);
}
await page.click('form[data-form="start-local"] button[type="submit"]');
await wait(500);
const veilOffline = Boolean(await page.$('.privacy-veil'));
await page.screenshot({ path: '/tmp/opencode/ttr-offline-game.png' });

// Anche il tabellone Europa deve caricarsi dalla cache, senza rete.
await page.reload({ waitUntil: 'domcontentloaded' });
await wait(600);
await page.click('[data-action="pick-game"][data-game="europe"]');
await wait(300);
await page.click('[data-action="local-setup"]');
await wait(300);
const europeInputs = await page.$$('[data-setup-name]');
for (const [index, name] of ['Enrico', 'Anna'].entries()) {
  await europeInputs[index].click({ clickCount: 3 });
  await europeInputs[index].type(name);
}
await page.click('form[data-form="start-local"] button[type="submit"]');
await wait(700);
const offlineEurope = await page.evaluate(() => ({
  game: document.querySelector('.board-svg')?.dataset.game ?? null,
  cities: document.querySelectorAll('.board-svg .city').length,
  routes: document.querySelectorAll('.board-svg .route').length,
  heroLoaded: Boolean(document.querySelector('.board-svg')),
}));
await page.screenshot({ path: '/tmp/opencode/ttr-offline-europe.png' });

await page.setOfflineMode(false);
console.log(JSON.stringify({ errors, swReady, cachesBefore, offline, veilOffline, offlineEurope }, null, 2));
await browser.close();
