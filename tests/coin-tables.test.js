import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectedPrizes } from '../shared/coin-tiers.js';
import { fundedTableConfig } from '../worker/coin-tables.js';
import { PokerTable } from '../worker/app.js';

class MemoryStorage {
  data = new Map();
  async get(key) { return structuredClone(this.data.get(key)); }
  async put(key, value) { this.data.set(key, structuredClone(value)); }
  async setAlarm(at) { this.alarm = at; }
  async getAlarm() { return this.alarm ?? null; }
  async deleteAlarm() { this.alarm = null; }
}

function harness(t,buyIn=50) {
  const commands = [];
  const seats = new Set();
  const storage = new MemoryStorage();
  const env = { CRASHOUT_POKER_ADAPTER_KEY: 'fixture-key-only-for-local-worker-test' };
  const state = { storage, getWebSockets: () => [] };
  let failSettlement = false;
  let loseReservationResponse = false;
  const deadline = new Date(Date.now() + 30 * 60_000).toISOString();
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(options.headers['x-crashout-destination'], 'poker');
    assert.equal(options.headers['x-crashout-adapter-key'], env.CRASHOUT_POKER_ADAPTER_KEY);
    const { operation, command } = JSON.parse(options.body);
    assert.equal(operation, 'coin-table');
    commands.push(command);
    const { action, player, placements, players } = command;
    if (action === 'reserve') {
      seats.add(player);
      if (loseReservationResponse) {
        loseReservationResponse = false;
        throw new Error('Lost reservation response');
      }
    }
    if (action === 'withdraw') seats.delete(player);
    if (action === 'start' && (players.length < 4 || players.some(id => !seats.has(id)))) {
      return Response.json({ error: 'Table cannot start' }, { status: 409 });
    }
    if (action === 'settle' && failSettlement) {
      failSettlement = false;
      throw new Error('Offline');
    }
    return Response.json({
      buy_in: buyIn, min_players: 4, deadline,
      status: action === 'settle' ? 'settled' : action === 'cancel' ? 'cancelled' : 'open',
      placements: placements?.map((player, index) => ({ player, place: index + 1, coin: [125, 50, 25, 0][index] })) ?? [],
    });
  });
  return { make: () => new PokerTable(state, env), commands, storage, seats,
    breakSettlement: () => { failSettlement = true; },
    loseReservation: () => { loseReservationResponse = true; } };
}

function post(table, path, body) {
  return table.fetch(new Request('https://table' + path, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
}

const host = { code: 'ABC123', hostName: 'Host', accountId: 'host-account', coinIdentity: 'network:host', coinTier: 'd', coinQuote: 50, creationId: 'test-funded-creation' };
const guest = index => ({ name: 'Player ' + index, accountId: 'guest-' + index, coinIdentity: 'network:guest-' + index, coinQuote: 50 });
const action = (table, actor, type) => post(table, '/action', { token: actor.token, coinIdentity: actor.coinIdentity, type });

test('frequent reads of a finished table preserve the next settlement retry', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { make, storage } = harness(t);
  const table = make();
  const response = await post(table, '/funded-init', host);
  assert.equal(response.status, 200);
  const { token } = await response.json();
  table.data.street = 'finished';
  await storage.setAlarm(now + 10 * 60_000);
  await table.save();
  assert.equal(await storage.getAlarm(), now + 1000);

  const retryAt = now + 10_000;
  await storage.setAlarm(retryAt);
  for (let index = 0; index < 20; index++) {
    now += 300;
    const state = await table.fetch(new Request('https://table/state?token=' + token));
    assert.equal(state.status, 200);
    assert.equal(await storage.getAlarm(), retryAt);
  }
});

test('paid admission checks the quote, player binding and funded roster', async t => {
  const { make, commands } = harness(t);
  const table = make();
  const init = await post(table, '/funded-init', host);
  assert.equal(init.status, 200);
  const owner = { ...host, token: (await init.json()).token };
  const quote = await post(table, '/join', { ...guest(1), coinQuote: 1 });
  assert.equal(quote.status, 409);
  assert.equal(commands.filter(item => item.action === 'reserve').length, 1);
  const spoof = await action(table, { ...owner, coinIdentity: 'network:guest-9' }, 'start');
  assert.equal(spoof.status, 403);
  assert.equal((await action(table, owner, 'start')).status, 409);
  await Promise.all([1, 2, 3].map(async index => {
    assert.equal((await post(table, '/join', guest(index))).status, 200);
  }));
  assert.equal((await action(table, owner, 'start')).status, 200);
  assert.deepEqual(commands.at(-1).players, [host.coinIdentity, ...[1, 2, 3].map(index => guest(index).coinIdentity)]);
  assert.equal((await action(table, owner, 'end')).status, 409);
});

test('lobby withdrawal releases a funded seat and host cancellation requests refunds', async t => {
  const { make, commands, seats } = harness(t);
  const table = make();
  const owner = { ...host, token: (await (await post(table, '/funded-init', host)).json()).token };
  const guestSeat = { ...guest(1), token: (await (await post(table, '/join', guest(1))).json()).token };
  assert.equal((await action(table, guestSeat, 'withdrawCoin')).status, 200);
  assert.equal(seats.has(guestSeat.coinIdentity), false);
  assert.equal((await action(table, owner, 'cancelCoin')).status, 200);
  assert.deepEqual(commands.slice(-2).map(row => row.action), ['withdraw', 'cancel']);
  assert.equal(table.data.coinTable.finalized, 'cancelled');
});

test('terminal placement delivery retries with the same command after Worker restart', async t => {
  const { make, storage, commands, breakSettlement } = harness(t);
  const table = make();
  await post(table, '/funded-init', host);
  for (const index of [1, 2, 3]) await post(table, '/join', guest(index));
  table.data.street = 'finished';
  table.data.finishedAt = Date.now();
  table.data.players.forEach((player, index) => { player.finishPlace = index + 1; });
  breakSettlement();
  assert.equal(await table.finishCoinTable(), false);
  assert.ok(storage.alarm > Date.now());
  const restored = make();
  await restored.load();
  assert.equal(await restored.finishCoinTable(), true);
  const attempts = commands.filter(row => row.action === 'settle');
  assert.deepEqual(attempts[0], attempts[1]);
  assert.equal(restored.data.coinTable.finalized, 'settled');
});

for (const [coinTier, coinQuote, expected] of [
  ['d', 50, [250, 100, 50]], ['a', 250, [1250, 500, 250]], ['o', 1500, [7500, 3000, 1500]]
]) {
  test(`tier ${coinTier} fixes the starting stack and conserves its payouts`, async t => {
    const { make, commands } = harness(t, coinQuote);
    const table = make();
    const body = { ...host, coinTier, coinQuote, startingChips: 9999, blindStructure: [[500, 1000]] };
    const responses = await Promise.all([post(table, '/funded-init', body), post(table, '/funded-init', body)]);
    assert.ok(responses.every(response=>response.ok));
    const [first, duplicate] = await Promise.all(responses.map(response=>response.json()));
    assert.deepEqual(duplicate, first);
    assert.equal(commands.filter(command=>command.action==='reserve').length, 1);
    assert.equal(table.data.players[0].chips, coinQuote);
    assert.equal(table.data.startingChips, coinQuote);
    assert.ok(table.data.bigBlind <= coinQuote / 20);
    assert.deepEqual(projectedPrizes(coinQuote * 8),expected);
    for (let seats = 1; seats <= 8; seats++) {
      const pot = coinQuote * seats;
      assert.equal(projectedPrizes(pot).reduce((sum, prize) => sum + prize, 0), pot);
    }
  });
}

test('concurrent seat requests stop at eight and duplicate seats return the original token', async t => {
  const { make, commands } = harness(t);
  const table = make();
  await post(table, '/funded-init', host);
  const responses = await Promise.all([
    post(table, '/join', guest(1)), post(table, '/join', guest(1)),
    ...Array.from({length:10},(_,index)=>post(table, '/join', guest(index+2)))
  ]);
  const [first, duplicate] = await Promise.all(responses.slice(0,2).map(response=>response.json()));
  assert.equal(first.token, duplicate.token);
  assert.equal(table.data.players.length,8);
  assert.equal(commands.filter(command=>command.action==='reserve').length,8);
  assert.equal(responses.filter(response=>response.status===409).length,4);
  assert.equal(table.public('').coinTable.fundedPot,400);
});

test('operators can tune funded blind timing and progression without changing stack or buy-in', () => {
  assert.deepEqual(fundedTableConfig('a',250,{CRASHOUT_COIN_BLIND_MINUTES:'6',CRASHOUT_COIN_BLIND_LEVELS:'1,3,5'}),
    {startingChips:250,blindMinutes:6,blindStructure:[[2,4],[6,12],[10,20]]});
  assert.throws(()=>fundedTableConfig('a',250,{CRASHOUT_COIN_BLIND_LEVELS:'1,0'}),/progression/);
});

test('a lost funding response reuses the committed reservation after restart', async t => {
  const { make, commands, seats, loseReservation } = harness(t);
  loseReservation();
  assert.equal((await post(make(),'/funded-init',host)).status,503);
  const replay=await post(make(),'/funded-init',host);
  assert.equal(replay.status,200);
  const requests=commands.filter(command=>command.action==='reserve');
  assert.equal(requests.length,2);
  assert.deepEqual(requests[0],requests[1]);
  assert.equal(seats.size,1);
  assert.equal(commands.some(command=>command.action==='cancel'),false);
});
