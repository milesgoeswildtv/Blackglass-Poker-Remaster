import { secureInt } from './fairness.js';
import { RANKS, evaluate, compare } from './poker-eval.js';

export const PRACTICE_BOTS = [
  { name: 'Muck Rat', style: 'tight' },
  { name: 'River Goblin', style: 'aggressive' },
  { name: 'Call Station', style: 'loose' }
];

const STYLES = {
  tight: { call: 0.56, raise: 0.76, bluff: 3 },
  aggressive: { call: 0.48, raise: 0.60, bluff: 17 },
  loose: { call: 0.27, raise: 0.82, bluff: 1 }
};

function strength(hole, board) {
  const [first, second] = hole;
  if (!first || !second) return 0.25;
  if (board.length < 3) {
    const high = Math.max(RANKS.indexOf(first[0]), RANKS.indexOf(second[0]));
    const low = Math.min(RANKS.indexOf(first[0]), RANKS.indexOf(second[0]));
    if (high === low) return 0.57 + high / 32;
    return 0.18 + high / 42 + low / 55 + (first[1] === second[1] ? 0.08 : 0) + (high - low <= 2 ? 0.04 : 0);
  }
  const best = evaluate([...hole, ...board]);
  if (board.length === 5 && compare(best, evaluate(board)) === 0) return 0.24;
  const kicker = (best[1] || 0) / 105;
  const draws = board.length < 5 && hole.some(card => [...hole, ...board].filter(other => other[1] === card[1]).length === 4);
  return Math.min(1, [0.15, 0.38, 0.57, 0.69, 0.78, 0.86, 0.93, 0.98, 1][best[0]] + kicker + (draws ? 0.12 : 0));
}

export function choosePracticeAction({ style, hole, board, toCall, pot, canRaise, canAllIn, raiseTo, chips }, roll = secureInt(100)) {
  const approach = STYLES[style] || STYLES.tight;
  const score = strength(hole, board);
  const price = toCall / Math.max(1, pot + toCall);
  const commitment = toCall / Math.max(1, chips);
  const pressure = price * 0.37 + commitment * 0.12;
  if (toCall > 0 && score + (roll - 50) / 480 < approach.call + pressure) return { type: 'fold' };
  if (canRaise && (score >= approach.raise && roll < 64 || toCall <= 0 && roll < approach.bluff)) {
    return { type: 'raise', amount: raiseTo };
  }
  if (canAllIn && score >= 0.88 && toCall > 0 && commitment >= 0.48 && roll < 20) return { type: 'allin' };
  return { type: toCall > 0 ? 'call' : 'check' };
}

export function practiceDecision({ type, toCall, pot, chips, street }) {
  if (!['fold', 'check', 'call', 'raise', 'allin'].includes(type)) return null;
  const price = Math.min(toCall, chips);
  const odds = price > 0 ? Math.round(100 * price / (pot + price)) : 0;
  const prefix = `On the ${street},`;
  if (type === 'check') return `${prefix} checking kept your chips in your stack and let the hand continue. Consider which worse hands would have called a bet.`;
  if (type === 'raise' || type === 'allin' && toCall < chips) return `${prefix} your aggression put pressure on the remaining players. Think about which stronger hands might fold and which weaker hands might call.`;
  if (odds > 0) return `${prefix} calling cost ${price.toLocaleString()} chips. You needed about ${odds}% equity against a single opponent to break even if no more chips went in. Consider what they could bet this way.`;
  return `${prefix} folding gave up your chance at the pot. With nothing to call, checking would have kept that chance for free.`;
}
