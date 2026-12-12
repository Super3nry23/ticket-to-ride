# Scelta biglietti sul tabellone — design

Data: 2026-12-11
Stato: implementato (2026-12-11) — verificato con la suite completa

## Intento

Eliminare il popup della scelta dei biglietti destinazione (sia i 3 iniziali,
sia la pesca a metà partita) e portare la decisione direttamente sul
tabellone: chi sceglie vede le destinazioni accese sulla mappa, una linea
tratteggiata che unisce le due città di ogni biglietto per dare un'idea del
viaggio, e i punti. Le tessere da spuntare stanno in una striscia compatta
sotto la mappa. La mappa resta sempre intera e visibile.

## Obiettivi

- Durante la scelta biglietti (fase setup e pesca in partita) non compare
  nessun modale che copre il tabellone.
- Ogni biglietto mostra sulla mappa: due nodi città evidenziati e pulsanti,
  una linea tratteggiata leggermente incurvata (volutamente NON il percorso
  ferroviario reale), un badge con i punti a metà linea. Ogni biglietto ha il
  suo colore (max 3: corallo, oro, azzurro).
- Togliendo la spunta a un biglietto, i suoi elementi sulla mappa si spengono
  in tempo reale (linea più tenue, nodi ridotti, badge grigio).
- I vincoli di regola restano: iniziali tienine almeno 2 su 3, in partita
  almeno 1 su 3; conferma disabilitata finché non raggiungi il minimo.

## Non obiettivi

- Nessun calcolo o disegno del percorso ferroviario vero: la linea tratteggiata
  è il collegamento diretto tra le due città, solo per orientarsi.
- Nessun suggerimento di quali biglietti tenere.
- Nessuna modifica a regole, motore, server o dati.
- Il flusso privacy (velo tra giocatori) resta com'è: prima il velo, poi la
  scelta.

## Vincoli

- La scelta compare nelle stesse situazioni del modale attuale: fase `setup`
  (`initialOptions`) e fase `ticket-choice` (`pendingTickets`), quando è il
  tuo turno e il tavolo non è nascosto dal velo privacy.
- Stessa logica di selezione attuale (`ctx.modal.selection`, azioni
  `ticket-toggle` e `ticket-confirm`): cambia solo dove vive l'interfaccia.
- Il tabellone resta un unico SVG con `viewBox 0 0 1400 820`; gli elementi dei
  biglietti sono un livello decorativo in cima (aria-hidden per gli screen
  reader, l'accessibilità resta sulle tessere).
- Desktop e mobile: sulla mappa piena non deve comparire overflow
  orizzontale; la striscia si compatta su schermi stretti.

## Approccio scelto

**A. Striscia di tessere sotto la mappa** (scelta dall'utente il 2026-12-11).

Alternative considerate:
- **B. Colonnina laterale** al posto del pannello giocatori: più spazio per i
  nomi, ma scombina la sidebar durante la scelta.
- **C. Tessere agganciate ai nodi sulla mappa**: esplicito ma affollato dove
  le città sono vicine.

A è la più pulita su desktop e mobile: mappa intera sopra, tessere compatte
sotto, vicine al vassoio delle carte.

## Decisioni

- **Striscia**: barra sovrapposta al bordo inferiore dell'area tabellone
  (`.board-stage`), larghezza ~min(620px, 94%) a sinistra; sopra la punta
  "scorri la mappa". Su mobile occupa quasi tutta la larghezza con scorrimento
  interno se serve. Il bottone "Conferma" sta in fondo alla striscia.
- **Tessera**: piena compatta con color band del biglietto — città
  ("Chicago → New York"), punti in evidenza, spunta. Stato `aria-pressed`.
- **Linea tratteggiata**: segmento dritto tra le due città con una leggera
  curva perpendicolare (~6% della lunghezza), dash `2 7`, spessore ~3 in unità
  SVG, opacità ~0.8; si attenua a ~0.15 quando il biglietto è deselezionato.
- **Nodi destinazione**: anello pulsante nel colore del biglietto attorno al
  nodo città (r = CITY_R + 5) + il nome città esistente portato al colore del
  biglietto con un bagliore leggero. Se due biglietti condividono una città,
  vince l'ordine di estrazione dell'etichetta, ma i due anelli restano
  distinti (uno dentro l'altro).
- **Badge punti**: pillola piccola a metà della linea tratteggiata, sfondo
  scuro, bordo colore biglietto, numero punti.
- **Colori biglietti** (ciclo): 1 corallo `#ff6a5c`, 2 oro `#e2b34a`,
  3 azzurro `#55a6ef`.
- **Zoom mappa**: richiesta iniziale di una piccola zoomata; annullata su
  feedback (il fondo del tabellone veniva tagliato). La mappa resta contenuta
  nello stage senza ritagli.
- **Pannello biglietti in partita**: sezione compatta nella sidebar destra
  (sotto i giocatori), tessere tipo "Chicago → New York · 8 pt" con fascia
  del colore biglietto; uno evidenziato alla volta sulla mappa, stato
  `aria-pressed` per l'accessibilità; nascosto sotto il velo privacy e nei
  turni altrui non troppo ingombrante (altezza contenuta, scorrevole se molti
  biglietti).

## Visualizzatore biglietti durante la partita (estensione approvata)

Anche in partita, tra un turno e l'altro, voglio poter vedere sulla mappa i
miei biglietti: un pannello compatto nella barra laterale destra elenca i
biglietti posseduti. Cliccando una tessera, sulla mappa si accende lo stesso
marcatore del biglietto (linea tratteggiata + nodi + badge punti). Un solo
biglietto evidenziato alla volta; ri-cliccando quello attivo si spegne. La
scelta è mia e non è visibile agli altri giocatori (le stanze sono private,
ognuno sul proprio schermo).

## Cosa resta al costruttore

- Come integrare il livello biglietti in `renderBoard(view, options)` senza
  toccare gli stati attuali delle tratte, e con quali classi CSS.
- Struttura HTML della striscia e sua resa responsive.
- Il punto esatto della piccola zoomata della mappa (CSS, non motore).