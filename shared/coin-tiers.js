export const COIN_TIERS = Object.freeze({ d: 'Ð', a: 'A', o: 'Ø' });
export const COIN_CAPACITY = 8;
export const coinText = amount => `${amount.toLocaleString()} CØIN`;

// Mirrors the NetwØrk's whole-CØIN allocation for display only.
export function projectedPrizes(pot) {
  const shares = [5, 2, 1].map(weight => pot * weight);
  const prizes = shares.map(share => Math.floor(share / 8));
  const order = [0, 1, 2].sort((a, b) => shares[b] % 8 - shares[a] % 8 || a - b);
  const remainder = pot - prizes.reduce((total, prize) => total + prize, 0);
  for (const place of order.slice(0, remainder)) prizes[place]++;
  return prizes;
}
