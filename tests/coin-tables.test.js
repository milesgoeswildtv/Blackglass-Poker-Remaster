import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PokerTable } from '../worker/app.js';

class MemoryStorage {
  data = new Map();
  async get(key) { return structuredClone(this.data.get(key)); }
  async put(key, value) { this.data.set(key, structuredClone(value)); }
  async setAlarm(at) { this.alarm = at; }
  async deleteAlarm() { this.alarm = null; }
}

function harness(t) {
  const commands = [];
  const seats = new Set();
  const storage = new MemoryStorage();
  const env = { CRASHOUT_POKER_ADAPTER_KEY: 'fixture-key-only-for-local-worker-test' };
  const state = { storage, getWebSockets: () => [] };
  let failSettlement = false;
  const deadline = new Date(Date.now() + 30 * 60_000).toISOString();
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(options.headers['x-crashout-destination'], 'poker');
    assert.equal(options.headers['x-crashout-adapter-key'], env.CRASHOUT_POKER_ADAPTER_KEY);
    const { operation, command } = JSON.parse(options.body);
    assert.equal(operation, 'coin-table');
    commands.push(command);
    const { action, player, placements, players } = command;
    if (action === 'reserve') seats.add(player);
    if (action === 'withdraw') seats.delete(player);
    if (action === 'start' && (players.length < 4 || players.some(id => !seats.has(id)))) {
      return Response.json({ error: 'Table cannot start' }, { status: 409 });
    }
    if (action === 'settle' && failSettlement) {
      failSettlement = false;
      throw new Error('Offline');
    }
    return Response.json({
      buy_in: 50, min_players: 4, deadline,
      status: action === 'settle' ? 'settled' : action === 'cancel' ? 'cancelled' : 'open',
      placements: placements?.map((player, index) => ({ player, place: index + 1, coin: [125, 50, 25, 0][index] })) ?? [],
    });
  });
  return { make: () => new PokerTable(state, env), commands, storage, seats,
    breakSettlement: () => { failSettlement = true; } };
}

function post(table, path, body) {
  return table.fetch(new Request('https://table' + path, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
}

const host = { code: 'ABC123', hostName: 'Host', accountId: 'host-account', coinIdentity: 'network:host', coinTier: 'd', coinQuote: 50 };
const guest = index => ({ name: 'Player ' + index, accountId: 'guest-' + index, coinIdentity: 'network:guest-' + index, coinQuote: 50 });
const action = (table, actor, type) => post(table, '/action', { token: actor.token, coinIdentity: actor.coinIdentity, type });

test('paid admission checks the quote, player binding and funded roster', async t => {
  const { make, commands } = harness(t);
  const table = make();
  const init = await post(table, '/init', host);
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
  const owner = { ...host, token: (await (await post(table, '/init', host)).json()).token };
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
  await post(table, '/init', host);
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
