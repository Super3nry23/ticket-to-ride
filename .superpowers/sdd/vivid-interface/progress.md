# SDD ledger — vivid interface

Plan: docs/superpowers/plans/2026-12-11-vivid-interface.md
Not a git repo: verification checkpoints replace commits. Native execution.

Task 0: complete (check-board failed [], rings staggered, dimmed badge grey; smoke-ui failures [], errors []; npm test fail 0)
Task 1: complete (test/card-art.test.js → 4 pass; 9 original wagons + back, unique silhouettes, no raster/external assets)
Ruling: card face is the jewel gradient full-bleed with a narrow dark caption band for the color name; the white border and corner filigree frame it. Cost if wrong: a busier face than a neutral one, but names stay readable at 51 px.
Task 2: complete (card art in hand/market/deck/payment; jewel face + 2px paper border + filigree + name band; check-board failed []; smoke-ui errors [] failures [])
Rulings from builder-check (recorded, proceeding):
1. Privacy local: veil stays; public cues (banner/claim/turn) play above it, private card identity cues are skipped under veil.
2. Card face: jewel gradient full-bleed, dark caption band, paper border + filigree; wagon silhouette carries color-blind identification.
3. Polling skips: diff emits every cue up to ghost cap; banner queue uses newest log entries (max 2).
4. One banner surface, queued max 2, latest turn/action messages sequential.
5. Results sheet delayed ~900ms when game-over cue fires so the final claim is seen; input not blocked before it opens.
6. Online actor sees cues from the immediate action response; every render advances the snapshot baseline so polling does not duplicate.
7. Diary stays newest-first; new entries animate in at the top.
Task 3: complete (motion.js pure snapshot/diff + entriesSince/newLogEntries; test/motion.test.js 10 pass; npm test fail 0)
Task 4: complete (fx.js anchors/ghosts/banner/claim/turn/score/tickets; app captures anchors pre-render, diffs post-render, results sheet delayed 950ms; data-fx in game-ui; reduced-motion honoured; smoke-motion failures [] errors []; smoke-ui failures [] errors []; check-board failed []; npm test fail 0)
Task 5: complete (home fan of 3 real hero cards; polished panels/modals/results/focus; hero art in screens.js; smoke-ui home hero assertions + numeric result totals pass; screenshots home/game/results/mobile inspected; smoke-mobile exit 0 errors [])
Task 6: in progress (sw cache ttr-usa-v6 + card-art/motion/fx cached; full suite green: npm test, check-board, check-car-overlaps, check-band-overlaps, check-labels, smoke-ui, smoke-motion, smoke-mobile, smoke-offline, smoke-online, mockup-shot; fresh reviewer dispatched ses_d9988ba54ffeBKigMRf1eM7EvX)
Fix during audit: fx banner no longer inside aria-hidden layer (stage hidden only); veiled local banner names the actor instead of "you".
Round utente (pescata leggibile + ritmo più fluido + carte grandi):
- Pescata: fantasma 60x80 px per 1 s con sosta iniziale; mostra faccia, carrozza e nome; il fantasma vola sulla carta esatta in mano; banner dice la carta pescata ("Peschi una carta rossa coperta") solo al proprietario, mai dietro il velo.
- Ritmo: banner 1,05 s + 140 ms; claim 0,4 s con stagger 42 ms; turno 0,65 s; flip 0,5 s; arrivo in mano a 0,7 s; polling online 1,2 s; azione online con un solo render (niente doppio rimontaggio).
- Carte: mano 64x88 (desktop), 58x79 (tablet), 52x71 (schermi bassi); scoperte 56x74/50x66/44x59; badge conteggio 24x24, font 12 px, solo per gruppi >1; sotto-stack 0-2 livelli sfalsati in basso.
- Revisione fresca applicata: focus ripristinato dopo ogni render; velo role=dialog con focus sul reveal e poi sul mazzo; modali con fallback focus tabindex=-1; risultati locali con autofocus; niente scorciatoia R sopra il velo; niente raffica di cue al rientro da tab nascosta; niente doppio flip sul refill; live region creata al boot.
- Mobile: mercato in colonna sotto 400 px; verificato scrollWidth == innerWidth a 390/375/360/320.
- Suite finale: npm test 0; check-board [] ; check-car/band/labels 0; smoke-ui/motion/mobile/offline/online 0 failures, 0 errors; screenshot desktop e mobile ispezionati.

Round utente (destinazioni in mappa + animazioni più chiare + carte più grandi):
- Destinazioni: il pannello "I tuoi biglietti" resta in partita su desktop e mobile; tocco su un biglietto = riga tratteggiata evidenziata sulla mappa (spessore 4, glow, badge punti invertito) che resta selezionata anche dopo pescate/occupazioni. Dopo aver tenuto i biglietti, l'ultimo scelto viene mostrato subito. Nel modale "I tuoi biglietti" ogni riga ha "Mappa": chiude il modale, evidenzia la destinazione e (sotto 940 px) scorre al tabellone. Tocco di nuovo = deseleziona.
- Animazioni: pescata portata a 1,5 s con sosta centrale più lunga; ghost 68x90 px; banner 1,4 s + 180 ms; arrivo in mano a 1,15 s; claim 0,62 s + 55 ms per vagone; cambio turno 0,9 s; flip 0,68 s; float punti 1,2 s; pulse biglietti 1,05 s. Restano tutte non bloccanti e rispettano prefers-reduced-motion.
- Carte: mano 76x104 (desktop), 68x94 (tablet), 64x88 (schermi bassi); scoperte 64x85/60x79/54x72; nomi 9,5 px in mano e 7,2 px scoperte; badge 26x26 con numero 13 px; stack e colonne del vassoio allargati per evitare overflow (verificato 1440/1366/1200/1080/960/940/768/390/375/320).
- Focus: se dopo un'azione il comando usato sparisce o si disabilita (es. slot scoperto riempito da una locomotiva), il focus va al mazzo invece di cadere sul body.
- Test: aggiunta verifica smoke-ui che la destinazione selezionata resti sulla mappa dopo la pescata; smoke-motion attende la fine del nuovo ghost.
- Service worker: cache portata a ttr-usa-v9.
- Suite finale: npm test 76/76; check-board []; check-car/band/labels 0; smoke-ui/motion/mobile/offline/online 0 failures, 0 errors; mockup-shot ok; screenshot desktop, mobile e modale biglietti ispezionati.

Round utente (biglietti fisici + scelta simultanea + mappa multi-destinazione + reattività):
- Scelta iniziale simultanea: in fase setup ogni giocatore con biglietti pendenti può confermare senza aspettare il turno; la partita passa a "playing" solo quando tutti hanno scelto. Aggiunti `setupPendingIds` e `canAct` per-viewer; rimosso l'avanzamento sequenziale di `setupIndex`.
- Locale hot-seat: `ctx.local.setupCursor` porta il dispositivo al prossimo giocatore ancora da scegliere; il velo privacy resta e mostra il nome corretto. Nessuna scelta iniziale può essere ripetuta ("Hai già scelto...").
- Biglietti fisici: la striscia di scelta usa carte avorio con cornice dorata, accento colore, arco mini-mappa, punti e segno di spunta. La striscia è dockata SOTTO la mappa (board-stage flex), non la copre più: verificato overlap board/strip <= 0 su desktop e 390 px.
- Mappa multi-destinazione: `ctx.ticketViewIds` sostituisce il singolo id; sidebar e modale "I tuoi biglietti" togglano più tratte insieme; `board.js` renderizza `ticketViews[]` con anelli progressivi. La selezione persiste dopo pescate/occupazioni e si somma ai nuovi biglietti tenuti.
- Reattività: il collo di bottiglia era `placeCityLabels` (~900 ms a ogni render). Ora candidati/costi statici precalcolati, 2 passate di rifinitura e layout memorizzato: render tipico ~24 ms, primo calcolo ~160 ms. Animazioni accorciate: ghost 1,05 s, banner 0,95 s, arrivo 0,8 s, claim 0,7 s, turno 0,65 s, flip 0,56 s, float 0,9 s.
- Test: aggiornati game/server test per la simultaneità; smoke-ui verifica facce fisiche, strip fuori mappa, 2 destinazioni attive insieme e persistenza dopo la pescata.
- Service worker: cache portata a ttr-usa-v10.
- Suite finale: npm test 76/76; check-board []; check-car/band/labels 0; smoke-ui/motion/mobile/offline/online 0 failures, 0 errors; screenshot desktop e mobile ispezionati.

Round utente (colonna destra a misura fissa):
- Causa: la rail desktop aveva due righe esplicite (giocatori auto, biglietti 1fr) e la terza — il diario — implicita `auto`. Con 80 voci il diario cresceva e la riga 1fr dei biglietti collassava a 2 px: i biglietti sparivano sotto il diario.
- Fix: su ≥941 px la rail usa `grid-template-rows: auto auto minmax(0, 1fr)` con righe assegnate (giocatori 1, biglietti 2, diario 3). Il diario prende lo spazio residuo e scorre internamente; la lista biglietti ha `min-height/max-height: 132px`, così il pannello resta ~193 px anche con many biglietti.
- Verifica: con 2 vs 80 voci di diario, biglietti 193.2 px e diario 287.5 px identici; log scrollHeight 2319 > clientHeight; nessuna sovrapposizione.
- Test: smoke-ui aggiunge lo step `rail-fixed` (altezze stabili + scroll interno del diario). Suite: npm test 76/76; smoke-ui/mobile/online/motion 0 failures, 0 errors.
- Service worker: cache portata a ttr-usa-v12.
- Rifinitura: su desktop i giocatori hanno `max-height: clamp(150px, 30vh, 270px)` con lista interna scrollabile; sotto 700 px di altezza la lista biglietti scende a 72 px. Verificato 1440x900 (2/5 giocatori), 1366x768, 1280x720, 1024x600: biglietti e diario sempre visibili (log minimo 59 px, scroll interno).

Round utente (stanze automatiche + locomotiva arcobaleno + suoni):
- Stanze aperte: nuovo `GET /api/rooms` che espone solo stanze in lobby, host, posti occupati e joinable (mai token o mani). La home le elenca in un pannello dedicato con polling ogni 5 s, aggiornamento mirato del solo elenco (niente re-render dei campi), aggiornamento al ritorno sulla tab e stato offline dedicato. Un clic precompila codice e nome; se il nome è già inserito entra direttamente. Copy di home/lobby aggiornata: niente più "nessuna lobby pubblica".
- Locomotiva arcobaleno: SVG originale con corpo a gradiente prismatico, cabina blu-viola, ruote dorate e scintilla; carta con sfondo arcobaleno e bordo oro. Il jolly ora è il primo gruppo della mano, così resta visibile anche con molte carte.
- Suoni: modulo Web Audio senza asset esterni (`sound.js`), sblocco al primo gesto, volume basso e interruttore persistente in home, lobby e barra partita. Cue per pescata, tratta, biglietti aperti/tenuti, selezione carte, cambio turno, ultimo giro e fine partita; priorità unica per evitare sovrapposizioni. Rispetta il mute e non produce richieste di rete.
- PWA: `sound.js` aggiunto allo shell e cache portata a `ttr-usa-v16`.
- Test: 79/79 (`server` elenco stanze + `sound` priorità cue + `card-art` arcobaleno); smoke-ui verifica pannello stanze, toggle audio e oscillatori su conferma biglietti/pescata; smoke-online verifica che la stanza compaia da sola nella home di un altro browser e che il clic precompili il form. Tutti gli smoke (ui, online, mobile, motion, offline) 0 errori/0 failure; screenshot home desktop/mobile e mano con jolly ispezionati.

Round utente (volume regolabile + suoni distinguibili):
- Volume: guadagno master alzato da 0,16 a una curva percettiva con predefinito 70 (circa +60% rispetto a prima) e massimo 0,42. Nuovo slider persistente (`ttr:volume:v1`) in home, lobby e nel menu partita, con percentuale e aggiornamento live senza re-render. L'interruttore audio resta separato e ripristina il volume scelto.
- Suoni ridisegnati per non confondersi: pescata coperta = tonfo basso + fruscio; carta scoperta = schiocco acuto + due note alte; tratta = tre sbuffi + accordo ascendente; biglietti = doppio fruscio + intervallo; conferma = timbro + due note; turno = campanella lunga ding-dong; ultimo giro/fine partita = fanfara. Nessun asset esterno.
- CSS: slider nativo stilizzato con riempimento oro, thumb chiaro, variante su carta nel menu e larghezze ridotte su mobile. Verificato a 390px in home e lobby: nessun overflow orizzontale.
- Test: 80/80 con nuovo test volume; smoke-ui verifica slider, persistenza, label 100% e sincronizzazione nel menu partita. Cache PWA portata a `ttr-usa-v16`.

Correzione utente (campanello del turno):
- Il cue `turn` ora porta `toIsYou` calcolato sul nuovo giocatore attivo. `soundForCues` suona la campanella solo se il turno è del giocatore locale; gli altri client non la sentono, pur continuando a sentire i suoni delle azioni. In hot-seat il dispositivo condiviso continua a sentire il cambio turno.
- Test: `motion` verifica il flag dal punto di vista dei due giocatori; `sound` verifica la soppressione; `smoke-online` strumenta le frequenze Web Audio e conferma che dopo una pescata solo il nuovo giocatore riceve la campanella (1568 Hz), mentre chi ha appena chiuso il turno non la riceve.
- Cache PWA portata a `ttr-usa-v17`.

Correzione utente (volume al massimo):
- Il volume predefinito è ora 100/100 con guadagno master 0,52, esattamente il doppio del valore precedente (0,2595). Lo slider parte quindi al massimo e serve solo ad abbassare; chiave storage portata a `ttr:volume:v2` per applicare subito il nuovo livello anche a chi aveva già salvato il vecchio 70.
- CSS: fallback dello slider aggiornato a 100%; verificato a 390px che il cursore al massimo resti dentro il controllo e non allarghi la pagina.
- Test: `sound` verifica partenza a 100 e sola riduzione; `smoke-ui` verifica max=100, default 100, abbassamento a 40 con persistenza e ripristino. Cache PWA portata a `ttr-usa-v18`.

Round utente (volume più alto + icone statistiche):
- Volume master portato da 0,52 a 1,0: quasi il doppio rispetto al giro precedente. Il default resta 100/100 e lo slider serve solo ad abbassare. I guadagni per singolo effetto restano bassi, quindi il picco combinato non satura.
- Pannello giocatori: le tre statistiche ora sono chip con icona e numero — treno (vagoni rimasti, nel colore del giocatore), carte (carte in mano) e biglietto (biglietti destinazione, oro). Tooltip e aria-label mantengono la descrizione completa. Il misuratore dei vagoni resta sotto.
- Verificato con 5 giocatori: i chip stanno su una riga nella colonna da 302px e non allargano la pagina; a 390px restano leggibili e ordinati. La lista giocatori continua a scorrere entro l'altezza fissa, senza spostare biglietti e diario.
- Test: 80/80; smoke-ui controlla i tre chip, le icone e i tooltip. Cache PWA portata a `ttr-usa-v19`.

Round utente (destinazioni completate):
- Motore: nuovo `ticketStatus(state, playerId, tickets)` che calcola `completed` per biglietto. `computeResults` lo riusa. La vista privata (`getView`) include il flag solo in `view.you.tickets`; i biglietti degli avversari restano senza dettagli, quindi nessuna fuga di informazioni.
- Client: i chip nella colonna "I tuoi biglietti" mostrano bordo e sfondo verdi, spunta e pillola "fatta" quando la destinazione è collegata, con tooltip/aria-label. `snapshotView` espone `completedTickets` e `diffViews` emette il cue `ticket-complete` solo se il viewer è lo stesso e il biglietto è passato da non completato a completato.
- Animazione/suono: al completamento il chip pulsa, partono 12 scintille dorate dal biglietto e compare il banner "Destinazione completata: A → B · +N pt"; il suono `ticketdone` (scintillio + arpeggio 659/784/988/1319 Hz e campanella 1568 Hz) ha priorità sotto finale/game-over e sopra la tratta. Con `prefers-reduced-motion` restano stato e banner, senza scintille/pulsazione.
- Nota hot-seat: il dispositivo condiviso passa subito al giocatore successivo, quindi la celebrazione privata non viene mostrata a chi non possiede il biglietto; il segno "fatta" resta visibile al proprietario al turno seguente. In online il giocatore resta il viewer e vede animazione, suono e stato.
- Verifiche: 83/83 test; `smoke-ui` monta una vista sintetica e controlla chip completato, banner, messaggio e scintille; provato a 390px senza overflow. Cache PWA portata a `ttr-usa-v20`.

Correzione utente (destinazione completata al momento della tratta):
- In hot-seat la vista passava subito al giocatore successivo, quindi il cue `ticket-complete` non trovava più la vista di chi aveva appena completato: il biglietto risultava segnato solo al turno seguente. Il flusso ora tiene per 2,4 s la vista privata di chi ha agito quando la mossa chiude una destinazione: chip verde, scintille, banner e suono arrivano subito, poi il dispositivo passa (o compare il velo privacy).
- Durante la pausa le azioni sono già bloccate dal motore (non è più il turno dell'attore); il cue di turno viene rimandato e riprodotto al passaggio, così la campanella non va persa. Con privacy attiva il velo compare dopo la celebrazione e la campanella resta gestita dal velo come prima.
- Il banner generico "occupa una tratta" viene soppresso quando c'è un completamento, per non ritardare il messaggio importante.
- Test: nuovo `newTicketCompletions` (viste diverse non si confrontano), `smoke-ui` verifica in hot-seat chip completato, banner e scintille subito dopo la tratta e il passaggio ad Anna dopo la pausa. Verificato anche che la campanella di turno (1046 Hz) suoni al rilascio con privacy disattivata e che col velo non ci siano fughe. Cache PWA portata a `ttr-usa-v21`.

Diagnosi "avviso destinazione non funziona" (online):
- Causa: il processo del server era avviato alle 11:59, mentre `ticketStatus`/`getView` sono stati aggiornati alle 14:02. Il browser caricava il client nuovo, ma le stanze online ricevevano la vista dal motore vecchio, senza il campo `completed`: nessun cue, nessun chip verde. In locale il motore gira nel browser e funzionava già.
- Rimedio: server riavviato con il codice aggiornato. Verificato con una partita online reale completata via API e client in polling: il server restituisce `t25.completed: true`, il chip diventa verde "fatta" e parte il suono `ticketdone`; la vista dell'avversario non contiene biglietti né flag.
- Guardia: `smoke-online` ora legge la vista privata dal server e fallisce se `you.tickets[].completed` non è booleano, così un server rimasto su codice vecchio viene segnalato subito. Nota operativa: dopo modifiche al motore va riavviato `npm start`; le stanze in corso vengono perse.
