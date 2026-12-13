# Ticket to Ride — USA & Europa (edizione privata)

Una versione browser **offline-first** di Ticket to Ride con i tabelloni **USA** ed
**Europa** sullo stesso motore, pensata per giocare in hot-seat sullo stesso
dispositivo o in **stanze private** con gli amici. Interfaccia e testi in italiano,
grafica originale, nessuna pubblicità e nessun account.

> Progetto amatoriale e non commerciale. Ticket to Ride è un marchio di Days of Wonder:
> qui non vengono usati materiali, illustrazioni o loghi originali.

## Cosa c'è

- Tabellone USA base completo: 36 città, 100 tratte (78 collegamenti, 22 doppie),
  30 biglietti destinazione e 110 carte treno.
- Tabellone Europa base completo: 47 città, 101 tratte (con doppie tratte, gallerie e
  traghetti), 46 biglietti destinazione (6 lunghi + 40 normali) e 110 carte treno.
- Regole ufficiali dell'edizione classica, incluse doppie tratte, locomotive scoperte,
  ultimo giro completo, percorso più lungo e spareggi.
- Regole Europa: 3 stazioni a testa (costo 1, 2 o 3 carte, +4 punti per quelle non
  usate), gallerie con 3 carte rivelate e traghetti con locomotive obbligatorie.
- Tabellone Europa con vagoni a grandezza piena: le tratte sono distanziate in base ai
  vagoni richiesti, le gallerie hanno un tratteggio dorato e un simbolo ad arco, i
  traghetti mostrano vagoni arcobaleno e un simbolo locomotiva (con legenda sul bordo).
- Partita locale in hot-seat con salvataggio automatico e ripresa.
- Stanze online private: si entra con un codice di 5 caratteri, un link d'invito o
  scegliendo una stanza aperta dall'elenco automatico in home.
- Interfaccia mobile-friendly, tema scuro/teal, font e grafica inclusi nel progetto.
- Locomotiva arcobaleno come jolly e suoni sintetizzati per pescate, tratte,
  biglietti, turni e fine partita, con interruttore audio e volume regolabile
  persistente.
- PWA: dopo la prima visita il gioco funziona anche senza connessione.

## Scegliere il tabellone

In home, nella colonna di destra, scegli **USA** o **Europa** prima di creare una
partita locale o una stanza. La scelta si può cambiare anche nella schermata dei
giocatori, e partite e stanze ricordano il tabellone con cui sono state avviate.

Le espansioni **Europa Allargata**, **Mega Europa**, **Grandi Città** e
**Magazzini & Depositi** non sono ancora disponibili: in home compaiono come
*Prossimamente* e il gioco usa solo i mazzi e i tabelloni base.

## Requisiti

- Node.js 20 o superiore (testato con Node 24).
- Nessuna dipendenza di runtime: il server usa solo moduli Node standard.

## Avvio

```bash
npm install   # serve solo per puppeteer-core, usato dai test E2E
npm start
```

Il server ascolta su `http://localhost:3000` e stampa anche gli indirizzi LAN:

```
In locale:   http://localhost:3000
In rete:     http://192.168.1.42:3000
```

Per cambiare porta: `PORT=8080 npm start`.

### Partita locale

1. Apri il sito, scegli **USA** o **Europa** e premi **Partita locale**.
2. Inserisci i nomi dei giocatori (2–5) e avvia.
3. Ogni giocatore vede la propria mano solo dopo aver premuto **Sono io** sul velo
   di privacy. Il velo può essere disattivato nelle impostazioni della partita.

La partita viene salvata nel `localStorage` del browser e ripresa automaticamente.

### Partita online con gli amici

1. Un giocatore sceglie **Crea una stanza privata** e riceve un codice di 5 caratteri.
2. Gli amici aprono lo stesso indirizzo e vedono la stanza nell'elenco **Stanze aperte**
   in home: un clic per entrare. In alternativa possono usare il codice o il link
   `?room=CODICE`.
3. Quando ci sono almeno 2 giocatori, il creatore avvia la partita.
4. Ogni giocatore vede solo la propria mano e i propri biglietti; il server invia viste
   già filtrate.

Le stanze vivono in memoria, durano al massimo 12 ore e spariscono al riavvio del
server. L'elenco mostra solo le stanze in attesa sul tuo server: nessun matchmaking
con sconosciuti e nessun dato oltre a codice, host e numero di giocatori.

#### Giocare fuori casa

Il modo più semplice e sicuro è una VPN privata come **Tailscale**: avvia il server sul
tuo computer, installa Tailscale su tutti i dispositivi e condividi l'indirizzo
`http://100.x.y.z:3000` (o il nome MagicDNS) con gli amici. In alternativa va bene
qualsiasi tunnel privato (Cloudflare Tunnel con Access, ngrok con password, ecc.).
Evita di esporre il server direttamente su Internet senza autenticazione.

## Regole implementate

- 4 carte treno iniziali a testa; 5 carte scoperte, con rimpiazzo immediato se ci sono
  3 o più locomotive scoperte.
- 3 biglietti iniziali, se ne tengono almeno 2 (edizione classica USA). In Europa si
  parte invece con 1 biglietto lungo e 3 normali, tenendone almeno 2.
- Pesca biglietti: 3 carte, se ne tiene almeno 1; le altre tornano in fondo al mazzo.
- La locomotiva scoperta si può prendere solo come prima carta e chiude il turno; una
  locomotiva pescata alla cieca consente la seconda pesca.
- Occupare una tratta consuma le carte, che vanno nella pila degli scarti.
- Tratte doppie: in 2–3 giocatori resta aperta una sola tratta; in 4–5 entrambe, ma
  mai allo stesso giocatore.
- **Stazioni (Europa)**: 3 a testa. La prima costa 1 carta, la seconda 2 e la terza 3
  (un solo colore, locomotive come jolly). Una stazione può completare una destinazione
  collegando la città a una rete; quelle non usate valgono +4 punti.
- **Gallerie (Europa)**: dopo il pagamento base si rivelano 3 carte; ogni carta dello
  stesso colore o locomotiva aggiunge una carta al costo. Si può rinunciare perdendo il
  turno.
- **Traghetti (Europa)**: le locomotive indicate sul tracciato sono obbligatorie e non
  si possono sostituire con carte colorate.
- Fine partita quando un giocatore chiude il turno con 2 vagoni o meno: tutti,
  compreso chi ha innescato la fine, giocano un ultimo turno completo.
- Punteggio finale con biglietti completati/falliti (anche sotto zero), bonus percorso
  più lungo (+10 a tutti i pari merito) e spareggi: biglietti completati, poi in Europa
  il minor numero di stazioni usate, poi percorso più lungo, poi vittoria condivisa.

## Sviluppo

```bash
npm test        # test di motore, dati, punteggio, pagamento, suoni e server
npm run dev     # avvia il server
```

Struttura:

```
src/engine/     motore di gioco condiviso (regole pure, RNG con seed, dati)
src/server/     server HTTP statico + API delle stanze
src/client/     app browser, SVG del tabellone, UI e stili
test/           test Node (node:test)
tools/          script Puppeteer per smoke test e screenshot
```

Il motore è un modulo ES puro, usato sia dal browser sia dal server, quindi le regole
girano in un solo posto. I test E2E richiedono Chrome installato:

```bash
node tools/smoke-ui.mjs       # flusso locale completo USA
node tools/smoke-europe.mjs   # flusso locale completo Europa
node tools/smoke-online.mjs   # due browser, stanza privata (USA)
node tools/smoke-online.mjs --game=europe  # stanza privata Europa
node tools/smoke-mobile.mjs   # layout 390×844
node tools/smoke-offline.mjs  # service worker e gioco senza rete
```

I controlli di geometria accettano `--game=europe` (predefinito: `usa`):

```bash
node tools/check-board.mjs --game=europe
node tools/check-band-overlaps.mjs --game=europe
node tools/check-car-overlaps.mjs --game=europe
```

`check-labels.mjs` verifica il mockup notturno, che è specifico per gli USA: con
`--game=europe` lo dichiara nel report e non esegue controlli Europa.

Gli script scrivono screenshot in `/tmp/opencode/`. Per ignorare il service worker
durante lo sviluppo aggiungi `?nosw` all'indirizzo.

## Dati e artwork

Le plance sono disegnate appositamente per questo progetto: i profili geografici
dell'Europa derivano da **Natural Earth** (pubblico dominio), mentre gli SVG, le carte,
le icone e le illustrazioni sono originali. Nessun file grafico, logo o illustrazione di
Days of Wonder è incluso. I dati di gioco (città, tratte, biglietti) sono trascritti
dalle regole ufficiali delle edizioni base USA ed Europa e generati in
`tools/data/`; tutto viene servito dal repository, senza download a runtime.

## Collaborare

Il progetto è un repository Git con un solo ramo stabile, `main`.

1. `npm install` e `npm start` per il server locale.
2. Crea un ramo per ogni modifica: `git switch -c nome-modifica`.
3. Prima di aprire una pull request esegui `npm test` e gli smoke test che tocchi
   (servono Chrome e `puppeteer-core`).
4. Apri la pull request verso `main` descrivendo il comportamento cambiato, non solo
   i file toccati.

Se modifichi il motore (`src/engine/`), riavvia il server: le stanze online usano il
codice caricato all'avvio e quelle in corso vengono perse. Se modifichi file del
client, alza la versione della cache in `src/client/sw.js` (`CACHE`), altrimenti il
service worker continua a servire la copia vecchia.

## Note

- I salvataggi online stanno solo in memoria: un riavvio del server chiude le stanze.
- Il gioco non raccoglie dati e non chiama servizi esterni.
- Le partite online non hanno chat: usate il vostro canale vocale preferito.
