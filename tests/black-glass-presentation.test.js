import assert from 'node:assert/strict';
import test from 'node:test';
import { cardIdentity, chipBreakdown } from '../src/black-glass-presentation.js';

test('52 visible cards have unique accessible identities and correct suit colors', () => {
  const deck = [...'23456789TJQKA'].flatMap(rank =>
    [...'♠♥♦♣'].map(suit => cardIdentity(rank + suit))
  );
  assert.equal(new Set(deck.map(card => card.label)).size, 52);
  assert.equal(deck.filter(card => card.red).length, 26);
  assert.deepEqual(cardIdentity('10h'), cardIdentity('T♥'));
  assert.equal(cardIdentity(''), null);
  assert.equal(cardIdentity('unknown'), null);
});

test('display chip denominations account for every unit of the original play-chip amount', () => {
  for (const amount of [0, 1, 4, 5, 17, 24, 99, 101, 643, 63000, 9_999_991]) {
    const groups = chipBreakdown(amount);
    assert.equal(groups.reduce((sum, { value, count }) => sum + value * count, 0), amount);
    assert.ok(groups.every(group => group.count > 0));
  }
});
