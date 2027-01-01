import test from'node:test';
import assert from'node:assert/strict';
import{PokerTable}from'../worker/app.js';
import{TournamentCoordinator}from'../worker/tournament-coordinator.js';
import{MTT_MAX_PLAYERS}from'../worker/mtt.js';
import { SimulationTable, emptyEngineMetrics, selectAction } from '../scripts/breakpoint/engine.mjs';
import { seededRandom, suppliedCount, suppliedSeed, withSimulationEntropy } from '../scripts/breakpoint/random.mjs';
import { scaledTournamentBlinds } from '../shared/tournament-terms.js';

const STARTING_CHIPS=2500;
const BLINDS=[[10,20],[25,50],[50,100],[100,200],[200,400],[400,800],[800,1600],[1600,3200],[3200,6400],[6400,12800],[12800,25600],[25600,51200],[51200,102400]];

function memoryState(){const data=new Map();let alarm=null;return{storage:{async get(key){return data.get(key)},async put(key,value){data.set(key,value)},setAlarm(value){alarm=value;return Promise.resolve()},deleteAlarm(){alarm=null;return Promise.resolve()},async getAlarm(){return alarm}},getWebSockets(){return[]},acceptWebSocket(){}}}
class MemoryNamespace{
 constructor(factory){this.factory=factory;this.instances=new Map()}
 idFromName(name){return String(name)}
 instance(name){const key=String(name);if(!this.instances.has(key))this.instances.set(key,this.factory(memoryState(),key));return this.instances.get(key)}
 get(name){const object=this.instance(name);return{fetch:req=>object.fetch(req)}}
}
function jsonRequest(url,body){return new Request(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})}
async function responseJson(response){const body=await response.json().catch(()=>({}));assert.ok(response.ok,body.error||`HTTP ${response.status}`);return body}

function objectRandom(seed, key) {
  const objectSeed = [...key].reduce((value, character) => Math.imul(31, value) + character.charCodeAt(0), seed);
  return seededRandom(objectSeed);
}

class SimulationTournamentTable extends SimulationTable {
  controlMTT(control) {
    // The initial dealer is selected before controlMTT first yields to storage.
    return withSimulationEntropy(this.random, () => super.controlMTT(control));
  }
}

class SimulationCoordinator extends TournamentCoordinator {
  constructor(state, env, random) {
    super(state, env);
    this.random = random;
  }

  maybeScheduleMoves(tableNumber) {
    return withSimulationEntropy(this.random, () => super.maybeScheduleMoves(tableNumber));
  }
}

function makeWorld(seed) {
  const env = {};
  const tables = new MemoryNamespace((state, key) => {
    if (seed == null) return new PokerTable(state, env);
    return new SimulationTournamentTable(state, env, objectRandom(seed, key), emptyEngineMetrics());
  });
  const tournaments = new MemoryNamespace((state, key) => {
    return seed == null ? new TournamentCoordinator(state, env) : new SimulationCoordinator(state, env, objectRandom(seed, key));
  });
  env.TABLES = tables;
  env.TOURNAMENTS = tournaments;
  return { tables, tournaments };
}

async function openTournament(run, world, register, settings) {
  const code = run.toString(36).toUpperCase().padStart(6, '0');
  const coordinator = world.tournaments.instance(code);
  const names = Array.from({ length: settings.size }, (_, index) => `R${run} Player ${index + 1}`);
  const now = Date.now();
  await responseJson(await coordinator.fetch(jsonRequest('https://tournament/init', {
    code, players: register ? names.slice(0, 1) : names, maxPlayers:settings.size, startingChips:settings.stack,
    blindStructure:settings.blinds, levelDurationMs:settings.timer, now,
  })));
  if (register) {
    for (const name of names.slice(1)) await responseJson(await coordinator.fetch(jsonRequest('https://tournament/join', { name })));
    const full = await coordinator.fetch(jsonRequest('https://tournament/join', { name: 'One more player' }));
    assert.equal(full.ok, false);
    assert.equal(coordinator.data.players.length, settings.size);
  }
  await responseJson(await coordinator.fetch(jsonRequest('https://tournament/provision', {})));
  await responseJson(await coordinator.fetch(jsonRequest('https://tournament/start', { now })));
  return coordinator;
}


function chooseAction(table,p){const currentBet=table.betToMatch(),toCall=table.toCall(p),raiseOpen=table.raiseIsOpen(p),hasOpponent=table.hasRaiseOpponent(p),canAllIn=p.bet+p.chips<=currentBet||(hasOpponent&&raiseOpen);if(canAllIn)return'allin';return toCall>0?'call':'check'}
function playHand(table,random,cycle){let actions=0;for(let guard=0;guard<500;guard++){const d=table.data;if(!d?.started||d.paused||d.street==='showdown'||d.street==='finished')break;const p=d.players[d.turnIndex];if(!p||p.eliminated||p.folded||p.chips<=0){table.advance();continue}const [action,amount]=random?selectAction(table,p,random,d.turnIndex%6,cycle):[chooseAction(table,p),0];table.act(p,action,amount);actions++}assert.ok(actions>0||table.data.street==='showdown'||table.data.street==='finished','live table made no progress');assert.ok(table.data.street==='showdown'||table.data.street==='finished',`hand stalled on ${table.data.street}`);return actions}

function coordinatorInvariants(coordinator){const d=coordinator.data,total=d.players.reduce((sum,p)=>sum+p.chips,0),active=d.players.filter(p=>!p.eliminated&&p.chips>0);assert.equal(total,d.startingChips*d.players.length,'coordinator lost or created chips');assert.ok(d.players.every(p=>Number.isInteger(p.chips)&&p.chips>=0));const activeIds=new Set();for(const table of d.tables){const seats=new Set();for(const id of table.playerIds){const p=d.players.find(x=>x.id===id);if(!p||p.eliminated||p.chips<=0)continue;assert.equal(p.tableNumber,table.tableNumber);assert.ok(!activeIds.has(id),'active player assigned to two tables');activeIds.add(id);if (p.seat == null) {
   const move = (d.pendingMoves || []).find(candidate => candidate.id === p.pendingMoveId && !candidate.acknowledged);
   assert.ok(move?.kind === 'balance' && move.playerId === p.id && move.toTable === table.tableNumber
     && move.toSeat == null && p.reportOwnerTable == null, 'Only a transfer awaiting the destination hand boundary may lack a seat');
  } else {
   assert.ok(!seats.has(p.seat), 'duplicate active seat');
   seats.add(p.seat);
   assert.ok(p.seat >= 1 && p.seat <= table.capacity);
  }}if(table.status==='closed')assert.equal([...table.playerIds].filter(id=>{const p=d.players.find(x=>x.id===id);return p&&!p.eliminated&&p.chips>0}).length,0)}assert.equal(activeIds.size,active.length);const places=d.players.map(p=>p.finishPlace).filter(Number.isInteger);assert.equal(new Set(places).size,places.length,'duplicate global finish place');for(const move of(d.pendingMoves||[]).filter(m=>!m.acknowledged)){const s=coordinator.sessionState(move.playerToken).session;assert.equal(s.tableNumber,move.toTable);assert.equal(s.seat,move.toSeat)}}

async function expireBoundary(table){if(table.data?.street!=='showdown')return false;table.data.phaseDeadline=Date.now()-1;return table.finishMTTBoundary()}
async function pauseResumeAll(coordinator,tables){if(coordinator.data.status!=='running')return;const now=Date.now(),pause=await responseJson(await coordinator.fetch(jsonRequest('https://tournament/pause',{now})));assert.equal(pause.status,'paused');for(const meta of coordinator.data.tables.filter(t=>t.provisioned&&t.status!=='closed')){const table=tables.instance(meta.tableKey);assert.equal(table.data.paused,true)}const resume=await responseJson(await coordinator.fetch(jsonRequest('https://tournament/resume',{now:now+5000})));assert.equal(resume.status,'running');for(const meta of coordinator.data.tables.filter(t=>t.provisioned&&t.status!=='closed')){const table=tables.instance(meta.tableKey);assert.equal(table.data.paused,false)}}
function engineDebug(tables,coordinator){const active=coordinator.data.players.filter(p=>!p.eliminated&&p.chips>0).map(p=>({id:p.id,chips:p.chips,table:p.tableNumber,seat:p.seat,owner:p.reportOwnerTable,generation:p.ownershipGeneration,pending:p.pendingMoveId})),pending=(coordinator.data.pendingMoves||[]).filter(m=>!m.acknowledged).map(m=>({id:m.id,playerId:m.playerId,from:m.fromTable,to:m.toTable,generation:m.toOwnershipGeneration})),tableStates=coordinator.data.tables.map(meta=>{const child=tables.instance(meta.tableKey).data;return{table:meta.tableNumber,status:meta.status,hand:meta.handNumber,boundary:meta.lastBoundarySequence,generation:meta.reportGeneration,canonicalPlayers:meta.playerIds,child:child?{street:child.street,started:child.started,paused:child.paused,hand:child.handNumber,generation:child.mttReportGeneration,message:child.message,players:child.players.map(p=>({id:p.tournamentPlayerId||p.id,chips:p.chips,generation:p.ownershipGeneration}))}:null}});return JSON.stringify({status:coordinator.data.status,active,pending,tableStates})}

async function runFullEngineTournament(run, world, seed) {
 const random=seed==null?null:seededRandom(seed+run);
 const matrix=process.env.BREAKPOINT_MTT_MATRIX==='1';
 const stack=matrix?[100,250,500,1000,2500,5000,10000,100+Math.floor(random()*9901)][run%8]:STARTING_CHIPS;
 const settings=matrix?{size:2+(run-1)%49,stack,blinds:scaledTournamentBlinds(stack,['standard','deep','turbo'][run%3]),timer:(1+run%1440)*60_000}:
  {size:MTT_MAX_PLAYERS,stack,blinds:BLINDS,timer:1000};
 const {tables}=world,coordinator=await openTournament(run,world,seed!=null,settings);
 assert.equal(coordinator.data.players.length,settings.size);assert.equal(coordinator.data.tables.length,Math.ceil(settings.size/8));if(!matrix)assert.deepEqual(coordinator.data.tables.map(t=>t.playerIds.length),[8,7,7,7,7,7,7]);coordinatorInvariants(coordinator);await pauseResumeAll(coordinator,tables);let hands=0,actions=0,maxPending=0,breakSeen=false,balanceSeen=false;
 for(let cycle=0;cycle<200&&coordinator.data.status!=='finished';cycle++){
  if(cycle===2||cycle===6)await pauseResumeAll(coordinator,tables);
  // Make the global clock race ahead without touching live-hand snapshots. New hands pick up the new level at their own boundary.
  coordinator.data.clock.levelStartedAt-=settings.timer*1.25;
  for(const meta of coordinator.data.tables){if(coordinator.data.status==='finished')break;if(meta.status==='closed')continue;const table=tables.instance(meta.tableKey);await table.load();if(!table.data)continue;
   assert.equal(table.data.tournamentCode, coordinator.data.code, 'Child table dispatched to a different tournament');
   assert.ok(table.data.players.every(player => player.name.startsWith(`R${run} Player `)), 'Foreign player at a child table');
   if(table.data.street==='showdown'){await expireBoundary(table)}else if(table.data.started&&table.data.street!=='finished'){actions+=playHand(table,random,cycle);hands++;await expireBoundary(table)}
   const pending=(coordinator.data.pendingMoves||[]).filter(m=>!m.acknowledged);maxPending=Math.max(maxPending,pending.length);if(pending.some(m=>m.kind==='break'))breakSeen=true;if(pending.some(m=>m.kind==='balance'))balanceSeen=true;coordinatorInvariants(coordinator)
  }
 }
 assert.equal(coordinator.data.status,'finished',`full engine run ${run} did not finish: ${engineDebug(tables,coordinator)}`);
 // Let any destination table consume a final in-flight move notice after the winner is known.
 for(let guard=0;guard<20&&(coordinator.data.pendingMoves||[]).some(m=>!m.acknowledged);guard++)for(const meta of coordinator.data.tables){const table=tables.instance(meta.tableKey);if(table.data?.street==='showdown')await expireBoundary(table)}
 coordinatorInvariants(coordinator);const active=coordinator.data.players.filter(p=>!p.eliminated&&p.chips>0),winner=coordinator.data.players.find(p=>p.finishPlace===1);assert.equal(active.length,1);assert.equal(winner?.id,active[0].id);assert.equal(winner.chips,settings.stack*settings.size);assert.deepEqual(coordinator.data.players.map(p=>p.finishPlace).sort((a,b)=>a-b),Array.from({length:settings.size},(_,i)=>i+1));assert.ok(hands>=Math.ceil(settings.size/8));assert.ok(actions>0);if(settings.size>8){assert.ok(maxPending>0,'simulation never exercised an in-flight table move');assert.ok(breakSeen,'simulation never exercised a table break')}return{hands,actions,maxPending,breakSeen,balanceSeen,size:settings.size}}

const schedule = process.env.BREAKPOINT_MTT_WAVES;
test('complete 50-player tournaments run through PokerTable hands and the coordinator', async () => {
  const seed = schedule ? suppliedSeed() : null;
  if (schedule && process.env.BREAKPOINT_ENGINE_TEST !== '1') {
    throw new Error('Set BREAKPOINT_ENGINE_TEST=1 for a seeded in-process tournament run.');
  }
  if (schedule) console.log('Full engine MTT simulation starting', JSON.stringify({ seed, schedule }));
  const waves = schedule ? schedule.split(',').map(wave => {
    const [concurrency, batches] = wave.split('x');
    return { concurrency: suppliedCount(concurrency, 1, 'Tournament concurrency'), batches: suppliedCount(batches, 1, 'Batches') };
  }) : [{ concurrency: 1, batches: 10 }];
  let run = 0;
  const results = [];
  for (const { concurrency, batches } of waves) {
    const start = performance.now();
    const stats = { concurrency, batches, completed: 0, hands: 0, actions: 0, maxPending: 0, breaks: 0, balances: 0, capacities:{} };
    for (let batch = 0; batch < batches; batch++) {
      const world = makeWorld(seed);
      const completed = await Promise.all(Array.from({ length: concurrency }, () => runFullEngineTournament(++run, world, seed)));
      for (const row of completed) {
        stats.completed++;
        stats.hands += row.hands;
        stats.actions += row.actions;
        stats.maxPending = Math.max(stats.maxPending, row.maxPending);
        stats.breaks += Number(row.breakSeen);
        stats.balances += Number(row.balanceSeen);
        stats.capacities[row.size]=(stats.capacities[row.size]||0)+1;
      }
    }
    assert.equal(stats.breaks, Object.entries(stats.capacities).reduce((sum,[size,count])=>sum+(Number(size)>8?count:0),0));
    results.push({ ...stats, elapsedSeconds: (performance.now() - start) / 1000 });
  }
  console.log('Full engine MTT simulation summary', JSON.stringify({ seed, completed: run, results }));
});
