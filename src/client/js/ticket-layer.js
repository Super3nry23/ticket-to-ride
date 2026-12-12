import { CITY_POINTS } from './route-geometry.js';

// Colori dei biglietti (ciclo per indice di estrazione).
export const TICKET_COLORS = ['#ff6a5c', '#e2b34a', '#55a6ef'];

const round1 = (value) => Number(value.toFixed(1));

// Arco tratteggiato che dà l'idea del viaggio tra due città: linea
// leggermente incurvata (non il percorso ferroviario reale).
export function ticketArc(fromId, toId, { curveAmount = 0.06, points = CITY_POINTS } = {}) {
  const a = points.get(fromId);
  const b = points.get(toId);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  const bow = curveAmount * length;
  const cx = a.x + dx / 2 + nx * bow;
  const cy = a.y + dy / 2 + ny * bow;
  // Punto medio della curva quadratica a t = 0.5: P0/4 + C/2 + P2/4.
  const mx = a.x / 4 + cx / 2 + b.x / 4;
  const my = a.y / 4 + cy / 2 + b.y / 4;
  return {
    x1: round1(a.x),
    y1: round1(a.y),
    x2: round1(b.x),
    y2: round1(b.y),
    cx: round1(cx),
    cy: round1(cy),
    mx: round1(mx),
    my: round1(my),
    d: `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
  };
}