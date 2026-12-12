// PRNG deterministico e serializzabile: lo stato resta dentro il game state,
// così una partita può essere salvata e ripresa senza perdere il mazzo.

export function nextRandom(state) {
  state.rngState = (state.rngState + 0x6d2b79f5) | 0;
  let t = state.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randomInt(state, maxExclusive) {
  return Math.floor(nextRandom(state) * maxExclusive);
}

export function shuffleInPlace(state, array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = randomInt(state, i + 1);
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}
