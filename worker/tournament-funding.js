import { tournamentPrizes, validPayout } from '../shared/tournament-terms.js';

export function netMember(coinIdentity) {
  const match = /^network:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(coinIdentity || '');
  return match?.[1].toLowerCase() ?? null;
}

export function tournamentFinance(data) {
  const coin = data.coin;
  if (!coin) return null;
  const { buyIn, shares, minPlayers, receipt } = coin;
  const registered = receipt?.registered ?? 0;
  const pool = receipt?.pool ?? 0;
  const settled = receipt?.status === 'settled';
  return {
    buyIn, shares, minPlayers, registered, pool,
    joinDeadline: receipt?.join_deadline ?? null,
    canStart: validPayout(buyIn, registered, shares),
    status: settled ? 'settled' : receipt?.status === 'cancelled' ? 'refunded' :
      data.status === 'finished' ? 'pending' : receipt?.status ?? 'opening',
    awards: settled ? receipt.awards : registered > 0 ? tournamentPrizes(buyIn, registered, shares)
      .map((amount, index) => ({ place: index + 1, amount })) : [],
  };
}

export function verifySettlement(data, receipt) {
  const { buyIn, shares } = data.coin;
  if (!validPayout(buyIn, data.players.length, shares) ||
      receipt.status !== 'settled' || receipt.pool !== buyIn * data.players.length ||
      receipt.registered !== data.players.length || receipt.awards.length !== data.players.length) {
    throw new Error('Tournament settlement receipt is inconsistent.');
  }
  const expected = tournamentPrizes(buyIn, data.players.length, shares);
  if (receipt.awards.some(({ place, amount }, index) => place !== index + 1 || amount !== (expected[index] ?? 0))) {
    throw new Error('Tournament award receipt is inconsistent.');
  }
}
