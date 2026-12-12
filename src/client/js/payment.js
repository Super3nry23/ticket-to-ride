function countCards(cards) {
  const counts = Object.create(null);
  for (const card of cards) counts[card] = (counts[card] ?? 0) + 1;
  return counts;
}

function handColorOrder(hand) {
  const seen = new Set();
  const order = [];
  for (const card of hand) {
    if (card === 'locomotive' || seen.has(card)) continue;
    seen.add(card);
    order.push(card);
  }
  return order;
}

export function eligibleCardTypes(route, hand) {
  const counts = countCards(hand);
  const colors =
    route.color === 'grey'
      ? handColorOrder(hand)
      : [route.color].filter((card) => (counts[card] ?? 0) > 0);
  const types = colors.map((card) => ({ card, available: counts[card] }));
  if ((counts.locomotive ?? 0) > 0) {
    types.push({ card: 'locomotive', available: counts.locomotive });
  }
  return types;
}

export function suggestPayment(route, hand) {
  const counts = countCards(hand);
  const need = route.length;
  const locomotives = counts.locomotive ?? 0;

  if (route.color !== 'grey') {
    const own = counts[route.color] ?? 0;
    if (own >= need) return Array(need).fill(route.color);
    if (own + locomotives >= need) {
      return [...Array(own).fill(route.color), ...Array(need - own).fill('locomotive')];
    }
    return null;
  }

  const order = handColorOrder(hand);
  const exact = order.find((color) => counts[color] >= need);
  if (exact) return Array(need).fill(exact);

  let best = null;
  for (const color of order) {
    const available = counts[color];
    if (available === 0 || available + locomotives < need) continue;
    if (!best || available > best.available) best = { color, available };
  }
  if (best) {
    return [
      ...Array(best.available).fill(best.color),
      ...Array(need - best.available).fill('locomotive'),
    ];
  }

  if (locomotives >= need) return Array(need).fill('locomotive');
  return null;
}

export function validatePaymentChoice(route, hand, cards) {
  if (!Array.isArray(cards) || cards.length !== route.length) {
    return { ok: false, error: `Servono esattamente ${route.length} carte.` };
  }

  const available = countCards(hand);
  const used = Object.create(null);
  for (const card of cards) {
    used[card] = (used[card] ?? 0) + 1;
    if (used[card] > (available[card] ?? 0)) {
      return { ok: false, error: 'Hai scelto più carte di quante ne possiedi.' };
    }
  }

  const nonWild = new Set(cards.filter((card) => card !== 'locomotive'));
  if (route.color === 'grey') {
    if (nonWild.size > 1) {
      return { ok: false, error: 'Per una tratta grigia serve un solo colore, più locomotive.' };
    }
  } else if ([...nonWild].some((card) => card !== route.color)) {
    return { ok: false, error: 'Questa tratta richiede carte del suo colore o locomotive.' };
  }

  return { ok: true, error: null };
}
