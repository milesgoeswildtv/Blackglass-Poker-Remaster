import { BLIND_PRESETS, normalizeBlindStructure } from '../worker/tournament.js';
import { MTT_MAX_PLAYERS } from '../worker/mtt.js';

export const TOURNAMENT_MIN_STACK = 100;
export const TOURNAMENT_MAX_STACK = 10_000;
export const FULL_ALLOCATION = 10_000;

export function scaledTournamentBlinds(stack, preset = 'standard', custom) {
  if (!Object.hasOwn(BLIND_PRESETS, preset) && preset !== 'custom') throw new Error('Choose an available blind progression.');
  const levels = preset === 'custom' ? normalizeBlindStructure(custom) : BLIND_PRESETS[preset];
  const [baseSmall, baseBig] = levels[0];
  return levels.map(([small, big]) => {
    const bigBlind = Math.min(100_000_000, Math.round(stack * 5 * big / (100 * baseBig)));
    return [Math.min(bigBlind - 1, Math.round(stack * 2 * small / (100 * baseSmall))), bigBlind];
  });
}

export function tournamentPrizes(buyIn, players, shares) {
  const pot = buyIn * players;
  const prizes = shares.map(share => Math.floor(pot * share / FULL_ALLOCATION));
  const left = pot - prizes.reduce((sum, amount) => sum + amount, 0);
  const order = shares.map((share, index) => ({ index, remainder: pot * share % FULL_ALLOCATION }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (let index = 0; index < left; index++) prizes[order[index].index]++;
  return prizes;
}

export function validPayout(buyIn, players, shares) {
  if (players < 2 || players < shares.length) return false;
  const prizes = tournamentPrizes(buyIn, players, shares);
  return prizes[0] > buyIn && prizes.every(amount => amount > 0);
}

export function normalizeTournamentTerms(input) {
  const mode = input.mode ?? 'free';
  if (!['free', 'coin'].includes(mode)) throw new Error('Choose a tournament mode.');
  const stack = mode === 'coin' ? input.buyIn : input.startingChips;
  if (!Number.isInteger(stack) || stack < TOURNAMENT_MIN_STACK || stack > TOURNAMENT_MAX_STACK) {
    throw new Error('Choose a whole-number stack from 100 to 10,000.');
  }
  const maxPlayers = input.maxPlayers ?? MTT_MAX_PLAYERS;
  if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > MTT_MAX_PLAYERS) {
    throw new Error('Choose a capacity from 2 to 50 players.');
  }
  const blindStructure = scaledTournamentBlinds(stack, input.blindPreset, input.blindStructure);
  if (mode === 'free') return { mode, stack, maxPlayers, blindStructure };
  const shares = input.shares;
  if (!Array.isArray(shares) || !shares.length || shares.length > maxPlayers ||
      shares.some((share, index) => !Number.isInteger(share) || share < 1 ||
        share > FULL_ALLOCATION || (index > 0 && share > shares[index - 1])) ||
      shares.reduce((sum, share) => sum + share, 0) !== FULL_ALLOCATION) {
    throw new Error('Use positive percentages in finishing order that total exactly 100%.');
  }
  let minPlayers = 2;
  while (minPlayers <= maxPlayers && !validPayout(stack, minPlayers, shares)) minPlayers++;
  if (minPlayers > maxPlayers || !validPayout(stack, maxPlayers, shares)) {
    throw new Error('Increase capacity or adjust prizes so all prizes are positive and the winner makes a profit.');
  }
  return { mode, stack, maxPlayers, blindStructure, minPlayers, shares: [...shares] };
}
