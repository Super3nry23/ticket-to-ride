# Interfaccia viva — piano di implementazione

> **For agentic workers:** piano eseguito in sessione nativa. TDD dove c'è
> logica pura; smoke Puppeteer per ciò che è visivo.

**Goal:** Restyling completo ("notturna, carte gioiello") con carte treno
originali in SVG e animazioni event-driven per pesca, banco, tratte e turni.

**Architecture:** `card-art.js` genera i vagoni SVG; `motion.js` confronta due
viste e produce cue puri; `fx.js` cattura gli ancoraggi prima del render e
anima fantasmi/banner dopo; `game-ui.js`/`screens.js` consumano le carte;
`styles.css` rifinisce tutte le schermate.

**Tech Stack:** ES modules, SVG inline, CSS, Web Animations API, Node test
runner, Puppeteer.

**Spec:** `docs/superpowers/specs/2026-12-11-vivid-interface-design.md`

## Global Constraints

- Progetto **non git**: niente init/commit; i checkpoint di verifica
  sostituiscono i commit.
- Nessuna modifica a `src/engine`, `src/server`, dati, regole, formati di
  salvataggio.
- Nessun asset ufficiale né dipendenza nuova; vagoni disegnati da zero.
- Animazioni solo da diff di vista; nessuna informazione nascosta; massimo 8
  fantasmi; `pointer-events:none`; `prefers-reduced-motion` rispettato.
- Cache service worker `ttr-usa-v6` con tutti i nuovi moduli.
- Dev server `http://localhost:3000`; Chrome `/usr/bin/google-chrome`
  `--no-sandbox`; smoke con `?nosw`.

## Review Focus

- Privacy: nessun fantasma/banner/identità di carte avversarie sotto velo.
- Input: le animazioni non bloccano clic, focus o scelta biglietti.
- Mobile: nessun overflow, carte leggibili, striscia biglietti ancora usabile.
- Re-render da polling: nessun effetto a ogni tick; nessun lampeggio etichette.
- Daltonismo: ogni carta ha nome scritto e sagoma diversa, non solo colore.

---

### Task 0: correzioni dalla revisione precedente

**Files:** `src/client/js/board.js`, `src/client/js/board-labels.js`,
`src/client/js/app.js`, `src/client/js/game-ui.js`, `src/client/styles.css`,
`tools/check-board.mjs`.

- [ ] **Test (rosso):** in `check-board.mjs` due biglietti che condividono una
  città devono avere `.tdot` con raggi diversi; lo stato `.is-dimmed` deve
  avere badge con fill grigio (non solo opacità). Oggi falliscono.
- [ ] **Implementa:** indice per città in `renderTicketMarker` → raggio
  `CITY_R + 5 + 3 * ringIndex`; CSS `.is-dimmed .tbadge rect { fill:#2a3834;
  stroke:#7f9497 }`, `.is-dimmed .tbadge text { fill:#93a4a3 }`.
- [ ] **Implementa:** `ctx.ticketViewId = null` in `beginLocalSetup`,
  `startLocal`, `resumeLocal`, `leaveLocal`; selezione biglietti spostata in
  `ctx.ticketChoice = { key, selection }` letta/scritta da `syncModals`,
  `toggleTicket`, `confirmTickets`, `ticketStrip`; nessuna perdita se si apre
  un altro modale.
- [ ] **Verifica:** `node tools/check-board.mjs` → `failed: []`;
  `node tools/smoke-ui.mjs` → `failures: []`, `errors: []`.

### Task 1: arte delle carte

**Files:** Create `src/client/js/card-art.js`, `test/card-art.test.js`.

**Interfaces:**
- `CARD_IDS = ['purple','white','blue','yellow','orange','black','red','green','locomotive','back']`
- `wagonSvg(cardId, { className = 'card-wagon' } = {}) → string` (SVG completo)
- `cardBackSvg({ className = 'card-back' } = {}) → string`
- `cardArtMarkup(cardId) → string` (cornice + vagone + nome, senza badge)
- Ogni SVG: `viewBox="0 0 120 64"` (vagoni) o `0 0 120 160` (dorso), niente
  `<image>`, niente URL esterne.

- [ ] **Test (rosso):** per ogni id il markup contiene `<svg`, `viewBox`,
  almeno un `<path`; le firme dei `d` sono tutte diverse (sagome distinte);
  nessun `http`/`data:`; il dorso è diverso da ogni vagone.
- [ ] **Implementa** i 9 vagoni (carrozza, frigorifero, boxcar, cisterna,
  merci aperto, carbone, ristorante, bestiame, locomotiva) e il dorso.
- [ ] **Verifica:** `node --test test/card-art.test.js` → pass; `npm test` →
  `fail 0`.

### Task 2: carte nell'interfaccia

**Files:** `src/client/js/game-ui.js`, `src/client/styles.css`,
`tools/check-board.mjs`.

- [ ] **Test (rosso):** in `check-board.mjs` ogni `.card--faceup` ha un
  `.card-wagon` SVG e un `.card-name` non vuoto; `.card` ha bordo bianco
  (canali ~245,237,219, tolleranza 30) e sfondo scuro; `.deck-stack` contiene
  `.card-back`; la mano usa `.card-wagon`.
- [ ] **Implementa:** `cardTile` e `faceUpCards` usano `cardArtMarkup`; il
  mazzo usa `cardBackSvg`; i mini del pagamento usano `wagonSvg`; CSS carta:
  bordo bianco 2px, corpo colorato sfumato, angoli ornamentali, vagone
  centrale, nome in basso, badge corallo invariato.
- [ ] **Verifica:** `node tools/check-board.mjs` → `failed: []`;
  `node tools/smoke-ui.mjs` → `errors: []`.

### Task 3: motore delle animazioni (puro)

**Files:** Create `src/client/js/motion.js`, `test/motion.test.js`.

**Interfaces:**
- `snapshotView(view) → { phase, actingPlayerId, hand: {type:count},
  faceUp: string[], routes: {routeId:playerId}, tickets: {playerId:count},
  scores: {playerId:number}, trains: {playerId:number}, logLength,
  finalTurnsRemaining, youId }`
- `diffViews(prev, next) → cue[]` con
  `{ type:'draw-deck', playerId, count, actorIsYou }`,
  `{ type:'draw-faceup', playerId, index, card, actorIsYou }`,
  `{ type:'market-refill', index, card }`,
  `{ type:'draw-tickets', playerId, actorIsYou }`,
  `{ type:'claim', playerId, routeId }`,
  `{ type:'turn', from, to }`,
  `{ type:'score', playerId, delta }`,
  `{ type:'final-round' }`, `{ type:'game-over' }`,
  `{ type:'tickets-open' }`.
- `newLogEntries(prevLength, log) → entries[]` (ultime 2, per il banner).

- [ ] **Test (rosso):** pesca coperta, pesca scoperta + refill, biglietti,
  tratta, turno, punteggio, ultimo giro, fine partita, vista identica, prima
  vista, avversario (mai il tipo di carta, solo `actorIsYou:false`).
- [ ] **Implementa** snapshot e diff; nessun accesso al DOM.
- [ ] **Verifica:** `node --test test/motion.test.js` → pass; `npm test` →
  `fail 0`.

### Task 4: animazioni a schermo

**Files:** Create `src/client/js/fx.js`; modify `src/client/js/app.js`,
`src/client/js/game-ui.js`, `src/client/styles.css`; create
`tools/smoke-motion.mjs`; modify `tools/smoke-ui.mjs`.

**Interfaces:**
- `captureAnchors(root) → { deck, market: rect[], hand, routes: Map,
  players: Map }`
- `playCues(cues, anchors, { root, reducedMotion }) → void`
- Layer `#fx-layer` fisso, `pointer-events:none`, z-index 40; banner
  `role="status"` in alto; fantasmi max 8, durata 420–650 ms.
- `data-fx="deck"`, `data-fx="market-<i>"`, `data-fx="hand"` in `game-ui.js`.

- [ ] **Test (rosso):** `smoke-motion.mjs`: click mazzo → `.fx-ghost` ≥ 1 entro
  150 ms, 0 dopo 900 ms, banner visibile con testo di pesca; con
  `prefers-reduced-motion: reduce` nessun fantasma; click carta scoperta →
  fantasma + `.fx-flip` nello slot; `smoke-ui` resta verde.
- [ ] **Implementa** cattura ancoraggi prima di `innerHTML`, riproduzione dopo
  `mountBoard()`, banner dalle nuove voci di log, `.fx-turn` su turno,
  `.is-claiming` su tratta con vagoni in sequenza (`--i`), `.fx-tickets` su
  apertura scelta; snapshot azzerato sotto velo/prima vista.
- [ ] **Verifica:** `node tools/smoke-motion.mjs` → pass; `node
  tools/smoke-ui.mjs` → `errors: []`, `failures: []`.

### Task 5: restyling schermate

**Files:** `src/client/js/screens.js`, `src/client/styles.css`,
`tools/check-board.mjs`, `tools/smoke-ui.mjs`.

- [ ] **Test (rosso):** home con 3 `.hero-card` (carte reali), nessun overflow
  mobile, risultati con `.result-total` presente, modali con bordo/vetro
  coerente; aggiungere asserzioni dove ragionevole.
- [ ] **Implementa:** token e componenti (radius, ombre, bordi, tipografia),
  home con ventaglio di carte, setup/lobby allineati, gioco con rail 300px e
  vassoio a tre zone, diario animato, risultati a podio, modali coerenti,
  veil rifinito.
- [ ] **Verifica:** `node tools/smoke-ui.mjs`, `smoke-mobile`,
  `check-board` verdi; screenshot desktop/mobile ispezionati.

### Task 6: service worker e regressione

**Files:** `src/client/sw.js`.

- [ ] **Implementa:** cache `ttr-usa-v6`, aggiungi `/js/card-art.js`,
  `/js/motion.js`, `/js/fx.js`.
- [ ] **Verifica completa:** `npm test`, `check-board`, `check-car-overlaps`,
  `check-band-overlaps`, `smoke-ui`, `smoke-motion`, `smoke-mobile`,
  `smoke-offline`, `mockup-shot` → tutti verdi, `errors: []`.
- [ ] **Review finale:** revisore fresco su privacy, input, mobile, polling,
  daltonismo; correzioni e nuova suite.
