import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { database, enableEconomy, literal, seedAccounts } from './database.mjs';
import { startEdge } from './edge.mjs';

const [network,output]=process.argv.slice(2);
assert.ok(network&&output,'Supply the NetwØrk repository and output directory.');
mkdirSync(output,{recursive:true});
const db=database();
enableEconomy(db);
const [host]=seedAccounts(db,1,1000,'Cross-destination host credit');
const entrants=seedAccounts(db,24,250,'Cross-destination spend credit');
const product=randomUUID();
db.query(`insert into public.poker_host_orders(user_id,status,amount_cents) values(${literal(host.id)},'paid',500);
 insert into public.shop_products(id,sku,name,currency_code,price,item_type,item_key,active)
  values(${literal(product)},${literal('BPRACE-'+product.slice(0,8).toUpperCase())},'Tournament race fixture','COIN',250,'cosmetic',${literal(product)},true);
 insert into network_economy.items(product_id,rarity,category,acquisition,published,price_override)
  values(${literal(product)},'rare','avatar','market',true,250);`);
const edge=await startEdge(db,network,output);
const results={rounds:0,batchEntries:0,singleEntries:0,entries:0,purchases:0,authorizedRefunds:0,unauthorizedBalanceChanges:0};
const wallet=id=>Number(db.query(`select balance from public.game_wallets where user_id=${literal(id)} and game_key is null`));
function command(match,action,fields={},request=randomUUID()){
 return fetch(edge.coinUrl,{method:'POST',signal:AbortSignal.timeout(15_000),headers:{'content-type':'application/json',
  'x-crashout-destination':'poker','x-crashout-adapter-key':edge.key},
  body:JSON.stringify({operation:'coin-tournament',command:{match,action,request,...fields}})});
}
try{
 const probe=await fetch(db.restUrl+'/rpc/network_folded_event_command_v1',{method:'POST',headers:{
  'content-type':'application/json', authorization:'Bearer '+db.jwt('authenticated',{sub:entrants[0].id})},
  body:JSON.stringify({p:{match:randomUUID(),action:'cancel',request:randomUUID()}})});
 assert.ok([401,403,404].includes(probe.status), 'Only the trusted adapter role may reach tournament escrow.');
 await probe.body?.cancel();
 for(const [index,entrant] of entrants.entries()){
  const match=randomUUID();
  const open=await command(match,'open',{member:host.id,buy_in:250,capacity:2,shares:[10000]});
  assert.equal(open.status,200);await open.body?.cancel();
  const batch=index%2===0;
  const entryRequest=randomUUID(),bundleRequest=randomUUID(),bundle={entries:[{member:entrant.id,request:entryRequest}]};
  const [reserve,buy]=await Promise.all([
   batch?command(match,'reserve_batch',bundle,bundleRequest):
    command(match,'reserve',{member:entrant.id,quote:250}),
   fetch(db.restUrl+'/rpc/network_purchase_v1',{method:'POST',signal:AbortSignal.timeout(15_000),headers:{
    'content-type':'application/json',authorization:'Bearer '+db.jwt('authenticated',{sub:entrant.id,aud:'authenticated'})},
    body:JSON.stringify({p_product:product,p_request:randomUUID(),p_quote:250})})
  ]);
  const replies=await Promise.all([reserve.json(),buy.json()]);
  if(batch){
   assert.ok(reserve.ok,JSON.stringify(replies));
   const replay=await command(match,'reserve_batch',bundle,bundleRequest);
   assert.equal(replay.status,200);
   assert.deepEqual(await replay.json(),replies[0]);
  }
  const entry=batch?replies[0].results[entryRequest]:replies[0];
  const entered=batch?entry.ok:reserve.ok;
  assert.notEqual(entered,buy.ok,JSON.stringify(replies));
  if(entered){results.entries++;results[batch?'batchEntries':'singleEntries']++;assert.match(replies[1].message,/Insufficient CØIN/)}
  else{results.purchases++;assert.match(entry.error,/Insufficient CØIN/)}
  assert.equal(wallet(entrant.id),0);
  const refund=await command(match,'cancel');
  assert.equal(refund.status,200);await refund.body?.cancel();
  const expected=entered?250:0;
  assert.equal(wallet(entrant.id),expected);
  assert.equal(wallet(host.id),1000);
  results.authorizedRefunds+=250+expected;
  results.rounds++;
 }
 console.log(JSON.stringify(results));
}finally{edge.stop()}
