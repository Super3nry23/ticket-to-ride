import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_IDS,
  cardArtMarkup,
  cardBackSvg,
  wagonSvg,
} from '../src/client/js/card-art.js';

const pathSignature = (markup) =>
  [...markup.matchAll(/ d="([^"]+)"/g)].map((match) => match[1]).join('|');

test('every card has a complete original svg wagon', () => {
  assert.equal(CARD_IDS.length, 9);
  const signatures = new Set();
  for (const id of CARD_IDS) {
    const svg = wagonSvg(id);
    assert.match(svg, /^<svg class="card-wagon"/, id);
    assert.match(svg, /viewBox="0 0 120 64"/, id);
    assert.match(svg, /<path/, id);
    assert.doesNotMatch(svg, /https?:|data:|<image/, id);
    const signature = pathSignature(svg);
    assert.ok(signature.length > 0, id);
    assert.ok(!signatures.has(signature), `duplicate silhouette: ${id}`);
    signatures.add(signature);
  }
});

test('wagonSvg accepts a custom class for small cards', () => {
  const svg = wagonSvg('red', { className: 'mini-wagon' });
  assert.match(svg, /class="mini-wagon"/);
});

test('card art includes the ornamental frame and the wagon', () => {
  const markup = cardArtMarkup('blue');
  assert.match(markup, /class="card-frame"/);
  assert.match(markup, /class="card-corners"/);
  assert.match(markup, /class="card-wagon"/);
  assert.doesNotMatch(markup, /<image|https?:/);
});

test('the locomotive is an unmistakable rainbow joker', () => {
  const markup = wagonSvg('locomotive');
  assert.match(markup, /linearGradient/);
  assert.match(markup, /#e85d75/);
  assert.match(markup, /#8d7bea/);
  assert.match(markup, /loco-rainbow-\d+/);
  assert.doesNotMatch(markup, /#8a5f12/);
});

test('the card back is a distinct night design', () => {
  const back = cardBackSvg();
  assert.match(back, /viewBox="0 0 120 160"/);
  assert.match(back, /class="card-back"/);
  assert.doesNotMatch(back, /<image|https?:/);
  assert.notEqual(pathSignature(back), pathSignature(wagonSvg('blue')));
});
