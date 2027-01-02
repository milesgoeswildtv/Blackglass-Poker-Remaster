import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { database, enableEconomy, literal, seedAccounts, Stats } from './database.mjs';
import { seededRandom, shuffled, suppliedCount, suppliedSeed } from './random.mjs';
import { startEdge } from './edge.mjs';

const [network, output] = process.argv.slice(2);
if (!network || !output) throw new Error('Usage: node economy.mjs NETWORK_REPO OUTPUT_DIR');
const db = database();
const seed = suppliedSeed();
const random = seededRandom(seed);
const target = suppliedCount(process.env.BREAKPOINT_ATTEMPTS, 100_000, 'Transaction attempts');
const concurrency = suppliedCount(process.env.BREAKPOINT_LEDGER_LANES, 24, 'Ledger lanes');
const tierAmounts = { d: 50, a: 250, o: 1500 };
const tiers = Object.keys(tierAmounts);
const run = 'bp-economy-' + randomUUID().slice(0, 8);
const stats = new Stats();
const result = {
  seed, run, target, concurrency, attempts: 0, accepted: 0, rejected: 0, cashOut: 0,
  sessions: 0, settled: 0, cancelled: 0, races: 0, lostResponses: 0, rollbacks: 0, bought: 0,
  funded: 0, refunded: 0, checkpoints: 0, tierSessions: { d: 0, a: 0, o: 0 }, capacitySessions: {},
};
const initial = 500_000;
enableEconomy(db);
const accounts = seedAccounts(db, concurrency * 8, initial, run);
const [poor] = seedAccounts(db, 1, 1, run);
const [racer] = seedAccounts(db, 1, 250, run);
const allAccounts = [...accounts, poor, racer];
const balances = new Map(allAccounts.map(account => [account.id, account.balance]));
const opening = [...balances.values()].reduce((sum, coin) => sum + coin, 0);
const identity = account => 'network:' + account.id;
const startedAt = performance.now();
const edge = await startEdge(db, network, output);

function command(game, action, params = {}) {
  return { match: game.match, request: randomUUID(), action, ...params };
}

async function send(payload, expected = 200) {
  const begin = performance.now();
  result.attempts++;
  let response;
  try {
    response = await fetch(edge.coinUrl, {
      method: 'POST', signal: AbortSignal.timeout(30_000),
      headers: { 'content-type': 'application/json', 'x-crashout-destination': 'poker', 'x-crashout-adapter-key': edge.key },
      body: JSON.stringify({ operation: 'coin-table', command: payload }),
    });
    const body = await response.json();
    const allowed = Array.isArray(expected) ? expected : [expected];
    assert.ok(allowed.includes(response.status), JSON.stringify({ seed, match: payload.match, action: payload.action, body, status: response.status }));
    if (response.ok) result.accepted++;
    else result.rejected++;
    return { status: response.status, body };
  } finally {
    stats.add(payload.action, performance.now() - begin);
  }
}

function ids(items) { return items.map(item => literal(item.id)).join(','); }
function balanceView() {
  return JSON.parse(db.query(`select coalesce(jsonb_agg(jsonb_build_object('user',user_id,'balance',balance)),'[]')
    from public.game_wallets where game_key is null and currency_code='COIN' and user_id in (${ids(allAccounts)});`));
}

function reconcile(activeEscrow = 0) {
  const actual = new Map(balanceView().map(row => [row.user, row.balance]));
  assert.equal(actual.size, balances.size);
  for (const [user, expected] of balances) {
    assert.equal(actual.get(user), expected, `seed ${seed}: wallet ${user}, checkpoint ${result.checkpoints}`);
    assert.ok(expected >= 0);
  }
  assert.equal([...actual.values()].reduce((sum, balance) => sum + balance, 0) + activeEscrow + result.bought, opening);
  result.checkpoints++;
}

function reconcileLedgers(games, stage) {
  const rows = JSON.parse(db.query(`select coalesce(jsonb_agg(to_jsonb(q)),'[]') from (
    select t.match_id, l.source, count(*) as entries, sum(l.delta) as amount
    from public.wallet_ledger l join network_economy.folded_tables t on t.id=l.reference_id
    where t.match_id in (${games.map(game => literal(game.match)).join(',')}) group by t.match_id,l.source
  ) q;`));
  for (const game of games) {
    const bySource = Object.fromEntries(rows.filter(row => row.match_id === game.match)
      .map(row => [row.source, [row.entries, row.amount]]));
    const pot = game.actors.length * game.buyIn;
    assert.deepEqual(bySource['folded-buy-in'], [game.actors.length, -pot], game.match);
    const refund = stage === 'completed' && game.state === 'cancelled';
    const paid = stage === 'completed' && game.state === 'settled';
    assert.deepEqual(bySource['folded-refund'], refund ? [game.actors.length, pot] : undefined, game.match);
    assert.deepEqual(bySource['folded-payout'], paid ? [3, pot] : undefined, game.match);
  }
}

function awards(pot) {
  const fractions = [pot * 0.625, pot * 0.25, pot * 0.125];
  const outputs = fractions.map(Math.floor);
  const remainder = pot - outputs.reduce((sum, integer) => sum + integer, 0);
  const priority = [0, 1, 2].sort((a, b) => (fractions[b] - outputs[b]) - (fractions[a] - outputs[a]) || a - b);
  priority.slice(0, remainder).forEach(index => outputs[index]++);
  return outputs;
}

async function fund(game) {
  const open = command(game, 'open', { tier: game.tier });
  const opens = await Promise.all([send(open), send(open)]);
  assert.deepEqual(opens[0].body, opens[1].body);
  assert.equal(opens[0].body.buy_in, game.buyIn);
  // A rejected quote and an insufficient wallet are normal admission failures.
  await send(command(game, 'reserve', { player: identity(poor), quote: game.buyIn }), 409);
  await send(command(game, 'reserve', { player: identity(game.actors[0]), quote: game.buyIn + 1 }), 409);
  for (const actor of game.actors) {
    const reserve = command(game, 'reserve', { player: identity(actor), quote: game.buyIn });
    if (actor === game.actors[0] && game.index % 4 === 0) {
      // Roll back a complete authoritative reservation, then exercise the normal retry.
      db.query(`begin; set local role service_role; select public.network_folded_command_v1(${literal(JSON.stringify(reserve))}); rollback;`);
      result.attempts++;
      result.rollbacks++;
    }
    const receipts = await Promise.all(Array.from({ length: 4 }, () => send(reserve)));
    for (const receipt of receipts) assert.deepEqual(receipt.body, receipts[0].body);
    if (actor === game.actors[0] && game.index % 2 === 0) {
      // The caller discards its reply, then repeats the same request.
      const retry = await send(reserve);
      assert.deepEqual(retry, receipts[0]);
      result.lostResponses++;
    }
    balances.set(actor.id, balances.get(actor.id) - game.buyIn);
    result.funded += game.buyIn;
  }
}

async function finalize(game) {
  const cancel = command(game, 'cancel');
  let replies;
  if (game.scenario === 'cancel') {
    replies = await Promise.all(Array.from({ length: 7 }, () => send(cancel)));
  } else {
    const start = command(game, 'start', { players: game.actors.map(identity) });
    const starts = await Promise.all(Array.from({ length: 4 }, () => send(start)));
    for (const receipt of starts) assert.equal(receipt.body.status, 'started');
    const settle = command(game, 'settle', { placements: game.placements.map(identity) });
    if (game.scenario === 'race') {
      result.races++;
      replies = await Promise.all([
        ...Array.from({ length: 5 }, () => send(settle, [200, 409])),
        ...Array.from({ length: 5 }, () => send(cancel, [200, 409])),
      ]);
    } else {
      replies = await Promise.all(Array.from({ length: 10 }, () => send(settle)));
    }
  }
  const success = replies.filter(reply => reply.status === 200);
  assert.ok(success.length > 0, game.match);
  const first = success[0].body;
  for (const reply of success) assert.deepEqual(reply.body, first);
  game.state = first.status;
  const pot = game.buyIn * game.actors.length;
  if (game.state === 'cancelled') {
    result.cancelled++;
    result.refunded += pot;
    for (const actor of game.actors) balances.set(actor.id, balances.get(actor.id) + game.buyIn);
    return;
  }
  assert.equal(game.state, 'settled');
  const expected = awards(pot);
  assert.deepEqual(first.placements, game.placements.map((actor, index) => ({
    player: identity(actor), place: index + 1, coin: expected[index] ?? 0,
  })));
  for (let index = 0; index < expected.length; index++) {
    const actor = game.placements[index];
    balances.set(actor.id, balances.get(actor.id) + expected[index]);
  }
  result.cashOut += pot;
  result.settled++;
}

async function raceOtherSpend() {
  const product = randomUUID();
  db.query(`begin;
    insert into public.shop_products(id,sku,name,currency_code,price,item_type,item_key,active)
      values(${literal(product)},${literal(run.toUpperCase())},'Breakpoint local cosmetic','COIN',250,'cosmetic',${literal(run)},true);
    insert into network_economy.items(product_id,rarity,category,acquisition,published,price_override)
      values(${literal(product)},'rare','avatar','market',true,250);
    commit;`);
  const game = { match: run + '-wallet-race', tier: 'a' };
  await send(command(game, 'open', { tier: 'a' }));
  const buy = fetch(db.restUrl + '/rpc/network_purchase_v1', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + db.jwt('authenticated', { aud: 'authenticated', sub: racer.id }) },
    body: JSON.stringify({ p_product: product, p_request: randomUUID(), p_quote: 250 }),
  });
  result.attempts++;
  const [purchase, reserve] = await Promise.all([buy, send(command(game, 'reserve', { player: identity(racer), quote: 250 }), [200, 409])]);
  const payload = await purchase.json();
  if (purchase.ok) result.accepted++;
  else {
    result.rejected++;
    assert.match(payload.message, /Insufficient CØIN/i);
  }
  assert.notEqual(purchase.ok, reserve.status === 200, JSON.stringify(payload));
  balances.set(racer.id, 0);
  if (purchase.ok) result.bought = 250;
  else result.funded += 250;
  reconcile(purchase.ok ? 0 : 250);
  await send(command(game, 'cancel'));
  if (!purchase.ok) {
    result.refunded += 250;
    balances.set(racer.id, 250);
  }
  reconcile();
}

try {
  reconcile();
  while (result.attempts < target) {
    const games = Array.from({ length: concurrency }, (_, lane) => {
      const index = result.sessions++;
      const tier = tiers[index % tiers.length];
      const size = 4 + Math.floor(random() * 5);
      const actors = accounts.slice(lane * 8, lane * 8 + size);
      result.tierSessions[tier]++;
      result.capacitySessions[size] = (result.capacitySessions[size] || 0) + 1;
      return {
        index, tier, buyIn: tierAmounts[tier], actors, placements: shuffled(actors, random),
        match: run + '-' + index, scenario: index % 11 === 0 ? 'race' : index % 3 === 0 ? 'cancel' : 'settle',
      };
    });
    await Promise.all(games.map(fund));
    reconcile(games.reduce((sum, game) => sum + game.buyIn * game.actors.length, 0));
    reconcileLedgers(games, 'funded');
    await Promise.all(games.map(finalize));
    reconcile();
    reconcileLedgers(games, 'completed');
    if (result.sessions % (concurrency * 10) === 0) {
      console.error(`Reconciled ${result.sessions} tables and ${result.attempts} attempts`);
    }
  }
  await raceOtherSpend();
  assert.equal(result.accepted + result.rejected + result.rollbacks, result.attempts);
  assert.equal(result.funded, result.refunded + result.cashOut);
  const referenceTotals = JSON.parse(db.query(`select jsonb_build_object(
    'pending',count(*) filter(where status in ('open','started')),
    'settled',count(*) filter(where status='settled')) from network_economy.folded_tables
    where match_id like ${literal(run + '-%')};`));
  assert.equal(referenceTotals.pending, 0);
  assert.equal(referenceTotals.settled, result.settled);
  console.log(JSON.stringify({ ...result, opening, closing: opening - result.bought, latencies: stats.summary(),
    seconds: (performance.now() - startedAt) / 1000, syntheticAccounts: allAccounts.length, unexplained: 0 }));
} finally {
  edge.stop();
}
