# Interfaccia viva — design

Data: 2026-12-11
Stato: proposta da approvare
Direzione scelta: **A. Notturna, carte gioiello** (2026-12-11)

## Intento

Il gioco deve sembrare vivo e curato, non un pannello di controllo. La mappa
notturna resta il centro; tutta la cornice (home, preparazione, stanza, partita,
risultati, modali) viene ripulita e modernizzata. Le carte treno diventano il
pezzo prezioso dell'interfaccia, ispirate alle carte classiche (bordo bianco,
fascia colorata, cornice ornata, vagone al centro) ma ridisegnate da zero.
Ogni azione importante deve *vedersi*: pescare dal mazzo, prendere una carta
scoperta, rifornire il banco, pescare biglietti, occupare una tratta, passare
il turno. Il diario resta come cronaca, non come unico modo per capire cosa è
successo.

## Obiettivi

- Un solo linguaggio visivo: vetro scuro, ink-navy, corallo/oro/menta, Inter
  per l'interfaccia e Fraunces per i titoli; niente residui pergamena.
- Carte treno originali e riconoscibili: 8 colori + locomotiva + dorso,
  ciascuna con un vagone diverso (forma + colore, non solo colore).
- Animazioni event-driven visibili ma brevi (140–650 ms), con "riduci
  movimento" rispettato e nessun blocco dell'input.
- Feedback immediato delle azioni senza guardare il diario: carta che vola,
  banco che si rifornisce, treni che si posano, turno che cambia, punti che
  salgono.
- Più respiro nella schermata di gioco: mappa protagonista, barra laterale
  compatta, vassoio ordinato in tre zone (turno, mano, mercato).
- Desktop e mobile: nessun overflow orizzontale, carte leggibili a 51 px,
  animazioni fluide anche su telefono.

## Non obiettivi

- Nessuna modifica a regole, motore, server, dati o formati di salvataggio.
- Nessun asset ufficiale Days of Wonder/BGA: la foto di riferimento non viene
  usata né copiata; i vagoni sono disegni originali in SVG.
- Nessun suono, nessuna voce, nessuna dipendenza npm nuova.
- Nessun evento lato server per le animazioni: tutto deriva dal confronto
  degli stati già ricevuti dal polling.
- Nessuna rivelazione di informazioni nascoste: le carte in mano agli avversari
  non vengono mai mostrate, nemmeno in animazione.
- Nessuna modifica alla geometria della mappa o alle regole di posizionamento
  delle etichette.

## Antigol

- Animazioni che ritardano il gioco, si accodano o fanno aspettare il turno.
- Carte illeggibili, testi minuscoli, colori che si confondono (daltonismo).
- Effetti che coprono la mappa o intercettano clic.
- Interfaccia "glass" generica che perde l'identità ferroviaria notturna.

## Vincoli

- Moduli ES, JS/CSS/SVG puri; nessun framework. PWA offline: il service worker
  deve includere i nuovi moduli (cache `ttr-usa-v6`).
- Il tabellone continua a essere un solo SVG `viewBox 0 0 1400 820`; le
  animazioni non modificano il DOM del tabellone in modo permanente.
- Le animazioni derivano da uno snapshot della vista precedente e una della
  vista nuova; funzionano identiche in locale (hot-seat) e online (polling
  1,6 s). Quando il polling salta più azioni, si anima l'ultima e si mostrano
  fino a due banner.
- Solo `transform` e `opacity` in animazione; overlay `pointer-events: none`;
  massimo 8 "fantasmi" contemporanei; nessun layout shift (le carte hanno
  dimensioni riservate).
- Privacy: banner, fantasmi e marker non compaiono sotto il velo; nessuna
  animazione deve svelare la carta pescata da un avversario.
- Copy italiana esistente riusata; nessun nuovo testo di regole.

## Approcci considerati

### Aspetto

- **A. Notturna, carte gioiello** — scelta. Continuità con la mappa approvata;
  le carte sono l'unico oggetto brillante e prezioso; cornice scura e pulita.
- **B. Tavolo vintage** — pannelli crema/ottone coerenti con le carte classiche,
  ma perde contrasto con la mappa e costa un restyling completo della palette.
- **C. Glass moderno** — dark minimale, carte a fascia colore senza cornice;
  veloce ma piatto e meno memorabile.

### Animazioni

- **Solo classi CSS sullo stato** — semplice, ma non può mostrare il viaggio di
  una carta tra due render diversi (il DOM viene ricreato) né il rifornimento
  del banco.
- **Overlay di fantasmi + Web Animations API** — scelta. Si catturano le
  posizioni prima del re-render, si animano cloni sopra l'interfaccia fino alla
  destinazione; funziona con polling, hot-seat e mobile; zero dipendenze.
- **Canvas/WebGL** — superfluo, costoso e inaccessibile.

### Carte

- **Solo CSS** — veloce, ma i vagoni sarebbero tutti uguali e il colore sarebbe
  l'unico segno distintivo.
- **SVG inline originale per vagone** — scelta: forme diverse, nitide a ogni
  dimensione, offline, poche centinaia di byte ciascuna.
- **Immagini raster generate** — pesanti, non scalano e violano lo spirito
  "artwork originale vettoriale".

## Decisioni di design

### Sistema visivo

- Palette invariata (`--teal-950`, `--cream`, `--coral`, `--gold`, menta
  `#63c979`), ma usata con più disciplina: superfici `rgba(4,17,21,.72)`,
  bordi `rgba(215,232,229,.12)`, un solo accento per pannello.
- Raggi: 10 px controlli, 16 px pannelli, 22 px modali. Ombre più basse e
  diffuse, niente doppi bordi ovunque.
- Tipografia: Fraunces solo per h1/h2 di schermata e titoli modali; Inter per
  tutto il resto, con `letter-spacing` leggermente negativo sui titoli.
- Micro-interazioni: pulsanti con `transform: translateY(1px)` alla pressione,
  focus visibile a 2 px corallo, hover con bordo luminoso (non cambio di layout).
- Home: hero più asciutta, ventaglio di 3 carte reali accanto al ticket stub,
  feature in vetro; stesso contenuto e stesse azioni.
- Preparazione e stanza: stessi componenti, spaziatura e tipografia allineate;
  codice stanza grande e pulito, chip giocatore con colore pieno.
- Partita: rail 300 px, pannelli compatti, mappa con più respiro; vassoio in
  tre zone allineate; diario con le nuove voci che entrano dal basso.
- Risultati: righe a podio con punteggio che conta fino al totale e biglietti
  come chip verdi/rossi; stessa informazione di oggi.
- Modali: vetro scuro coerente; il modale di pagamento mostra le carte vere
  (mini) e i vagoni da pagare come sagome di treno.

### Carte treno

Nuovo modulo `src/client/js/card-art.js` che esporta:

- `CARD_ART`: mappa `cardId → { silhouette, accent }` per gli 8 colori, la
  locomotiva e il dorso.
- `wagonSvg(cardId, { className })`: SVG inline con `viewBox="0 0 120 64"`,
  forme piene + contorno scuro, ombra bassa, nessun dettaglio fine.
- `cardBackSvg()`: dorso notturno con doppio filetto, monogramma bussola/treno.
- `cardArtMarkup(cardId)`: restituisce il frammento usato dalle carte.

Struttura carta (`.card`):

```
bordo bianco 2px (--card-paper)   ← come le carte classiche
fascia colorata sfumata           ← --card
quattro angoli ornamentali        ← SVG originale, non copiato
vagone centrale                   ← wagonSvg, ~54×29 px
nome colore in basso              ← Inter 8px 800, leggibile
badge conteggio corallo           ← invariato, in alto a destra
```

Vagoni (forma distinta per colore, tutti originali):

| carta | sagoma |
|---|---|
| purple | carrozza passeggeri a due file di finestrini |
| white | carro frigorifero con tetto bombato |
| blue | boxcar con portello centrale |
| yellow | carro cisterna con cupola |
| orange | carro merci aperto con carico |
| black | carro carbone con sponde alte |
| red | carrozza ristorante con finestre tonde |
| green | carro bestiame con doghe |
| locomotive | locomotiva a vapore con fumaiolo e ruote |

- Dorso: notte, filetto doppio, emblema "TTR" stilizzato (originale), usato
  per mazzo e carte coperte.
- Dimensioni: mano 62×82, banco 58×76, pagamento mini 26×34 (solo vagone).
- Accessibilità: ogni carta ha sempre il nome del colore scritto e un
  `aria-label` completo; il colore non è l'unico segno.

### Sistema animazioni

Nuovo modulo `src/client/js/motion.js` (puro, testabile) + runner leggero in
`app.js`.

1. **Snapshot** prima di ogni render: fase, giocatore attivo, conteggi mano per
   tipo, `faceUp`, proprietari tratte, numero biglietti per giocatore, punteggi,
   lunghezza log, vagoni rimasti, `finalTurnsRemaining`.
2. **Diff** → cue:
   - `draw-deck` (chi, quante carte)
   - `draw-faceup` (indice, carta, chi)
   - `market-refill` (indice, nuova carta)
   - `draw-tickets` (chi)
   - `claim` (routeId, giocatore, colore, vagoni)
   - `turn` (da, a)
   - `score` (giocatore, delta)
   - `final-round`, `game-over`
3. **Esecuzione** dopo `app.innerHTML` + `mountBoard()`:
   - `captureAnchors()` prima del render registra i rect di mazzo, 5 slot del
     banco, mano, riga giocatore, tratta.
   - `play(cues)` crea fantasmi in `#fx-layer` (fixed, `pointer-events:none`,
     z-index sopra il gioco ma sotto i modali) e li anima con WAAPI verso il
     rect di destinazione, con curva e rotazione leggera.
   - Carta presa dal banco: il fantasma vola dallo slot alla mano; lo slot
     mostra un varco e la nuova carta entra con un flip dopo ~120 ms.
   - Pesca coperta: fantasma del dorso dal mazzo alla mano (o alla riga
     dell'avversario in online, senza identità).
   - Tratta occupata: i vagoni della tratta entrano uno dopo l'altro
     (`animation-delay` per indice) con un piccolo "drop", alone della tratta,
     e il punteggio del giocatore conta su.
   - Turno: l'orbita del turno pulsa e il banner centrale annuncia
     "Tocca a …".
   - Biglietti: la striscia entra dal basso con le tessere in sequenza; i
     marker sulla mappa pulsano già.
   - **Banner azione**: `role="status"`, icona + testo dell'ultima voce del
     log, in alto al centro, 2,6 s, poi sfuma. Sostituisce la necessità di
     guardare il diario; il diario resta.
4. **Regole di sicurezza**: nessuna animazione al primo render, dopo resume,
   con velo privacy, con scheda in background, se `prefers-reduced-motion`;
   massimo 8 fantasmi; durate 140/220/420/650 ms; input mai bloccato.

### Correzioni note dalla revisione precedente (incluse)

- Anelli delle città condivise: raggi sfalsati (uno dentro l'altro), non
  sovrapposti.
- `ctx.ticketViewId` azzerato a nuova partita, resume, uscita e stanza online.
- La selezione biglietti vive in `ctx.ticketChoice` e non viene persa se si
  apre un altro modale durante la scelta.
- Stato "deselizionato" dei marker: badge grigio e anello ridotto (come da
  parola del design), non solo opacità.
- Documentazione: il piano vecchio segna la zoomata come annullata.

## Cosa resta al costruttore

- Come spezzare `styles.css` in blocchi coerenti senza riscriverlo tutto.
- Disegno esatto dei vagoni e degli angoli ornamentali (stile, proporzioni).
- Scelta tra WAAPI e transizioni CSS per i fantasmi, purché rispetti i vincoli.
- Struttura dei test di animazione (unità sul diff, smoke Puppeteer sui
  fantasmi) e delle nuove asserzioni visive.
- Quali pannelli secondari (diario, biglietti) collassano su mobile e come.
- Il punto esatto in cui `render()` cattura gli ancoraggi e riproduce i cue.

## Verifica attesa

- Test unitari del diff: ogni cue, nessun cue a vista identica, nessuna
  informazione nascosta.
- Smoke Puppeteer: carta fantasma presente subito dopo la pesca e rimossa dopo;
  rifornimento del banco; treni animati alla tratta; banner azione; nessun
  fantasma con `prefers-reduced-motion`; nessun errore console.
- Asserzioni visive: carta con bordo bianco, SVG vagone per ogni colore, dorso
  nel mazzo, 5 carte scoperte, nome colore leggibile.
- Suite esistente verde: `npm test`, `check-board`, `check-car-overlaps`,
  `check-band-overlaps`, `smoke-ui`, `smoke-mobile`, `smoke-offline`,
  `mockup-shot`.
- Screenshot desktop e mobile di home, partita, pesca, pagamento, risultati.
