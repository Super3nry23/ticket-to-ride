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
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
});

const page = await browser.newPage();
const errors = [];
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));

await page.goto(`${BASE}/?nosw`, {
  waitUntil: 'networkidle0',
  timeout: 60000,
});

const report = await page.evaluate(async (gameId) => {
  const result = {
    game: gameId,
    error: null,
    expectedRoutes: 0,
    expectedLabels: 0,
    routes: 0,
    labels: 0,
    routesMissingLabel: [],
    routesMissingTitle: [],
    routesMissingHit: 0,
    ownedCars: 0,
    freeSlots: 0,
    closedRoutes: 0,
    cityRings: 0,
    cityCores: 0,
    leaders: 0,
    labelOverlaps: [],
    labelsOutside: [],
    boards: 0,
    mapFits: false,
    labelsOpacityImmediate: null,
    ownCover: [],
    closedViolations: -1,
    focusGroupRule: false,
    readyWithTwoTrains: true,
    readyWithFortyFive: true,
    whiteFill: null,
    greyFill: null,
    closedHitPointer: null,
    rerenderPlaced: false,
    labelMaxDistance: null,
    farthestLabels: [],
    cityRingStroke: null,
    cityRingFill: null,
    cityCoreFill: null,
    slotStrokeWidth: null,
    readyAnimation: null,
    tLines: 0,
    tDimmed: 0,
    tDashCount: 0,
    tDotCount: 0,
    tLabels: 0,
    tBadges: [],
    tLayerAria: null,
    tLinesAfterRerender: 0,
    tRingRadii: [],
    tDimmedBadgeFill: null,
    tDimmedBadgeText: null,
    tDashDash: null,
    tDimmedOpacity: null,
    tDotFill: null,
    tDotStroke: null,
    tBadgeFill: null,
    tDestFill: null,
  };

  try {
    const { renderBoard, mountBoard } = await import('/js/board.js');
    const { gameById } = await import('/engine/games/index.js');
    const def = gameById(gameId);
    result.expectedRoutes = def.routes.length;
    result.expectedLabels = def.cities.length;
    const pairRoute = def.routes.find((route) => route.pairId);
    const plainRoute = def.routes.find((route) => !route.pairId && route.id !== pairRoute.id);
    const view = {
      game: gameId,
      phase: 'playing',
      canAct: true,
      drawsThisTurn: 0,
      routes: { [pairRoute.id]: 'p1', [plainRoute.id]: 'p2' },
      players: [
        { id: 'p1', name: 'Enrico', colorId: 'red', trains: 45 },
        { id: 'p2', name: 'Anna', colorId: 'blue', trains: 45 },
      ],
      rules: { doubleRoutesClosed: true },
      you: { id: 'p1', hand: ['red', 'red', 'red', 'red', 'red', 'red'] },
    };

    const mount = () => {
      document.body.innerHTML = `<div class="game"><div class="board-stage"><div class="board-scroll">${renderBoard(
        view,
        { interactive: true },
      )}</div></div></div>`;
      mountBoard();
    };

    mount();
    await document.fonts.ready;
    await new Promise((resolve) => setTimeout(resolve, 150));

    const routes = [...document.querySelectorAll('.route')];
    const labels = [...document.querySelectorAll('.city-label')];
    const board = document.querySelector('.board-svg');

    result.routes = routes.length;
    result.labels = labels.length;
    result.boards = document.querySelectorAll('.board-svg').length;

    const stage = document.querySelector('.board-stage');
    if (board && stage) {
      const svgRect = board.getBoundingClientRect();
      const stageRect = stage.getBoundingClientRect();
      result.mapFits =
        svgRect.left >= stageRect.left - 0.6 &&
        svgRect.right <= stageRect.right + 0.6 &&
        svgRect.top >= stageRect.top - 0.6 &&
        svgRect.bottom <= stageRect.bottom + 0.6;
    }

    for (const route of routes) {
      if (!route.getAttribute('aria-label')) result.routesMissingLabel.push(route.dataset.routeId);
      if (!route.querySelector('title')) result.routesMissingTitle.push(route.dataset.routeId);
      if (!route.querySelector('.route-hit')) result.routesMissingHit++;
    }

    result.ownedCars = document.querySelectorAll('.route.is-owned .car').length;
    result.freeSlots = document.querySelectorAll('.route.is-free .slot').length;
    result.closedRoutes = document.querySelectorAll('.route.is-closed').length;
    result.cityRings = document.querySelectorAll('.city-ring').length;
    result.cityCores = document.querySelectorAll('.city-core').length;
    result.leaders = document.querySelectorAll('.city-leader').length;

    const firstSlotBody = (selector) => {
      for (const slotEl of document.querySelectorAll(selector)) {
        const body = [...slotEl.querySelectorAll('rect')].find(
          (rect) => rect.getAttribute('fill') && rect.getAttribute('fill') !== 'none',
        );
        if (body) return body;
      }
      return null;
    };
    const white = firstSlotBody('.route--white .slot');
    const grey = firstSlotBody('.route--grey .slot');
    result.whiteFill = white ? getComputedStyle(white).fill : null;
    result.greyFill = grey ? getComputedStyle(grey).fill : null;

    const closedHit = document.querySelector('.route.is-closed .route-hit');
    result.closedHitPointer = closedHit ? getComputedStyle(closedHit).pointerEvents : null;

    const cityRing = document.querySelector('.city-ring');
    const cityCore = document.querySelector('.city-core');
    const slotRect = document.querySelector('.slot rect[fill]:not([fill="none"])');
    const readySlot = document.querySelector('.route.is-ready .slot');
    if (cityRing) {
      const style = getComputedStyle(cityRing);
      result.cityRingStroke = style.stroke;
      result.cityRingFill = style.fill;
    }
    if (cityCore) result.cityCoreFill = getComputedStyle(cityCore).fill;
    if (slotRect) result.slotStrokeWidth = getComputedStyle(slotRect).strokeWidth;
    if (readySlot) result.readyAnimation = getComputedStyle(readySlot).animationName;

    const boardRect = board.getBoundingClientRect();
    const { geometryFor, CITY_R } = await import('/js/route-geometry.js');
    const { CITY_POINTS } = geometryFor(def);
    const distances = labels.map((label) => {
      const node = CITY_POINTS.get(label.dataset.cityId);
      const box = label.getBBox();
      const closestX = Math.max(box.x, Math.min(node.x, box.x + box.width));
      const closestY = Math.max(box.y, Math.min(node.y, box.y + box.height));
      return {
        name: label.textContent,
        distance: Math.hypot(closestX - node.x, closestY - node.y),
      };
    });
    result.labelMaxDistance = Math.round(
      Math.max(...distances.map((item) => item.distance)),
    );
    result.farthestLabels = distances
      .sort((a, b) => b.distance - a.distance)
      .slice(0, 6)
      .map((item) => `${item.name}:${Math.round(item.distance)}`);
    result.ownCover = labels
      .map((label) => {
        const node = CITY_POINTS.get(label.dataset.cityId);
        const box = label.getBBox();
        const closestX = Math.max(box.x, Math.min(node.x, box.x + box.width));
        const closestY = Math.max(box.y, Math.min(node.y, box.y + box.height));
        const distance = Math.hypot(closestX - node.x, closestY - node.y);
        return distance < CITY_R + 10 ? `${label.textContent}:${Math.round(distance)}` : '';
      })
      .filter(Boolean);

    const rects = labels.map((label) => ({
      name: label.textContent,
      rect: label.getBoundingClientRect(),
    }));
    for (let first = 0; first < rects.length; first++) {
      for (let second = first + 1; second < rects.length; second++) {
        const a = rects[first].rect;
        const b = rects[second].rect;
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (overlapX > 0.5 && overlapY > 0.5) {
          result.labelOverlaps.push([rects[first].name, rects[second].name]);
        }
      }
    }
    for (const label of rects) {
      const box = label.rect;
      if (
        box.left < boardRect.left - 0.5 ||
        box.right > boardRect.right + 0.5 ||
        box.top < boardRect.top - 0.5 ||
        box.bottom > boardRect.bottom + 0.5
      ) {
        result.labelsOutside.push(label.name);
      }
    }

    mount();
    result.rerenderPlaced = Boolean(document.querySelector('.city-labels.is-placed'));
    // La classe is-placed deve valere prima di qualsiasi lettura di stile:
    // l'opacità subito dopo il mount non deve partire da 0 (niente lampeggi).
    mount();
    result.labelsOpacityImmediate = getComputedStyle(
      document.querySelector('.city-labels'),
    ).opacity;

    // ---------------- Livello biglietti sul tabellone ----------------
    const view2 = {
      game: gameId,
      phase: 'playing',
      canAct: true,
      drawsThisTurn: 0,
      routes: {},
      players: [
        { id: 'p1', name: 'Enrico', colorId: 'red', trains: 45 },
        { id: 'p2', name: 'Anna', colorId: 'blue', trains: 45 },
      ],
      rules: { doubleRoutesClosed: true },
      you: { id: 'p1', hand: [] },
    };
    const sharedCity = def.cities[0].id;
    const ticketOptions = {
      interactive: false,
      ticketChoice: {
        tickets: [
          { id: 't01', from: sharedCity, to: def.cities[1].id, points: 21 },
          { id: 't02', from: sharedCity, to: def.cities[2].id, points: 20 },
        ],
        selected: ['t01'],
      },
    };
    const mountTickets = () => {
      document.body.innerHTML = `<div class="game"><div class="board-stage"><div class="board-scroll">${renderBoard(
        view2,
        ticketOptions,
      )}</div></div></div>`;
      mountBoard();
    };
    mountTickets();
    await document.fonts.ready;
    await new Promise((resolve) => setTimeout(resolve, 120));
    result.tLines = document.querySelectorAll('.ticket-layer .tline').length;
    result.tDimmed = document.querySelectorAll('.ticket-layer .tline.is-dimmed').length;
    result.tDashCount = document.querySelectorAll('.ticket-layer .tdash').length;
    result.tDotCount = document.querySelectorAll('.ticket-layer .tdot').length;
    result.tLabels = document.querySelectorAll('.city-label.is-dest').length;
    result.tRingRadii = (() => {
      const dots = new Map();
      for (const dot of document.querySelectorAll('.ticket-layer .tdot')) {
        const key = `${dot.getAttribute('cx')}|${dot.getAttribute('cy')}`;
        if (!dots.has(key)) dots.set(key, []);
        dots.get(key).push(Number(dot.getAttribute('r')));
      }
      return [...dots.values()].filter((radii) => radii.length > 1);
    })();
    const dimmedBadgeRect = document.querySelector('.ticket-layer .tline.is-dimmed .tbadge rect');
    const dimmedBadgeText = document.querySelector('.ticket-layer .tline.is-dimmed .tbadge text');
    result.tDimmedBadgeFill = dimmedBadgeRect ? getComputedStyle(dimmedBadgeRect).fill : null;
    result.tDimmedBadgeText = dimmedBadgeText ? getComputedStyle(dimmedBadgeText).fill : null;
    result.tBadges = [...document.querySelectorAll('.ticket-layer .tbadge text')].map(
      (el) => el.textContent,
    );
    result.tLayerAria = document.querySelector('.ticket-layer')?.getAttribute('aria-hidden');
    const dashEl = document.querySelector('.ticket-layer .tdash');
    const dimmedDashEl = document.querySelector('.ticket-layer .tline.is-dimmed .tdash');
    const dotEl = document.querySelector('.ticket-layer .tdot');
    const badgeRectEl = document.querySelector('.ticket-layer .tbadge rect');
    const destLabelEl = document.querySelector('.city-label.is-dest');
    result.tDashDash = dashEl ? getComputedStyle(dashEl).strokeDasharray : null;
    result.tDimmedOpacity = dimmedDashEl ? getComputedStyle(dimmedDashEl).opacity : null;
    result.tDotFill = dotEl ? getComputedStyle(dotEl).fill : null;
    result.tDotStroke = dotEl ? getComputedStyle(dotEl).stroke : null;
    result.tBadgeFill = badgeRectEl ? getComputedStyle(badgeRectEl).fill : null;
    result.tDestFill = destLabelEl ? getComputedStyle(destLabelEl).fill : null;
    mountTickets();
    result.tLinesAfterRerender = document.querySelectorAll('.ticket-layer .tline').length;

    // ---------------- Regressioni da review: X chiusa, focus, tratte pronte ----------------
    const ROUTES = def.routes;
    const ownedPairs = {};
    for (const route of ROUTES) {
      if (route.pairId && route.lane === 0) ownedPairs[route.id] = 'p1';
    }
    const viewPairs = {
      game: gameId,
      phase: 'playing',
      canAct: true,
      drawsThisTurn: 0,
      routes: ownedPairs,
      players: [
        { id: 'p1', name: 'Enrico', colorId: 'red', trains: 45 },
        { id: 'p2', name: 'Anna', colorId: 'blue', trains: 45 },
      ],
      rules: { doubleRoutesClosed: true },
      you: { id: 'p1', hand: [] },
    };
    document.body.innerHTML = `<div class="game"><div class="board-stage"><div class="board-scroll">${renderBoard(
      viewPairs,
      { interactive: false },
    )}</div></div></div>`;
    let closedViolations = 0;
    for (const closedEl of document.querySelectorAll('.route.is-closed')) {
      const group = closedEl.querySelector('g[transform^="translate"]');
      const match = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(group?.getAttribute('transform') ?? '');
      if (!match) continue;
      const markerX = Number(match[1]);
      const markerY = Number(match[2]);
      const closedRoute = ROUTES.find((candidate) => candidate.id === closedEl.dataset.routeId);
      const sibling = ROUTES.find(
        (candidate) => candidate.pairId === closedRoute.pairId && candidate.id !== closedRoute.id,
      );
      const hit = document.querySelector(`.route[data-route-id="${sibling.id}"] .route-hit`);
      if (!hit) continue;
      let minimum = Infinity;
      const totalLength = hit.getTotalLength();
      for (let index = 0; index <= 120; index++) {
        const point = hit.getPointAtLength((totalLength * index) / 120);
        minimum = Math.min(minimum, Math.hypot(point.x - markerX, point.y - markerY));
      }
      if (minimum < 24) closedViolations++;
    }
    result.closedViolations = closedViolations;

    result.focusGroupRule = (() => {
      for (const sheet of document.styleSheets) {
        let rules;
        try {
          rules = sheet.cssRules;
        } catch {
          continue;
        }
        for (const rule of rules) {
          if (rule.selectorText === '.route:focus-visible') return true;
        }
      }
      return false;
    })();

    const trainsView = (trains) => ({
      game: gameId,
      phase: 'playing',
      canAct: true,
      drawsThisTurn: 0,
      routes: {},
      players: [
        { id: 'p1', name: 'Enrico', colorId: 'red', trains },
        { id: 'p2', name: 'Anna', colorId: 'blue', trains: 45 },
      ],
      rules: { doubleRoutesClosed: true },
      you: { id: 'p1', hand: ['red', 'red', 'red', 'red', 'red', 'red'] },
    });
    document.body.innerHTML = `<div class="game"><div class="board-stage"><div class="board-scroll">${renderBoard(
      trainsView(2),
      { interactive: true },
    )}</div></div></div>`;
    const probeRoute = def.routes.find((route) => route.color === 'red' && route.length > 2) ?? def.routes[0];
    result.probeRoute = probeRoute.id;
    result.readyWithTwoTrains = Boolean(document.querySelector(`[data-route-id="${probeRoute.id}"].is-ready`));
    document.body.innerHTML = `<div class="game"><div class="board-stage"><div class="board-scroll">${renderBoard(
      trainsView(45),
      { interactive: true },
    )}</div></div></div>`;
    result.readyWithFortyFive = Boolean(document.querySelector(`[data-route-id="${probeRoute.id}"].is-ready`));
  } catch (error) {
    result.error = error.stack ?? String(error);
  }

  return result;
}, gameId);

// ---------------- Chrome di gioco: vassoio e carte ----------------
await page.goto(`${BASE}/?nosw`, { waitUntil: 'networkidle0' });
await page.evaluate(async (gameId) => {
  localStorage.clear();
  const { createGame, applyAction } = await import('/engine/game.js');
  const game = createGame({
    gameId,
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
  game.players[0].hand = [
    'red', 'red', 'red', 'red', 'red', 'red', 'blue', 'blue', 'locomotive',
  ];
  game.players[0].trains = 4;
  game.players[1].trains = 40;
  localStorage.setItem(
    'ttr:local:v1',
    JSON.stringify({ version: 1, savedAt: Date.now(), privacy: false, game }),
  );
}, gameId);
await page.reload({ waitUntil: 'networkidle0' });
if (await page.$('[data-action="resume-local"]')) {
  await page.click('[data-action="resume-local"]');
  await new Promise((resolve) => setTimeout(resolve, 600));
}

const chrome = await page.evaluate(async () => {
  const channels = (color) => (color?.match(/\d+(\.\d+)?/g) ?? []).map(Number);
  const near = (color, [r, g, b], tolerance = 34) => {
    const values = channels(color);
    if (values.length < 3) return false;
    return (
      Math.abs(values[0] - r) <= tolerance &&
      Math.abs(values[1] - g) <= tolerance &&
      Math.abs(values[2] - b) <= tolerance
    );
  };
  const tray = document.querySelector('.tray');
  const card = document.querySelector('.hand-card:not(.card--locomotive)');
  const count = document.querySelector('.hand-card:not(.card--locomotive) .card-count');
  const loco = document.querySelector('.hand-card.card--locomotive');
  const cardStyle = card ? getComputedStyle(card) : null;
  const countStyle = count ? getComputedStyle(count) : null;
  const cardBackgroundStyle = cardStyle?.backgroundColor ?? null;
  const cardImageStyle = cardStyle?.backgroundImage ?? null;
  const faceUp = document.querySelector('.card--faceup');
  const wagon = card?.querySelector('.card-wagon');
  const deckBack = document.querySelector('.deck-visual .card-back');
  const cardArt = {
    wagonPaths: wagon ? wagon.querySelectorAll('path').length : 0,
    wagonCircles: wagon ? wagon.querySelectorAll('circle').length : 0,
    frame: Boolean(card?.querySelector('.card-frame')),
    name: card?.querySelector('.card-name')?.textContent.trim() ?? '',
    border: cardStyle?.borderTopColor ?? null,
    radius: cardStyle?.borderTopLeftRadius ?? null,
    faceUpWagon: Boolean(faceUp?.querySelector('.card-wagon')),
    faceUpName: faceUp?.querySelector('.card-name')?.textContent.trim() ?? '',
    deckBack: Boolean(deckBack),
    deckBackPaths: deckBack ? deckBack.querySelectorAll('path').length : 0,
  };
  const countBorderWidthStyle = countStyle?.borderTopWidth ?? null;
  const countBorderStyleStyle = countStyle?.borderTopStyle ?? null;
  const countBackgroundStyle = countStyle?.backgroundColor ?? null;
  const trayStyle = tray ? getComputedStyle(tray).borderTopColor : null;
  const locoStyle = loco ? getComputedStyle(loco).borderTopColor : null;
  const viewerChips = [...document.querySelectorAll('.ticket-chip')];
  const firstChip = viewerChips[0];
  const viewer = {
    chipCount: viewerChips.length,
    firstId: firstChip?.dataset.ticketId ?? null,
    activeBefore: !!document.querySelector('.ticket-chip.is-active'),
    layerBefore: document.querySelectorAll('.ticket-layer .tline.is-view').length,
  };
  if (firstChip) firstChip.click();
  await new Promise((resolve) => setTimeout(resolve, 250));
  viewer.activeAfter = !!document.querySelector('.ticket-chip.is-active');
  viewer.layerAfter = document.querySelectorAll('.ticket-layer .tline.is-view').length;
  viewer.layerTicketId = document.querySelector('.ticket-layer .tline.is-view')?.dataset.ticketId ?? null;
  viewer.boardDots = document.querySelectorAll('.ticket-layer .tdot').length;
  viewer.pressedState = document.querySelector('.ticket-chip.is-active')?.getAttribute('aria-pressed') ?? null;
  return {
    trayBorder: trayStyle,
    cardBackground: cardBackgroundStyle,
    cardImage: cardImageStyle,
    cardArt,
    countBorderWidth: countBorderWidthStyle,
    countBorderStyle: countBorderStyleStyle,
    countBackground: countBackgroundStyle,
    locoBorder: locoStyle,
    hasLoco: Boolean(loco),
    viewer,
  };
});
await browser.close();

const failed = [];
if (report.error) failed.push(`evaluate threw: ${report.error}`);
if (report.routes !== report.expectedRoutes) failed.push(`routes=${report.routes} (attese ${report.expectedRoutes})`);
if (report.labels !== report.expectedLabels) failed.push(`labels=${report.labels} (attese ${report.expectedLabels})`);
if (report.boards !== 1) failed.push(`boards=${report.boards}`);
if (!report.mapFits) failed.push('map overflows the board stage');
if (report.routesMissingLabel.length) failed.push(`routes missing aria-label: ${report.routesMissingLabel.length}`);
if (report.routesMissingTitle.length) failed.push(`routes missing title: ${report.routesMissingTitle.length}`);
if (report.routesMissingHit) failed.push(`routes missing hit path: ${report.routesMissingHit}`);
if (!report.ownedCars) failed.push('no owned cars');
if (!report.freeSlots) failed.push('no free slots');
if (!report.closedRoutes) failed.push('no closed routes');
if (!report.cityRings) failed.push('no city rings');
if (!report.cityCores) failed.push('no city cores');
if (report.labelOverlaps.length) failed.push(`label overlaps: ${JSON.stringify(report.labelOverlaps)}`);
if (report.labelsOutside.length) failed.push(`labels outside board: ${JSON.stringify(report.labelsOutside)}`);
if (!report.whiteFill || report.whiteFill === 'none' || report.whiteFill === 'rgba(0, 0, 0, 0)') {
  failed.push(`white slot fill: ${report.whiteFill}`);
}
if (!report.greyFill || report.greyFill === 'none' || report.greyFill === 'rgba(0, 0, 0, 0)') {
  failed.push(`grey slot fill: ${report.greyFill}`);
}
if (report.closedHitPointer !== 'none') failed.push(`closed hit pointer-events: ${report.closedHitPointer}`);
if (!report.rerenderPlaced) failed.push('labels not placed synchronously on re-render');

const channels = (color) => (color?.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
const ringFill = channels(report.cityRingFill);
const coreFill = channels(report.cityCoreFill);
if (!report.cityRingStroke || report.cityRingStroke === 'none') {
  failed.push(`city ring stroke: ${report.cityRingStroke}`);
}
if (ringFill.length !== 3 || ringFill[0] + ringFill[1] + ringFill[2] > 140) {
  failed.push(`city ring fill is not dark: ${report.cityRingFill}`);
}
if (coreFill.length !== 3 || coreFill[0] + coreFill[1] + coreFill[2] < 600) {
  failed.push(`city core fill is not light: ${report.cityCoreFill}`);
}
if (!report.slotStrokeWidth || parseFloat(report.slotStrokeWidth) < 1) {
  failed.push(`slot stroke width: ${report.slotStrokeWidth}`);
}
if (!report.readyAnimation || report.readyAnimation === 'none') {
  failed.push(`ready slot animation: ${report.readyAnimation}`);
}
if (report.tLines !== 2) failed.push(`ticket lines: ${report.tLines}`);
if (report.tDimmed !== 1) failed.push(`dimmed ticket lines: ${report.tDimmed}`);
if (report.tDashCount !== 2) failed.push(`ticket dashes: ${report.tDashCount}`);
if (report.tDotCount !== 4) failed.push(`ticket dots: ${report.tDotCount}`);
if (report.tLabels !== 3) failed.push(`destination labels: ${report.tLabels}`);
if (report.tBadges.join('|') !== '21|20') failed.push(`ticket badges: ${report.tBadges}`);
if (report.tLayerAria !== 'true') failed.push(`ticket layer aria-hidden: ${report.tLayerAria}`);
if (report.tLinesAfterRerender !== 2) failed.push(`ticket lines after rerender: ${report.tLinesAfterRerender}`);
if (!report.tRingRadii.length) failed.push('no shared-city rings found');
for (const radii of report.tRingRadii) {
  if (new Set(radii).size !== radii.length) {
    failed.push(`shared-city rings overlap: ${radii.join(',')}`);
  }
}
const dimmedBadgeChannels = (report.tDimmedBadgeFill?.match(/\d+(\.\d+)?/g) ?? []).map(Number);
if (
  dimmedBadgeChannels.length < 3 ||
  dimmedBadgeChannels[0] + dimmedBadgeChannels[1] + dimmedBadgeChannels[2] <= 90
) {
  failed.push(`dimmed badge is not grey: ${report.tDimmedBadgeFill}`);
}
if (!report.tDimmedBadgeText || report.tDimmedBadgeText === 'none') {
  failed.push(`dimmed badge text: ${report.tDimmedBadgeText}`);
}

const colorChannels = (color) => (color?.match(/\d+(\.\d+)?/g) ?? []).map(Number);
const nearColor = (color, [r, g, b], tolerance = 34) => {
  const values = colorChannels(color);
  if (values.length < 3) return false;
  return (
    Math.abs(values[0] - r) <= tolerance &&
    Math.abs(values[1] - g) <= tolerance &&
    Math.abs(values[2] - b) <= tolerance
  );
};
const tDashNumbers = (report.tDashDash ?? '').match(/\d+(\.\d+)?/g)?.map(Number) ?? [];
if (!tDashNumbers.includes(2) || !tDashNumbers.includes(7)) {
  failed.push(`ticket dash dasharray: ${report.tDashDash}`);
}
if (parseFloat(report.tDimmedOpacity) >= 0.3) failed.push(`dimmed dash opacity: ${report.tDimmedOpacity}`);
if (report.tDotFill !== 'none') failed.push(`ticket dot fill: ${report.tDotFill}`);
if (!report.tDotStroke || report.tDotStroke === 'none') failed.push(`ticket dot stroke: ${report.tDotStroke}`);
const badgeFillChannels = colorChannels(report.tBadgeFill);
if (badgeFillChannels.length < 3 || badgeFillChannels[0] + badgeFillChannels[1] + badgeFillChannels[2] > 140) {
  failed.push(`ticket badge fill is not dark: ${report.tBadgeFill}`);
}
if (
  !nearColor(report.tDestFill, [255, 106, 92], 40) &&
  !nearColor(report.tDestFill, [226, 179, 74], 40)
) {
  failed.push(`destination label fill: ${report.tDestFill}`);
}

const labelsOpacity = parseFloat(report.labelsOpacityImmediate);
if (!(labelsOpacity >= 0.99)) failed.push(`labels opacity on remount: ${report.labelsOpacityImmediate}`);
if (report.ownCover.length) failed.push(`labels cover own node: ${JSON.stringify(report.ownCover)}`);
if (report.closedViolations !== 0) failed.push(`closed X under sibling trains: ${report.closedViolations}`);
if (!report.focusGroupRule) failed.push('missing .route:focus-visible group rule');
if (report.readyWithTwoTrains) failed.push(`${report.probeRoute} ready with only 2 trains`);
if (!report.readyWithFortyFive) failed.push(`${report.probeRoute} not ready with 45 trains`);

const cardArt = chrome.cardArt ?? {};
if (!nearColor(chrome.trayBorder, [255, 106, 92])) {
  failed.push(`tray border is not coral: ${chrome.trayBorder}`);
}
if (!nearColor(cardArt.border, [245, 237, 219], 30)) {
  failed.push(`card border is not paper white: ${cardArt.border}`);
}
if (parseFloat(cardArt.radius) < 5) failed.push(`card radius: ${cardArt.radius}`);
if (!String(chrome.cardImage).includes('gradient')) {
  failed.push(`card face is not a jewel gradient: ${chrome.cardImage}`);
}
if (!cardArt.wagonPaths || cardArt.wagonPaths < 3) {
  failed.push(`hand card has no wagon art: ${cardArt.wagonPaths}`);
}
if (!cardArt.wagonCircles) failed.push('wagon art has no wheels');
if (!cardArt.frame) failed.push('hand card has no ornamental frame');
if (!cardArt.name) failed.push('hand card has no color name');
if (!cardArt.faceUpWagon) failed.push('face-up card has no wagon art');
if (!cardArt.faceUpName) failed.push('face-up card has no color name');
if (!cardArt.deckBack || cardArt.deckBackPaths < 2) {
  failed.push(`deck stack has no card back: ${cardArt.deckBack}`);
}
if (!chrome.countBorderWidth || parseFloat(chrome.countBorderWidth) < 1 || chrome.countBorderStyle === 'none') {
  failed.push(`card count has no border: ${chrome.countBorderWidth} ${chrome.countBorderStyle}`);
}
if (!nearColor(chrome.countBackground, [255, 106, 92])) {
  failed.push(`card count is not coral: ${chrome.countBackground}`);
}
if (!chrome.hasLoco || !nearColor(chrome.locoBorder, [255, 217, 122], 30)) {
  failed.push(`locomotive border is not gold: ${chrome.locoBorder}`);
}

const viewer = chrome.viewer ?? {};
if (viewer.chipCount < 2) failed.push(`ticket chips: ${viewer.chipCount}`);
if (viewer.layerBefore !== 0) failed.push(`viewer layer before click: ${viewer.layerBefore}`);
if (viewer.layerAfter !== 1) failed.push(`viewer layer after click: ${viewer.layerAfter}`);
if (viewer.boardDots !== 2) failed.push(`viewer board dots: ${viewer.boardDots}`);
if (viewer.layerTicketId !== viewer.firstId) failed.push(`viewer ticket id: ${viewer.layerTicketId} vs ${viewer.firstId}`);
if (viewer.pressedState !== 'true') failed.push(`viewer aria-pressed: ${viewer.pressedState}`);

console.log(JSON.stringify({ errors, board: report, chrome, failed }, null, 2));
process.exitCode = errors.length || failed.length ? 1 : 0;
