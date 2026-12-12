import test from 'node:test';
import assert from 'node:assert/strict';
import { getSoundVolume, setSoundVolume, soundForCues } from '../src/client/js/sound.js';

test('il volume parte al massimo, poi si può solo abbassare', () => {
  assert.equal(getSoundVolume(), 100);
  assert.equal(setSoundVolume(150), 100);
  assert.equal(getSoundVolume(), 100);
  assert.equal(setSoundVolume(50), 50);
  assert.equal(getSoundVolume(), 50);
  assert.equal(setSoundVolume(1), 5);
  assert.equal(getSoundVolume(), 5);
  assert.equal(setSoundVolume(Number.NaN), 5);
});

test('i cue scelgono un solo suono, con le priorità giuste', () => {
  assert.equal(soundForCues([{ type: 'game-over' }, { type: 'turn' }]), 'gameover');
  assert.equal(soundForCues([{ type: 'final-round' }, { type: 'claim' }]), 'final');
  assert.equal(soundForCues([{ type: 'ticket-complete' }, { type: 'claim' }]), 'ticketdone');
  assert.equal(soundForCues([{ type: 'claim' }, { type: 'turn' }]), 'claim');
  assert.equal(soundForCues([{ type: 'turn' }]), 'turn');
  assert.equal(soundForCues([{ type: 'turn', toIsYou: true }]), 'turn');
  assert.equal(soundForCues([{ type: 'turn', toIsYou: false }]), null);
  assert.equal(soundForCues([{ type: 'turn', toIsYou: false }, { type: 'draw-deck' }]), 'draw');
  assert.equal(soundForCues([{ type: 'tickets-open' }]), 'tickets');
  assert.equal(soundForCues([{ type: 'draw-faceup' }]), 'faceup');
  assert.equal(soundForCues([{ type: 'draw-deck' }]), 'draw');
  assert.equal(soundForCues([{ type: 'score', delta: 3 }]), null);
  assert.equal(soundForCues([]), null);
});
