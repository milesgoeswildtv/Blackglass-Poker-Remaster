import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { WebSocket } from 'ws';
import { database, enableEconomy, literal, seedAccounts, Stats } from './database.mjs';
import { startEdge } from './edge.mjs';
import { startWorker } from './worker-runtime.mjs';
import { seededRandom, suppliedCount, suppliedSeed } from './random.mjs';

const [networkPath, reportPath] = process.argv.slice(2);
if (!networkPath || !reportPath) throw new Error('Usage: node service.mjs NETWORK_REPO OUTPUT_DIR');
const network = resolve(networkPath);
const output = resolve(reportPath);
mkdirSync(output, { recursive: true });
const seed = suppliedSeed();
const random = seededRandom(seed);
const fundedCount = suppliedCount(process.env.BREAKPOINT_SERVICE_TABLES, 3, 'Funded tables');
const tournamentCount = Number(process.env.BREAKPOINT_SERVICE_MTTS ?? 2);
assert.ok(Number.isSafeInteger(tournamentCount) && tournamentCount >= 0 && tournamentCount <= 40);
const tournamentMode = process.env.BREAKPOINT_TOURNAMENT_MODE ?? 'mixed';
assert.ok(['coin','free','mixed','legacy'].includes(tournamentMode));
const tournamentModes = new Map();
const soakSeconds = Number(process.env.BREAKPOINT_SOAK_SECONDS ?? 0);
assert.ok(Number.isSafeInteger(soakSeconds) && soakSeconds >= 0);
const socketCoverage = process.env.BREAKPOINT_SERVICE_SOCKETS ?? 'all';
assert.ok(['all', 'tables'].includes(socketCoverage));
const databaseOutage = process.env.BREAKPOINT_TEST_DB_OUTAGE === '1';
const stats = new Stats();
const telemetry = { gateway: new Stats(), injectedLostResponses: 0 };
const db = database();
enableEconomy(db);
const accounts = seedAccounts(db, fundedCount * 8 + tournamentCount * 50 + 2, 25_000, 'Breakpoint Worker accounts');
const participating = [];
const sockets = new Set();
const games = [];
const tournaments = [];
const result = {
  seed, fundedCount, tournamentCount, hands: 0, gameplayActions: 0, settled: 0, cancelled: 0,
  completedTournaments: 0, joinDenials: 0, authorizationDenials: 0, websocketEvents: 0,
  websocketDisconnects: 0, reconnects: 0, workerRestarts: 0, playerConnections: 0, maxSimultaneousSockets: 0,
  fundedTotal: 0, payoutTotal: 0, refundTotal: 0, walletComparisons: 0, soakCycles: 0, soakSeconds,
  coinTournaments: 0, freeTournaments: 0, tournamentFunded: 0, tournamentPaid: 0, tournamentRefunded: 0,
  clientRequestTimeouts: 0, databaseOutages: 0, databaseRecoveryMs: 0,
};
const edge = await startEdge(db, network, output);
let worker;
const started = performance.now();
const expected = new Map(accounts.map(account => [account.id, account.balance]));
function evidence(event, details = {}) {
  appendFileSync(resolve(output, 'service-events.jsonl'), JSON.stringify({
    event, elapsedMs: Math.round(performance.now() - started), ...details,
  }) + '\n');
}
const request = async (player, path, body, allowed = [200, 201]) => {
  const start = performance.now();
  try {
    const response = await fetch(worker.origin + path, {
      method: body === undefined ? 'GET' : 'POST', signal: AbortSignal.timeout(25_000),
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(player ? { cookie: player.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const value = await response.json().catch(() => ({}));
    assert.ok(allowed.includes(response.status), JSON.stringify({ seed, path: path.split('?')[0], action: body?.type, error: value.error, status: response.status }));
    const mode=tournamentModes.get(path.match(/^\/api\/tournaments\/([A-Z0-9]{6})/)?.[1]);
    if(mode)for(const [,phase,ms] of (response.headers.get('server-timing')??'').matchAll(/(mtt-queue|mtt-write);dur=(\d+(?:\.\d+)?)/g))
      stats.add(`${mode} registration ${phase}`,Number(ms));
    return { status: response.status, value };
  } finally {
    const elapsed = performance.now() - start;
    const normalized = path.replace(/\?.*$/, '').replace(/\/[A-Z0-9]{6}(?=\/|$)/g, '/:room');
    stats.add(normalized, elapsed);
    const mode = tournamentModes.get(path.match(/^\/api\/tournaments\/([A-Z0-9]{6})/)?.[1]);
    if (mode) stats.add(`${mode} ${normalized}`, elapsed);
  }
};

function route(room, suffix = '') { return '/api/tables/' + room.code + suffix; }
function champ(room, suffix = '') { return '/api/tournaments/' + room.code + suffix; }
function authQuery(token) { return '?token=' + encodeURIComponent(token); }

function openSocket(player, path) {
  const start = performance.now();
  const socket = new WebSocket(worker.origin.replace('http:', 'ws:') + path, { headers: { Cookie: player.cookie } });
  socket.on('open', () => {
    sockets.add(socket);
    result.maxSimultaneousSockets = Math.max(result.maxSimultaneousSockets, sockets.size);
  });
  socket.on('close', () => sockets.delete(socket));
  let version = 0, state;
  const waiters = new Set();
  socket.on('error', () => {});
  socket.on('message', frame => {
    const event = JSON.parse(frame.toString());
    if (!event.state) return;
    state = event.state;
    version++;
    result.websocketEvents++;
    for (const notify of waiters) notify();
  });

  const next = (predicate = () => true, after = 0) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for a WebSocket update on ${path.split('?')[0]}`));
    }, 15_000);
    const closed = () => { cleanup(); reject(new Error('WebSocket closed before its state arrived.')); };
    function cleanup() { clearTimeout(timer); waiters.delete(update); socket.off('close', closed); }
    function update() {
      if (version > after && predicate(state)) { cleanup(); resolve(state); }
    }
    waiters.add(update);
    socket.on('close', closed);
    update();
  });
  const first = next().then(state => { stats.add('websocket: initial state', performance.now() - start); return state; });
  return { socket, first, next, get version() { return version; }, get state() { return state; } };
}

function clippedState(view, playerId) {
  assert.ok(!Object.hasOwn(view, 'deck') && !Object.hasOwn(view, 'burned'));
  for (const row of view.players) {
    if (row.id === playerId) continue;
    assert.ok(!Object.hasOwn(row, 'token'));
    if (view.street !== 'showdown') assert.ok((row.cards ?? []).every(card => !card));
  }
}

function reconcile() {
  const balances = JSON.parse(db.query(`select jsonb_object_agg(user_id,balance) from public.game_wallets
    where game_key is null and currency_code='COIN' and user_id in (${accounts.map(a => literal(a.id)).join(',')})`));
  for (const [id, balance] of expected) assert.equal(balances[id], balance, `Wallet reconciliation ${id}`);
}

async function fundedRoom(index) {
  const tier = ['d', 'a', 'o'][index % 3], buyIn = [50, 250, 1500][index % 3];
  const roster = accounts.slice(index * 8, index * 8 + 8);
  const host = roster[0];
  const requestId = randomUUID();
  const { value } = await request(host, '/api/tables', { coinTier: tier, coinQuote: buyIn, requestId });
  const room = { code: value.code, tier, buyIn, roster, seats: [{ ...host, token: value.token }], counted: 0 };
  expected.set(host.id, expected.get(host.id) - buyIn);
  const entry = await request(roster[1], route(room, '/entry'));
  assert.equal(entry.value.table.buyIn, buyIn);
  assert.equal(entry.value.table.startingChips, buyIn);
  const lobby = await request(roster[1], '/api/hosted-games');
  assert.ok(lobby.value.games.some(game => game.code === room.code));
  if (index === 0) {
    result.joinDenials++;
    await request(host, route(room, '/action'), { token: value.token, type: 'start' }, [409]);
    worker.loseResponse('reserve', command => command.player === 'network:' + roster[1].id);
    const lost = await request(roster[1], route(room, '/join'), { coinQuote: buyIn }, [503]);
    assert.equal(lost.status, 503);
  }
  await Promise.all(roster.slice(1).map(async player => {
    const joined = await request(player, route(room, '/join'), { coinQuote: buyIn });
    room.seats.push({ ...player, token: joined.value.token });
    expected.set(player.id, expected.get(player.id) - buyIn);
  }));
  const state = (await request(host, route(room, authQuery(room.seats[0].token)))).value;
  assert.equal(state.players.length, 8);
  assert.equal(state.players.reduce((sum, player) => sum + player.chips, 0), buyIn * 8);
  assert.equal(new Set(room.seats.map(player => player.token)).size, 8);
  for (const player of room.seats) {
    const view = await request(player, route(room, authQuery(player.token)));
    player.playerId = view.value.viewer.id;
  }
  const watcher = openSocket(room.seats[0], route(room, '/ws' + authQuery(room.seats[0].token)));
  await watcher.first;
  const version = watcher.version;
  const eventStart = performance.now();
  const next = watcher.next(view => view.started, version);
  await request(host, route(room, '/action'), { token: room.seats[0].token, type: 'start' });
  clippedState(await next, room.seats[0].playerId);
  stats.add('websocket: start delivery', performance.now() - eventStart);
  room.watcher = watcher;
  result.fundedTotal += buyIn * 8;
  return room;
}

async function registerTournament(index) {
  const startIndex = fundedCount * 8 + index * 50;
  const roster = accounts.slice(startIndex, startIndex + 50);
  const mode = tournamentMode === 'mixed' ? (index % 2 === 0 ? 'coin' : 'free') : tournamentMode;
  const buyIn = 500;
  const { value } = await request(roster[0], '/api/tournaments', {
    startingChips: 500, blindMinutes: 1, blindStructure: [[10, 20], [25, 50], [50, 100], [100, 200]],
    breaksEnabled: index % 2 === 0,
    ...(mode === 'legacy' ? {} : { mode, buyIn, shares: [5000,3000,2000], requestId: randomUUID() }),
  });
  const room = { code: value.code, roster, mode, buyIn, seats: [{ ...roster[0], token: value.token }], tables: new Map() };
  tournamentModes.set(room.code, mode);
  if (mode === 'coin') {
    assert.equal(value.finance.pool, buyIn);
    expected.set(roster[0].id, expected.get(roster[0].id) - buyIn);
  }
  await Promise.all(roster.slice(1).map(async player => {
    const joined = await request(player, champ(room, '/join'), {quote:buyIn,requestId:randomUUID()});
    room.seats.push({ ...player, token: joined.value.token });
    if (mode === 'coin') expected.set(player.id, expected.get(player.id) - buyIn);
  }));
  const state = (await request(roster[0], champ(room))).value;
  assert.equal(state.players.length, 50);
  if (mode === 'coin') {
    assert.equal(state.finance.pool, buyIn * 50);
    result.tournamentFunded += buyIn * 50;
  } else assert.equal(state.finance, null);
  if (index === 0) {
    await request(accounts.at(-1), champ(room, '/join'), {quote:buyIn,requestId:randomUUID()}, [409]);
    await request(room.seats[1], champ(room, '/start'), { token: room.seats[1].token }, [403]);
    await request(room.seats[1], champ(room, '/session' + authQuery(room.seats[0].token)), undefined, [403]);
    result.joinDenials++;
    result.authorizationDenials += 2;
  }
  await Promise.all(room.seats.map(async player => {
    const session = (await request(player, champ(room, '/session' + authQuery(player.token)))).value.session;
    player.playerId = session.playerId;
  }));
  await request(roster[0], champ(room, '/start'), { token: room.seats[0].token });
  return room;
}

async function connectRoom(room) {
  const people = socketCoverage === 'all' ? room.seats : room.seats.slice(0, 1);
  await Promise.all(people.map(async player => {
    const path = room.tier ? route(room, '/ws') : champ(room, '/table/ws');
    const watcher = openSocket(player, path + authQuery(player.token));
    const view = await watcher.first;
    if (room.tier) assert.equal(view.code, room.code);
    else assert.ok(view.code?.startsWith(room.code + '-T'));
    clippedState(view, room.tier ? player.playerId : 'mtt-' + player.playerId);
    assert.ok(view.started || view.street === 'showdown');
  }));
}

async function refundRoom() {
  const [host, guest] = accounts.slice(-2);
  const buyIn = 50;
  const { value } = await request(host, '/api/tables', { coinTier: 'd', coinQuote: buyIn, requestId: randomUUID() });
  if (databaseOutage && result.databaseOutages === 0) {
    // PostgreSQL remains available for audit queries while the application's actual pool loses access.
    const start = performance.now();
    db.query(`alter role authenticator nologin;
      select pg_terminate_backend(pid) from pg_stat_activity where usename='authenticator';`);
    try {
      const response = await fetch(worker.origin + route(value, '/join'), {
        method: 'POST', signal: AbortSignal.timeout(3_000),
        headers: { cookie: guest.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ coinQuote: buyIn }),
      });
      assert.equal(response.status, 503);
      await response.body?.cancel();
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
      result.clientRequestTimeouts++;
    } finally {
      db.query('alter role authenticator login;');
    }
    result.databaseOutages++;
    evidence('database-disconnected-during-reservation', { elapsedIncludingRestoreMs: Math.round(performance.now() - start) });
    const restoringAt = performance.now();
    for (let attempt = 0; ; attempt++) {
      const terms = await request(guest, '/api/tables/coin-terms', undefined, [200, 503]);
      if (terms.status === 200) break;
      assert.ok(performance.now() - restoringAt < 90_000, 'PostgREST could not reconnect to the local database.');
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    result.databaseRecoveryMs = Math.round(performance.now() - restoringAt);
    const wallet = (await request(guest, '/api/coin-wallet')).value;
    assert.equal(wallet.balance, expected.get(guest.id));
  }
  const { value: joined } = await request(guest, route(value, '/join'), { coinQuote: buyIn });
  for (const player of [host, guest]) expected.set(player.id, expected.get(player.id) - buyIn);
  result.fundedTotal += 2 * buyIn;
  reconcile();
  await request(guest, route(value, '/action'), { token: joined.token, type: 'withdrawCoin' });
  await request(host, route(value, '/action'), { token: value.token, type: 'cancelCoin' });
  for (const player of [host, guest]) {
    expected.set(player.id, expected.get(player.id) + buyIn);
    const wallet = (await request(player, '/api/coin-wallet')).value;
    assert.equal(wallet.balance, expected.get(player.id));
    result.walletComparisons++;
  }
  result.refundTotal += 2 * buyIn;
  result.cancelled++;
  reconcile();
}

async function refundTournament() {
  const [host, guest] = accounts.slice(-2);
  db.query(`insert into public.poker_host_orders(user_id,status,amount_cents)
    values(${literal(host.id)},'paid',500) on conflict do nothing;`);
  const buyIn=100, config={mode:'coin',buyIn,maxPlayers:4,shares:[5000,5000],requestId:randomUUID()};
  const {value:room}=await request(host,'/api/tournaments',config);
  const same=await request(host,'/api/tournaments',config);
  assert.equal(same.value.code,room.code);
  assert.equal(same.value.token,room.token);
  expected.set(host.id,expected.get(host.id)-buyIn);
  result.tournamentFunded+=buyIn;
  await request(host,champ(room,'/start'),{token:room.token},[409]);
  const entry={quote:buyIn,requestId:randomUUID()};
  if(process.env.BREAKPOINT_TEST_TOURNAMENT_DB_OUTAGE==='1'){
    db.query(`alter role authenticator nologin;
      select pg_terminate_backend(pid) from pg_stat_activity where usename='authenticator';`);
    try{
      await request(guest,champ(room,'/join'),entry,[503]);
      reconcile();
    }finally{db.query('alter role authenticator login;')}
    result.databaseOutages++;
    const restoringAt=performance.now();
    for(;;){
      const terms=await request(guest,'/api/tables/coin-terms',undefined,[200,503]);
      if(terms.status===200)break;
      assert.ok(performance.now()-restoringAt<90_000,'The database pool failed to reconnect for tournament registration.');
      await new Promise(resolve=>setTimeout(resolve,500));
    }
    result.databaseRecoveryMs=Math.round(performance.now()-restoringAt);
  }else{
    worker.loseResponse('reserve',command=>command.member===guest.id);
    await request(guest,champ(room,'/join'),entry,[503]);
  }
  const {value:seat}=await request(guest,champ(room,'/join'),entry);
  const retry=await request(guest,champ(room,'/join'),entry);
  assert.equal(retry.value.token,seat.token);
  expected.set(guest.id,expected.get(guest.id)-buyIn);
  result.tournamentFunded+=buyIn;
  await request(host,champ(room,'/start'),{token:room.token},[409]);
  await request(guest,champ(room,'/withdraw'),{token:seat.token});
  expected.set(guest.id,expected.get(guest.id)+buyIn);
  result.tournamentRefunded+=buyIn;
  await request(guest,champ(room,'/join'),entry,[409]);
  await request(guest,champ(room,'/join'),{...entry,requestId:randomUUID()});
  expected.set(guest.id,expected.get(guest.id)-buyIn);
  result.tournamentFunded+=buyIn;
  reconcile();
  const cancelled=await request(host,champ(room,'/cancel'),{token:room.token});
  assert.equal(cancelled.value.finance.status,'refunded');
  assert.equal(cancelled.value.finance.pool,0);
  for(const account of [host,guest])expected.set(account.id,expected.get(account.id)+buyIn);
  result.tournamentRefunded+=buyIn*2;
  reconcile();
}

async function expireTournament() {
  const host=accounts.at(-2),buyIn=100;
  db.query(`insert into public.poker_host_orders(user_id,status,amount_cents)
    values(${literal(host.id)},'paid',500) on conflict do nothing;
    alter table network_economy.folded_events alter column join_deadline set default clock_timestamp()+interval '4 seconds';`);
  let room;
  try{
    ({value:room}=await request(host,'/api/tournaments',{mode:'coin',buyIn,shares:[10000],requestId:randomUUID()}));
  }finally{
    db.query(`alter table network_economy.folded_events alter column join_deadline
      set default clock_timestamp()+interval '30 minutes';`);
  }
  expected.set(host.id,expected.get(host.id)-buyIn);
  result.tournamentFunded+=buyIn;
  reconcile();
  const limit=Date.now()+20_000;
  for(;;){
    const {value}=await request(host,champ(room));
    if(value.finance.status==='refunded')break;
    assert.ok(Date.now()<limit,'The funded lobby did not confirm its expiry refund.');
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  expected.set(host.id,expected.get(host.id)+buyIn);
  result.tournamentRefunded+=buyIn;
  reconcile();
}

function selectAction(view) {
  if (view.canAllIn && random() < 0.88) return { type: 'allin' };
  if (view.toCall && random() < 0.12) return { type: 'fold' };
  return { type: view.toCall ? 'call' : 'check' };
}

async function advanceTable(room) {
  const host = room.seats[0];
  const view = (await request(host, route(room, authQuery(host.token)))).value;
  room.lastView = { hand: view.handNumber, street: view.street, finalized: view.coinTable?.finalized ?? null };
  if (view.handNumber > room.counted) {
    result.hands += view.handNumber - room.counted;
    room.counted = view.handNumber;
  }
  if (view.street === 'finished') {
    if (!view.coinTable.finalized) return false;
    assert.equal(view.coinTable.finalized, 'settled');
    const count = view.placements.length;
    assert.equal(count, 8);
    const awards = [view.coinTable.fundedPot * 5 / 8, view.coinTable.fundedPot * 2 / 8, view.coinTable.fundedPot / 8];
    view.placements.toSorted((a, b) => a.place - b.place).forEach((placement, index) => {
      const winner = room.seats.find(player => player.playerId === placement.playerId);
      assert.ok(winner);
      const amount = awards[index] ?? 0;
      expected.set(winner.id, expected.get(winner.id) + amount);
      result.payoutTotal += amount;
    });
    result.settled++;
    return true;
  }
  const turn = view.players.find(player => player.turn);
  if (!turn) return false;
  const player = room.seats.find(seat => seat.playerId === turn.id);
  assert.ok(player);
  const acting = player === host ? view : (await request(player, route(room, authQuery(player.token)))).value;
  const action = await request(player, route(room, '/action'), {
    token: player.token, turnSerial: acting.turnSerial, turnTable: acting.code, ...selectAction(acting),
  }, [200, 409]);
  if (action.status === 200) result.gameplayActions++;
  return false;
}

async function advanceTournament(room) {
  const state = (await request(room.roster[0], champ(room))).value;
  room.lastView = { status: state.status, remaining: state.fieldRemaining };
  if (state.status === 'finished') {
    if (room.mode === 'coin' && state.finance?.status !== 'settled') return false;
    const ranks = state.players.map(player => player.finishPlace).sort((a, b) => a - b);
    assert.deepEqual(ranks, Array.from({ length: 50 }, (_, index) => index + 1));
    assert.equal(state.players.reduce((sum, player) => sum + player.chips, 0), 25_000);
    if (room.mode === 'coin') {
      const pool = room.buyIn * 50;
      assert.equal(state.finance.pool, pool);
      const awards = [pool/2,pool*3/10,pool/5];
      for (const player of state.players) {
        const amount = awards[player.finishPlace - 1] ?? 0;
        const seat = room.seats.find(seat => seat.playerId === player.id);
        assert.ok(seat);
        assert.equal(state.finance.awards[player.finishPlace - 1].amount, amount);
        expected.set(seat.id, expected.get(seat.id) + amount);
        result.tournamentPaid += amount;
      }
      result.coinTournaments++;
    } else result.freeTournaments++;
    result.completedTournaments++;
    return true;
  }
  const playerById = new Map(room.seats.map(player => [player.playerId, player]));
  await Promise.all(state.tables.filter(table => table.status !== 'closed').map(async table => {
    const candidate = state.players.find(player => player.tableNumber === table.tableNumber && !player.eliminated && player.chips > 0);
    if (!candidate) return;
    const viewer = playerById.get(candidate.id);
    if (!viewer) throw new Error('A tournament table included an unregistered identity.');
    const view = (await request(viewer, champ(room, '/table' + authQuery(viewer.token)), undefined, [200, 409])).value;
    if (!view.players) return;
    const prior = room.tables.get(table.tableNumber) ?? 0;
    if (view.handNumber > prior) {
      result.hands += view.handNumber - prior;
      room.tables.set(table.tableNumber, view.handNumber);
    }
    if (!view.started || view.paused || ['showdown', 'finished'].includes(view.street)) return;
    const turn = view.players.find(player => player.turn);
    if (!turn) return;
    const actor = playerById.get(turn.id.replace(/^mtt-/, ''));
    if (!actor) return;
    const current = actor === viewer ? view : (await request(actor, champ(room, '/table' + authQuery(actor.token)), undefined, [200, 409])).value;
    if (!current.players?.some(player => player.id === turn.id && player.turn)) return;
    const action = await request(actor, champ(room, '/table/action'), {
      token: actor.token, turnSerial: current.turnSerial, turnTable: current.code, ...selectAction(current),
    }, [200, 400, 409]);
    if (action.status === 200) result.gameplayActions++;
  }));
  return false;
}

try {
  worker = await startWorker(edge, output, telemetry);
  await request(null, '/api/tables', {}, [401]);
  result.authorizationDenials++;
  const used = accounts.slice(0, fundedCount * 8 + tournamentCount * 50 + 2);
  // Bulk setup uses the Miniflare control bridge. Socket upgrades and play below hit the Worker listener directly.
  for (let start = 0; start < used.length; start += 40) {
    await Promise.all(used.slice(start, start + 40).map(async account => { account.cookie = await worker.accountCookie(account); }));
  }
  result.playerConnections = used.length;
  evidence('signed-in', { accounts: used.length });
  reconcile();

  if (tournamentCount > 0) {
    const unlicensed = used.at(-1);
    await request(unlicensed, '/api/tournaments', {}, [403]);
    result.authorizationDenials++;
    for (let index = 0; index < tournamentCount; index++) {
      const host = accounts[fundedCount * 8 + index * 50];
      db.query(`insert into public.poker_host_orders(user_id, status, amount_cents)
        values(${literal(host.id)}, 'paid', 500);`);
    }
  }

  const loads = await Promise.all([
    ...Array.from({ length: fundedCount }, (_, index) => fundedRoom(index)),
    ...Array.from({ length: tournamentCount }, (_, index) => registerTournament(index)),
  ]);
  games.push(...loads.slice(0, fundedCount));
  tournaments.push(...loads.slice(fundedCount));
  participating.push(...games, ...tournaments);
  reconcile();
  evidence('rooms-started', { games: games.map(game => game.code), tournaments: tournaments.map(room => room.code) });

  const room = games[0], owner = room.seats[0];
  result.websocketDisconnects += sockets.size;
  for (const socket of sockets) socket.terminate();
  await worker.restart();
  evidence('worker-restarted');
  result.workerRestarts++;
  const recovered = await request(owner, route(room, '/recover'), {});
  assert.equal(recovered.value.token, owner.token);
  await Promise.all(participating.map(connectRoom));
  result.reconnects++;
  evidence('seat-recovered', { code: room.code });
  if(process.env.BREAKPOINT_ACTIVE_SESSION_CHECK==='1'){
    const expired=await worker.accountCookie(owner,{expired:true});
    await request({...owner,cookie:expired},'/api/auth/me',undefined,[401]);
    const logout=await fetch(worker.origin+'/api/auth/logout',{method:'POST',headers:{cookie:owner.cookie}});
    assert.equal(logout.status,200);
    assert.match(logout.headers.get('set-cookie'),/Max-Age=0/i);
    await logout.body?.cancel();
    const cookie=await worker.accountCookie(owner);
    const restored=await request({...owner,cookie},'/api/auth/me');
    assert.equal(restored.value.identity.providerId,owner.id);
    evidence('session-renewed', { expiredDenied: true });
  }

  const running = new Set(participating);
  worker.loseResponse('settle',command=>Array.isArray(command.placements));
  if (tournaments.some(room=>room.mode==='coin')) worker.loseResponse('settle',command=>Array.isArray(command.players));
  const deadline = Date.now() + suppliedCount(process.env.BREAKPOINT_SERVICE_SECONDS, 900, 'Service timeout') * 1000;
  let nextSample = 0;
  while (running.size && Date.now() < deadline) {
    await Promise.all([...running].map(async game => {
      if (await (game.tier ? advanceTable(game) : advanceTournament(game))) running.delete(game);
    }));
    if (performance.now() >= nextSample) {
      evidence('sample', {
        active: [...running].map(game => ({ code: game.code, ...game.lastView })),
        sockets: sockets.size, rssBytes: process.memoryUsage().rss, processCpu: process.cpuUsage(),
      });
      nextSample = performance.now() + 10_000;
    }
    if (running.size) await new Promise(resolve => setTimeout(resolve, 80));
  }
  assert.equal(running.size, 0, JSON.stringify({
    seed, deadlineExpired: [...running].map(game => ({ code: game.code, ...game.lastView })),
  }));
  reconcile();
  for (const player of games.flatMap(game => game.roster)) {
    const wallet = (await request(player, '/api/coin-wallet')).value;
    assert.equal(wallet.balance, expected.get(player.id));
    result.walletComparisons++;
  }
  await refundRoom();
  if(process.env.BREAKPOINT_TEST_TOURNAMENT_LIFECYCLE==='1')await refundTournament();
  if(process.env.BREAKPOINT_TEST_TOURNAMENT_EXPIRY==='1')await expireTournament();
  if (process.env.BREAKPOINT_BROWSER === '1') {
    const { browserSmoke } = await import('./browser.mjs');
    const tournament=process.env.BREAKPOINT_BROWSER_TOURNAMENT==='1';
    if(tournament)db.query(`insert into public.poker_host_orders(user_id,status,amount_cents)
      values(${literal(accounts.at(-2).id)},'paid',500) on conflict do nothing;`);
    result.browser = await browserSmoke(worker, accounts.slice(-2), output, tournament);
    if(tournament){result.tournamentFunded+=2000;result.tournamentRefunded+=2000}
    result.fundedTotal += 100;
    result.refundTotal += 100;
    result.cancelled++;
    reconcile();
  }
  const soakStart = performance.now();
  while (performance.now() - soakStart < soakSeconds * 1000) {
    await Promise.all(tournaments.map(async game => {
      const { value, status } = await request(game.roster[0], champ(game), undefined, [200, 410]);
      if (status === 410) assert.ok(value.postgameExpired);
      else assert.equal(value.status, 'finished');
    }));
    await refundRoom();
    result.soakCycles++;
    evidence('soak-sample', { cycles: result.soakCycles, sockets: sockets.size, rssBytes: process.memoryUsage().rss });
    const remaining = soakSeconds * 1000 - (performance.now() - soakStart);
    if (remaining > 0) await new Promise(resolve => setTimeout(resolve, Math.min(5_000, remaining)));
  }
  assert.equal(result.fundedTotal, result.payoutTotal + result.refundTotal);
  assert.equal(result.tournamentFunded, result.tournamentPaid + result.tournamentRefunded);
  console.log(JSON.stringify({ ...result, latencies: stats.summary(), gateway: telemetry.gateway.summary(),
    interruptedResponses: telemetry.injectedLostResponses, elapsedSeconds: (performance.now() - started) / 1000 }));
} finally {
  for (const socket of sockets) socket.terminate();
  if (worker) await worker.stop();
  edge.stop();
}
