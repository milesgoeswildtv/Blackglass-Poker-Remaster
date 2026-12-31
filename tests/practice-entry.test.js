import test from 'node:test';
import assert from 'node:assert/strict';
import router, { PokerTable, PlayerAccount, GameRegistry, TournamentCoordinator } from '../worker/router.js';
import { choosePracticeAction, practiceDecision } from '../worker/practice-coach.js';
import { openNetworkSession } from '../worker/auth.js';

function state() {
  const rows = new Map();
  return {
    storage: {
      async get(key) { return structuredClone(rows.get(key)); },
      async put(key, value) {
        if (typeof key === 'string') rows.set(key, structuredClone(value));
        else for (const [id, item] of Object.entries(key)) rows.set(id, structuredClone(item));
      },
      async delete(key) { return rows.delete(key); },
      async list({ prefix = '', start = '', end = '\uffff' }) { return new Map([...rows].filter(([key]) => key.startsWith(prefix) && key >= start && key < end).map(([key, value]) => [key, structuredClone(value)])); },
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
    return { fetch: (url, init) => objects.get(name).fetch(url instanceof Request ? url : new Request(url, init)), alarm: () => objects.get(name).alarm() };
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
  assert.equal(snapshot.players.filter(player => player.testBot).length, 3);
  assert.equal(snapshot.players.filter(player => player.cards.some(Boolean)).length, 1);
  assert.deepEqual(snapshot.players.filter(player => player.testBot).map(player => player.name), ['Muck Rat', 'River Goblin', 'Call Station']);
  const resumed = await (await fetchApi('/api/practice', { method: 'POST', headers: { cookie } })).json();
  assert.equal(resumed.token, token);
  assert.equal((await fetchApi('/api/practice?token=' + token, { headers: { cookie: otherCookie } })).status, 404);
  assert.equal((await fetchApi('/api/practice/join', { method: 'POST', headers: { cookie } })).status, 404);
  assert.equal((await fetchApi('/api/tables/PRACTC?token=' + token, { headers: { cookie } })).status, 404);
  const lobby = await (await fetchApi('/api/hosted-games', { headers: { cookie } })).json();
  assert.deepEqual(lobby.games, []);
});

function makeEnv() {
  const env = { AUTH_SECRET: 'local-poker-hosted-fixture', CRASHOUT_POKER_ADAPTER_KEY: 'fixture-adapter'.repeat(3) };
  env.ACCOUNTS = namespace(PlayerAccount, env);
  env.TABLES = namespace(PokerTable, env);
  env.TOURNAMENTS = namespace(TournamentCoordinator, env);
  env.GAME_REGISTRY = namespace(GameRegistry, env);
  return env;
}

const api = (env, path, cookie, body) => router.fetch(new Request(origin + path, {
  method: body === undefined ? 'GET' : 'POST',
  headers: { cookie, 'content-type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body)
}), env);

test('legacy invite tables stay joinable by code and out of the public directory', async t => {
  const env = makeEnv();
  const hostCookie = await session(env, subject);
  const guestCookie = await session(env, another);
  const entitlement = t.mock.method(globalThis, 'fetch', () => { throw Error('Store offline'); });
  assert.equal((await api(env, '/api/tables', '', {})).status, 401);
  assert.equal((await api(env, '/api/tables', hostCookie, { startingChips: 2500 })).status, 400);
  const code = 'LEGACY';
  const existing = await env.TABLES.get(code).fetch('https://table/init', {
    method: 'POST', body: JSON.stringify({ code, hostName: 'Legacy Host', accountId: `network:${subject}`, startingChips: 2500 })
  });
  assert.equal(existing.status, 200);
  await env.GAME_REGISTRY.get('crashout-games').fetch('https://games.internal/record', {
    method: 'POST', body: JSON.stringify({ code, kind: 'table', hostAccountId: `network:${subject}`, listed: false })
  });
  const lobby = await (await api(env, '/api/hosted-games', guestCookie)).json();
  assert.deepEqual(lobby.games, []);
  const entry = await (await api(env, `/api/tables/${code}/entry`, guestCookie)).json();
  assert.equal(entry.table.code, code);
  const joined = await api(env, `/api/tables/${code}/join`, guestCookie, {});
  assert.equal(joined.status, 200);
  assert.ok((await joined.json()).token);
  assert.equal(entitlement.mock.calls.length, 0);
});

test('only the Network store entitlement can open tournaments, including after a refund', async (t) => {
  const env = makeEnv();
  let paid = false;
  let online = true;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.match(String(url), /poker-host-access$/);
    if (!online) return Response.json({}, { status: 503 });
    return Response.json({ host_access: paid && JSON.parse(init.body).user_id === subject });
  });
  const hostCookie = await session(env, subject);
  const guestCookie = await session(env, another);
  const grant = await env.ACCOUNTS.get(`network:${subject}`).fetch('https://account.internal/access/host-grant', {
    method: 'POST', body: JSON.stringify({ keyId: 'legacy', type: 'permanent' })
  });
  assert.equal(grant.status, 200);
  assert.equal((await api(env, '/api/tournaments', hostCookie, {})).status, 403);
  paid = true;
  const tournament = await api(env, '/api/tournaments', hostCookie, {});
  assert.equal(tournament.status, 201);
  const { code } = await tournament.json();
  assert.ok(code);
  assert.equal((await api(env, `/api/tournaments/${code}/join`, guestCookie, {})).status, 201);
  assert.equal((await api(env, '/api/tournaments', guestCookie, {})).status, 403);
  paid = false;
  assert.equal((await api(env, '/api/tournaments', hostCookie, {})).status, 403);
  online = false;
  assert.equal((await api(env, '/api/tournaments', hostCookie, {})).status, 503);
  assert.equal((await api(env, '/api/practice', hostCookie, {})).status, 200);
});

test('weekly PØker Nights reserve exact player seats, promote a waitlist, and keep recaps private', async (t) => {
  const env = makeEnv();
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', () => Response.json({ host_access: false }));
  const host = await session(env, subject);
  const guests = await Promise.all(Array.from({ length: 9 }, () => session(env, crypto.randomUUID())));
  const startAt = now + 20 * 60_000;
  const root = '/api/poker-nights';
  assert.equal((await api(env, root, '')).status, 401);
  const created = await api(env, root, host, { title: 'Friday PØker Night', startAt, weekly: true, listed: false });
  assert.equal(created.status, 201);
  const { night } = await created.json();
  const url = root + '/' + night.id;
  assert.deepEqual((await (await api(env, root, guests[0])).json()).nights, []);
  for (let i = 0; i < 9; i++) {
    const result = await (await api(env, url + '/seat', guests[i], { going: true })).json();
    assert.equal(result.night.reservation, i < 7 ? 'confirmed' : 'waitlist');
    assert.equal('queue' in result.night, false);
  }
  assert.equal((await api(env, url + '/open', host, {})).status, 409);
  assert.equal((await api(env, url + '/open', guests[0], {})).status, 403);
  await api(env, url + '/seat', guests[0], { going: false });
  assert.equal((await (await api(env, url, guests[7])).json()).night.reservation, 'confirmed');
  assert.equal((await (await api(env, url, guests[8])).json()).night.waitPosition, 1);

  now = startAt - 10 * 60_000;
  await env.GAME_REGISTRY.get('poker-nights').alarm();
  const opened = await (await api(env, url + '/open', host, {})).json();
  assert.ok(opened.code);
  assert.deepEqual(await (await api(env, url + '/open', host, {})).json(), opened);
  const game = '/api/tables/' + opened.code;
  const hostSeat = await (await api(env, game + '/recover', host, {})).json();
  assert.ok(hostSeat.token);
  assert.equal((await api(env, game + '/join', guests[8], { accountId: 'spoof' })).status, 409);
  assert.equal((await api(env, url + '/seat', guests[8], { going: false })).status, 409);
  const first = await (await api(env, game + '/join', guests[1], {})).json();
  assert.deepEqual(await (await api(env, game + '/join', guests[1], {})).json(), first);
  assert.equal((await api(env, game + '/action', host, { type: 'start', token: hostSeat.token })).status, 400);
  now = startAt + 1000;
  assert.equal((await api(env, game + '/action', host, { type: 'start', token: hostSeat.token })).status, 400);

  const participants = new Map([[hostSeat.token, host], [first.token, guests[1]]]);
  const entries = await Promise.all(guests.slice(2, 8).map(async cookie => [await (await api(env, game + '/join', cookie, {})).json(), cookie]));
  for (const [entry, cookie] of entries) {
    assert.ok(entry.token);
    participants.set(entry.token, cookie);
  }
  assert.equal(participants.size, 8);
  let state = await (await api(env, game + '/action', host, { type: 'start', token: hostSeat.token })).json();
  assert.equal(state.started, true);
  assert.equal(state.capacity, 8);
  const playerTokens = new Map();
  for (const [token, cookie] of participants) {
    const snapshot = await (await api(env, game + '?token=' + token, cookie)).json();
    playerTokens.set(snapshot.viewer.id, { token, cookie });
  }
  for (let i = 0; state.street !== 'showdown' && i < 8; i++) {
    const acting = state.players.find(player => player.turn);
    const { token, cookie } = playerTokens.get(acting.id);
    const response = await api(env, game + '/action', cookie, { type: 'fold', token });
    assert.equal(response.status, 200);
    state = await response.json();
  }
  assert.equal(state.street, 'showdown');
  assert.equal((await api(env, game + '/action', host, { type: 'end', token: hostSeat.token })).status, 200);
  const { hand } = await (await api(env, url + '/recap', guests[7])).json();
  assert.ok(hand.replay.steps.length);
  assert.equal(hand.revealed.length, 0);
  assert.equal(hand.replay.steps.some(step => step.players.some(player => 'cards' in player || 'accountId' in player || 'token' in player)), false);
  assert.equal((await api(env, url + '/recap', guests[8])).status, 404);
  now = startAt + 61 * 60_000;
  await env.GAME_REGISTRY.get('poker-nights').alarm();
  const detail = (await (await api(env, url, guests[7])).json()).night;
  assert.ok(detail.nextId);
  const next = (await (await api(env, root + '/' + detail.nextId, guests[7])).json()).night;
  assert.equal(next.startAt, startAt + 7 * 86400000);
  assert.equal(next.reservation, null);
  assert.equal(next.seatCount, 1);
});

test('the retention endpoint is admin-only and counts a later UTC day once per player', async (t) => {
  const env = { ...makeEnv(), ACCESS_ADMIN_SECRET: 'local-admin' };
  const stub = env.GAME_REGISTRY.get('poker-player-return');
  const now = Date.now();
  const data = (accounts, at) => stub.fetch('https://games.internal/player-return', {
    method: 'POST', body: JSON.stringify({ accounts, at })
  });
  await data(['one', 'two', 'two'], now - 15 * 86400000);
  await data(['one', 'two'], now - 15 * 86400000);
  await data(['one'], now - 4 * 86400000);
  await data(['one'], now - 3 * 86400000);
  await data(['two'], now);
  const endpoint = origin + '/api/access/admin/player-return';
  assert.equal((await router.fetch(new Request(endpoint), env)).status, 403);
  const { cohorts } = await (await router.fetch(new Request(endpoint, {
    headers: { authorization: 'Bearer local-admin' }
  }), env)).json();
  assert.equal(cohorts.length, 1);
  assert.deepEqual({ ...cohorts[0], date: null }, { date: null, first: 2, returned: 1, complete: true });
});


test('practice personalities weigh the same decision differently using own cards and the board', () => {
  const spot = { hole: ['Jc', '9d'], board: ['Ah', '4d', 'Js'], canRaise: true, canAllIn: true, raiseTo: 90, chips: 2400, pot: 180, toCall: 20 };
  assert.equal(choosePracticeAction({ ...spot, style: 'tight' }, 50).type, 'fold');
  assert.equal(choosePracticeAction({ ...spot, style: 'loose' }, 50).type, 'call');
  assert.deepEqual(choosePracticeAction({ ...spot, toCall: 0, style: 'aggressive' }, 8), { type: 'raise', amount: 90 });
  assert.equal(choosePracticeAction({ ...spot, toCall: 0, style: 'tight' }, 8).type, 'check');
  assert.match(practiceDecision({ type: 'call', toCall: 20, pot: 180, chips: 2400, street: 'flop' }), /10% equity/);
});
