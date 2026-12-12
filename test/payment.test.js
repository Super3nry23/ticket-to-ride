import test from 'node:test';
import assert from 'node:assert/strict';
import {
  eligibleCardTypes,
  suggestPayment,
  suggestTunnelPayment,
  tunnelAvailableCounts,
  tunnelCardTypes,
  validatePaymentChoice,
  validateTunnelChoice,
} from '../src/client/js/payment.js';

const route = (overrides = {}) => ({
  id: 'r-test',
  a: 'duluth',
  b: 'omaha',
  length: 2,
  color: 'grey',
  ...overrides,
});

test('una tratta colorata usa prima il suo colore e solo dopo le locomotive', () => {
  const cards = suggestPayment(route({ color: 'blue', length: 3 }), [
    'blue',
    'blue',
    'blue',
    'locomotive',
  ]);
  assert.deepEqual(cards, ['blue', 'blue', 'blue']);

  const withLoco = suggestPayment(route({ color: 'blue', length: 3 }), [
    'blue',
    'locomotive',
    'locomotive',
    'red',
  ]);
  assert.deepEqual(withLoco, ['blue', 'locomotive', 'locomotive']);
});

test('una tratta colorata si può pagare anche con sole locomotive', () => {
  const cards = suggestPayment(route({ color: 'blue', length: 2 }), [
    'locomotive',
    'locomotive',
  ]);
  assert.deepEqual(cards, ['locomotive', 'locomotive']);
});

test('una tratta grigia usa un solo colore e non mescola mai colori diversi', () => {
  const cards = suggestPayment(route({ length: 3 }), [
    'red',
    'red',
    'green',
    'green',
    'locomotive',
  ]);
  assert.ok(cards);
  assert.equal(cards.length, 3);
  const colors = new Set(cards.filter((card) => card !== 'locomotive'));
  assert.equal(colors.size, 1);
  assert.deepEqual(cards, ['red', 'red', 'locomotive']);
});

test('una tratta grigia preferisce non sprecare locomotive se un colore basta', () => {
  const cards = suggestPayment(route({ length: 2 }), [
    'red',
    'red',
    'blue',
    'blue',
    'locomotive',
  ]);
  assert.deepEqual(cards, ['red', 'red']);
});

test('una tratta grigia può essere pagata con sole locomotive', () => {
  const cards = suggestPayment(route({ length: 2 }), [
    'locomotive',
    'locomotive',
  ]);
  assert.deepEqual(cards, ['locomotive', 'locomotive']);
});

test('una tratta grigia usa comunque il colore disponibile prima delle locomotive', () => {
  const cards = suggestPayment(route({ length: 2 }), [
    'locomotive',
    'locomotive',
    'red',
  ]);
  assert.deepEqual(cards, ['red', 'locomotive']);
});

test('se le carte non bastano il suggerimento è nullo', () => {
  assert.equal(suggestPayment(route({ color: 'blue', length: 4 }), ['blue', 'locomotive']), null);
  assert.equal(suggestPayment(route({ length: 4 }), ['red', 'green', 'locomotive']), null);
});

test('la scelta manuale viene validata: numero, disponibilità e un solo colore', () => {
  const blue = route({ color: 'blue', length: 2 });
  assert.equal(validatePaymentChoice(blue, ['blue', 'red'], ['blue', 'red']).ok, false);
  assert.equal(validatePaymentChoice(blue, ['blue'], ['blue', 'blue']).ok, false);
  assert.equal(validatePaymentChoice(blue, ['blue', 'locomotive'], ['blue', 'locomotive']).ok, true);

  const grey = route({ length: 2 });
  assert.equal(validatePaymentChoice(grey, ['red', 'blue'], ['red', 'blue']).ok, false);
  assert.equal(validatePaymentChoice(grey, ['red', 'locomotive'], ['red', 'locomotive']).ok, true);
  assert.equal(validatePaymentChoice(grey, ['locomotive', 'locomotive'], ['locomotive', 'locomotive']).ok, true);
});

test('un traghetto suggerisce le locomotive obbligatorie e il colore rimanente', () => {
  const ferry = route({ length: 2, color: 'grey', locoSpaces: 1 });
  assert.equal(suggestPayment(ferry, ['red', 'red']), null);
  assert.deepEqual(suggestPayment(ferry, ['red', 'locomotive']), ['red', 'locomotive']);
  assert.deepEqual(suggestPayment(ferry, ['locomotive', 'locomotive']), ['locomotive', 'locomotive']);
});

test('un traghetto con più spazi locomotiva li richiede tutti', () => {
  const ferry = route({ length: 4, color: 'grey', locoSpaces: 2 });
  assert.equal(suggestPayment(ferry, ['red', 'red', 'locomotive']), null);
  assert.deepEqual(suggestPayment(ferry, ['red', 'red', 'locomotive', 'locomotive']), [
    'red',
    'red',
    'locomotive',
    'locomotive',
  ]);
  assert.equal(validatePaymentChoice(ferry, ['red', 'red', 'locomotive', 'locomotive'], [
    'red',
    'red',
    'locomotive',
    'locomotive',
  ]).ok, true);
});

test('la scelta manuale di un traghetto richiede le locomotive obbligatorie', () => {
  const ferry = route({ length: 2, color: 'grey', locoSpaces: 1 });
  assert.equal(validatePaymentChoice(ferry, ['red', 'red'], ['red', 'red']).ok, false);
  assert.equal(
    validatePaymentChoice(ferry, ['red', 'locomotive'], ['red', 'locomotive']).ok,
    true,
  );
  assert.equal(
    validatePaymentChoice(ferry, ['locomotive', 'locomotive'], ['locomotive', 'locomotive']).ok,
    true,
  );
});

test('le tipologie selezionabili dipendono dal colore della tratta', () => {
  const blue = eligibleCardTypes(route({ color: 'blue', length: 2 }), [
    'blue',
    'blue',
    'red',
    'locomotive',
  ]);
  assert.deepEqual(blue, [
    { card: 'blue', available: 2 },
    { card: 'locomotive', available: 1 },
  ]);

  const grey = eligibleCardTypes(route({ length: 2 }), ['red', 'red', 'blue', 'locomotive']);
  assert.deepEqual(grey, [
    { card: 'red', available: 2 },
    { card: 'blue', available: 1 },
    { card: 'locomotive', available: 1 },
  ]);
});

test("la galleria non riusa nel pagamento extra le carte base già impegnate", () => {
  // Riproduzione del caso reale: mano blu,blu,blu,loco; base due blu;
  // la galleria chiede due carte extra. Il server rimuove base + extra,
  // quindi la scelta suggerita non può essere blu,blu.
  const pending = {
    baseColor: 'blue',
    extraNeeded: 2,
    baseCards: ['blue', 'blue'],
    revealed: ['blue', 'blue', 'red'],
  };
  const hand = ['blue', 'blue', 'blue', 'locomotive'];

  const available = tunnelAvailableCounts(pending, hand);
  assert.equal(available.blue, 1);
  assert.equal(available.locomotive, 1);

  assert.deepEqual(tunnelCardTypes(pending, hand), [
    { card: 'blue', available: 1 },
    { card: 'locomotive', available: 1 },
  ]);
  assert.deepEqual(suggestTunnelPayment(pending, hand), ['blue', 'locomotive']);
  assert.equal(validateTunnelChoice(pending, hand, ['blue', 'blue']).ok, false);
  assert.equal(validateTunnelChoice(pending, hand, ['blue', 'locomotive']).ok, true);
});

test('senza carte base esposte la galleria usa la mano intera (vista non attore)', () => {
  const pending = {
    baseColor: 'blue',
    extraNeeded: 2,
    revealed: ['blue', 'blue', 'red'],
  };
  const hand = ['blue', 'blue', 'blue', 'locomotive'];
  assert.deepEqual(suggestTunnelPayment(pending, hand), ['blue', 'blue']);
  assert.equal(validateTunnelChoice(pending, hand, ['blue', 'blue']).ok, true);
});

test('se le carte rimaste non bastano il pagamento extra della galleria fallisce', () => {
  const pending = {
    baseColor: 'blue',
    extraNeeded: 2,
    baseCards: ['blue', 'blue'],
    revealed: ['blue', 'blue', 'red'],
  };
  const hand = ['blue', 'blue', 'blue'];
  assert.equal(suggestTunnelPayment(pending, hand), null);
  assert.equal(validateTunnelChoice(pending, hand, ['blue', 'blue']).ok, false);
});
