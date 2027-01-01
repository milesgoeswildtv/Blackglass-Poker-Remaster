// Independent five-card ranking. The seven-card oracle enumerates all five-card subsets.
export const ranks = '23456789TJQKA';
export const suits = '♠♥♦♣';
export const deck = Array.from(ranks, rank => Array.from(suits, suit => rank + suit)).flat();

export function rankFive(cards) {
  const counts = new Uint8Array(15);
  let flush = true;
  let rankMask = 0;
  for (const card of cards) {
    const rank = ranks.indexOf(card[0]) + 2;
    counts[rank]++;
    rankMask |= 1 << rank;
    if (card[1] !== cards[0][1]) flush = false;
  }

  let straight = rankMask === ((1 << 14) | 0b111100) ? 5 : 0;
  for (let high = 14; high >= 6; high--) {
    if (rankMask === (0b11111 << (high - 4))) { straight = high; break; }
  }

  const groups = [[], [], [], [], []];
  for (let rank = 14; rank >= 2; rank--) {
    if (counts[rank]) groups[counts[rank]].push(rank);
  }
  const [, singles, pairs, trips, quads] = groups;

  if (straight && flush) return [8, straight];
  if (quads.length) return [7, quads[0], singles[0]];
  if (trips.length && pairs.length) return [6, trips[0], pairs[0]];
  if (flush) return [5, ...singles];
  if (straight) return [4, straight];
  if (trips.length) return [3, trips[0], ...singles];
  if (pairs.length === 2) return [2, ...pairs, singles[0]];
  if (pairs.length === 1) return [1, pairs[0], ...singles];
  return [0, ...singles];
}

export function score(rank) {
  let value = 0;
  for (let index = 0; index < 6; index++) value = value * 15 + (rank[index] ?? 0);
  return value;
}

export function bestScore(cards) {
  let best = 0;
  const n = cards.length;
  for (let a = 0; a < n - 4; a++)
    for (let b = a + 1; b < n - 3; b++)
      for (let c = b + 1; c < n - 2; c++)
        for (let d = c + 1; d < n - 1; d++)
          for (let e = d + 1; e < n; e++)
            best = Math.max(best, score(rankFive([cards[a], cards[b], cards[c], cards[d], cards[e]])));
  return best;
}
