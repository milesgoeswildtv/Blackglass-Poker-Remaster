import assert from 'node:assert/strict';
import { PokerTable } from '../../worker/app.js';
import { fundedTableConfig } from '../../worker/coin-tables.js';
import { bestScore } from './reference.mjs';
import { seededRandom, suppliedCount, suppliedSeed, withSimulationEntropy } from './random.mjs';

export function memoryState() {
  const data = new Map();
  let alarm = null;
  return {
    storage: {
      async get(key) { return structuredClone(data.get(key)); },
      async put(key, value) { data.set(key, structuredClone(value)); },
      async delete(key) { return data.delete(key); },
      async setAlarm(value) { alarm = value; },
      async deleteAlarm() { alarm = null; },
      async getAlarm() { return alarm; },
    },
    getWebSockets() { return []; },
  };
}

export function post(path, value) {
  return new Request('http://breakpoint.local/' + path, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value),
  });
}

export async function requireSuccess(response) {
  const value = await response.json();
  assert.ok(response.ok, JSON.stringify({ status: response.status, value }));
  return value;
}

function verifySettlement(data, result, metrics) {
  const players = data.players;
  const activeScores = new Map();
  const amounts = new Map(players.map(player => [player.id, 0]));
  const levels = Array.from(new Set(players.map(player => player.contributed))).filter(amount => amount > 0).sort((a, b) => a - b);
  const order = [...players.slice(data.dealerIndex + 1), ...players.slice(0, data.dealerIndex + 1)];
  let previous = 0;
  let contested = 0;
  let returned = 0;
  for (const level of levels) {
    const contributors = players.filter(player => player.contributed >= level);
    const pot = (level - previous) * contributors.length;
    previous = level;
    if (contributors.length === 1) {
      const [owner] = contributors;
      amounts.set(owner.id, amounts.get(owner.id) + pot);
      returned += pot;
      continue;
    }
    const contenders = order.filter(player => contributors.includes(player) && !player.folded);
    assert.ok(contenders.length, 'Contested chips must have an eligible player.');
    let winners = contenders;
    if (contenders.length > 1) {
      for (const player of contenders) {
        if (!activeScores.has(player.id)) activeScores.set(player.id, bestScore([...player.cards, ...data.board]));
      }
      const topScore = Math.max(...contenders.map(player => activeScores.get(player.id)));
      winners = contenders.filter(player => activeScores.get(player.id) === topScore);
    }
    const share = Math.floor(pot / winners.length);
    winners.forEach((player, index) => amounts.set(player.id, amounts.get(player.id) + share + Number(index < pot % winners.length)));
    if (winners.length > 1) {
      metrics.splitPots++;
      if (pot % winners.length) metrics.oddChipPots++;
    }
    assert.deepEqual(result.pots[contested].winnerIds, winners.map(player => player.id));
    assert.equal(result.pots[contested].amount, pot);
    contested++;
  }
  assert.equal(result.pots.length, contested);
  assert.equal(result.returnedTotal, returned);
  for (const player of players) {
    assert.equal(player.chips, player.handStartChips - player.contributed + amounts.get(player.id),
      `Settlement balance for ${player.id}.`);
  }
  metrics.maxContestedPots = Math.max(metrics.maxContestedPots, contested);
  if (contested >= 2) metrics.sidePotHands++;
}

export class SimulationTable extends PokerTable {
  constructor(state, env, random, metrics) {
    super(state, env);
    this.random = random;
    this.metrics = metrics;
  }

  newHand() {
    return withSimulationEntropy(this.random, () => super.newHand());
  }

  beginShowdown(result) {
    verifySettlement(this.data, result, this.metrics);
    return super.beginShowdown(result);
  }
}

export function emptyEngineMetrics() {
  return {
    actions: 0, hands: 0, timeouts: 0, restarts: 0, folds: 0, checks: 0, calls: 0, raises: 0, allIns: 0,
    sidePotHands: 0, maxContestedPots: 0, splitPots: 0, oddChipPots: 0, blindAdvances: 0, simultaneousBusts: 0,
    visibilityChecks: 0, foldWins: 0, showdowns: 0,
  };
}

export function selectAction(table, player, random, style, hand) {
  const call = table.toCall(player);
  const current = table.betToMatch();
  const room = table.hasRaiseOpponent(player) && table.raiseIsOpen(player);
  const stackLimit = player.bet + player.chips;
  const through = random();
  // Escalating pressure finishes long-running simulations while legal options remain varied.
  if ((style === 4 || hand > 7 || through < 0.065) && (stackLimit <= current || room)) return ['allin', 0];
  if (call && through < (style === 2 ? 0.66 : style === 0 ? 0.32 : 0.12)) return ['fold', 0];
  if (room && stackLimit >= current + table.data.minRaise && through < (style === 1 ? 0.62 : 0.27)) {
    return ['raise', Math.min(stackLimit, current + table.data.minRaise * (random() < 0.66 ? 1 : 2))];
  }
  return [call ? 'call' : 'check', 0];
}

export function checkCards(table, metrics) {
  const data = table.data;
  for (const viewer of data.players.filter(player => !player.eliminated)) {
    const view = JSON.parse(JSON.stringify(table.public(viewer.token)));
    assert.ok(!Object.hasOwn(view, 'deck') && !Object.hasOwn(view, 'burned'), 'Private deck state must be absent.');
    for (const visible of view.players) {
      const actual = data.players.find(player => player.id === visible.id);
      if (actual === viewer) {
        assert.deepEqual(visible.cards, actual.cards);
        assert.equal(visible.token, viewer.token);
      } else {
        assert.ok(!Object.hasOwn(visible, 'token'), 'Another seat credential is visible.');
        assert.ok((visible.cards ?? []).every(card => !card), 'An unrevealed seat has a visible hole card.');
      }
    }
    metrics.visibilityChecks++;
  }
}

export async function playHand(table, random, metrics, { elapsedHands = 0, inspectCards = false } = {}) {
  const data = table.data;
  const total = data.players.reduce((sum, player) => sum + player.chips, data.pot);
  if (inspectCards && data.street === 'preflop') checkCards(table, metrics);
  let steps = 0;
  for (; steps < 400 && data.started && data.street !== 'showdown' && data.street !== 'finished'; steps++) {
    assert.equal(data.paused, false);
    const player = data.players[data.turnIndex];
    assert.ok(player && !player.folded && !player.eliminated && player.chips > 0, 'Invalid actionable seat.');
    const style = (table.data.players.indexOf(player) + elapsedHands) % 6;
    if (style === 5 && random() < 0.1) {
      data.turnDeadline = Date.now() - 1;
      assert.equal(table.handleTurnTimeout(), true);
      metrics.timeouts++;
    } else {
      const [action, amount] = selectAction(table, player, random, style, elapsedHands);
      table.act(player, action, amount);
      metrics[{ fold: 'folds', check: 'checks', call: 'calls', raise: 'raises', allin: 'allIns' }[action]]++;
    }
    metrics.actions++;
    assert.ok(data.players.every(seat => Number.isSafeInteger(seat.chips) && seat.chips >= 0));
    assert.equal(data.players.reduce((sum, seat) => sum + seat.chips, data.pot), total);
    table.verifyDeck();
  }
  assert.ok(steps < 400 && ['showdown', 'finished'].includes(data.street), `Hand stalled on ${data.street}.`);
  metrics.hands++;
  if (data.lastResult?.board?.length === 5) metrics.showdowns++;
  else metrics.foldWins++;
  if ((data.lastResult?.knockouts?.length ?? 0) > 1) metrics.simultaneousBusts++;
}

const configurations = [
  ...Array.from({ length: 8 }, (_, index) => ({ size: index + 2, mode: 'play-chip', startingChips: [100, 500, 2500][index % 3],
    blindMinutes: 1 + index, blindStructure: [[10, 20], [20, 40], [50, 100]], ante: index % 3 === 0 ? 10 : 0 })),
  ...['d', 'a', 'o'].flatMap((tier, index) => Array.from({ length: 5 }, (_, offset) => ({
    size: 4 + offset, mode: tier, ante: 0, ...fundedTableConfig(tier, [50, 250, 1500][index], {}),
  }))),
];

async function session(seed, index, configuration, metrics) {
  const random = seededRandom(seed + index);
  const state = memoryState();
  let table = new SimulationTable(state, {}, random, metrics);
  const code = index.toString(36).toUpperCase().padStart(6, '0');
  await requireSuccess(await table.fetch(post('init', {
    code, hostName: 'Seat 1', ...configuration, startingChips: Math.max(100, configuration.startingChips),
  })));
  // The in-process tier model uses the same stack the funded API assigns after reservation.
  table.data.startingChips = configuration.startingChips;
  table.data.players[0].chips = configuration.startingChips;
  for (let seat = 1; seat < configuration.size; seat++) {
    await requireSuccess(await table.fetch(post('join', { name: 'Seat ' + (seat + 1) })));
  }
  const data = table.data;
  assert.equal(data.players.length, configuration.size);
  data.ante = configuration.ante;
  assert.equal(data.players.reduce((sum, player) => sum + player.chips, 0), configuration.size * configuration.startingChips);
  withSimulationEntropy(random, () => table.start(data.players[0]));
  let hands = 0;
  while (table.data.started && hands < 80) {
    await playHand(table, random, metrics, { elapsedHands: hands, inspectCards: hands === 0 });
    hands++;
    if (hands === 2) {
      table.data.levelStartedAt -= table.data.blindMinutes * 60_000 + 100;
      if (table.tickBlinds()) metrics.blindAdvances++;
    }
    if (hands === 1 && index % 7 === 0) {
      await table.save();
      const prior = structuredClone(table.data);
      table = new SimulationTable(state, {}, random, metrics);
      await table.load();
      assert.equal(table.data.handNumber, prior.handNumber);
      assert.deepEqual(table.data.players.map(player => player.chips), prior.players.map(player => player.chips));
      metrics.restarts++;
    }
    table.newHand();
  }
  const outcome = table.data;
  assert.equal(outcome.street, 'finished');
  assert.equal(outcome.players.reduce((sum, player) => sum + player.chips, 0), configuration.size * configuration.startingChips);
  assert.deepEqual(outcome.players.map(player => player.finishPlace).sort((a, b) => a - b),
    Array.from({ length: configuration.size }, (_, index) => index + 1));
  assert.equal(new Set(outcome.players.map(player => player.token)).size, configuration.size);
  return hands;
}

if (import.meta.main) {
  const seed = suppliedSeed();
  const minimumHands = suppliedCount(process.env.BREAKPOINT_HANDS, 10_000, 'Hands');
  const minimumTables = suppliedCount(process.env.BREAKPOINT_TABLES, 2000, 'Tables');
  const metrics = emptyEngineMetrics();
  const byConfiguration = {};
  const started = performance.now();
  let completed = 0;
  for (; completed < minimumTables || metrics.hands < minimumHands; completed++) {
    const config = configurations[completed % configurations.length];
    const key = `${config.mode}:${config.size}`;
    try {
      const hands = await session(seed, completed, config, metrics);
      const aggregate = byConfiguration[key] ??= { tables: 0, hands: 0 };
      aggregate.tables++;
      aggregate.hands += hands;
    } catch (error) {
      console.error(JSON.stringify({ seed, session: completed, configuration: config, completed, metrics }));
      throw error;
    }
  }
  console.log(JSON.stringify({ seed, completed, ...metrics, byConfiguration, elapsedSeconds: (performance.now() - started) / 1000 }));
}
