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
  const locoSpaces = route.locoSpaces ?? 0;

  // Su un traghetto le locomotive obbligatorie occupano tutti gli spazi:
  // nessuna carta colorata può sostituirle.
  if (locoSpaces >= route.length) {
    return (counts.locomotive ?? 0) > 0
      ? [{ card: 'locomotive', available: counts.locomotive }]
      : [];
  }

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
    const used = Math.min(best.available, colorNeed);
    return [
      ...Array(used).fill(best.color),
      ...Array(need - used).fill('locomotive'),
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

export function stationCardTypes(hand) {
  const counts = countCards(hand);
  const types = handColorOrder(hand).map((card) => ({ card, available: counts[card] }));
  if ((counts.locomotive ?? 0) > 0) {
    types.push({ card: 'locomotive', available: counts.locomotive });
  }
  return types;
}

export function suggestStationPayment(hand, cost) {
  const counts = countCards(hand);
  if (hand.length < cost) return null;
  const colors = handColorOrder(hand);
  const exact = colors.find((color) => counts[color] >= cost);
  if (exact) return Array(cost).fill(exact);

  const locomotives = counts.locomotive ?? 0;
  let best = null;
  for (const color of colors) {
    const used = Math.min(counts[color], cost);
    if (used + locomotives < cost) continue;
    if (!best || used > best.used) best = { color, used };
  }
  if (best) {
    return [
      ...Array(best.used).fill(best.color),
      ...Array(cost - best.used).fill('locomotive'),
    ];
  }
  if (locomotives >= cost) return Array(cost).fill('locomotive');
  return null;
}

export function validateStationChoice(hand, cost, cards) {
  if (!Array.isArray(cards) || cards.length !== cost) {
    return {
      ok: false,
      error: `Una stazione costa esattamente ${cost} ${cost === 1 ? 'carta' : 'carte'}.`,
    };
  }

  const available = countCards(hand);
  const used = Object.create(null);
  for (const card of cards) {
    used[card] = (used[card] ?? 0) + 1;
    if (used[card] > (available[card] ?? 0)) {
      return { ok: false, error: 'Hai scelto più carte di quante ne possiedi.' };
    }
  }

  if (cost > 1) {
    const nonWild = new Set(cards.filter((card) => card !== 'locomotive'));
    if (nonWild.size > 1) {
      return {
        ok: false,
        error: 'Per una stazione con più carte serve un solo colore; le locomotive sono jolly.',
      };
    }
  }

  return { ok: true, error: null };
}

export function tunnelAvailableCounts(pending, hand) {
  const counts = countCards(hand);
  // Durante la galleria le carte base restano in mano, ma sono già impegnate:
  // il pagamento extra può usare solo ciò che avanza.
  for (const card of pending?.baseCards ?? []) {
    counts[card] = Math.max(0, (counts[card] ?? 0) - 1);
  }
  return counts;
}

export function tunnelCardTypes(pending, hand) {
  if (!pending) return [];
  const counts = tunnelAvailableCounts(pending, hand);
  const types = [];
  if (pending.baseColor !== 'locomotive' && (counts[pending.baseColor] ?? 0) > 0) {
    types.push({ card: pending.baseColor, available: counts[pending.baseColor] });
  }
  if ((counts.locomotive ?? 0) > 0) {
    types.push({ card: 'locomotive', available: counts.locomotive });
  }
  return types;
}

export function suggestTunnelPayment(pending, hand) {
  if (!pending) return null;
  const extra = pending.extraNeeded;
  const counts = tunnelAvailableCounts(pending, hand);
  const locomotives = counts.locomotive ?? 0;

  if (pending.baseColor === 'locomotive') {
    return locomotives >= extra ? Array(extra).fill('locomotive') : null;
  }

  const own = counts[pending.baseColor] ?? 0;
  const used = Math.min(own, extra);
  if (used + locomotives < extra) return null;
  return [
    ...Array(used).fill(pending.baseColor),
    ...Array(extra - used).fill('locomotive'),
  ];
}

export function validateTunnelChoice(pending, hand, cards) {
  if (!pending) return { ok: false, error: 'Nessuna galleria da completare.' };
  const extra = pending.extraNeeded;
  if (!Array.isArray(cards) || cards.length !== extra) {
    return { ok: false, error: `Servono esattamente ${extra} carte in più.` };
  }

  const available = tunnelAvailableCounts(pending, hand);
  const used = Object.create(null);
  for (const card of cards) {
    used[card] = (used[card] ?? 0) + 1;
    if (used[card] > (available[card] ?? 0)) {
      return { ok: false, error: 'Hai scelto più carte di quante ne possiedi.' };
    }
  }

  if (cards.some((card) => card !== pending.baseColor && card !== 'locomotive')) {
    return {
      ok: false,
      error:
        pending.baseColor === 'locomotive'
          ? 'Per questa galleria servono solo locomotive.'
          : 'Per la galleria servono carte del colore base o locomotive.',
    };
  }

  return { ok: true, error: null };
}
