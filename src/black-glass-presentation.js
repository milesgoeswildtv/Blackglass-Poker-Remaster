const ranks = {
  A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack', T: '10',
  9: '9', 8: '8', 7: '7', 6: '6', 5: '5', 4: '4', 3: '3', 2: '2'
};
const suits = {
  '♠': 'spades', '♥': 'hearts', '♦': 'diamonds', '♣': 'clubs'
};
const suitAliases = { s: '♠', h: '♥', d: '♦', c: '♣' };

export function cardIdentity(value) {
  const match = /^([2-9TJQKA]|10)([♠♥♦♣shdc])$/iu.exec(value ?? '');
  if (!match) return null;
  const rank = match[1].toUpperCase().replace('10', 'T');
  const suit = suitAliases[match[2].toLowerCase()] ?? match[2];
  return {
    rank, suit, index: rank === 'T' ? '10' : rank,
    label: `${ranks[rank]} of ${suits[suit]}`, red: suit === '♥' || suit === '♦'
  };
}

// Face values are art denominations for the existing integer play chips.
const denominations = [
  [1000, '#302a37'], [500, '#554362'], [100, '#293333'], [25, '#265945'],
  [5, '#743345'], [1, '#adaba0']
];

export function chipBreakdown(amount) {
  let remainder = Math.max(0, Math.trunc(Number(amount) || 0));
  if (!Number.isSafeInteger(remainder)) return [];
  return denominations.flatMap(([value, clay]) => {
    const count = Math.floor(remainder / value);
    remainder %= value;
    return count ? [{ value, clay, count }] : [];
  });
}
