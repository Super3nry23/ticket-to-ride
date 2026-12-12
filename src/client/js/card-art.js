// Arte originale delle carte treno: vagoni disegnati da zero in SVG.
// Niente asset ufficiali, niente immagini raster: solo forme e colori.

export const CARD_IDS = [
  'purple',
  'white',
  'blue',
  'yellow',
  'orange',
  'black',
  'red',
  'green',
  'locomotive',
];

const INK = 'var(--wagon-ink, #0b1a1f)';
const LIGHT = 'var(--wagon-light, rgba(245, 237, 219, 0.68))';

const ground = `<path d="M6 56h108" stroke="${INK}" stroke-opacity=".28" stroke-width="2"/>`;

const wheel = (cx, cy = 55, r = 5) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${INK}"/><circle cx="${cx}" cy="${cy}" r="${(r * 0.36).toFixed(2)}" fill="var(--wagon-paper, #f7f0df)"/>`;

const svg = (inner) =>
  `<svg class="card-wagon" viewBox="0 0 120 64" aria-hidden="true" focusable="false">${ground}${inner}</svg>`;

const WAGONS = {
  // Carrozza passeggeri: corpo lungo, cinque finestrini.
  purple: svg(`
    <path d="M14 26a4 4 0 0 1 4-4h84a4 4 0 0 1 4 4v22H14Z" fill="${INK}"/>
    <path d="M18 22h84" stroke="${LIGHT}" stroke-width="2.4" stroke-linecap="round"/>
    <rect x="24" y="30" width="9" height="10" rx="1.6" fill="${LIGHT}"/>
    <rect x="39" y="30" width="9" height="10" rx="1.6" fill="${LIGHT}"/>
    <rect x="55.5" y="30" width="9" height="10" rx="1.6" fill="${LIGHT}"/>
    <rect x="72" y="30" width="9" height="10" rx="1.6" fill="${LIGHT}"/>
    <rect x="87" y="30" width="9" height="10" rx="1.6" fill="${LIGHT}"/>
    ${wheel(30)}${wheel(60)}${wheel(90)}`),

  // Carro frigorifero: tetto bombato e costolature.
  white: svg(`
    <path d="M16 31q0-9 8-9h72q8 0 8 9v17H16Z" fill="${INK}"/>
    <path d="M22 22q38-9 76 0" fill="none" stroke="${LIGHT}" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M30 27v17M42 26v18M54 25v19M66 25v19M78 26v18M90 27v17" stroke="${LIGHT}" stroke-opacity=".4" stroke-width="1.4"/>
    <rect x="52" y="27" width="16" height="17" rx="1.6" fill="${LIGHT}" fill-opacity=".26" stroke="${LIGHT}" stroke-width="1.2"/>
    ${wheel(30)}${wheel(60)}${wheel(90)}`),

  // Boxcar con portello centrale e croce di rinforzo.
  blue: svg(`
    <path d="M16 25h88v23H16Z" fill="${INK}"/>
    <path d="M14 25h92" stroke="${LIGHT}" stroke-width="2.4" stroke-linecap="round"/>
    <rect x="46" y="28" width="28" height="17" rx="1.2" fill="${LIGHT}" fill-opacity=".22" stroke="${LIGHT}" stroke-width="1.4"/>
    <path d="m46 28 28 17M74 28 46 45" stroke="${LIGHT}" stroke-opacity=".7" stroke-width="1.6"/>
    ${wheel(30)}${wheel(60)}${wheel(90)}`),

  // Carro cisterna con cupola e scaletta.
  yellow: svg(`
    <path d="M20 30h74a10 10 0 0 1 0 19H20a10 10 0 0 1 0-19Z" fill="${INK}"/>
    <path d="M54 30v-8a6 6 0 0 1 12 0v8Z" fill="${INK}"/>
    <path d="M33 30v19M51 30v19M69 30v19M87 30v19" stroke="${LIGHT}" stroke-opacity=".38" stroke-width="1.4"/>
    <path d="M97 30v19M100 34h3M100 42h3" stroke="${LIGHT}" stroke-opacity=".7" stroke-width="1.2"/>
    ${wheel(32)}${wheel(82)}`),

  // Carro aperto con carico alla rinfusa.
  orange: svg(`
    <path d="M16 33h88v14H16Z" fill="${INK}"/>
    <path d="M22 33q10-10 20 0Z" fill="${LIGHT}" fill-opacity=".55"/>
    <path d="M42 33q8-8 16 0Z" fill="${LIGHT}" fill-opacity=".45"/>
    <path d="M58 33q10-10 20 0Z" fill="${LIGHT}" fill-opacity=".55"/>
    <path d="M28 34v13M46 34v13M64 34v13M82 34v13M98 34v13" stroke="${LIGHT}" stroke-opacity=".35" stroke-width="1.3"/>
    ${wheel(30)}${wheel(60)}${wheel(90)}`),

  // Carro carbone con sponde inclinate.
  black: svg(`
    <path d="M16 22h88l-7 28H23Z" fill="${INK}"/>
    <path d="M36 22q5-6 10 0M52 22q5-7 10 0M68 22q5-6 10 0M84 22q5-7 10 0" fill="${LIGHT}" fill-opacity=".9"/>
    <path d="M30 26v20M48 24v22M66 24v22M84 26v20" stroke="${LIGHT}" stroke-opacity=".3" stroke-width="1.2"/>
    ${wheel(31)}${wheel(60)}${wheel(89)}`),

  // Carrozza ristorante con oblò rotondi.
  red: svg(`
    <path d="M16 27a5 5 0 0 1 5-5h78a5 5 0 0 1 5 5v21H16Z" fill="${INK}"/>
    <path d="M20 22h80" stroke="${LIGHT}" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="32" cy="35" r="5" fill="${LIGHT}"/>
    <circle cx="52" cy="35" r="5" fill="${LIGHT}"/>
    <circle cx="72" cy="35" r="5" fill="${LIGHT}"/>
    <circle cx="92" cy="35" r="5" fill="${LIGHT}"/>
    ${wheel(30)}${wheel(60)}${wheel(90)}`),

  // Carro bestiame con doghe e barre superiori.
  green: svg(`
    <path d="M16 26h88v24H16Z" fill="${INK}"/>
    <path d="M20 20v6M32 18v8M44 18v8M56 18v8M68 18v8M80 18v8M92 18v8M100 20v6" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M24 30v16M34 30v16M44 30v16M54 30v16M66 30v16M76 30v16M86 30v16M96 30v16" stroke="${LIGHT}" stroke-opacity=".35" stroke-width="1.3"/>
    <path d="M20 26h82" stroke="${LIGHT}" stroke-width="2" stroke-linecap="round"/>
    ${wheel(30)}${wheel(60)}${wheel(90)}`),

};

let locomotiveSeq = 0;

// La locomotiva è il jolly: un unico pezzo arcobaleno, con corpo a prismi,
// riflessi dorati e una scintilla sul tetto. Disegnata da zero, come il resto.
function rainbowLocomotive() {
  const id = `loco-rainbow-${++locomotiveSeq}`;
  return svg(`
    <defs>
      <linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#e85d75"/>
        <stop offset=".17" stop-color="#f29b5a"/>
        <stop offset=".34" stop-color="#f4d35e"/>
        <stop offset=".52" stop-color="#6ccf84"/>
        <stop offset=".7" stop-color="#4fb3e8"/>
        <stop offset=".87" stop-color="#8d7bea"/>
        <stop offset="1" stop-color="#d36ac2"/>
      </linearGradient>
      <linearGradient id="${id}-cab" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#9c8cf2"/>
        <stop offset=".5" stop-color="#5fb9e8"/>
        <stop offset="1" stop-color="#3d6e9e"/>
      </linearGradient>
    </defs>
    <path d="M16 33h56a9 9 0 0 1 0 17H16Z" fill="url(#${id})" stroke="${INK}" stroke-width="1.6"/>
    <path d="M72 21h25v29H72Z" fill="url(#${id}-cab)" stroke="${INK}" stroke-width="1.6"/>
    <path d="M76 24h17v4H76Z" fill="${LIGHT}" fill-opacity=".55"/>
    <rect x="78" y="30" width="10" height="9" rx="1.4" fill="${LIGHT}"/>
    <path d="M49 33v-6a5 5 0 0 1 10 0v6Z" fill="${INK}"/>
    <path d="M31 15h8v18h-8Z" fill="${INK}"/>
    <path d="M27 15h16" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
    <path d="M31 15h8v5h-8Z" fill="#f4d35e"/>
    <path d="M10 52 22 44v8Z" fill="${INK}"/>
    <path d="M31 52h52" stroke="${LIGHT}" stroke-opacity=".7" stroke-width="1.6"/>
    <path d="M38 38h29" stroke="${LIGHT}" stroke-opacity=".55" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M60 39l2.6 5.2 5.7.8-4.1 4 1 5.7-5.2-2.7-5.2 2.7 1-5.7-4.1-4 5.7-.8z" fill="${LIGHT}" fill-opacity=".9" stroke="${INK}" stroke-width=".8"/>
    <g fill="#fff6d5" opacity=".9">
      <circle cx="25" cy="12" r="2.4"/><circle cx="34" cy="8" r="1.5"/><circle cx="20" cy="7" r="1.1"/>
    </g>
    <circle cx="30" cy="53" r="6" fill="#e2b34a" stroke="${INK}" stroke-width="1.2"/>
    <circle cx="30" cy="53" r="2.2" fill="var(--wagon-paper, #f7f0df)"/>
    <circle cx="52" cy="53" r="6" fill="#e2b34a" stroke="${INK}" stroke-width="1.2"/>
    <circle cx="52" cy="53" r="2.2" fill="var(--wagon-paper, #f7f0df)"/>
    <circle cx="86" cy="53" r="6" fill="#e2b34a" stroke="${INK}" stroke-width="1.2"/>
    <circle cx="86" cy="53" r="2.2" fill="var(--wagon-paper, #f7f0df)"/>`);
}

const corners = `
  <svg class="card-corners" viewBox="0 0 120 160" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <g fill="none" stroke="var(--card-filigree, rgba(226, 179, 74, 0.5))" stroke-width="1.4">
      <path d="M9 26V16a7 7 0 0 1 7-7h10"/>
      <path d="M9 36V19a10 10 0 0 1 10-10h17" stroke-opacity=".45"/>
      <path d="M16 16l4-4 4 4-4 4z" fill="var(--card-filigree, rgba(226, 179, 74, 0.5))" stroke="none"/>
    </g>
    <g transform="translate(120 0) scale(-1 1)"><g fill="none" stroke="var(--card-filigree, rgba(226, 179, 74, 0.5))" stroke-width="1.4">
      <path d="M9 26V16a7 7 0 0 1 7-7h10"/>
      <path d="M9 36V19a10 10 0 0 1 10-10h17" stroke-opacity=".45"/>
      <path d="M16 16l4-4 4 4-4 4z" fill="var(--card-filigree, rgba(226, 179, 74, 0.5))" stroke="none"/>
    </g></g>
    <g transform="translate(0 160) scale(1 -1)"><g fill="none" stroke="var(--card-filigree, rgba(226, 179, 74, 0.5))" stroke-width="1.4">
      <path d="M9 26V16a7 7 0 0 1 7-7h10"/>
      <path d="M9 36V19a10 10 0 0 1 10-10h17" stroke-opacity=".45"/>
      <path d="M16 16l4-4 4 4-4 4z" fill="var(--card-filigree, rgba(226, 179, 74, 0.5))" stroke="none"/>
    </g></g>
    <g transform="translate(120 160) scale(-1 -1)"><g fill="none" stroke="var(--card-filigree, rgba(226, 179, 74, 0.5))" stroke-width="1.4">
      <path d="M9 26V16a7 7 0 0 1 7-7h10"/>
      <path d="M9 36V19a10 10 0 0 1 10-10h17" stroke-opacity=".45"/>
      <path d="M16 16l4-4 4 4-4 4z" fill="var(--card-filigree, rgba(226, 179, 74, 0.5))" stroke="none"/>
    </g></g>
  </svg>`;

export function wagonSvg(cardId, { className = 'card-wagon' } = {}) {
  const art =
    cardId === 'locomotive' ? rainbowLocomotive() : WAGONS[cardId] ?? WAGONS.blue;
  return className === 'card-wagon' ? art : art.replace('class="card-wagon"', `class="${className}"`);
}

export function cardBackSvg({ className = 'card-back' } = {}) {
  return `<svg class="${className}" viewBox="0 0 120 160" aria-hidden="true" focusable="false">
    <rect x="2" y="2" width="116" height="156" rx="11" fill="#071b21" stroke="var(--card-paper, #f5eddb)" stroke-width="2.4"/>
    <rect x="9" y="9" width="102" height="142" rx="7" fill="none" stroke="var(--card-filigree, #e2b34a)" stroke-opacity=".42" stroke-width="1.2"/>
    <g fill="none" stroke="var(--card-filigree, #e2b34a)" stroke-opacity=".55">
      <circle cx="60" cy="80" r="31"/>
      <circle cx="60" cy="80" r="24" stroke-opacity=".28"/>
    </g>
    <path d="M60 44l5 28 23 8-23 8-5 28-5-28-23-8 23-8z" fill="var(--card-filigree, #e2b34a)" fill-opacity=".14" stroke="var(--card-filigree, #e2b34a)" stroke-opacity=".6" stroke-width="1.2"/>
    <g stroke="var(--card-paper, #f5eddb)" stroke-opacity=".75" stroke-width="2.6" fill="none" stroke-linecap="round">
      <path d="M38 96h34M46 104h30"/>
      <circle cx="46" cy="96" r="4" fill="var(--card-paper, #f5eddb)" fill-opacity=".75"/>
      <circle cx="62" cy="96" r="4" fill="var(--card-paper, #f5eddb)" fill-opacity=".75"/>
    </g>
    <g fill="var(--card-filigree, #e2b34a)" fill-opacity=".5">
      <circle cx="60" cy="22" r="2"/><circle cx="60" cy="138" r="2"/>
      <circle cx="22" cy="80" r="2"/><circle cx="98" cy="80" r="2"/>
    </g>
  </svg>`;
}

export function cardArtMarkup(cardId) {
  return `<span class="card-frame" aria-hidden="true">${corners}</span>${wagonSvg(cardId)}`;
}
