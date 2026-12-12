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
  const locoSpaces = route.locoSpaces ?? 0;

  if (locomotives < locoSpaces) return null;

  if (route.color !== 'grey') {
    const own = counts[route.color] ?? 0;
    const colorNeed = need - locoSpaces;
    const used = Math.min(own, colorNeed);
    const remaining = need - used;
    if (remaining > locomotives) return null;
    return [...Array(used).fill(route.color), ...Array(remaining).fill('locomotive')];
  }

  const colorNeed = need - locoSpaces;
  const order = handColorOrder(hand);
  const exact = order.find((color) => counts[color] >= colorNeed);
  if (exact) {
    return [
      ...Array(colorNeed).fill(exact),
      ...Array(locoSpaces).fill('locomotive'),
    ];
  }

  let best = null;
  for (const color of order) {
    const available = counts[color];
    if (available === 0 || available + (locomotives - locoSpaces) < colorNeed) continue;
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

  const locoSpaces = route.locoSpaces ?? 0;
  const locomotives = used.locomotive ?? 0;
  if (locomotives < locoSpaces) {
    return {
      ok: false,
      error: `Questo traghetto richiede almeno ${locoSpaces} locomotive.`,
    };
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
