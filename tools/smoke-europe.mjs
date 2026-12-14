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
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('requestfailed', (request) =>
  errors.push(`requestfailed: ${request.url()} ${request.failure()?.errorText}`),
);

// Seed deterministico: la partita resta una vera partita giocata dall'interfaccia,
// ma la stessa mano di carte rende lo smoke ripetibile. Nessuno stato di gioco
// viene iniettato nel DOM o nel salvataggio.
await page.evaluateOnNewDocument(() => {
  try {
    const original = Crypto.prototype.getRandomValues;
    Crypto.prototype.getRandomValues = function getRandomValues(array) {
      original.call(this, array);
      array.fill(42);
      return array;
    };
  } catch {
    // Senza override lo smoke resta valido, solo non deterministico.
  }
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const report = {
  game: 'europe',
  base: BASE,
  errors,
  failures: [],
  steps: [],
  verified: {},
};

async function textOf(selector) {
  return page
    .$eval(selector, (el) => el.textContent.replace(/\s+/g, ' ').trim())
    .catch(() => null);
}

async function revealIfNeeded() {
  if (!(await page.$('.privacy-veil'))) return false;
  await page.click('[data-action="reveal"]');
  await wait(200);
  return true;
}

async function gameOver() {
  return page.evaluate(
    () =>
      Boolean(document.querySelector('.tray--over')) ||
      (document.querySelector('.gamebar-status')?.textContent ?? '').includes('Partita conclusa'),
  );
}

async function clickRoute(routeId) {
  await page.evaluate((id) => {
    document
      .querySelector(`.board-svg .route[data-route-id="${id}"]`)
      ?.scrollIntoView({ block: 'center', inline: 'center' });
  }, routeId);
  await wait(40);
  const point = await page.evaluate((id) => {
    const route = document.querySelector(`.board-svg .route[data-route-id="${id}"]`);
    const hit = route?.querySelector('.route-hit');
    if (!hit) return null;
    const length = hit.getTotalLength();
    for (const ratio of [0.5, 0.4, 0.6, 0.3, 0.7]) {
      const local = hit.getPointAtLength(length * ratio);
      const screen = new DOMPoint(local.x, local.y).matrixTransform(hit.getScreenCTM());
      if (
        screen.x >= 0 &&
        screen.y >= 0 &&
        screen.x <= window.innerWidth &&
        screen.y <= window.innerHeight
      ) {
        const target = document.elementFromPoint(screen.x, screen.y);
        if (target?.closest(`[data-route-id="${id}"]`)) return { x: screen.x, y: screen.y };
      }
    }
    route.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return null;
  }, routeId);
  if (point) await page.mouse.click(point.x, point.y);
  await wait(180);
  const opened = Boolean(await page.$('[data-action="payment-confirm"]'));
  return { realClick: Boolean(point), opened };
}

try {
  // ---------------- Home: scelta Europa ----------------
  await page.goto(`${BASE}/?nosw`, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts.ready);
  await wait(400);

  const home = await page.evaluate(() => ({
    choices: [...document.querySelectorAll('[data-action="pick-game"]')].map((el) => ({
      game: el.dataset.game,
      label: el.querySelector('b')?.textContent.trim(),
      pressed: el.getAttribute('aria-pressed'),
    })),
    hero: document.querySelector('.hero .eyebrow')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
    selected: document.querySelector('[data-action="pick-game"].is-selected')?.dataset.game ?? null,
  }));
  report.steps.push({ step: 'home', ...home });
  if (home.choices.length !== 2) report.failures.push(`scelte tabellone in home: ${home.choices.length}`);
  if (!home.choices.some((choice) => choice.game === 'europe')) report.failures.push('manca la scelta Europa');
  if (home.selected !== 'usa') report.failures.push(`selezione iniziale inattesa: ${home.selected}`);

  await page.click('[data-action="pick-game"][data-game="europe"]');
  await wait(350);
  const picked = await page.evaluate(() => ({
    pressed: document
      .querySelector('[data-action="pick-game"][data-game="europe"]')
      ?.getAttribute('aria-pressed'),
    selected: document.querySelector('[data-action="pick-game"].is-selected')?.dataset.game ?? null,
    hero: document.querySelector('.hero .eyebrow')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
    title: document.querySelector('.hero h1')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
    chips: [...document.querySelectorAll('.expansion-chips .chip')].map((el) => ({
      text: el.textContent.replace(/\s+/g, ' ').trim(),
      disabled: el.getAttribute('aria-disabled') === 'true',
    })),
  }));
  report.steps.push({ step: 'pick-europe', ...picked });
  if (picked.selected !== 'europe' || picked.pressed !== 'true') {
    report.failures.push(`Europa non selezionata: ${JSON.stringify(picked.selected)}/${picked.pressed}`);
  }
  if (!picked.hero?.includes('Europa')) report.failures.push(`hero non Europa: ${picked.hero}`);
  if (!picked.title?.includes('Europa')) report.failures.push(`titolo non Europa: ${picked.title}`);
  const disabledChips = picked.chips.filter((chip) => chip.disabled);
  if (picked.chips.length !== 5 || disabledChips.length !== 4) {
    report.failures.push(`chip espansioni: ${JSON.stringify(picked.chips)}`);
  }

  // ---------------- Setup locale 2 giocatori ----------------
  await page.click('[data-action="local-setup"]');
  await wait(350);
  const setup = await page.evaluate(() => ({
    pressed: document
      .querySelector('[data-action="setup-game"][data-game="europe"]')
      ?.getAttribute('aria-pressed'),
    inputs: document.querySelectorAll('[data-setup-name]').length,
    aside: document.querySelector('.aside-note')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
    privacy: document.querySelector('[data-privacy-input]')?.checked,
  }));
  report.steps.push({ step: 'setup', ...setup });
  if (setup.pressed !== 'true') report.failures.push('setup non propone Europa');
  if (setup.inputs !== 2) report.failures.push(`campi giocatore: ${setup.inputs}`);
  if (!setup.aside?.includes('stazioni')) report.failures.push(`nota setup: ${setup.aside}`);

  const inputs = await page.$$('[data-setup-name]');
  for (const [index, name] of ['Enrico', 'Anna'].entries()) {
    await inputs[index].click({ clickCount: 3 });
    await inputs[index].type(name);
  }
  if (setup.privacy) await page.click('[data-privacy-input]');
  await page.click('form[data-form="start-local"] button[type="submit"]');
  await page.waitForSelector('.board-svg', { timeout: 8000 });
  await page.evaluate(() => document.fonts.ready);
  await wait(450);

  // ---------------- Biglietti iniziali: tieni almeno il minimo ----------------
  const ticketSteps = [];
  for (let attempt = 0; attempt < 12; attempt++) {
    await revealIfNeeded();
    if (!(await page.$('[data-action="ticket-confirm"]'))) {
      const status = await textOf('.gamebar-status');
      if (status?.includes('In viaggio')) break;
      await wait(250);
      continue;
    }
    const before = await page.evaluate(() => ({
      count: document.querySelector('.selection-count')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
      selected: document.querySelectorAll('.ticket-card.is-selected').length,
      cards: document.querySelectorAll('.ticket-card').length,
      disabled: document.querySelector('[data-action="ticket-confirm"]')?.disabled,
    }));
    if (before.disabled) {
      const free = await page.$('.ticket-card:not(.is-selected)');
      if (free) await free.click();
      await wait(150);
    }
    await page.click('[data-action="ticket-confirm"]');
    await wait(450);
    ticketSteps.push(before);
  }
  report.steps.push({ step: 'tickets', kept: ticketSteps });
  if (ticketSteps.length < 2) report.failures.push(`scelte biglietti: ${ticketSteps.length}`);
  if (ticketSteps.some((step) => step.cards !== 4 || step.selected < 2)) {
    report.failures.push(`biglietti iniziali Europa inattesi: ${JSON.stringify(ticketSteps)}`);
  }
  const statusAfterTickets = await textOf('.gamebar-status');
  if (!statusAfterTickets?.includes('In viaggio')) {
    report.failures.push(`partita non avviata dopo i biglietti: ${statusAfterTickets}`);
  }

  // ---------------- Tabellone Europa ----------------
  const board = await page.evaluate(() => {
    const svg = document.querySelector('.board-svg');
    return {
      game: svg?.dataset.game ?? null,
      aria: svg?.getAttribute('aria-label') ?? null,
      cityNodes: document.querySelectorAll('.board-svg .city').length,
      cityLabels: document.querySelectorAll('.board-svg .city-label').length,
      routes: document.querySelectorAll('.board-svg .route').length,
      tunnelRoutes: [...document.querySelectorAll('.board-svg .route')].filter((el) =>
        (el.getAttribute('aria-label') ?? '').includes('galleria'),
      ).length,
      ferryRoutes: [...document.querySelectorAll('.board-svg .route')].filter((el) =>
        (el.getAttribute('aria-label') ?? '').includes('traghetto'),
      ).length,
      badges: document.querySelectorAll('.board-svg .route-badge').length,
      tunnelSlots: document.querySelectorAll('.board-svg .slot--tunnel').length,
      legend: document.querySelector('.board-legend')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
      stationsLeft: document.querySelector('.player-row .player-stat--stations b')?.textContent.trim() ?? null,
      actor: document.querySelector('.turn-copy h2')?.textContent.trim() ?? null,
    };
  });
  report.steps.push({ step: 'board', ...board });
  if (board.game !== 'europe') report.failures.push(`board data-game: ${board.game}`);
  if (!board.aria?.includes('Europa')) report.failures.push(`board aria-label: ${board.aria}`);
  if (board.cityNodes !== 47) report.failures.push(`città nel DOM: ${board.cityNodes}`);
  if (board.cityLabels !== 47) report.failures.push(`etichette città: ${board.cityLabels}`);
  if (board.routes !== 101) report.failures.push(`tratte nel DOM: ${board.routes}`);
  if (board.tunnelRoutes !== 19) report.failures.push(`gallerie nel DOM: ${board.tunnelRoutes}`);
  if (board.ferryRoutes !== 13) report.failures.push(`traghetti nel DOM: ${board.ferryRoutes}`);
  if (board.badges !== 0) report.failures.push(`simboli sulle tratte: ${board.badges}`);
  if (board.tunnelSlots !== 59) report.failures.push(`vagoni galleria: ${board.tunnelSlots}`);
  if (!board.legend?.includes('Galleria') || !board.legend?.includes('Loco obbligatoria')) {
    report.failures.push(`legenda tabellone: ${board.legend}`);
  }

  // Nessuna galleria pendente: il pannello galleria non deve esistere.
  const tunnelAbsent = await page.evaluate(() => ({
    modal: Boolean(document.querySelector('.modal')),
    pay: document.querySelectorAll('[data-action="tunnel-pay"]').length,
    abandon: document.querySelectorAll('[data-action="tunnel-abandon"]').length,
    capsule: document.querySelectorAll('.tunnel-capsule').length,
    status: document.querySelectorAll('.tunnel-status').length,
  }));
  report.steps.push({ step: 'tunnel-absent', ...tunnelAbsent });
  if (Object.values(tunnelAbsent).some((value) => value !== false && value !== 0)) {
    report.failures.push(`interfaccia galleria presente senza galleria: ${JSON.stringify(tunnelAbsent)}`);
  }

  // ---------------- Stazione: apre il pannello e costruisce davvero ----------------
  const stationButton = await page.$('[data-action="toggle-station"]');
  if (!stationButton) {
    report.failures.push('manca il pulsante Stazione in Europa');
  } else {
    await stationButton.click();
    await wait(350);
    const stationMode = await page.evaluate(() => ({
      active: document
        .querySelector('[data-action="toggle-station"]')
        ?.getAttribute('aria-pressed'),
      pickableCities: document.querySelectorAll('.board-svg .city.is-station-pickable').length,
      pickableLabels: document.querySelectorAll('.board-svg .city-label.is-station-pickable').length,
    }));
    report.steps.push({ step: 'station-mode', ...stationMode });
    if (stationMode.active !== 'true') report.failures.push('modalità stazione non attiva');
    if (stationMode.pickableCities < 40) {
      report.failures.push(`città selezionabili per la stazione: ${stationMode.pickableCities}`);
    }

    await page.click('.board-svg .city-label.is-station-pickable');
    await page.waitForSelector('[data-action="station-confirm"]', { timeout: 5000 });
    const stationPanel = await page.evaluate(() => ({
      modal: Boolean(document.querySelector('.modal')),
      title: document.querySelector('.pay-panel-title')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
      city: document.querySelector('.pay-panel-name')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
      count: document.querySelector('.pay-panel-count b')?.textContent.trim() ?? null,
      confirmDisabled: document.querySelector('[data-action="station-confirm"]')?.disabled ?? null,
      tunnelUi: document.querySelectorAll(
        '[data-action="tunnel-pay"], [data-action="tunnel-abandon"], .tunnel-capsule, .tunnel-status',
      ).length,
    }));
    report.steps.push({ step: 'station-panel', ...stationPanel });
    if (stationPanel.modal) report.failures.push('modale stazione aperta invece della fascia');
    if (stationPanel.title !== 'Costruisci stazione' || !stationPanel.city) {
      report.failures.push(`pannello stazione inatteso: ${JSON.stringify(stationPanel)}`);
    }
    if (stationPanel.tunnelUi !== 0) report.failures.push('pannello stazione contaminato dalla galleria');    if (stationPanel.confirmDisabled !== false) {
      report.failures.push(`conferma stazione disabilitata: ${stationPanel.confirmDisabled}`);
    }
    if (stationPanel.confirmDisabled === false) {
      await page.click('[data-action="station-confirm"]');
      await wait(800);
    }
    const afterStation = await page.evaluate(() => ({
      built: document.querySelectorAll('.board-svg .city-station').length,
      stations: [...document.querySelectorAll('.player-row .player-stat--stations b')].map((el) =>
        el.textContent.trim(),
      ),
      log: [...document.querySelectorAll('.log-item p')]
        .slice(0, 4)
        .map((el) => el.textContent.replace(/\s+/g, ' ').trim()),
      modal: Boolean(document.querySelector('.modal')),
    }));
    report.steps.push({ step: 'station-built', ...afterStation });
    if (afterStation.built !== 1) report.failures.push(`stazioni sulla plancia: ${afterStation.built}`);
    if (afterStation.stations.filter((value) => value === '2').length !== 1) {
      report.failures.push(`stazioni rimaste: ${JSON.stringify(afterStation.stations)}`);
    }
    if (!afterStation.log.some((line) => line.includes('costruisce una stazione'))) {
      report.failures.push(`diario senza stazione: ${JSON.stringify(afterStation.log)}`);
    }
    if (afterStation.modal) report.failures.push('modale stazione rimasta aperta');
  }

  // ---------------- Partita completa dall'interfaccia ----------------
  let tunnelSeen = null;
  let tunnelPanelSeen = false;
  let routeClicks = 0;
  let draws = 0;
  const actions = [];
  for (let step = 0; step < 1200; step++) {
    if (await gameOver()) break;
    await revealIfNeeded();

    if (await page.$('[data-action="ticket-confirm"]')) {
      await page.click('[data-action="ticket-confirm"]');
      await wait(250);
      continue;
    }

    if (await page.$('[data-action="tunnel-pay"], [data-action="tunnel-abandon"]')) {
      if (!tunnelSeen) {
        tunnelSeen = await page.evaluate(() => ({
          capsule: document.querySelectorAll('.tunnel-capsule').length,
          cards: document.querySelectorAll('.tunnel-capsule .tunnel-card').length,
          cost: document.querySelector('.tunnel-capsule .tunnel-cost')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
          modal: Boolean(document.querySelector('.modal')),
          payVisible: Boolean(document.querySelector('[data-action="tunnel-pay"]')),
        }));
        report.steps.push({ step: 'tunnel-reveal', ...tunnelSeen });
      }
      const panel = await page.evaluate(() => ({
        title: document.querySelector('.pay-panel--tunnel .pay-panel-title')?.textContent.trim() ?? null,
        capsule: document.querySelectorAll('.tunnel-capsule').length,
      }));
      if (!tunnelPanelSeen) {
        tunnelPanelSeen = true;
        report.steps.push({ step: 'tunnel-panel', ...panel });
        if (panel.title !== 'Completa la galleria') {
          report.failures.push(`pannello galleria inatteso: ${JSON.stringify(panel)}`);
        }
        if (panel.capsule !== 1) report.failures.push('capsula sparita mentre il pannello di pagamento è aperto');
      }
      actions.push('tunnel');
      const pay = await page.$('[data-action="tunnel-pay"]:not([disabled])');
      if (pay) await pay.click();
      else await page.click('[data-action="tunnel-abandon"]');
      await wait(450);
      continue;
    }

    if (await page.$('.tunnel-capsule')) {
      if (!tunnelSeen) {
        tunnelSeen = await page.evaluate(() => ({
          capsule: document.querySelectorAll('.tunnel-capsule').length,
          cards: document.querySelectorAll('.tunnel-capsule .tunnel-card').length,
          cost: document.querySelector('.tunnel-capsule .tunnel-cost')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
          modal: Boolean(document.querySelector('.modal')),
          payVisible: Boolean(document.querySelector('[data-action="tunnel-pay"]')),
        }));
        report.steps.push({ step: 'tunnel-reveal', ...tunnelSeen });
        if (tunnelSeen.modal) report.failures.push('modale galleria aperto durante la rivelazione');
        if (tunnelSeen.cards !== 3) report.failures.push(`carte rivelate nella capsula: ${tunnelSeen.cards}`);
        if (tunnelSeen.payVisible) report.failures.push('pagamento galleria visibile durante la rivelazione');
      }
      await wait(300);
      continue;
    }

    if (await page.$('[data-action="payment-confirm"]')) {
      const confirm = await page.$('[data-action="payment-confirm"]:not([disabled])');
      if (confirm) await confirm.click();
      else {
        const auto = await page.$('[data-action="payment-auto"]');
        if (auto) await auto.click();
      }
      await wait(280);
      continue;
    }

    if (await page.$('[data-action="station-confirm"]')) {
      await page.click('[data-action="station-confirm"]');
      await wait(350);
      continue;
    }

    const tunnelRoute = await page.$('.board-svg .route.is-ready[aria-label*="galleria"]');
    const readyRoute = tunnelRoute ?? (await page.$('.board-svg .route.is-ready'));
    if (readyRoute) {
      const routeId = await readyRoute.evaluate((el) => el.dataset.routeId);
      const click = await clickRoute(routeId);
      routeClicks++;
      if (!click.opened) {
        const fallback = await page.$('[data-action="payment-confirm"]');
        if (fallback) continue;
        // La tratta potrebbe essere cambiata nel frattempo: un giro perso non blocca.
        await wait(150);
      }
      continue;
    }

    const deck = await page.$('[data-action="draw-deck"]:not([disabled])');
    if (deck) {
      await deck.click();
      draws++;
      await wait(140);
      continue;
    }
    const faceup = await page.$('[data-action="draw-faceup"]:not([disabled])');
    if (faceup) {
      await faceup.click();
      draws++;
      await wait(140);
      continue;
    }
    await wait(150);
  }

  const over = await gameOver();
  report.steps.push({
    step: 'autoplay',
    over,
    routeClicks,
    draws,
    actions: actions.length,
    finalTurns: await textOf('.final-note'),
    actor: await textOf('.turn-copy h2'),
  });
  report.verified.fullGame = over;
  if (!over) report.failures.push('la partita non è arrivata alla fine entro il limite di mosse');

  if (over) {
    let results = await page.evaluate(() => ({
      rows: document.querySelectorAll('.result-row').length,
      totals: [...document.querySelectorAll('.result-total')].map((el) => el.textContent.trim()),
      title: document.querySelector('.sheet-head h2')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
    }));
    if (!results.rows) {
      const show = await page.$('[data-action="show-results"]');
      if (show) await show.click();
      await page.waitForSelector('.result-row', { timeout: 5000 }).catch(() => {});
      results = await page.evaluate(() => ({
        rows: document.querySelectorAll('.result-row').length,
        totals: [...document.querySelectorAll('.result-total')].map((el) => el.textContent.trim()),
        title: document.querySelector('.sheet-head h2')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
      }));
    }
    report.steps.push({ step: 'results', ...results });
    if (results.rows !== 2) report.failures.push(`righe risultati: ${results.rows}`);
    if (results.totals.length !== 2 || results.totals.some((total) => !/^-?\d+$/.test(total))) {
      report.failures.push(`punteggi finali: ${JSON.stringify(results.totals)}`);
    }
  }

  report.verified = {
    ...report.verified,
    homeEuropePicker: picked.selected === 'europe',
    localTwoPlayers: setup.inputs === 2,
    initialTicketsKept: ticketSteps.length >= 2,
    boardEurope: board.game === 'europe',
    cities: board.cityNodes,
    routes: board.routes,
    stationPanelOpened: report.steps.some((step) => step.step === 'station-panel'),
    stationBuilt: report.steps.some((step) => step.step === 'station-built' && step.built === 1),
    tunnelUiAbsentWithoutPending: Object.values(tunnelAbsent).every(
      (value) => value === false || value === 0,
    ),
    tunnelResolved: Boolean(tunnelSeen),
    tunnel: tunnelSeen,
  };

  await page.screenshot({ path: '/tmp/opencode/ttr-europe-smoke.png', fullPage: true });
} catch (error) {
  report.failures.push(`smoke interrotto: ${error.stack ?? error.message}`);
  await page.screenshot({ path: '/tmp/opencode/ttr-europe-smoke-error.png' }).catch(() => {});
} finally {
  await page.evaluate(() => localStorage.clear()).catch(() => {});
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
  process.exitCode = errors.length || report.failures.length ? 1 : 0;
}
