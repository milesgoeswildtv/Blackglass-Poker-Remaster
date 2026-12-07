import test from 'node:test';
import assert from 'node:assert/strict';
import router, { PokerTable, PlayerAccount, GameRegistry } from '../worker/router.js';
import { openNetworkSession } from '../worker/auth.js';

function state() {
  const rows = new Map();
  return {
    storage: {
      async get(key) { return rows.get(key); },
      async put(key, value) { rows.set(key, structuredClone(value)); },
      async delete(key) { return rows.delete(key); },
      async list({ prefix }) { return new Map([...rows].filter(([key]) => key.startsWith(prefix))); },
      setAlarm() {},
      deleteAlarm() {}
    },
    getWebSockets: () => []
  };
}
function namespace(Class, env) {
  const objects = new Map();
  return { idFromName: name => name, get(name) {
    if (!objects.has(name)) objects.set(name, new Class(state(), env));
    return { fetch: (url, init) => objects.get(name).fetch(url instanceof Request ? url : new Request(url, init)) };
  } };
}
const origin = 'https://poker.test';
const subject = 'ef23e8d0-af18-4590-a39e-616cbc1b6f71';
const another = '420be9cb-d5eb-4747-906c-7de19b37497d';
const session = async (env, sub) => (await openNetworkSession(env, { sub })).split(';')[0];

test('a free Network player can play bots in an isolated room with the existing engine', async () => {
  const env = { AUTH_SECRET: 'local-poker-practice-fixture' };
  env.ACCOUNTS = namespace(PlayerAccount, env);
  env.TABLES = namespace(PokerTable, env);
  env.GAME_REGISTRY = namespace(GameRegistry, env);
  env.ASSETS = { fetch: () => Response.json({ error: 'Not found' }, { status: 404 }) };
  const cookie = await session(env, subject);
  const otherCookie = await session(env, another);
  const fetchApi = (path, init) => router.fetch(new Request(origin + path, init), env);
  assert.equal((await fetchApi('/api/practice', { method: 'POST' })).status, 401);

  const created = await fetchApi('/api/practice', { method: 'POST', headers: { cookie } });
  assert.equal(created.status, 200);
  const { token } = await created.json();
  const snapshot = await (await fetchApi('/api/practice?token=' + token, { headers: { cookie } })).json();
  assert.equal(snapshot.started, true);
  assert.equal(snapshot.players.filter(player => player.testBot).length, 2);
  assert.equal(snapshot.players.filter(player => player.cards.some(Boolean)).length, 1);
  const resumed = await (await fetchApi('/api/practice', { method: 'POST', headers: { cookie } })).json();
  assert.equal(resumed.token, token);
  assert.equal((await fetchApi('/api/practice?token=' + token, { headers: { cookie: otherCookie } })).status, 404);
  assert.equal((await fetchApi('/api/practice/join', { method: 'POST', headers: { cookie } })).status, 404);
  assert.equal((await fetchApi('/api/tables/PRACTC?token=' + token, { headers: { cookie } })).status, 404);
  const lobby = await (await fetchApi('/api/hosted-games', { headers: { cookie } })).json();
  assert.deepEqual(lobby.games, []);
});

test('a paid Network host can list a room that a free Network player can join', async (t) => {
  const env = { AUTH_SECRET: 'local-poker-hosted-fixture', CRASHOUT_POKER_ADAPTER_KEY: 'fixture-adapter'.repeat(3) };
  env.ACCOUNTS = namespace(PlayerAccount, env);
  env.TABLES = namespace(PokerTable, env);
  env.GAME_REGISTRY = namespace(GameRegistry, env);
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.match(String(url), /poker-host-access$/);
    const account = JSON.parse(init.body).user_id;
    return Response.json({ host_access: account === subject });
  });
  const hostCookie = await session(env, subject);
  const guestCookie = await session(env, another);
  const send = (path, cookie, method = 'GET') => router.fetch(new Request(origin + path, {
    method, headers: { cookie, 'content-type': 'application/json' },
    body: method === 'POST' ? '{}' : undefined
  }), env);
  assert.equal((await send('/api/tables', guestCookie, 'POST')).status, 403);
  const created = await send('/api/tables', hostCookie, 'POST');
  assert.equal(created.status, 200);
  const { code } = await created.json();
  const lobby = await (await send('/api/hosted-games', guestCookie)).json();
  assert.equal(lobby.games.length, 1);
  assert.equal(lobby.games[0].code, code);
  assert.equal(lobby.games[0].seated, 1);
  assert.equal('hostAccountId' in lobby.games[0], false);
  const joined = await send(`/api/tables/${code}/join`, guestCookie, 'POST');
  assert.equal(joined.status, 200);
  assert.ok((await joined.json()).token);
});

test('only redeemed grants bridge hosting until Network checkout is enabled', async (t) => {
  const env = { AUTH_SECRET: 'local-poker-transition-fixture', CRASHOUT_POKER_ADAPTER_KEY: 'fixture-adapter'.repeat(3) };
  env.ACCOUNTS = namespace(PlayerAccount, env);
  env.TABLES = namespace(PokerTable, env);
  env.GAME_REGISTRY = namespace(GameRegistry, env);
  let checkoutAvailable = false;
  let paid = false;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (String(url).endsWith('/poker-host-checkout')) return Response.json({ available: checkoutAvailable });
    assert.match(String(url), /poker-host-access$/);
    return Response.json({ host_access: paid && JSON.parse(init.body).user_id === subject });
  });
  const hostCookie = await session(env, subject);
  const guestCookie = await session(env, another);
  const grant = (keyId, type) => env.ACCOUNTS.get(`network:${subject}`).fetch('https://account.internal/access/host-grant', {
    method: 'POST', body: JSON.stringify({ keyId, type })
  });
  const create = (cookie, config = {}) => router.fetch(new Request(origin + '/api/tables', {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(config)
  }), env);
  const canHost = async cookie => (await (await router.fetch(new Request(origin + '/api/auth/me', {
    headers: { cookie }
  }), env)).json()).hostAccess;

  assert.equal((await grant('existing-once', 'one-time')).status, 200);
  assert.equal(await canHost(hostCookie), true);
  assert.equal(await canHost(guestCookie), false);
  assert.equal((await create(guestCookie)).status, 403);
  assert.equal((await create(hostCookie, { startingChips: -50 })).status, 400);
  assert.equal(await canHost(hostCookie), true);
  assert.equal((await create(hostCookie)).status, 200);
  assert.equal(await canHost(hostCookie), false);
  assert.equal((await create(hostCookie)).status, 403);

  assert.equal((await grant('existing-permanent', 'permanent')).status, 200);
  assert.equal(await canHost(hostCookie), true);
  checkoutAvailable = true;
  assert.equal(await canHost(hostCookie), false);
  assert.equal((await create(hostCookie)).status, 403);
  paid = true;
  assert.equal(await canHost(hostCookie), true);
  assert.equal((await create(hostCookie)).status, 200);
});
