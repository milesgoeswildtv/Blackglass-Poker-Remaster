import assert from 'node:assert/strict';
import test from 'node:test';
import { TournamentCoordinator } from '../worker/tournament-coordinator.js';
import { PokerTable } from '../worker/app.js';
import { RANKS } from '../worker/poker-eval.js';
import { holdChildRecovery, releaseChildRecovery } from '../worker/tournament-recovery.js';

function fixture(){
 const saved=new Map();
 let alarm;
 const state={storage:{
  async put(key,value){saved.set(key,structuredClone(value))},async get(key){return saved.get(key)},
  async setAlarm(at){alarm=at},
 }};
 const env={CRASHOUT_POKER_ADAPTER_KEY:'local-adapter-test-secret-which-is-long-enough'};
 let checkpoint=200;
 const controls=[];
 env.TABLES={idFromName:x=>x,get:()=>({async fetch(req){
  const payload=await req.json();
  if(!payload.operation)return Response.json({ok:true});
  controls.push(payload.operation);
  return Response.json({ok:checkpoint===200},{status:checkpoint});
 }})};
 const api=(game,path,body)=>game.fetch(new Request('http://tournament.test'+path,{
  method:body===undefined?'GET':'POST',body:body===undefined?undefined:JSON.stringify(body),
 }));
 const instance=()=>new TournamentCoordinator(state,env);
 return {api,instance,controls,get alarm(){return alarm},set checkpoint(value){checkpoint=value}};
}
async function initialize(h,game,coin){
 const players=[{name:'A',member:'a'},{name:'B',member:'b'}];
 const result=await h.api(game,'/init',{code:'RECOV1',players,startingChips:100,blindStructure:[[2,5],[3,8]]});
 assert.equal(result.status,201);
 game.data.status='running';
 game.data.startedAt=Date.now()-3000;
 game.data.tables[0].provisioned=true;
 if(coin)game.data.coin={eventId:'test-escrow',buyIn:100,shares:[10000],
  receipt:{status:'started',pool:200,registered:2,awards:[]}};
 await game.save();
}

test('holding a child freezes the original hand and does not reset a timer on duplicate commands',()=>{
 const d={paused:false,turnDeadline:12000,phaseDeadline:null,turnReminderAt:9000,message:'Player A',
  deck:['hidden'],players:[{chips:100,cards:['card']}],handHistory:[{hand:1}]};
 holdChildRecovery(d,'incident',2000);
 holdChildRecovery(d,'incident',6000);
 assert.equal(d.mttRecovery.turnMs,10000);
 assert.equal(d.turnDeadline,null);
 assert.equal(releaseChildRecovery(d,'other',8000),false);
 assert.equal(releaseChildRecovery(d,'incident',8000),true);
 assert.equal(releaseChildRecovery(d,'incident',9000),true);
 assert.equal(d.turnDeadline,18000);
 assert.equal(d.turnReminderAt,15000);
 assert.deepEqual(d.deck,['hidden']);
 assert.deepEqual(d.players,[{chips:100,cards:['card']}]);
 assert.deepEqual(d.handHistory,[{hand:1}]);
});

test('a reconciled showdown is recoverable while a damaged active hand is rejected',async()=>{
 const table=new PokerTable({ storage:{ async put(){}, async deleteAlarm(){} },getWebSockets:()=>[] },{});
 table.data={tournamentCode:'RECOV1',tournamentTableNumber:1,started:true,handNumber:12,
  street:'showdown',mttBoundaryReportedSequence:12,pot:0,phaseDeadline:Date.now()+5_000,
  lastResult:{finishedAt:Date.now()},players:[{chips:150,cards:[]},{chips:250,cards:[]}],
  fairness:{commitment:'completed hand'},deck:[]};
 const check={operation:'probe',code:'RECOV1',number:1,minHand:12};
 assert.equal((await table.recoverMTT(check)).status,200);
 assert.equal((await table.recoverMTT({...check,operation:'hold',id:'incident'})).status,200);
 assert.equal(table.data.mttRecovery.held,true);
 assert.equal((await table.recoverMTT({...check,minHand:13})).status,422);
 table.data.street='flop';
 table.data.turnIndex=0;
 assert.equal((await table.recoverMTT(check)).status,422);
 // Older saved hands can lack a commitment while holding a complete deck.
 const cards=[...RANKS].flatMap(rank=>[...'♠♥♦♣'].map(suit=>rank+suit));
 table.data.fairness=null;
 table.data.players[0].cards=cards.splice(0,2);
 table.data.players[1].cards=cards.splice(0,2);
 table.data.board=cards.splice(0,3);
 table.data.burned=cards.splice(0,1);
 table.data.deck=cards;
 assert.equal((await table.recoverMTT(check)).status,200);
});

test('an unavailable checkpoint is fenced across coordinator restart and can recover',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.now()});
 const h=fixture(),game=h.instance();
 await initialize(h,game,false);
 const begin=await h.api(game,'/recovery-begin',{});
 assert.equal(begin.status,202);
 assert.equal((await h.api(game,'/lease')).status,503);
 assert.equal((await h.api(game,'/end',{})).status,409);
 const old=game.data.clock.levelStartedAt;
 const restored=h.instance();
 t.mock.timers.setTime(h.alarm+10);
 await restored.alarm();
 const view=await (await h.api(restored,'/state')).json();
 assert.equal(view.status,'running');
 assert.equal(view.recovery.status,'resumed');
 assert.equal(restored.data.clock.levelStartedAt,old);
 assert.deepEqual(h.controls,['hold','release']);
});

test('an interrupted free tournament start resumes without depending on the wallet',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.now()});
 t.mock.method(globalThis,'fetch',async()=>{throw Error('A free tournament must never touch the wallet')});
 const h=fixture(),game=h.instance();
 await initialize(h,game,false);
 game.data.status='starting';
 game.data.startedAt=null;
 await game.save();
 const restored=h.instance();
 await restored.alarm();
 assert.equal(restored.data.status,'running');
 assert.ok(restored.data.startedAt);
 assert.equal(restored.data.coin,null);
});

test('transient failures escalate without a refund, but confirmed checkpoint loss can close a free event',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.now()});
 const h=fixture(),game=h.instance();
 t.mock.method(globalThis,'fetch',async()=>{throw Error('A free event must never touch the wallet')});
 await initialize(h,game,false);
 const begin=await (await h.api(game,'/recovery-begin',{})).json();
 const params={incident:begin.recovery.id,decision:'Confirmed isolated checkpoint loss.'};
 assert.equal((await h.api(game,'/recovery-cancel',params)).status,409);
 h.checkpoint=503;
 for(let i=0;i<3;i++){
  t.mock.timers.setTime(game.data.recovery.nextAt+1);
  await game.alarm();
 }
 assert.equal(game.data.recovery.status,'review');
 assert.equal((await h.api(game,'/recovery-cancel',params)).status,409);
 h.checkpoint=404;
 assert.equal((await h.api(game,'/recovery-cancel',params)).status,202);
 assert.equal(game.data.status,'ended');assert.equal(game.data.cancelled,true);
 assert.equal(game.data.recovery.status,'cancelled');
});

test('legitimate final standings remain visible during settlement and cannot be converted to refunds',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.now()});
 const h=fixture(),game=h.instance();
 await initialize(h,game,true);
 game.data.status='finished';game.data.finishedAt=Date.now()-900_000;game.data.postgameEndsAt=Date.now()-1;
 Object.assign(game.data.players[0],{finishPlace:1,chips:200});
 Object.assign(game.data.players[1],{finishPlace:2,chips:0,eliminated:true});
 const requests=[];
 t.mock.method(globalThis,'fetch',async(_url,init)=>{
  const {command}=JSON.parse(init.body);requests.push(command);
  return requests.length===1?Response.json({}, {status:503}):Response.json({
   status:'settled',registered:2,pool:200,awards:[{place:1,amount:200},{place:2,amount:0}],
  });
 });
 await game.save();
 const restored=h.instance();
 const state=await h.api(restored,'/state');
 assert.equal(state.status,200);
 assert.equal((await state.json()).finance.status,'pending');
 assert.equal((await h.api(restored,'/recovery-cancel',{incident:'none',decision:'A failed payment is still due.'})).status,409);
 await restored.alarm();
 assert.equal(restored.data.coin.pending.action,'settle');
 t.mock.timers.setTime(restored.data.coin.pending.retryAt+1);
 await restored.alarm();
 assert.deepEqual(requests[0],requests[1]);
 assert.equal(restored.data.coin.receipt.status,'settled');
 assert.ok(restored.data.postgameEndsAt>Date.now());
});
