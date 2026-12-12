# Tabellone in stile “poster grafico” — design

Data: 2026-12-11
Stato: superato — sostituito da `2026-12-11-transit-notturna-design.md`

## Intento

Il gioco funziona, ma la veste visiva del tabellone sembra ancora un diagramma:
tratte a capsule piatte, mappa vettoriale “pulita”, nessuna materia. L’obiettivo è
far sembrare il tabellone una **stampa serigrafica d’epoca**: un poster di viaggio
americano, piatto e audace, con inchiostro, carta e grana di stampa. Deve restare
leggibile e giocabile, non un’illustrazione decorativa.

La direzione scelta è la **3 — poster grafico**. Le alternative erano un tabellone
“dipinto” con texture realistiche (più lento e meno coerente con la UI) e un tavolo
3D in WebGL (pesante, fragile su mobile, effetto prototipo).

## Obiettivi

- Tabellone riconoscibile come poster vintage, non come diagramma.
- Tratte e vagoni finalmente “oggetti”: silhouette piene, contorni a inchiostro,
  finestrini, ruote, ombra piatta offset.
- Palette limitata e coerente in tutto il gioco (tabellone, carte, vassoio, modali).
- Tutto originale e procedurale: nessun asset Days of Wonder, nessuna texture
  importata. Nessuna dipendenza nuova, nessun WebGL, nessun raster pesante.
- Stessa leggibilità e stessa accessibilità di adesso: aree di tocco, etichette,
  contrasto, `prefers-reduced-motion`.
- Stesse prestazioni su mobile (panoramica del tabellone inclusa).

## Non obiettivi

- Non si riscrive il layout dell’interfaccia né il motore di gioco.
- Non si aggiungono animazioni 3D o particellari.
- Non si cambiano regole, dati o flusso delle schermate.
- Non si insegue il realismo fotografico: il registro è la stampa, non il render.

## Vincoli

- Niente artwork o texture ufficiali; tutto disegnato in SVG/CSS o generato in modo
  procedurale.
- Il tabellone resta un unico SVG con viewBox 1400×820, così la panoramica mobile
  continua a funzionare.
- Le etichette delle città restano testo SVG selezionabile e con alone, sopra le rotte.
- I colori delle 8 tratte devono restare distinguibili anche a dimensione ridotta.
- La grana deve essere un pattern ripetuto leggero, non un filtro costoso su tutta
  la mappa.

## Direzione visiva

### Palette

| Ruolo | Colore |
|---|---|
| Inchiostro | `#102b2d` |
| Carta | `#f3e2bd` |
| Carta chiara | `#fbf1d9` |
| Teal oceano | `#0c4a50` |
| Teal profondo | `#072f33` |
| Corallo | `#df5b47` |
| Oro | `#e2b34a` |
| Tratte | palette attuale, leggermente smorzata e più “stampata” |

Il corallo e l’oro diventano accenti grafici (titolo, badge, locomotiva, focus),
non decorazioni sparse.

### Tabellone

- **Oceano**: teal piatto, onde disegnate come blocchi/strisce serigrafiche e una
  griglia di puntini halftone leggerissima. Niente gradienti radiali.
- **Terra**: carta calda a tinta unita, confini di stato a inchiostro sottile,
  laghi in teal pieno. Una leggera grana di carta su tutta la superficie.
- **Rilievi**: silhouette originali e stilizzate di montagne/appalachi in oro e
  corallo a bassa opacità, solo come texture geografica, lontane dalle rotte.
- **Tratte**: una fascia incassata colorata, con bordo a inchiostro; i vagoni sono
  forme piene con contorno, finestrino crema e due ruote. Le tratte libere mostrano
  il colore della carta; le occupate passano al colore del giocatore con badge
  iniziali. Le doppie hanno due binari paralleli ben distinti.
- **Locomotive**: variante oro con fumaiolo/stellina, così si riconoscono anche
  senza leggere il colore.
- **Città**: stazione a cerchi concentrici (anello inchiostro, centro carta, punto
  colorato), etichette in Inter pesante con alone carta.
- **Cartiglio**: blocco titolo in Fraunces dentro una fascia corallo/oro, in basso a
  sinistra, con “STATI UNITI D’AMERICA” e una riga di sottotitolo. La bussola resta,
  ridisegnata a stella a blocchi.
- **Grana**: pattern SVG di puntini irregolari + un velo di rumore leggerissimo;
  nessun filtro `feTurbulence` a schermo intero.

## Carte e interfaccia

- Le carte treno diventano “biglietti stampati”: rettangolo con angoli vivi, bordo
  inchiostro, fascia colore, icona treno a blocco e numero in un timbro. Niente
  gradienti lucidi.
- Carte scoperte e mano usano lo stesso linguaggio; la locomotiva ha un bordo oro e
  una stella.
- Vassoio, pannelli giocatori e modali restano nella struttura attuale, ma con
  ombre piatte offset, bordi più netti e accenti corallo/oro coerenti.
- Il velo privacy, i modali e i toast non cambiano comportamento: solo pelle.

## Accessibilità e prestazioni

- Contrasto testo/sfondo almeno AA sulle etichette e sui controlli.
- Focus visibile a inchiostro/oro, non solo colore.
- La grana è `pointer-events: none` e non intercetta i click.
- Pattern e ombre in SVG/CSS, nessuna immagine da scaricare: il service worker
  continua a funzionare offline e la cache resta leggera.
- `prefers-reduced-motion` rispettato; le uniche transizioni restano hover/focus.

## Ambito tecnico

File toccati:

- `src/client/js/board.js`: nuove forme di vagoni, tratte, città, bussola, cartiglio;
  pattern di grana e onde.
- `src/client/styles.css`: palette poster, tratte/vagoni, etichette, carte, vassoio,
  modali, responsive.
- `src/client/js/game-ui.js`: markup/classi delle carte per il nuovo stile e colori
  allineati al tabellone.
- `src/client/sw.js`: bump cache quando il lavoro è pronto.
- `docs/superpowers/specs/…`: questo documento.

Fuori ambito: motore, server, dati, flussi.

## Cosa resta da decidere al builder

- Quanto spingere su rilievi decorativi senza affollare le rotte.
- Dimensione esatta del cartiglio e posizione definitiva (in basso a sinistra, sopra
  l’oceano, lontano dalle tratte).
- Eventuale piccola legenda dei colori delle tratte, se il poster la richiede.

## Approvazione

Serve un “ok” a questa direzione prima di toccare il codice. Dopo l’approvazione si
passa al piano di implementazione e poi ai mockup/screenshot di verifica.
