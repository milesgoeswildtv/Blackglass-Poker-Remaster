import { deepEqual, equal } from 'node:assert/strict';
import { evaluate } from '../../worker/poker-eval.js';
import { makeFairDeck } from '../../worker/fairness.js';
import { bestScore, deck, rankFive, ranks, score, suits } from './reference.mjs';
import { seededRandom, shuffled, suppliedCount, suppliedSeed } from './random.mjs';

const seed = suppliedSeed();
const sevenCardHands = suppliedCount(process.env.BREAKPOINT_SEVEN_CARD_HANDS, 50_000, 'Seven-card hands');
const shuffleCount = suppliedCount(process.env.BREAKPOINT_SHUFFLES, 10_000, 'Shuffle count');
const random = seededRandom(seed);
const startedAt = performance.now();
const frequencies = Array(9).fill(0);
const sample = Array(5).fill(null);
let royalFlushes = 0;
let count = 0;
for (let a = 0; a < 48; a++)
  for (let b = a + 1; b < 49; b++)
    for (let c = b + 1; c < 50; c++)
      for (let d = c + 1; d < 51; d++)
        for (let e = d + 1; e < 52; e++) {
          sample[0] = deck[a]; sample[1] = deck[b]; sample[2] = deck[c];
          sample[3] = deck[d]; sample[4] = deck[e];
          const actual = evaluate(sample);
          const expected = rankFive(sample);
          if (actual.length !== expected.length || actual.some((value, index) => value !== expected[index])) {
            deepEqual(actual, expected, sample.join(' '));
          }
          frequencies[actual[0]]++;
          if (actual[0] === 8 && actual[1] === 14) royalFlushes++;
          count++;
        }
deepEqual(frequencies, [1_302_540, 1_098_240, 123_552, 54_912, 10_200, 5_108, 3_744, 624, 40]);
equal(count, 2_598_960);
equal(royalFlushes, 4);

for (let hand = 0; hand < sevenCardHands; hand++) {
  const sample = shuffled(deck, random).slice(0, 7);
  equal(score(evaluate(sample)), bestScore(sample), `Seed ${seed}, trial ${hand}: ${sample.join(' ')}`);
}

const indexByCard = new Map(deck.map((card, index) => [card, index]));
const firstPosition = Array(52).fill(0);
for (let index = 0; index < shuffleCount; index++) {
  const cards = makeFairDeck(ranks, suits).deck;
  equal(cards.length, 52);
  equal(new Set(cards).size, 52);
  for (const card of cards) equal(indexByCard.has(card), true);
  firstPosition[indexByCard.get(cards[0])]++;
}
const expected = shuffleCount / 52;
const firstPositionChiSquare = firstPosition.reduce((sum, observed) => sum + (observed - expected) ** 2 / expected, 0);
console.log(JSON.stringify({
  seed, fiveCardHands: count, frequencies, royalFlushes, sevenCardHands, shuffleCount,
  firstPositionChiSquare, firstPositionDegreesOfFreedom: 51, elapsedSeconds: (performance.now() - startedAt) / 1000,
}));
