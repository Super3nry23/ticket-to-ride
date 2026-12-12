import test from 'node:test';
import assert from 'node:assert/strict';
import { longestPathLength } from '../src/engine/longestPath.js';

const edge = (a, b, length) => ({ a, b, length });

test('una tratta singola vale la sua lunghezza', () => {
  assert.equal(longestPathLength([edge('a', 'b', 3)]), 3);
});

test('una catena somma le lunghezze delle tratte', () => {
  const edges = [edge('a', 'b', 2), edge('b', 'c', 3), edge('c', 'd', 4)];
  assert.equal(longestPathLength(edges), 9);
});

test('a un bivio sceglie il ramo che dà il percorso più lungo', () => {
  const edges = [edge('a', 'b', 2), edge('b', 'c', 3), edge('b', 'd', 5)];
  assert.equal(longestPathLength(edges), 8);
});

test('i percorsi chiusi contano: può ripassare da una città senza riusare tratte', () => {
  const edges = [edge('a', 'b', 2), edge('b', 'c', 3), edge('c', 'a', 4)];
  assert.equal(longestPathLength(edges), 9);
});

test('con componenti separate prende il percorso più lungo', () => {
  const edges = [
    edge('a', 'b', 6),
    edge('c', 'd', 1),
    edge('d', 'e', 1),
    edge('e', 'f', 1),
  ];
  assert.equal(longestPathLength(edges), 6);
});

test('senza tratte il percorso è zero', () => {
  assert.equal(longestPathLength([]), 0);
});
