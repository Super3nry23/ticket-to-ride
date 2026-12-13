import puppeteer from 'puppeteer-core';

const requested = process.argv.find((arg) => arg.startsWith('--game='))?.slice('--game='.length) ?? 'usa';
if (requested !== 'usa') {
  console.log(
    JSON.stringify(
      {
        requestedGame: requested,
        game: 'usa',
        skipped: true,
        note: 'check-labels verifica il mockup notturno USA: non esiste un equivalente Europa in mockups/. Usa tools/smoke-europe.mjs per il tabellone Europa.',
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
  defaultViewport: { width: 1440, height: 1000 },
});
const page = await browser.newPage();
const errors = [];
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});
const BASE = process.env.TTR_BASE_URL ?? 'http://localhost:3000';
await page.goto(`${BASE}/mockups/night-board.html?nosw`, {
  waitUntil: 'networkidle0',
  timeout: 60000,
});
await new Promise((resolve) => setTimeout(resolve, 900));

const report = await page.evaluate(() => {
  const project = (element, x, y) =>
    new DOMPoint(x, y).matrixTransform(element.getScreenCTM());
  const polygonHits = (a, b) => {
    for (const polygon of [a, b]) {
      for (let index = 0; index < polygon.length; index++) {
        const first = polygon[index];
        const second = polygon[(index + 1) % polygon.length];
        const nx = -(second.y - first.y);
        const ny = second.x - first.x;
        let minA = Infinity;
        let maxA = -Infinity;
        let minB = Infinity;
        let maxB = -Infinity;
        for (const point of a) {
          const distance = point.x * nx + point.y * ny;
          minA = Math.min(minA, distance);
          maxA = Math.max(maxA, distance);
        }
        for (const point of b) {
          const distance = point.x * nx + point.y * ny;
          minB = Math.min(minB, distance);
          maxB = Math.max(maxB, distance);
        }
        if (maxA < minB || maxB < minA) return false;
      }
    }
    return true;
  };
  const labels = [...document.querySelectorAll('.city-label')].map((element) => {
    const rect = element.getBoundingClientRect();
    return {
      name: element.textContent,
      rect,
      polygon: [
        { x: rect.left, y: rect.top },
        { x: rect.right, y: rect.top },
        { x: rect.right, y: rect.bottom },
        { x: rect.left, y: rect.bottom },
      ],
    };
  });
  const hits = [];
  for (const group of document.querySelectorAll('.slot, .car')) {
    const box = group.getBBox();
    const polygon = [
      project(group, box.x, box.y),
      project(group, box.x + box.width, box.y),
      project(group, box.x + box.width, box.y + box.height),
      project(group, box.x, box.y + box.height),
    ];
    for (const label of labels) {
      if (polygonHits(label.polygon, polygon)) {
        const left = Math.min(...polygon.map((point) => point.x));
        const right = Math.max(...polygon.map((point) => point.x));
        const top = Math.min(...polygon.map((point) => point.y));
        const bottom = Math.max(...polygon.map((point) => point.y));
        const width = Math.max(0, Math.min(label.rect.right, right) - Math.max(label.rect.left, left));
        const height = Math.max(0, Math.min(label.rect.bottom, bottom) - Math.max(label.rect.top, top));
        hits.push({
          name: label.name,
          route: group.closest('.route')?.dataset.routeId,
          area: Math.round(width * height),
        });
      }
    }
  }
  const overlaps = [];
  for (let first = 0; first < labels.length; first++) {
    for (let second = first + 1; second < labels.length; second++) {
      const a = labels[first].rect;
      const b = labels[second].rect;
      if (
        !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)
      ) {
        overlaps.push([labels[first].name, labels[second].name]);
      }
    }
  }
  const distances = (window.__labelDebug ?? []).map((debug) => {
    const nodeX = debug.best.x - Math.cos(debug.best.angle) * debug.best.radius;
    const nodeY = debug.best.y - Math.sin(debug.best.angle) * debug.best.radius;
    const svg = document.querySelector('.board-svg');
    const node = new DOMPoint(nodeX, nodeY).matrixTransform(svg.getScreenCTM());
    const element = document.querySelector(
      `.city-label[data-city-id="${debug.id}"]`,
    );
    const rect = element.getBoundingClientRect();
    const closestX = Math.max(rect.left, Math.min(node.x, rect.right));
    const closestY = Math.max(rect.top, Math.min(node.y, rect.bottom));
    return {
      name: debug.name,
      distance: Math.round(Math.hypot(closestX - node.x, closestY - node.y)),
      radius: Math.round(debug.best.radius),
    };
  });
  return {
    routes: document.querySelectorAll('.route').length,
    cars: document.querySelectorAll('.car').length,
    slots: document.querySelectorAll('.slot').length,
    leaders: document.querySelectorAll('.city-leader').length,
    hitPairs: [...new Set(hits.map((hit) => `${hit.name}/${hit.route}`))],
    hitAreas: hits.sort((a, b) => b.area - a.area).slice(0, 14),
    labelOverlaps: overlaps,
    farthest: distances.sort((a, b) => b.distance - a.distance).slice(0, 12),
    radiusMax: Math.max(...distances.map((item) => item.radius)),
  };
});

console.log(JSON.stringify({ errors, ...report }, null, 2));
await browser.close();
