import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { database, enableEconomy, literal, seedAccounts, Stats } from './database.mjs';
import { startEdge } from './edge.mjs';
import { startWorker } from './worker-runtime.mjs';

const [network,output]=process.argv.slice(2);
assert.ok(network&&output&&process.env.BREAKPOINT_RECOVERY_FIXTURE==='1');
mkdirSync(output,{recursive:true});
const db=database();
enableEconomy(db);
const accounts=seedAccounts(db,6,5000,'Isolated tournament recovery');
const [host]=accounts;
db.query(`insert into public.poker_host_orders(user_id,status,amount_cents) values(${literal(host.id)},'paid',500);`);
const telemetry={gateway:new Stats(),injectedLostResponses:0};
const edge=await startEdge(db,network,output);
let worker;
const wallet=account=>Number(db.query(`select balance from public.game_wallets where game_key is null and user_id=${literal(account.id)}`));
const metrics={restarted:0,restored:0,cancelled:0,eliminatedRefunded:0,notifications:0,funded:0,refunded:0};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function api(account,path,body,allowed=[200,201]){
  const response=await fetch(worker.origin+path,{method:body===undefined?'GET':'POST',
    headers:{cookie:account.cookie,'content-type':'application/json'},signal:AbortSignal.timeout(10000),
    body:body===undefined?undefined:JSON.stringify(body)});
  const value=await response.json();
  assert.ok(allowed.includes(response.status),JSON.stringify({route:path.split('?')[0],status:response.status,error:value.error}));
  return value;
}
async function until(read,predicate,ms=45_000){
  const deadline=Date.now()+ms;
  for(;;){
    const value=await read();
    if(predicate(value))return value;
    assert.ok(Date.now()<deadline,'Recovery fixture timed out');
    await pause(250);
  }
}
const path=(room,end='')=>'/api/tournaments/'+room.code+end;
const table=(room,seat)=>api(seat,path(room,'/table?token='+seat.token));
const current=room=>api(host,path(room));
async function open(mode,count){
  const buyIn=100;
  const config={mode,startingChips:buyIn,buyIn,maxPlayers:count,shares:[10000],requestId:randomUUID()};
  const room=await api(host,'/api/tournaments',config);
  room.people=[{...host,token:room.token,playerId:room.players[0].id},...await Promise.all(accounts.slice(1,count).map(async account=>{
    const result=await api(account,path(room,'/join'),{quote:buyIn,requestId:randomUUID()});
    return {...account,token:result.token,playerId:result.playerId};
  }))];
  if(mode==='coin')metrics.funded+=count*buyIn;
  return room;
}
function viewState(view){
  return {hand:view.handNumber,street:view.street,board:view.board,pot:view.pot,fairness:view.fairness,
    players:view.players.map(({id,chips,bet,cards,contributed})=>({id,chips,bet,cards,contributed})),
    history:view.handHistory,small:view.smallBlind,big:view.bigBlind};
}
try{
  worker=await startWorker(edge,output,telemetry);
  const privateResponse=await worker.operations(null,false);
  assert.equal(privateResponse.status,403);await privateResponse.body?.cancel();
  for(const account of accounts)account.cookie=await worker.accountCookie(account);
  const pre=await open('coin',3);
  await api(host,path(pre,'/cancel'),{token:pre.token});
  assert.equal((await current(pre)).finance.status,'refunded');
  for(const p of pre.people)assert.equal(wallet(p),5000);
  metrics.refunded+=300;

  const funded=await open('coin',4);
  await api(host,path(funded,'/start'),{token:funded.token});
  const steady=await table(funded,funded.people[0]);
  assert.equal(steady.street,'preflop');
  const begin=await worker.admin(funded.code,{action:'recovery-begin'});
  assert.equal(begin.status,202);await begin.body?.cancel();
  await worker.restart();metrics.restarted++;
  const resumed=await until(()=>current(funded),state=>state.recovery?.status==='resumed'&&state.status==='running');
  const checkpoint=await table(funded,funded.people[0]);
  assert.deepEqual(viewState(checkpoint),viewState(steady));
  assert.ok(checkpoint.turnDeadline>Date.now());
  assert.equal(resumed.finance.pool,400);
  metrics.restored++;
  for(const p of funded.people)assert.equal(wallet(p),4900);

  if(process.env.BREAKPOINT_ACTIVE_DATABASE_OUTAGE==='1'){
    // This flag is for a dedicated fixture. It stops all PostgREST sessions in it.
    db.query("alter role authenticator nologin; select pg_terminate_backend(pid) from pg_stat_activity where usename='authenticator';");
    let held;
    try{
      await until(()=>current(funded),value=>value.status==='recovering',65_000);
      held=viewState(await until(()=>table(funded,funded.people[0]),value=>value.paused));
      for(const p of funded.people)assert.equal(wallet(p),4900);
    }finally{db.query('alter role authenticator login;')}
    const recovered=await until(()=>current(funded),value=>value.status==='running'&&value.recovery?.status==='resumed',65_000);
    assert.equal(recovered.finance.pool,400);
    assert.deepEqual(viewState(await table(funded,funded.people[0])),held);
    metrics.activeDatabaseRecovery=1;
  }

  // Let two players contest one pot and leave the other two at the table.
  const contenders=new Set(funded.people.slice(0,2).map(p=>'mtt-'+p.playerId));
  const endedBy=Date.now()+20_000;
  for(;;){
    const state=await current(funded);
    if(state.players.some(p=>p.eliminated)){metrics.eliminatedRefunded=state.players.filter(p=>p.eliminated).length;break}
    assert.ok(Date.now()<endedBy&&state.status==='running');
    const view=await table(funded,funded.people[0]);
    const turn=view.players.find(p=>p.turn);
    if(view.street==='showdown'||!turn){await pause(150);continue}
    const actor=funded.people.find(p=>'mtt-'+p.playerId===turn.id);
    const snapshot=await table(funded,actor);
    const type=contenders.has(turn.id)?snapshot.canAllIn?'allin':snapshot.toCall?'call':'check':'fold';
    await api(actor,path(funded,'/table/action'),{token:actor.token,type,turnTable:snapshot.code,turnSerial:snapshot.turnSerial},[200,409]);
  }
  worker.faultCheckpoint(funded.code,1);
  const lost=await worker.admin(funded.code,{action:'recovery-begin'});
  assert.equal(lost.status,202);await lost.body?.cancel();
  const state=await until(()=>current(funded),value=>value.recovery?.status==='review');
  assert.equal(state.recovery.attempts,3);
  await api(host,path(funded,'/end'),{token:funded.token},[409]);
  const command={action:'recovery-cancel',incident:state.recovery.id,decision:'Isolated fixture checkpoint is unavailable.'};
  const unauthorized=await worker.admin(funded.code,command,{recoveryKey:false});
  assert.equal(unauthorized.status,403);await unauthorized.body?.cancel();
  const cancel=await worker.admin(funded.code,command);
  assert.equal(cancel.status,202);await cancel.body?.cancel();
  const finished=await until(()=>current(funded),value=>value.status==='ended'&&value.finance.status==='refunded');
  assert.equal(finished.finance.pool,0);assert.deepEqual(finished.finance.awards,[]);
  for(const p of funded.people){
    assert.equal(wallet(p),5000);
    const profile=await until(()=>api(p,'/api/auth/me'),value=>value.account.tournamentNotices?.some(n=>n.code===funded.code&&n.refunded));
    assert.ok(profile.account);metrics.notifications++;
  }
  metrics.cancelled++;metrics.refunded+=400;

  const free=await open('free',2);
  await api(host,path(free,'/start'),{token:free.token});
  const freeHold=await worker.admin(free.code,{action:'recovery-begin'});
  assert.equal(freeHold.status,202);await freeHold.body?.cancel();
  const freeReady=await until(()=>current(free),state=>state.recovery?.status==='resumed');
  assert.equal(freeReady.finance,null);
  metrics.restored++;
  await api(host,path(free,'/end'),{token:free.token});
  for(const p of accounts)assert.equal(wallet(p),5000);
  assert.equal(metrics.funded,metrics.refunded);
  assert.ok(metrics.eliminatedRefunded);
  const operations=await worker.operations();
  assert.equal(operations.status,200);
  const snapshot=await operations.json();
  assert.equal(snapshot.ledger.unreconciled_events,0);
  assert.equal(snapshot.ledger.negative_wallets,0);
  assert.ok(snapshot.games.some(game=>game.code===funded.code&&game.recovery==='cancelled'&&!game.finance));
  metrics.operationsChecked=true;
  console.log(JSON.stringify(metrics));
}finally{
  if(worker)await worker.stop();
  edge.stop();
}
