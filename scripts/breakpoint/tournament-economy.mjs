import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { database, enableEconomy, literal, seedAccounts, Stats } from './database.mjs';
import { startEdge } from './edge.mjs';
import { seededRandom, shuffled, suppliedCount, suppliedSeed } from './random.mjs';

const [network, output] = process.argv.slice(2);
assert.ok(network && output, 'Supply the NetwØrk repository and an output directory.');
mkdirSync(output, { recursive: true });
const db = database();
enableEconomy(db);
const seed = suppliedSeed(), random = seededRandom(seed);
const target = suppliedCount(process.env.BREAKPOINT_ATTEMPTS, 100_000, 'Tournament economy attempts');
const lanes = suppliedCount(process.env.BREAKPOINT_LEDGER_LANES, 20, 'Lanes');
const players = seedAccounts(db, lanes * 8, 2_000_000, 'Tournament economy fixture');
const unlicensed = seedAccounts(db, 1, 0, 'Tournament economy affordability fixture')[0];
const expected = new Map([...players, unlicensed].map(p => [p.id, p.balance]));
const ids = [...expected.keys()].map(literal).join(',');
db.query(`insert into public.poker_host_orders(user_id,status,amount_cents)
 select id,'paid',500 from public.profiles where id in (${players.filter((_,i)=>i%8===0).map(p=>literal(p.id)).join(',')});`);
const stats = new Stats(), start = performance.now(), edge = await startEdge(db, network, output);
const result = { seed, attempts: 0, accepted: 0, rejected: 0, settled: 0, cancelled: 0, escrow: 0,
  funded: 0, refunded: 0, paid: 0, retries: 0, rollbacks: 0, reconciliations: 0 };
const base = [...expected.values()].reduce((sum,value)=>sum+value,0);
function delta(player,amount){expected.set(player.id,expected.get(player.id)+amount)}
function command(match,action,fields={}){return{match,action,request:randomUUID(),...fields}}
async function submit(p,allowed=[200]){
  const began=performance.now();result.attempts++;
  try{
    const response=await fetch(edge.coinUrl,{method:'POST',signal:AbortSignal.timeout(45_000),
      headers:{'content-type':'application/json','x-crashout-destination':'poker','x-crashout-adapter-key':edge.key},
      body:JSON.stringify({operation:'coin-tournament',command:p})});
    const receipt=await response.json();
    assert.ok(allowed.includes(response.status),JSON.stringify({seed,action:p.action,match:p.match,status:response.status,receipt}));
    if(response.ok)result.accepted++;else result.rejected++;
    return {status:response.status,receipt};
  }finally{stats.add(p.action,performance.now()-began)}
}
async function repeat(p,count){
  const all=await Promise.all(Array.from({length:count},()=>submit(p)));
  all.forEach(item=>assert.deepEqual(item,all[0]));result.retries+=count-1;
  return all[0].receipt;
}
function reconcile(active=0){
  const wallets=JSON.parse(db.query(`select jsonb_object_agg(p.id,coalesce(w.balance,0)) from public.profiles p
   left join public.game_wallets w on w.user_id=p.id and w.game_key is null where p.id in (${ids});`));
  for(const [id,value] of expected){assert.equal(wallets[id],value,id);assert.ok(value>=0)}
  assert.equal(Object.values(wallets).reduce((s,v)=>s+v,0)+active,base);
  result.reconciliations++;
}
function auditMatches(games, expectedEscrow) {
  const actual = JSON.parse(db.query(`select jsonb_build_object('buy',coalesce(-sum(d.delta),0),'refund',coalesce(sum(r.delta),0),
   'paid',coalesce(sum(p.delta),0),'entries',count(*))
   from network_economy.folded_event_entries e join public.wallet_ledger d on d.id=e.debit
   left join public.wallet_ledger r on r.id=e.refund left join public.wallet_ledger p on p.id=e.payout
   where e.event in (${games.map(g=>literal(g.match)).join(',')});`));
  assert.equal(actual.buy-actual.refund-actual.paid,expectedEscrow);
}
function independentAwards(buy,count,shares){
  const parts=shares.map((s,i)=>({position:i+1,exact:BigInt(buy*count)*BigInt(s)}));
  let left=BigInt(buy*count)-parts.reduce((s,p)=>s+p.exact/10000n,0n);
  parts.sort((a,b)=>Number(b.exact%10000n-a.exact%10000n)||a.position-b.position);
  return parts.map(p=>({place:p.position,amount:Number(p.exact/10000n+(left-->0n?1n:0n))}))
    .sort((a,b)=>a.place-b.place);
}
function makeGame(lane,index){
  const buy=100+Math.floor(random()*9901),count=4+Math.floor(random()*5);
  const groups=[[10000],[5000,3000,2000],[2600,2500,2500,2400],[4999,3000,2001]];
  return{match:randomUUID(),buy,players:players.slice(lane*8,lane*8+count),shares:groups[index%groups.length],index};
}
async function fund(game){
  const [host,...guests]=game.players;
  const open=command(game.match,'open',{member:host.id,buy_in:game.buy,capacity:game.players.length,shares:game.shares});
  await repeat(open,3);
  delta(host,-game.buy);result.funded+=game.buy;
  await submit(command(game.match,'reserve',{member:unlicensed.id,quote:game.buy}),[409]);
  await submit(command(game.match,'start',{players:[host.id]}),[409]);
  for(const player of guests){
    const reserve=command(game.match,'reserve',{member:player.id,quote:game.buy});
    if(player===guests[0]&&game.index%7===0){
      db.query(`begin; set local role service_role; select public.network_folded_event_command_v1(${literal(JSON.stringify(reserve))}); rollback;`);
      result.attempts++;result.rollbacks++;
    }
    await repeat(reserve,4);
    delta(player,-game.buy);result.funded+=game.buy;
  }
  if(game.index%3===0){
    const seat=guests.at(-1);
    await repeat(command(game.match,'withdraw',{member:seat.id}),4);
    game.players.pop();delta(seat,game.buy);result.refunded+=game.buy;
  }
}
async function finalize(game){
  if(game.index%5===0 || game.players.length<game.shares.length ||
    independentAwards(game.buy,game.players.length,game.shares)[0].amount<=game.buy){
    await repeat(command(game.match,'cancel'),8);
    for(const p of game.players)delta(p,game.buy);
    result.refunded+=game.buy*game.players.length;result.cancelled++;
    return;
  }
  await repeat(command(game.match,'start',{players:game.players.map(p=>p.id)}),4);
  await submit(command(game.match,'cancel'),[409]);
  const ranked=shuffled(game.players,random);
  const settle=command(game.match,'settle',{players:ranked.map(p=>p.id)});
  const receipt=await repeat(settle,10);
  const awards=independentAwards(game.buy,game.players.length,game.shares);
  assert.equal(receipt.pool, game.buy*game.players.length);
  assert.deepEqual(receipt.awards,ranked.map((_,i)=>awards[i]??{place:i+1,amount:0}));
  for(const {place,amount} of awards)delta(ranked[place-1],amount);
  result.paid+=receipt.pool;result.settled++;
}
try{
  for(const shares of [[9999],[4000,6000],[10000,0],[10001]])await submit(command(randomUUID(),'open',
    {member:players[0].id,buy_in:100,capacity:5,shares}),[409]);
  await submit(command(randomUUID(),'open',{member:unlicensed.id,buy_in:100,capacity:5,shares:[10000]}),[409]);
  reconcile();
  let index=0;
  while(result.attempts<target){
    const games=Array.from({length:lanes},(_,lane)=>makeGame(lane,index++));
    await Promise.all(games.map(fund));
    const escrow=games.reduce((sum,g)=>sum+g.buy*g.players.length,0);
    reconcile(escrow);auditMatches(games,escrow);
    await Promise.all(games.map(finalize));
    reconcile();auditMatches(games,0);
    if(index%(lanes*10)===0)console.error(`Reconciled ${index} tournaments and ${result.attempts} attempts`);
  }
  assert.equal(result.attempts,result.accepted+result.rejected+result.rollbacks);
  assert.equal(result.funded,result.refunded+result.paid);
  console.log(JSON.stringify({...result,target,lanes,opening:base,closing:base,elapsedSeconds:(performance.now()-start)/1000,latencies:stats.summary()}));
}finally{edge.stop()}
