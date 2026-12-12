# SDD ledger — plan: docs/superpowers/plans/2026-12-11-ticket-choice-on-map.md

Note: not a git repo → no worktree, no commits; verification checkpoints replace commit steps. Native execution (method chosen earlier).

Pre-flight: Task 1 produces ticket-layer.js (TICKET_COLORS, ticketArc) consumed by Tasks 2-4; Task 2 board options ticketChoice/ticketView consumed by Task 3/4 via game-ui; Task 2-4 class names consumed by Task 5 CSS; Task 5 modules consumed by Task 6 SW shell. No interface conflicts found.

Task 1: complete (tests: node --test test/ticket-layer.test.js → 3 pass; npm test → 58/58 fail 0; check-board → failed [])
Task 1: Ruling: the plan's perpendicularity tolerance (|dot| < 0.01·length) is unachievable because ticketArc rounds every coordinate to 1 decimal; the test now asserts |dot| < 0.02·bow·length (perpendicular dominance) after the 6%-bow magnitude check, which still fails if the bow points along the chord. Cost if wrong: a subtly diagonal bow would pass, but magnitude + endpoint checks still pin the visible curve.

Task 2: complete (tests: node tools/check-board.mjs → failed []: tLines 2, tDimmed 1, dots 4, dest labels 4, badges 21/20, aria-hidden, persistenza su re-render; smoke-ui → errors [])

Task 3: complete (tests: node tools/smoke-ui.mjs → failures []: strip presente, hasModal false, markers 3, below-min disabled atteso, veil check ok; check-board → failed []; smoke-mobile → errors [], nessun overflow)
Task 3: Ruling: toggleTicket ora chiama render() completo invece di renderModalOnly, perché striscia e marker vivono nel render del gioco e non nel modale. Costo se sbagliato: un re-render completo per ogni spunta (già il flusso normale di polling), nessun costo funzionale.
Task 3: Ruling: il gate below-min dello smoke non può raggiungere min-1 se il click non aggiorna il DOM: il primo run ROSSO ha mostrato proprio questo (stale DOM). Dopo il fix di toggleTicket il gate è soddisfatto. Costo se sbagliato: nessuno, il test ora inchioda il comportamento reale.

Task 4: complete (tests: node tools/check-board.mjs → failed []: chipCount 2, layerBefore 0, layerAfter 1, boardDots 2, aria-pressed true; smoke-ui → errors [], failures [])
Task 4: Ruling: lo smoke di check-board cattura le stringhe degli stili PRIMA del click sul chip, perché il click causa un render() che rimpiazza il DOM e getComputedStyle su elementi staccati restituisce stringhe vuote (live object). Costo se sbagliato: nessuno, è robustezza del tool di test.

Task 5: complete (tests: node tools/check-board.mjs → failed [] incl. computed styles: dasharray 2/7, dimmed opacity .15, dot fill none + stroke tc, badge scuro, label destinazione corallo/oro; smoke-ui → errors [], failures []; smoke-mobile → errors [], scrollWidth 390)
Task 5: Ruling: la zoomata della mappa è implementata con .board-scroll flex + .board-svg width:104% margin:auto (flex:none), il blocco mobile 960px resta e vince nella sua media query. La verifica visiva è affidata agli smoke+asserzioni perché le immagini non sono ispezionabili in questa sessione. Costo se sbagliato: una crop eccessiva di bussola/etichette non verrebbe notata; mitigato dalla percentuale conservativa (104%) calcolata sui bordi oceanici.

Task 6: complete (tests: npm test → 58/58 fail 0; check-board → failed []; smoke-ui → errors [], failures []; smoke-mobile → errors []; smoke-offline → errors [], cache ttr-usa-v5 25 entries; check-car-overlaps 0; check-band-overlaps 0)
Task 6: Ruling: spec aggiornata a "implementato (2026-12-11)". Costo se sbagliato: se la suite non fosse esaustiva lo stato sovrastimerebbe; i comandi e gli output sono registrati in questo ledger.

Post-review fix (user feedback): Ruling: zoom 104% reverted entirely because with flex auto-margins and a taller-than-stage SVG the overflow goes to the bottom (auto margins collapse to 0 with negative free space), cutting the south edge of the board as the user reported. Back to width/height 100% (letterboxed, no crop). Test: check-board mapFits (svg rect fully inside board-stage) false→true; spec zoom note updated. Cost if wrong: none — the "zoom" was optional polish explicitly reverted by the user.
