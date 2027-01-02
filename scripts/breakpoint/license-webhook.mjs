import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { database, literal, seedAccounts, Stats } from './database.mjs';
import { startEdge } from './edge.mjs';
import { startWorker } from './worker-runtime.mjs';

const [network, output] = process.argv.slice(2);
assert.ok(network && output, 'Supply the NetwØrk checkout and output directory.');
mkdirSync(output, { recursive: true });
const db = database();
const members = seedAccounts(db, 3, 400, 'Isolated license webhook fixture');
const [buyer, expired, failed] = members;
const orders = new Map(members.map(member => [member.id, randomUUID()]));
db.query('insert into public.poker_host_orders(id,user_id,amount_cents) values ' + members.map(member =>
  `(${literal(orders.get(member.id))},${literal(member.id)},500)`).join(','));
const secret = 'whsec_' + randomUUID();
const edge = await startEdge(db, network, output, { webhookSecret: secret });
let worker;
let deliveries = 0;

async function send(event, { signed = true, age = 0 } = {}) {
  const body = JSON.stringify(event), timestamp = Math.floor(Date.now() / 1000) - age;
  const signature = createHmac('sha256', signed ? secret : 'untrusted-local-fixture')
    .update(`${timestamp}.${body}`).digest('hex');
  const response = await fetch(edge.webhookUrl, {
    method: 'POST', headers: { 'stripe-signature': `t=${timestamp},v1=${signature}` },
    body, signal: AbortSignal.timeout(15_000),
  });
  deliveries++;
  return [response.status, await response.json()];
}

const eventFor = (member, type, payment_status) => ({
  type: 'checkout.session.' + type, livemode: false,
  data: { object: { id: 'cs_test_' + orders.get(member.id), amount_total: 500, currency: 'usd',
    mode: 'payment', payment_status, payment_intent: 'pi_test_' + orders.get(member.id),
    metadata: { sku: 'poker-permanent-host', order_id: orders.get(member.id), user_id: member.id } } },
});

async function profile(cookie) {
  const response = await fetch(worker.origin + '/api/auth/me', { headers: { cookie } });
  assert.equal(response.status, 200);
  return response.json();
}

try {
  worker = await startWorker(edge, output, { gateway: new Stats() });
  const originalSession = await worker.accountCookie(buyer);
  assert.equal((await profile(originalSession)).hostAccess, false);
  const completed = eventFor(buyer, 'completed', 'paid');
  assert.equal((await send(completed, { signed: false }))[0], 400);
  assert.equal((await send(completed, { age: 360 }))[0], 400);
  assert.equal((await send({ ...completed, livemode: true }))[0], 400);
  assert.deepEqual(await send(eventFor(buyer, 'completed', 'unpaid')), [200, { ignored: true }]);
  assert.equal((await profile(originalSession)).hostAccess, false);
  assert.deepEqual(await send(eventFor(expired, 'expired', 'unpaid')), [200, { received: true }]);
  assert.deepEqual(await send(eventFor(failed, 'async_payment_failed', 'unpaid')), [200, { received: true }]);
  const duplicate = await Promise.all([send(completed), send(completed), send(completed)]);
  for (const delivery of duplicate) assert.deepEqual(delivery, [200, { received: true }]);
  assert.deepEqual(await send(eventFor(buyer, 'expired', 'unpaid')), [200, { received: true }]);
  assert.equal((await profile(originalSession)).hostAccess, true);
  const logout = await fetch(worker.origin + '/api/auth/logout', { method: 'POST', headers: { cookie: originalSession } });
  assert.match(logout.headers.get('set-cookie'), /max-age=0/i);
  await logout.body?.cancel();
  assert.equal((await profile(await worker.accountCookie(buyer))).hostAccess, true);
  for (const member of [expired, failed]) assert.equal((await profile(await worker.accountCookie(member))).hostAccess, false);
  const scope = members.map(member => literal(member.id)).join(',');
  const actual = JSON.parse(db.query(`select jsonb_build_object(
    'paid',(select count(*) from public.poker_host_orders where user_id in (${scope}) and status='paid'),
    'expired',(select count(*) from public.poker_host_orders where user_id in (${scope}) and status='expired'),
    'balance',(select sum(balance) from public.game_wallets where user_id in (${scope}) and game_key is null),
    'ledgerRows',(select count(*) from public.wallet_ledger l join public.game_wallets w on w.id=l.wallet_id
      where w.user_id in (${scope})),
    'tournaments',(select count(*) from network_economy.folded_events where host in (${scope})));`));
  assert.deepEqual(actual, { paid: 1, expired: 2, balance: 1200, ledgerRows: 3, tournaments: 0 });
  console.log(JSON.stringify({ deliveries, ...actual }));
} finally {
  if (worker) await worker.stop();
  edge.stop();
}
