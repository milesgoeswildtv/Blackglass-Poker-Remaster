// Local review fixtures. This file is imported by QA and the private preview server only.
export const code = 'QU7M2K';
export const token = 'poker-review-seat';
const names = ['Protocol', 'Jax Wellington', 'Skye', 'Maxwell Stone', 'Nova', 'Ace Valentina', 'Lex Montgomery', 'Rio'];
const chips = [2460, 2020, 9230, 0, 1600, 510, 26250, 1040];

export const reviewAccount = {
  hostAccess: true,
  canonicalAccountId: 'review-account',
  identity: { provider: 'network', displayName: 'Protocol', username: 'protocol' },
  account: { stats: {}, links: {} },
  testBotToolsEnabled: false
};
export const reviewGames = [{ code, kind: 'table', host: 'Nova', seated: 7, capacity: 9, status: 'seating' }];
export function reviewNights(now = Date.now()) {
  const friday = new Date(now);
  const daysAhead = (5 - friday.getUTCDay() + 7) % 7 || 7;
  friday.setUTCDate(friday.getUTCDate() + daysAhead);
  friday.setUTCHours(20, 0, 0, 0);
  return [{
    id: '426b1baa-c0ba-4fe6-8557-d1262700bd99',
    title: 'Friday PØker Night', host: 'Nova', startAt: friday.getTime(),
    weekly: true, listed: true, status: 'upcoming', seatCount: 6, capacity: 8,
    waitCount: 0, canRsvp: true
  }];
}


export function reviewState(mode = 'hand', now = Date.now()) {
  const result = mode === 'showdown';
  const entry = mode === 'room';
  const players = names.map((name, index) => ({
    id: `review-${index}`, name,
    token: !entry && index === 0 ? token : undefined,
    avatarUrl: '',
    host: index === 4,
    chips: chips[index],
    bet: !entry && !result ? [40, 140, 0, 380, 80, 0, 260, 480][index] : 0,
    cards: entry ? [] : index === 0 ? ['As', 'Kd']
      : result && index === 4 ? ['Ac', 'Kh'] : result && index === 7 ? ['Qs', 'Qh'] : ['', ''],
    turn: !result && !entry && index === 0,
    folded: !entry && index === 2,
    sittingOut: false,
    eliminated: false,
    timeBankMs: index === 0 ? 15000 : 0
  }));
  return {
    code, players: entry ? players.slice(1) : players, started: !entry, paused: false,
    street: entry ? 'waiting' : result ? 'showdown' : 'river',
    handNumber: 42, board: entry ? [] : ['Ks','8h','4c','7d','2s'],
    smallBlind: 20, bigBlind: 40, dealerIndex: 3,
    pot: entry ? 0 : 3590,
    livePots: entry ? [] : [{ amount: 2280 }, { amount: 1310 }],
    toCall: entry || result ? 0 : 440, currentBet: 480, raiseTo: 600, canRaise: !entry && !result, canAllIn: !entry && !result,
    turnDeadline: entry || result ? null : now + 21400, turnSeconds: 30,
    handStrength: 'Top pair', blindMinutes: 10, blindLevel: 0, blindStructure: [[20,40],[30,60]], levelStartedAt: now,
    handHistory: [], chat: [], actionLog: [],
    lastResult: result ? {
      settledPot: 3590, contestedPot: 3590, pots: [{ amount: 2280, winnerIds: ['review-0', 'review-4'] }, { amount: 1310, winnerIds: ['review-7'] }],
      awards: [{ playerId: 'review-0', amount: 1140 }, { playerId: 'review-4', amount: 1140 }, { playerId: 'review-7', amount: 1310 }],
      revealed: [{ playerId: 'review-0' }, { playerId: 'review-4' }, { playerId: 'review-7' }]
    } : null
  };
}
