// Tempi e chiave della rivelazione della galleria. Modulo puro, senza DOM:
// l'app lo usa per sapere quando scoprire le carte e quando passare al
// pagamento, e per non far ripartire l'animazione a ogni aggiornamento.

export const TUNNEL_REVEAL = {
  step: 240,
  first: 460,
  done: 1900,
  reducedDone: 220,
};

// Identifica univocamente la rivelazione in corso: se cambia, la galleria
// pendente è un'altra e l'animazione deve ripartire da capo.
export function tunnelRevealKey(view) {
  const pending = view?.pendingTunnel;
  if (!pending) return null;
  return `${view.version}:${pending.playerId}:${pending.routeId}`;
}

// Quante carte sono già scoperte dopo `elapsed` ms.
export function tunnelShownAt(elapsed, reducedMotion = false) {
  if (reducedMotion) return 3;
  if (elapsed >= TUNNEL_REVEAL.first + TUNNEL_REVEAL.step * 2) return 3;
  if (elapsed >= TUNNEL_REVEAL.first + TUNNEL_REVEAL.step) return 2;
  if (elapsed >= TUNNEL_REVEAL.first) return 1;
  return 0;
}
