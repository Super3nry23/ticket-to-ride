import { BOARD, CITIES, PLAYER_COLORS } from '../../engine/data.js';
import { esc } from './dom.js';
import { icon } from './icons.js';
import { cardArtMarkup } from './card-art.js';
import { getSoundVolume, isSoundEnabled } from './sound.js';
import { LAND_PATH, STATES_PATH } from './map-art.js';

const CITY_POINTS = new Map(
  CITIES.map((city) => [city.id, [city.x * BOARD.width, city.y * BOARD.height]]),
);

const SCENIC_ROUTES = [
  ['seattle', 'helena', 'duluth', 'chicago', 'new-york'],
  ['los-angeles', 'denver', 'kansas-city', 'st-louis', 'atlanta', 'miami'],
  ['vancouver', 'calgary', 'winnipeg', 'sault-ste-marie', 'montreal'],
  ['san-francisco', 'salt-lake-city', 'denver', 'omaha', 'chicago'],
];

function homeMapSvg() {
  const routes = SCENIC_ROUTES.map((route) => {
    const points = route.map((id) => CITY_POINTS.get(id));
    const d = points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
    return `<path class="home-route" d="${d}"/>`;
  }).join('');
  const dots = SCENIC_ROUTES.flat()
    .filter((id, index, list) => list.indexOf(id) === index)
    .map((id) => {
      const [x, y] = CITY_POINTS.get(id);
      return `<circle class="home-stop" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5"/>`;
    })
    .join('');
  return `<svg class="home-map-svg" viewBox="0 0 ${BOARD.width} ${BOARD.height}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path class="home-land" d="${LAND_PATH}"/>
    <path class="home-states" d="${STATES_PATH}"/>
    <g class="home-routes">${routes}${dots}</g>
  </svg>`;
}

export function brand(extra = '') {
  return `<div class="brand ${extra}">
    <span class="brand-mark">${icon('train', 20)}</span>
    <span class="brand-text">Ticket to Ride <em>USA</em></span>
  </div>`;
}

function soundControl() {
  const enabled = isSoundEnabled();
  const volume = getSoundVolume();
  return `<div class="sound-control">
    <button class="iconbtn sound-toggle" data-action="toggle-sound" aria-pressed="${enabled}" aria-label="${enabled ? 'Disattiva i suoni' : 'Attiva i suoni'}" title="${enabled ? 'Suoni attivi' : 'Suoni disattivati'}">${icon(enabled ? 'volume' : 'volumeOff', 19)}</button>
    <input class="sound-range" type="range" min="5" max="100" step="5" value="${volume}" data-sound-volume aria-label="Volume dei suoni" title="Volume ${volume}%" style="--vol:${volume}%" />
  </div>`;
}

export function roomsListInner(ctx) {
  const home = ctx.home ?? {};
  const rooms = home.rooms ?? [];
  if (!home.roomsLoaded) {
    return `<p class="room-empty">${icon('wifi', 14)} Cerco le stanze aperte…</p>`;
  }
  if (home.roomsError) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return `<p class="room-empty">${icon('wifi', 14)} Sei offline: le stanze aperte torneranno appena ti riconnetti.</p>`;
    }
    return `<p class="room-empty room-empty--error">${icon('alert', 14)} Elenco non raggiungibile. <button class="room-retry" data-action="refresh-rooms">Riprova</button></p>`;
  }
  if (!rooms.length) {
    return `<p class="room-empty">${icon('train', 14)} Nessuna stanza aperta. Creane una tu.</p>`;
  }
  return rooms
    .map(
      (room) => `<button class="room-row" data-action="quick-join" data-code="${esc(room.code)}" aria-label="Entra nella stanza ${esc(room.code)} di ${esc(room.hostName || 'un amico')}">
        <span class="room-code">${esc(room.code)}</span>
        <span class="room-meta">
          <b>${esc(room.hostName || 'Stanza aperta')}</b>
          <small>${room.playerCount} / ${room.maxPlayers} giocatori · in attesa</small>
        </span>
        <span class="room-go">Entra ${icon('arrowRight', 13)}</span>
      </button>`,
    )
    .join('');
}

function subnav(ctx, { back = 'nav-home', backLabel = 'Indietro', right = '' } = {}) {
  return `<header class="subnav">
    <button class="iconbtn" data-action="${back}" aria-label="${esc(backLabel)}" title="${esc(backLabel)}">${icon('arrowLeft', 20)}</button>
    ${brand()}
    <div class="subnav-right">
      ${right}
      ${soundControl()}
      <button class="iconbtn" data-action="open-rules" aria-label="Regole" title="Regole">${icon('book', 19)}</button>
    </div>
  </header>`;
}

export function renderHome(ctx) {
  const save = ctx.save;
  const tab = ctx.home.tab;
  const busy = ctx.busy;
  const joinCode = ctx.home.joinCode ?? '';
  const inviteRoom = ctx.home.inviteRoom ?? '';

  const saveBanner = save
    ? `<button class="resume-banner" data-action="resume-local">
        <span class="resume-icon">${icon('clock', 20)}</span>
        <span class="resume-copy"><small>Partita in sospeso</small><b>${esc(save.names.join(' · '))}</b></span>
        <span class="resume-go">Riprendi ${icon('arrowRight', 16)}</span>
      </button>`
    : '';

  const onlineBanner = ctx.onlineResume
    ? `<div class="resume-banner resume-banner--online">
        <button class="resume-main" data-action="resume-online">
          <span class="resume-icon">${icon('wifi', 20)}</span>
          <span class="resume-copy"><small>Stanza in sospeso · ${esc(ctx.onlineResume.code)}</small><b>${esc(ctx.onlineResume.name)}</b></span>
          <span class="resume-go">Rientra ${icon('arrowRight', 16)}</span>
        </button>
        <button class="resume-x" data-action="discard-online" aria-label="Dimentica la stanza" title="Dimentica la stanza">${icon('close', 15)}</button>
      </div>`
    : '';

  const createForm = `<form class="stack" data-form="create-room">
      <label class="field">
        <span>Il tuo nome</span>
        <input name="name" maxlength="20" required autocomplete="nickname" placeholder="Es. Enrico" value="${esc(ctx.home.name ?? '')}" />
      </label>
      <button class="btn btn--primary btn--block" type="submit" ${busy ? 'disabled' : ''}>
        ${icon('wifi', 17)} Crea stanza privata ${icon('arrowRight', 16)}
      </button>
      <p class="privacy-note">${icon('lock', 14)} Le stanze aperte compaiono qui sotto. Condividi il codice solo con chi vuoi.</p>
    </form>`;

  const joinForm = `<form class="stack" data-form="join-room">
      <div class="field-row">
        <label class="field field--code">
          <span>Codice stanza</span>
          <input name="code" maxlength="5" required autocapitalize="characters" spellcheck="false" placeholder="ABC12" value="${esc(joinCode)}" data-code-input />
        </label>
        <label class="field">
          <span>Il tuo nome</span>
          <input name="name" maxlength="20" required autocomplete="nickname" placeholder="Es. Anna" value="${esc(ctx.home.name ?? '')}" />
        </label>
      </div>
      <button class="btn btn--primary btn--block" type="submit" ${busy ? 'disabled' : ''}>
        ${icon('link', 17)} Entra nella stanza ${icon('arrowRight', 16)}
      </button>
      <p class="privacy-note">${icon('info', 14)} Il codice è di 5 caratteri e non distingue maiuscole e minuscole.</p>
    </form>`;

  return `<div class="home">
    <div class="home-map">${homeMapSvg()}</div>
    <div class="home-glow" aria-hidden="true"></div>
    <header class="home-nav">
      ${brand()}
      <nav class="home-nav-actions">
        <span class="offline-pill">${icon('wifi', 14)} Offline pronto</span>
        ${soundControl()}
        <button class="btn btn--quiet btn--small" data-action="open-rules">${icon('book', 16)} Regole</button>
      </nav>
    </header>

    <main class="home-main">
      <section class="hero">
        <p class="eyebrow"><span class="eyebrow-rule"></span> Il classico ferroviario · Stati Uniti</p>
        <h1>Unisci gli Stati Uniti.<br /><em>Un vagone alla volta.</em></h1>
        <p class="hero-lede">Costruisci tratte, completa biglietti nascosti e collega le città prima degli altri. Regole ufficiali, un'interfaccia tutta nuova e nessuna pubblicità.</p>
        <div class="hero-badges">
          <span>${icon('users', 15)} 2–5 giocatori</span>
          <span>${icon('clock', 15)} 45–60 minuti</span>
          <span>${icon('lock', 15)} Stanze private</span>
        </div>
        <div class="hero-fan" aria-hidden="true">
          <span class="hero-card card card--red hero-card--1">${cardArtMarkup('red')}<span class="card-name">Rossa</span></span>
          <span class="hero-card card card--locomotive hero-card--2">${cardArtMarkup('locomotive')}<span class="card-name">Loco</span></span>
          <span class="hero-card card card--blue hero-card--3">${cardArtMarkup('blue')}<span class="card-name">Blu</span></span>
        </div>
        <div class="ticket-stub" aria-hidden="true">
          <div class="stub-top"><span>TICKET TO RIDE</span><span>N° 001</span></div>
          <div class="stub-route">
            <div class="stub-city"><small>DA</small><b>New York</b></div>
            <div class="stub-track"><i></i>${icon('train', 22)}<i></i></div>
            <div class="stub-city stub-city--right"><small>A</small><b>Los Angeles</b></div>
          </div>
          <div class="stub-foot"><span>21 punti</span><span>Classe unica</span><span>USA</span></div>
        </div>
      </section>

      <aside class="entry-card">
        ${onlineBanner}
        ${saveBanner}
        <p class="eyebrow">Salta a bordo</p>
        <h2>Gioca subito,<br />invita chi vuoi.</h2>
        <button class="btn btn--primary btn--block btn--xl" data-action="local-setup" ${busy ? 'disabled' : ''}>
          <span class="btn-icon-lg">${icon('users', 21)}</span>
          <span>Partita locale<small>2–5 giocatori sullo stesso schermo</small></span>
          ${icon('arrowRight', 18)}
        </button>
        <div class="or-rule"><span>oppure gioca a distanza</span></div>
        <div class="tabs" role="tablist" aria-label="Gioca online">
          <button class="tab ${tab === 'create' ? 'is-active' : ''}" data-action="home-tab" data-tab="create" role="tab" aria-selected="${tab === 'create'}">Crea stanza</button>
          <button class="tab ${tab === 'join' ? 'is-active' : ''}" data-action="home-tab" data-tab="join" role="tab" aria-selected="${tab === 'join'}">Entra con un codice</button>
        </div>
        ${inviteRoom ? `<p class="invite-banner">${icon('link', 15)} Invito alla stanza <b>${esc(inviteRoom)}</b>. Inserisci il tuo nome per entrare.</p>` : ''}
        ${tab === 'create' ? createForm : joinForm}
        <section class="room-board" aria-labelledby="room-board-title">
          <div class="room-board-head">
            <h3 id="room-board-title">${icon('users', 14)} Stanze aperte</h3>
            <button class="room-refresh" data-action="refresh-rooms" aria-label="Aggiorna l’elenco delle stanze" title="Aggiorna">${icon('spark', 13)} Aggiorna</button>
          </div>
          <div class="room-list" data-room-list aria-live="polite">${roomsListInner(ctx)}</div>
        </section>
      </aside>
    </main>

    <section class="home-features">
      <article class="feature">
        <span class="feature-icon">${icon('route', 22)}</span>
        <h3>Regole ufficiali</h3>
        <p>Tratte doppie, locomotive, ultimo giro e percorso più lungo: tutto come sul tavolo.</p>
      </article>
      <article class="feature">
        <span class="feature-icon">${icon('lock', 22)}</span>
        <h3>Solo tra amici</h3>
        <p>Le stanze aperte compaiono in home: un clic per entrare. Nessun matchmaking con sconosciuti.</p>
      </article>
      <article class="feature">
        <span class="feature-icon">${icon('wifi', 22)}</span>
        <h3>Anche senza rete</h3>
        <p>La partita locale vive nel browser e si salva da sola. L'online funziona sulla tua rete.</p>
      </article>
    </section>

    <footer class="home-foot">
      <p>Progetto amatoriale e non commerciale. Nessuna affiliazione con Days of Wonder. Artwork e interfaccia originali.</p>
      <p class="foot-meta">Ticket to Ride è un marchio dei rispettivi proprietari.</p>
    </footer>
  </div>`;
}

export function renderSetup(ctx) {
  const count = ctx.setup.count;
  const buttons = [2, 3, 4, 5]
    .map(
      (n) => `<button type="button" class="seg-btn ${count === n ? 'is-active' : ''}" data-action="setup-count" data-count="${n}" aria-pressed="${count === n}">${n}</button>`,
    )
    .join('');

  const players = Array.from({ length: count }, (_, index) => {
    const color = PLAYER_COLORS[index];
    const value = ctx.setup.names[index] ?? '';
    return `<div class="setup-player" style="--pc:${color.hex}">
      <span class="setup-dot">${icon('train', 16)}</span>
      <label class="field">
        <span>Giocatore ${index + 1} <em>${esc(color.name)}</em></span>
        <input data-setup-name="${index}" name="player-${index}" maxlength="20" required autocomplete="off" placeholder="Nome del giocatore" value="${esc(value)}" />
      </label>
    </div>`;
  }).join('');

  return `<div class="subpage">
    ${subnav(ctx)}
    <main class="setup-shell">
      <form class="panel setup-card" data-form="start-local">
        <p class="eyebrow">Nuova partita locale</p>
        <h1>Chi sale a bordo?</h1>
        <p class="setup-lede">Scegliete i nomi e mettetevi comodi. La scelta dei biglietti iniziali sarà riservata a ogni giocatore.</p>
        <div class="field">
          <span>Numero di giocatori</span>
          <div class="segmented" role="group" aria-label="Numero di giocatori">${buttons}</div>
        </div>
        <div class="setup-players">${players}</div>
        <label class="switch-row">
          <span class="switch-copy">
            <b>Schermata di privacy tra i turni</b>
            <small>Nasconde mano e biglietti quando il dispositivo passa di mano.</small>
          </span>
          <input type="checkbox" name="privacy" ${ctx.setup.privacy ? 'checked' : ''} data-privacy-input />
          <span class="switch" aria-hidden="true"></span>
        </label>
        <button class="btn btn--primary btn--lg btn--block" type="submit" data-autofocus>
          ${icon('train', 19)} Inizia il viaggio
        </button>
      </form>

      <aside class="setup-aside">
        <div class="panel aside-card">
          <p class="eyebrow">La partita</p>
          <h2>Un tabellone,<br />quattro amici.</h2>
          <ul class="aside-list">
            <li><b>45</b><span>vagoni a testa</span></li>
            <li><b>110</b><span>carte treno</span></li>
            <li><b>30</b><span>biglietti destinazione</span></li>
            <li><b>3</b><span>biglietti iniziali, tienine almeno 2</span></li>
          </ul>
          <div class="aside-note">${icon('info', 15)} Regole classiche USA: la partita scatta quando un giocatore resta con 2 vagoni o meno.</div>
          <button class="btn btn--quiet btn--small" data-action="open-rules">${icon('book', 15)} Ripassa le regole</button>
        </div>
        <div class="setup-map" aria-hidden="true">${icon('route', 52)}<span>Da costa a costa.</span></div>
      </aside>
    </main>
  </div>`;
}

export function renderLobby(ctx) {
  const online = ctx.online;
  const room = online?.room;
  if (!room) {
    return `<div class="subpage">${subnav(ctx)}
      <main class="lobby-shell"><div class="panel lobby-card"><div class="loading">${icon('train', 28)}<p>Entro nella stanza…</p><span class="loading-bar"></span></div></div></main>
    </div>`;
  }
  const isHost = room.you?.isHost || room.hostId === room.you?.id;
  const inviteLink = `${location.origin}${location.pathname}?room=${room.code}`;
  const players = room.players ?? [];
  const seats = Array.from({ length: room.maxPlayers ?? 5 }, (_, index) => {
    const player = players[index];
    if (!player) {
      return `<div class="seat seat--empty"><span class="seat-dot">${icon('plus', 14)}</span><span>In attesa di un giocatore…</span></div>`;
    }
    const color = PLAYER_COLORS.find((entry) => entry.id === player.colorId);
    return `<div class="seat" style="--pc:${color?.hex ?? '#d95c48'}">
      <span class="seat-dot">${icon('train', 15)}</span>
      <span class="seat-name">${esc(player.name)}</span>
      ${player.isHost ? `<span class="host-badge">${icon('crown', 13)} host</span>` : ''}
      ${player.id === room.you?.id ? '<span class="you-badge">tu</span>' : ''}
    </div>`;
  }).join('');

  const startArea = isHost
    ? `<div class="lobby-start">
        <button class="btn btn--primary btn--lg btn--block" data-action="start-online" ${room.canStart && !ctx.busy ? '' : 'disabled'}>
          ${icon('play', 18)} Avvia la partita
        </button>
        <p class="privacy-note">${icon('users', 14)} ${room.canStart ? 'Tutti pronti: si parte quando vuoi.' : 'Servono almeno 2 giocatori per iniziare.'}</p>
      </div>`
    : `<div class="lobby-waiting">
        <span class="pulse-dot"></span>
        <p>In attesa che <b>${esc(players.find((p) => p.isHost)?.name ?? 'l’host')}</b> avvii la partita…</p>
        <span class="waiting-dots" aria-hidden="true"><i></i><i></i><i></i></span>
      </div>`;

  return `<div class="subpage">
    ${subnav(ctx, { back: 'leave-room', backLabel: 'Abbandona la stanza' })}
    <main class="lobby-shell">
      <section class="panel lobby-card">
        <p class="eyebrow">Stanza privata</p>
        <div class="lobby-code">
          <h1>${esc(room.code)}</h1>
          <button class="iconbtn iconbtn--paper" data-action="copy-code" aria-label="Copia il codice" title="Copia il codice">${icon('copy', 18)}</button>
        </div>
        <p class="lobby-lede">Condividi il codice con i tuoi amici. Chi non lo ha non può entrare.</p>
        <button class="invite-link" data-action="copy-link" title="Copia il link d'invito">
          <span>${icon('link', 15)} <code>${esc(inviteLink)}</code></span>
          <b>${icon('copy', 15)} Copia link</b>
        </button>
        <div class="lobby-seats-head"><h2>Al tavolo</h2><span>${players.length} / ${room.maxPlayers} giocatori</span></div>
        <div class="seats">${seats}</div>
        ${startArea}
        <button class="link-btn" data-action="leave-room">Abbandona la stanza</button>
      </section>
      <aside class="lobby-aside">
        <div class="panel aside-card">
          <p class="eyebrow">Come funziona</p>
          <h2>Semplice,<br />tra amici.</h2>
          <ol class="how-list">
            <li><span>1</span>La stanza appare in home appena è aperta.</li>
            <li><span>2</span>Aspettate che l'host avvii la partita.</li>
            <li><span>3</span>Ognuno vede solo la propria mano.</li>
          </ol>
          <p class="privacy-note">${icon('lock', 14)} La stanza sparisce dopo 12 ore di inattività.</p>
        </div>
      </aside>
    </main>
  </div>`;
}
