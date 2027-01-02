import assert from 'node:assert/strict';
import test from 'node:test';
import { TournamentCoordinator } from '../worker/tournament-coordinator.js';

test('expired funded registration is cancelled by the coordinator and refunds are confirmed',async t=>{
 const persisted=new Map();
 let alarm;
 const state={storage:{
  async put(key,value){persisted.set(key,structuredClone(value))},
  async get(key){return persisted.get(key)},
  async setAlarm(at){alarm=at},
 }};
 const calls=[];
 t.mock.method(globalThis,'fetch',async(_url,request)=>{
  const payload=JSON.parse(request.body);
  calls.push(payload.command);
  if(payload.command.action==='open')return Response.json({
   status:'open',registered:1,pool:100,join_deadline:new Date(Date.now()-1000).toISOString(),awards:[],
  });
  assert.equal(payload.command.action,'cancel');
  return Response.json({status:'cancelled',registered:0,pool:0,awards:[]});
 });
 const env={CRASHOUT_POKER_ADAPTER_KEY:'local-fixture-adapter-credential-only'};
 const coordinator=new TournamentCoordinator(state,env);
 const init=await coordinator.fetch(new Request('http://test/init',{method:'POST',body:JSON.stringify({
  code:'EXPIRE',startingChips:100,maxPlayers:2,coin:{eventId:'fixture',buyIn:100,shares:[10000],minPlayers:2},
  players:[{name:'Host',accountId:'network:host',member:'host'}],blindStructure:[[2,5],[3,8]],
 })}));
 assert.equal(init.status,201);
 assert.equal((await init.json()).registrationOpen,false);
 assert.ok(alarm);
 const restarted=new TournamentCoordinator(state,env);
 await restarted.alarm();
 await restarted.alarm();
 const status=await (await restarted.fetch(new Request('http://test/state'))).json();
 assert.equal(status.status,'ended');
 assert.equal(status.finance.status,'refunded');
 assert.deepEqual(calls.map(call=>call.action),['open','cancel']);
});
