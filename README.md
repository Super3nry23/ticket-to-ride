# Ticket to Ride — USA (edizione privata)

Una versione browser **offline-first** di Ticket to Ride USA, pensata per giocare in
hot-seat sullo stesso dispositivo o in **stanze private** con gli amici. Interfaccia e
testi in italiano, grafica originale, nessuna pubblicità e nessun account.

> Progetto amatoriale e non commerciale. Ticket to Ride è un marchio di Days of Wonder:
> qui non vengono usati materiali, illustrazioni o loghi originali.

## Cosa c'è

- Tabellone USA base completo: 36 città, 100 tratte (78 collegamenti, 22 doppie),
  30 biglietti destinazione e 110 carte treno.
- Regole ufficiali dell'edizione classica, incluse doppie tratte, locomotive scoperte,
  ultimo giro completo, percorso più lungo e spareggi.
- Partita locale in hot-seat con salvataggio automatico e ripresa.
- Stanze online private: si entra con un codice di 5 caratteri, un link d'invito o
  scegliendo una stanza aperta dall'elenco automatico in home.
- Interfaccia mobile-friendly, tema scuro/teal, font e grafica inclusi nel progetto.
- Locomotiva arcobaleno come jolly e suoni sintetizzati per pescate, tratte,
  biglietti, turni e fine partita, con interruttore audio e volume regolabile
  persistente.
- PWA: dopo la prima visita il gioco funziona anche senza connessione.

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

1. Apri il sito e scegli **Partita locale**.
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
- 3 biglietti iniziali, se ne tengono almeno 2 (edizione classica).
- Pesca biglietti: 3 carte, se ne tiene almeno 1; le altre tornano in fondo al mazzo.
- La locomotiva scoperta si può prendere solo come prima carta e chiude il turno; una
  locomotiva pescata alla cieca consente la seconda pesca.
- Occupare una tratta consuma le carte, che vanno nella pila degli scarti.
- Tratte doppie: in 2–3 giocatori resta aperta una sola tratta; in 4–5 entrambe, ma
  mai allo stesso giocatore.
- Fine partita quando un giocatore chiude il turno con 2 vagoni o meno: tutti,
  compreso chi ha innescato la fine, giocano un ultimo turno completo.
- Punteggio finale con biglietti completati/falliti (anche sotto zero), bonus percorso
  più lungo (+10 a tutti i pari merito) e spareggi: biglietti completati, poi percorso
  più lungo, poi vittoria condivisa.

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
node tools/smoke-ui.mjs       # flusso locale completo
node tools/smoke-online.mjs   # due browser, stanza privata
node tools/smoke-mobile.mjs   # layout 390×844
node tools/smoke-offline.mjs  # service worker e gioco senza rete
```

Gli script scrivono screenshot in `/tmp/opencode/`. Per ignorare il service worker
durante lo sviluppo aggiungi `?nosw` all'indirizzo.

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
