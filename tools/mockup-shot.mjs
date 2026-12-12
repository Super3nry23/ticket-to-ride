import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  defaultViewport: { width: 1440, height: 1000, deviceScaleFactor: 1 },
});

const page = await browser.newPage();
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
});
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const response = await page.goto('http://localhost:3000/mockups/night-board.html?nosw', {
  waitUntil: 'networkidle0',
});
await wait(700);
await page.screenshot({ path: '/tmp/opencode/night-board.png', fullPage: true });

const desktop = await page.evaluate(() => ({
  status: document.readyState,
  title: document.title,
  svg: document.querySelector('.board-svg')?.getBoundingClientRect().toJSON(),
  routes: document.querySelectorAll('.route').length,
  owned: document.querySelectorAll('.route.is-owned').length,
  closed: document.querySelectorAll('.route.is-closed').length,
  ready: document.querySelectorAll('.route.is-ready').length,
  labels: document.querySelectorAll('.city-label').length,
  fontReady: document.fonts.check('800 14px Inter'),
}));

await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await wait(400);
await page.screenshot({ path: '/tmp/opencode/night-board-mobile.png', fullPage: true });
const mobile = await page.evaluate(() => ({
  innerWidth,
  scrollWidth: document.documentElement.scrollWidth,
  scrollHeight: document.documentElement.scrollHeight,
  board: document.querySelector('.board-wrap')?.getBoundingClientRect().toJSON(),
}));

console.log(JSON.stringify({ httpStatus: response.status(), errors, desktop, mobile }, null, 2));
await browser.close();
