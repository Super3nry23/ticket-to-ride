# Gallerie: rivelazione animata sulla tratta — design

Data: 2026-12-13
Stato: implementato (2026-12-13) — verificato con la suite completa
Ramo di lavoro: da creare (`feat/gallerie-rivelazione`), base `main` a `a0e46a5`

## Intento

La conquista di una galleria oggi apre un modale che copre il tabellone: le tre
carte rivelate compaiono tutte insieme e la scelta delle carte extra vive nel
modale, con stepper. L'utente lo trova «triste» e vuole che la rivelazione
diventi un momento di gioco: le carte devono comparire **una alla volta**,
legate alla tratta appena pagata, e la scelta delle carte extra deve avvenire
**nella fascia in basso**, con lo stesso gesto della conquista normale. Niente
popup invasivo.

Il flusso del motore non cambia: alla conquista di una galleria il motore
rivela già tre carte, calcola il costo extra e mette lo stato in
`pendingTunnel`; il client le riceve subito (sono pubbliche). Serve quindi solo
cambiare il modo in cui il client presenta la rivelazione e raccoglie il
pagamento extra.

## Obiettivi

- Alla comparsa di `pendingTunnel`, mostrare le tre carte rivelate una alla
  volta, con un'inversione (fronte/retro) e un'animazione breve, ancorate alla
  tratta della galleria.
- Dopo la rivelazione, mostrare il pannello «Completa la galleria» nella fascia
  in basso, con selezione delle carte dalla mano e dagli slot, come per una
  tratta normale.
- Se il giocatore non ha carte sufficienti, mostrare chiaramente che la
  galleria è bloccata e lasciare solo «Rinuncia».
- Non aprire più alcun modale per la galleria.
- Mantenere intatte regole, motore, server, salvataggi, privacy, USA e PWA.

## Non obiettivi

- Non cambiare il motore né il formato di `pendingTunnel`.
- Non cambiare le regole della galleria (3 carte, colore base o locomotiva,
  carte base impegnate, rinuncia che conserva le carte base).
- Non introdurre nuove dipendenze runtime.
- Non ridisegnare il tabellone né la fascia oltre a quanto serve.
- Non toccare il flusso di conquista normale delle tratte.

## Anti-obiettivi

- Sostituire il modale con un altro pannello che copre il tabellone.
- Chiedere le carte extra prima che la rivelazione sia finita.
- Lasciare cliccabili le pesche o la mano durante la rivelazione.
- Animazioni che bloccano il gioco per più di ~2 secondi.
- Replay dell'animazione a ogni aggiornamento della vista.

## Vincoli

- Vanilla ES modules e Node standard library; `puppeteer-core` solo negli
  strumenti di verifica.
- Interfaccia e documentazione in italiano; stile del codice esistente.
- `ttr-europa/` in sola lettura; `MappaEuropa-EtichetteGiuste.jpg` e
  `src/client/mockups/sidebar-rail.html` non vanno toccati.
- Accessibilità: le carte della capsula sono decorative (`aria-hidden`); le
  informazioni e i comandi restano nel pannello della fascia, con focus e
  `aria` già usati dagli altri pannelli.
- `prefers-reduced-motion`: nessuna animazione, rivelazione immediata.
- La capsula vive dentro l'SVG del tabellone, così scala e scorre con la mappa
  su mobile senza calcoli di posizione a schermo.
- La cache del service worker va bumpata (`ttr-v33` → `ttr-v34`) perché
  cambiano JS e CSS.

## Approcci considerati

**A. Cinema sul tabellone (mockup, scartata).**
Le carte compaiono al centro del tabellone con un velo radiale. Molto
scenografico, ma copre la mappa e la tratta appena pagata; con il pannello di
pagamento in basso si perde il legame con la galleria.

**B. Striscia nella fascia (mockup, scartata).**
La rivelazione vive sopra la mano. Discreta, ma il tabellone non partecipa e
l'effetto «le carte escono dal mazzo» si perde.

**C. Capsula sulla tratta (scelta dall'utente il 2026-12-13).**
Le carte compaiono in una capsula sopra il percorso della galleria, con una
linea che le lega alla tratta. La rivelazione resta contestuale e il tabellone
resta leggibile; poi la capsula si ritira e la scelta passa nella fascia.
Scelta perché lega visivamente le carte alla tratta, non copre il gioco e
mantiene il pagamento dove l'utente lo vuole.

## Design

### 1. Stato client della rivelazione (`src/client/js/app.js`)

`ctx.tunnelReveal` descrive l'animazione in corso:

```js
{
  key,          // `${view.version}:${pending.playerId}:${pending.routeId}`
  routeId,
  revealed,     // copia di pending.revealed (3 carte, pubbliche)
  extraNeeded,
  startedAt,
  shown,        // quante carte sono già "scoperte" nel pannello (0..3)
  done,         // true quando la rivelazione è finita
  timers: [],   // timeout da annullare
}
```

- `syncTunnel(vc)` sostituisce il ramo galleria di `syncModals`:
  - se non c'è `pendingTunnel`, annulla i timer e azzera `tunnelReveal` e
    `trayPay`;
  - se la `key` cambia, crea un nuovo `tunnelReveal`, imposta
    `ctx.trayPay = { type: 'tunnel', actorId, routeId, selection }` solo per chi
    può agire (selezione iniziale da `suggestTunnelPayment`), e programma i tick;
  - tick a 260, 500 e 740 ms: incrementa `shown` e chiama `renderTrayOnly(vc)`;
  - a 1900 ms (`200 ms` con `prefers-reduced-motion`): `done = true`,
    `render()` per passare al pannello di pagamento.
- La capsula non viene ridisegnata dai tick: `renderTrayOnly` tocca solo la
  fascia, quindi l'animazione sul tabellone non riparte.
- Se durante la rivelazione arriva un `render()` completo (es. diario), la
  capsula viene ridisegnata: se `Date.now() - startedAt` ha superato la durata
  dell'animazione, le carte sono già statiche, altrimenti l'animazione riparte.
  È un caso raro e solo cosmetico.
- Al `RESOLVE_TUNNEL` (pay o abandon) e al cambio schermata, `tunnelReveal` e i
  suoi timer vengono azzerati.

### 2. Capsula sulla tratta (`src/client/js/board.js`)

`renderGame` passa a `renderBoard` un'opzione:

```js
boardOptions.tunnelReveal = {
  routeId, revealed, extraNeeded, done,
}
```

solo quando `view.pendingTunnel` esiste e `!vc.hidden`. `renderBoard` calcola il
punto medio di `geo.bandPoints` della tratta, lo sposta di ~26 unità SVG lungo
la perpendicolare (sopra la banda) e disegna:

- una linea sottile dal bordo della capsula al punto della tratta;
- un `<foreignObject>` con dentro una capsula HTML:
  - etichetta «Galleria · 3 carte» e nome della tratta;
  - tre carte, ognuna con retro e fronte in 3D, che entrano in scena con
    `animation-delay` progressivo e si girano dopo ~220 ms;
  - un chip «Servono N carte in più» che compare a rivelazione completa.

Posizione e limiti:

- il centro della capsula è clampato a `[150, W - 150]` in X e a `[190, H - 40]`
  in Y, così non esce dal tabellone sulle tratte di bordo;
- la linea di collegamento parte dalla capsula e arriva al punto medio reale
  della tratta, anche quando la capsula è stata clampata;
- `pointer-events: none`: la capsula non intercetta clic.

Classi stabili per gli smoke test: `.tunnel-capsule`, `.tunnel-card` (una per
carta), `.tunnel-cost`.

La capsula è mostrata solo durante la rivelazione (`done === false`); al
passaggio al pagamento sparisce e resta il pannello nella fascia.

### 3. Pagamento nella fascia (`src/client/js/game-ui.js`)

`resolveTrayPay` accetta `pay.type === 'tunnel'` e restituisce:

```js
{
  kind: 'tunnel',
  pending,
  route,
  need: pending.extraNeeded,
  locoSpaces: 0,
  selection,
  cards,
  available,   // tunnelAvailableCounts(pending, hand)
  validation: validateTunnelChoice(pending, hand, cards),
  eligible: (card) =>
    available[card] > 0 && (card === pending.baseColor || card === 'locomotive'),
}
```

`payCardTap` usa `pay.available` per il massimo selezionabile (non il conteggio
della mano intera): le carte base restano in mano ma sono impegnate. La
condizione «un solo colore» non si applica alle gallerie: si possono mischiare
colore base e locomotive.

`payPanel` gestisce `kind === 'tunnel'`:

- titolo «Completa la galleria», badge `+N carte`;
- tratta con pillola «Galleria · lunghezza»;
- riga «Carte base già impegnate: …» quando il giocatore è l'attore;
- slot per le `extraNeeded` carte extra, con rimozione come per le tratte;
- regola «Carte <colore> o locomotive» (o «Solo locomotive» se il colore base è
  locomotiva);
- azioni: «Auto» (ripristina `suggestTunnelPayment`), «Rinuncia»
  (`data-action="tunnel-abandon"`), «Conquista» (`data-action="tunnel-pay"`,
  disabilitata finché la selezione non è valida);
- niente «×» di chiusura: per una galleria aperta l'unica uscita è «Rinuncia».

Durante la rivelazione (`tunnelReveal && !done`) `resolveTrayPay` restituisce
`null`; la fascia mostra un pannello di stato:

- titolo «Galleria», conteggio `shown / 3`, barra a tre segmenti;
- elenco delle tre carte rivelate con «+1» o «scartata»;
- nota sul colore base e sulle locomotive;
- mani, pesche e stazioni disabilitate.

Per i giocatori che non possono agire la fascia mostra lo stesso stato senza
comandi; quando la rivelazione finisce vedono il pannello di attesa standard.

### 4. Rimozione del modale

- `tunnelModal` e il suo ramo in `renderModal` vengono eliminati.
- `modalSignature` non tratta più `tunnel`; `closeModal` non ha più il guard
  per `tunnel`.
- `syncModals` non apre più `ctx.modal` per `pendingTunnel`.
- `changeTunnel`, `tunnel-inc` e `tunnel-dec` vengono eliminati.
- `confirmTunnel` e `abandonTunnel` vengono riscritti per leggere
  `ctx.trayPay` + `resolveTrayPay` (come `confirmPayment`) e dispatchare
  `RESOLVE_TUNNEL` con `pay` o `abandon`.
- Le azioni restano `tunnel-pay` e `tunnel-abandon`, così gli smoke test
  esistenti continuano a funzionare.

### 5. Animazione e stile (`src/client/styles.css`)

- Capsula: pannello scuro con bordo oro, etichetta in maiuscoletto, tre carte
  compatte (retro + fronte), chip del costo.
- Ingresso: le carte partono da sotto, ruotate e trasparenti, e si assestano con
  un rimbalzo breve; il fronte si scopre con una rotazione 3D di ~500 ms.
- Chip del costo in fade dopo l'ultima carta.
- Pannello di stato: barra a tre segmenti che si accende con `shown`, elenco
  con pip colorati, massima larghezza come il pannello di pagamento.
- `@media (prefers-reduced-motion: reduce)`: nessuna animazione, carte subito
  visibili.
- La capsula è in unità SVG: su mobile scala con il tabellone da 960 px; le
  dimensioni delle carte e i font sono scelti perché restino leggibili a quella
  scala.

## Criteri di accettazione

1. Con una galleria pendente non esiste alcun `.modal`; compare
   `.tunnel-capsule` sopra la tratta con esattamente 3 `.tunnel-card`.
2. Le carte si scoprono in sequenza (o subito con reduced motion) e il chip
   «Servono N carte in più» riflette `extraNeeded`.
3. La capsula è ancorata alla tratta (errore massimo ~10 px tra linea e punto
   medio della banda), non esce dal tabellone e non intercetta clic.
4. Dopo ~1,9 s il pannello «Completa la galleria» sostituisce lo stato nella
   fascia; prima di allora la mano non è in modalità pagamento e le pesche sono
   disabilitate.
5. Si possono selezionare solo carte del colore base o locomotive, e solo tra
   quelle non impegnate come base; «Conquista» resta disabilitata finché la
   selezione non è esattamente `extraNeeded` e valida.
6. «Rinuncia» passa il turno senza scartare le carte base; «Conquista» scarta
   base, extra e rivelate e assegna la tratta.
7. La mano e gli slot funzionano come nella conquista normale (tap per
   aggiungere, tap sullo slot per togliere, badge del conteggio).
8. Nessuna modifica a motore, regole, server, salvataggi, privacy, USA.
9. `npm test`, `check-board`, `smoke-ui`, `smoke-europe`, `smoke-mobile`,
   `smoke-online` (USA e Europa) e PWA offline restano verdi.

## Strategia di test

**Unitari (`test/payment.test.js`):**
- `tunnelCardTypes` e `suggestTunnelPayment` continuano a escludere le carte
  base impegnate (già coperti; estendere se serve il caso «base blu + 2 blu
  libere + 0 locomotive»).
- `validateTunnelChoice` rifiuta carte non del colore base, quantità sbagliate
  e carte non possedute (già coperto).

**Smoke Europa (`tools/smoke-europe.mjs`):**
- quando compare una galleria, attendere la fine della rivelazione
  (`[data-action="tunnel-pay"]` con timeout ~4 s);
- verificare: nessun `.modal`, `.tunnel-capsule` presente, 3 `.tunnel-card`,
  `.tunnel-cost` con «2 carte» nel caso giocato, pannello «Completa la
  galleria»;
- dopo la conferma, verificare che `.tunnel-capsule` sparisca e la tratta sia
  del giocatore;
- aggiornare il blocco `tunnelSeen` che oggi legge `.sheet-head h2`,
  `.tunnel-card` e `.tunnel-cost`.

**Verifica manuale:**
- Europa a 1400×820: galleria con 0 extra, 1 extra, 2 extra e caso bloccato;
- ridotta movimento attivo;
- mobile 430×932: capsula leggibile e ancorata, pagamento usabile;
- due client online: l'avversario vede la capsula e lo stato, non i comandi.

## Rischi e questioni aperte

- **`foreignObject`:** Chrome, Firefox e Safari moderni lo supportano; non è
  previsto un fallback SVG puro. Se in verifica desse problemi, la capsula può
  diventare un overlay HTML dentro `.board-scroll` con riposizionamento allo
  scroll.
- **Leggibilità mobile:** la capsula scala con il tabellone (960/1440 ≈ 0,67).
  Carte da ~62 px diventano ~41 px: leggibili, ma da verificare a schermo.
- **Re-render durante l'animazione:** un `render()` completo nel primo secondo
  fa ripartire l'animazione. È cosmetico; la rivelazione dura meno di 2 s.
- **Tempi:** 1,9 s sono voluti, ma se risultano lenti si può scendere a 1,4 s
  cambiando solo le costanti.
- **Cache:** senza bump il browser può servire JS/CSS vecchi e mostrare ancora
  il modale.

## Ordine di realizzazione

1. Aggiungere lo stato `tunnelReveal` e `syncTunnel` in `app.js`; rimuovere
   l'apertura del modale galleria.
2. Rendere la capsula in `board.js` (geometria, foreignObject, classi stabili).
3. Estendere `resolveTrayPay`, `payCardTap`, `payPanel` e `renderTray` per il
   tipo `tunnel`; riscrivere `confirmTunnel`/`abandonTunnel`.
4. Aggiungere lo stile della capsula, del pannello di stato e delle animazioni,
   con reduced motion.
5. Eliminare `tunnelModal` e i resti del modale.
6. Aggiornare `tools/smoke-europe.mjs`; bumpare `ttr-v34`.
7. Eseguire `npm test`, checker, smoke e verifica visiva desktop/mobile/online.
8. Commit sul ramo, merge su `main` solo dopo verifica, push.

## Decisioni prese in questo documento

- **Variante C** (capsula sulla tratta) scelta dall'utente il 2026-12-13.
- **Nessuna modifica al motore:** le carte rivelate sono già pubbliche.
- **Capsula dentro l'SVG** per seguire scala e scorrimento del tabellone.
- **Pagamento nella fascia** con lo stesso pannello delle tratte; azioni
  `tunnel-pay`/`tunnel-abandon` conservate.
- **Rivelazione ~1,9 s**, ridotta a ~0,2 s con `prefers-reduced-motion`.
- **Modale eliminato**, non nascosto.
- **Le carte base restano visibili ma non selezionabili**; la riga «Carte base
  già impegnate» lo spiega.

## Cosa resta al costruttore

- Valori esatti di spostamento, clamp, dimensioni della capsula e tempi delle
  animazioni, da rifinire a schermo.
- Se mostrare la capsula anche all'avversario o solo a chi agisce (qui: a tutti,
  perché le carte sono pubbliche).
- Dettaglio del collegamento capsula–tratta quando la capsula è clampata.
- Se mantenere «Auto» anche per la galleria (qui: sì, ripristina il suggerimento).
- Selezione precisa dei nuovi assert nello smoke Europa.
