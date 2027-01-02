import { coinCommand, coinPlacements, coinTerms, commandId, fundedTableConfig, isCoinTier, reportMatchResult } from './coin-tables.js';
import { recordPlayerReturn } from './player-return.js';
import { PRACTICE_BOTS, choosePracticeAction, practiceDecision } from './practice-coach.js';
import { pokerNightJoinError, pokerNightStartError, recordCompletedPokerNight } from './poker-nights.js';
import baseWorker,{PokerTable as BasePokerTable}from'./index.js';
export{TournamentCoordinator}from'./tournament-coordinator.js';
import{secureInt}from'./fairness.js';
import{DEFAULT_BLINDS,normalizeBlindStructure}from'./tournament.js';
import{normalizeTableConfig}from'./table-config.js';
import{abortActiveHand,endTournamentState}from'./end-game.js';
import{showdownExpired,resumeTurnDeadline,resumePhaseDeadline}from'./lifecycle.js';
import{handAwards,knockoutCredits,cleanKnockoutCount}from'./stats.js';
import{actionLogText,completedHandActionLog}from'./action-log.js';
import{settleShowdown,visibleCards,showdownPresentation,revealMuckedHand,confirmMuck}from'./showdown.js';
import{applySettlement,settlementReturnList}from'./settlement.js';
import{handStrengthLabel}from'./poker-eval.js';
import{livePots}from'./live-pots.js';
import{chooseTestBotAction,nextTestBotName}from'./test-bot.js';
import{syncTournamentTable,reportTournamentTable,acknowledgeTournamentMoves,applyTournamentBlinds,reconcileTournamentRoster,tournamentTableReport}from'./mtt-table-link.js';
import{enqueueAccountNotification}from'./account-notifications.js';
import{TIME_BANK_INITIAL_MS,TIME_BANK_CHUNK_MS,normalizeTimeBankMs,spendTimeBank}from'./time-bank.js';
import{createHandReplay,appendReplayStep,cloneHandReplay,rabbitRunout}from'./hand-replay.js';
import{armPostgame as armPostgameWindow,postgameExpired,postgameFields}from'./postgame.js';
import{holdChildRecovery,releaseChildRecovery}from'./tournament-recovery.js';
import{tournamentStub}from'./mtt-table-link.js';
import{createThrowableEvent}from'./throwables.js';
const CHAT_LIMIT=100,SPECTATOR_LIMIT=100,ACTION_LOG_LIMIT=80,CODE_RETRIES=8,MTT_BALANCE_POLL_MS=1000,MTT_SYNC_RETRY_BASE_MS=2000,MTT_SYNC_RETRY_MAX_MS=30000,TURN_REMINDER_AFTER_MS=18000,TURN_REMINDER_MIN_BUFFER_MS=5000,MTT_CONTROL_TYPES=new Set(['start','pause','resume','kick','end','addbot']);
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','cache-control':'no-store'}})}
const NETWORK_RETRY_MS=10_000;
function token(n=20){const a='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let s='';for(let i=0;i<n;i++)s+=a[secureInt(a.length)];return s}
function cleanName(v){return String(v||'').trim().replace(/\s+/g,' ').slice(0,24)}
function cleanMessage(v){return String(v||'').trim().replace(/[\u0000-\u001f\u007f]/g,'').slice(0,280)}
function cleanAvatarUrl(v){const s=String(v||'').trim();return /^https:\/\//i.test(s)?s.slice(0,2048):''}
function botStats(){return{handsPlayed:0,handsWon:0,vpipHands:0,pfrHands:0,biggestPotWon:0,knockouts:0,chipsWon:0}}
export function mttSyncRetryDelay(failures){const n=Math.max(1,Math.trunc(Number(failures)||1)),exponent=Math.min(10,n-1);return Math.min(MTT_SYNC_RETRY_MAX_MS,MTT_SYNC_RETRY_BASE_MS*(2**exponent))}
export function turnReminderDelayMs(turnSeconds=30){const total=Math.max(1000,Math.trunc(Number(turnSeconds)||30)*1000);return Math.min(TURN_REMINDER_AFTER_MS,Math.max(1000,total-TURN_REMINDER_MIN_BUFFER_MS))}
export default{async fetch(req,env){const u=new URL(req.url);
 if(u.pathname==='/api/tables/coin-terms'&&req.method==='GET'){
  try{return json(await coinTerms(env))}catch{return json({available:false},503)}
 }
 if(u.pathname==='/api/health')return json({ok:true,name:'FULL TILT POKER',version:'0.44.0',realtime:'websocket-hibernation',engine:'mtt-idempotent-child-provisioning-safe-hand-boundary-table-moves-synchronized-lifecycle-global-blind-clock-explicit-host-end-strict-table-config-exact-showdown-awards',spectators:'read-only',chat:'realtime',presentation:'animated-table-fx-web-audio'});if(u.pathname==='/api/tables'&&req.method==='POST'){
  const body=await req.json().catch(()=>null);
  const playChip=body?.mode==='play-chip';
  if((!playChip&&(!isCoinTier(body?.coinTier)||!Number.isSafeInteger(body.coinQuote)))||!body?.coinIdentity||
     !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.requestId||''))
   return json({error:'Select a CØIN tier and confirm the buy-in with your NetwØrk account.'},400);
  if(playChip){
   try{
    if((await coinTerms(env)).available!==false)
     return json({error:'Choose a CØIN tier to create a table.'},409);
   }catch{
    return json({error:'Table availability could not be verified. Try again.'},503);
   }
  }
  const mode=playChip?'play-chip':'funded';
  const creationId=await commandId(['create',body.coinIdentity,body.requestId,...(playChip?[mode]:[])]);
  for(let attempt=0;attempt<CODE_RETRIES;attempt++){
   const key=await commandId([creationId,attempt]);
   const code=(Number.parseInt(key.replaceAll('-','').slice(0,12),16)%36**6).toString(36).padStart(6,'0').toUpperCase();
   const stub=env.TABLES.get(env.TABLES.idFromName(code));
   const response=await stub.fetch(new Request(`https://table/${mode}-init`,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({code,creationId,coinIdentity:body.coinIdentity,coinTier:body.coinTier,coinQuote:body.coinQuote,
     accountId:body.accountId,hostName:body.hostName,avatarUrl:body.avatarUrl})}));
   if(response.status!==409)return response;
  }
  return json({error:'Could not allocate a unique table code. Try again.'},503);
 }const m=u.pathname.match(/^\/api\/tables\/([A-Z0-9]{6})\/(spectate|chat|recover|throwable)$/);if(m){const stub=env.TABLES.get(env.TABLES.idFromName(m[1]));return stub.fetch(new Request(`https://table/${m[2]}`,{method:req.method,headers:req.headers,body:req.method==='GET'?undefined:req.body,duplex:req.body?'half':undefined}))}return baseWorker.fetch(req,env)}};
export class PokerTable extends BasePokerTable{
constructor(state,env){super(state,env);this.throwableCooldowns=new Map();this.pokerNightJoinQueue=Promise.resolve()}
async load(){await super.load();if(!this.data)return;this.data.createdAt??=null;this.data.startedAt??=null;this.data.finishedAt??=null;this.data.postgameEndsAt??=null;this.data.postgameExpiredAt??=null;this.data.spectators??=[];this.data.chat??=[];this.data.blindStructure??=DEFAULT_BLINDS.map(x=>[...x]);this.data.actionLog??=[];this.data.mttMoveNotices??={};this.data.accountStatsDirty??=false;this.data.mttBoundaryReportedSequence??=0;this.data.mttSyncFailureCount??=0;this.data.turnSerial??=0;this.data.turnReminderAt??=null;this.data.turnReminderSentSerial??=0;this.data.handReplay??=null;this.data.rabbitCandidate??=null;for(const p of this.data.players){p.accountId=String(p.accountId||'')||null;p.avatarUrl=cleanAvatarUrl(p.avatarUrl);p.sittingOut=!!p.sittingOut;p.timeBankMs=p.testBot?0:normalizeTimeBankMs(p.timeBankMs);p.stats??=botStats();p.stats.chipsWon??=0}}
async syncAccountStats(){const d=this.data;if(!d||!this.env?.ACCOUNTS)return true;const linked=d.players.filter(p=>p.accountId&&!p.testBot);if(!linked.length)return true;const source=this.isMTT()?`tournament:${d.tournamentCode}`:`table:${d.code}`,results=await Promise.allSettled(linked.map(async p=>{const stub=this.env.ACCOUNTS.get(this.env.ACCOUNTS.idFromName(p.accountId)),r=await stub.fetch(new Request('https://account.internal/stats/checkpoint',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({source,stats:{handsPlayed:p.stats?.handsPlayed||0,knockouts:p.stats?.knockouts||0,biggestPot:p.stats?.biggestPotWon||0,chipsWon:p.stats?.chipsWon||0}})}));if(!r.ok){const b=await r.json().catch(()=>({}));throw Error(b.error||`Account stat sync failed with ${r.status}.`)}}));return results.every(r=>r.status==='fulfilled')}
async save(){
 if(this.data)this.data.tableRevision=(this.data.tableRevision||0)+1;
 await super.save();
 const d=this.data;
 if(d?.street==='finished'&&this.networkMatchPending()){
  const now=Date.now(),scheduled=await this.state.storage.getAlarm?.();
  if(scheduled==null||scheduled>now+NETWORK_RETRY_MS)await this.state.storage.setAlarm(now+1000);
 }
 if(this.data?.accountStatsDirty){this.capturePlayerReturn();if(await this.syncAccountStats()){this.data.accountStatsDirty=false;await super.save()}}}
capturePlayerReturn(){
 const d=this.data,at=Number(d?.lastResult?.finishedAt);
 if(!this.env?.GAME_REGISTRY||!this.state.waitUntil||d.practice||!at)return;
 const players=d.handReplay?.players||[], played=new Set(players.map(player=>player.id));
 const accounts=d.players.filter(player=>played.has(player.id)&&!player.testBot&&player.accountId).map(player=>player.accountId);
 const unique=[...new Set(accounts)].sort(),key=Math.floor(at/86400000)+':'+unique.join('|');
 if(unique.length<2||this.lastPlayerReturnKey===key)return;
 this.lastPlayerReturnKey=key;
 this.state.waitUntil(recordPlayerReturn(this.env,unique,at).then(ok=>{
  if(!ok&&this.lastPlayerReturnKey===key)this.lastPlayerReturnKey=null
 }).catch(()=>{if(this.lastPlayerReturnKey===key)this.lastPlayerReturnKey=null}));
}

isMTT(){return!!(this.data?.tournamentCode&&this.data?.tournamentTableNumber)}
armPostgame(now=Date.now()){if(!this.data||this.data.street!=='finished')return null;const endsAt=armPostgameWindow(this.data,now);if(!this.isMTT()&&endsAt>Date.now()&&typeof this.state.storage.setAlarm==='function')this.state.storage.setAlarm(endsAt);return endsAt}
networkMatchPending(){
 const d=this.data,c=d?.coinTable;
 if(c&&!c.finalized)return true;
 return this.env?.CRASHOUT_POKER_PROGRESS==='1'&&!d?.networkMatchReported&&
   !d?.endedByHost&&!d?.practice&&!d?.playChipCreation&&!this.isMTT()&&
   Number.isFinite(d?.finishedAt)&&Date.now()-d.finishedAt<9*60*1000;
}
async finishCoinTable(){
 const d=this.data,c=d?.coinTable;
 if(d?.street!=='finished')return true;
 if(!c||c.finalized){
  if(this.networkMatchPending()){
   try{
    await reportMatchResult(this.env,d);
    d.networkMatchReported=true;
    await super.save();
   }catch{
    await this.state.storage.setAlarm(Date.now()+NETWORK_RETRY_MS);
    return false;
   }
  }
  return true;
 }
 try{
  if(!c.resolution){
   c.resolution=d.endedByHost||Date.now()>=Date.parse(c.deadline)?'cancel':'settle';
   await super.save();
  }
  const action=c.resolution;
  const fields=action==='settle'?{placements:coinPlacements(d.players)}:{};
  const receipt=await coinCommand(this.env,c.match,action,fields);
  c.finalized=receipt.status;
  c.prizes=receipt.placements.map(({place,coin})=>({place,coin}));
  try{await super.save()}catch(error){
   c.finalized=null;
   c.prizes=null;
   throw error;
  }
  this.broadcast();
  return this.finishCoinTable();
 }catch(error){
  if(c.resolution==='settle'&&error.message==='Table cannot settle'&&Date.now()>=Date.parse(c.deadline)){
   c.resolution='cancel';
   await super.save();
  }
  // Use the same command and placement order after a timeout or a Worker restart.
  await this.state.storage.setAlarm(Date.now()+NETWORK_RETRY_MS);
  return false;
 }
}
async expireCoinTable(){
 const d=this.data,c=d?.coinTable;
 if(!c||c.finalized||Date.now()<Date.parse(c.deadline))return false;
 if(d.street!=='finished'){
  endTournamentState(d);
  this.clearTurnClock();
  this.armPostgame(d.endedAt);
  await super.save();
 }
 await this.finishCoinTable();
 this.broadcast();
 return true;
}
async revokePostgameAccess(){if(!this.data||this.isMTT()||!this.env?.ACCOUNTS)return;const ids=new Set([...(this.data.players||[]).map(p=>p.accountId),...(this.data.spectators||[]).map(s=>s.accountId)].filter(Boolean));await Promise.allSettled([...ids].map(async accountId=>{const stub=this.env.ACCOUNTS.get(this.env.ACCOUNTS.idFromName(accountId));await stub.fetch(new Request('https://account.internal/access/invite-revoke',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({kind:'table',code:this.data.code})}))}))}
async syncGameRegistrySnapshot(){if(!this.data||this.data.practice||this.isMTT()||!this.env?.GAME_REGISTRY)return;try{if(this.data.pokerNight&&this.data.street==='finished')await recordCompletedPokerNight(this.env,this.data);const stub=this.env.GAME_REGISTRY.get(this.env.GAME_REGISTRY.idFromName('crashout-games'));await stub.fetch(new Request('https://games.internal/snapshot',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({kind:'table',code:this.data.code,summary:this.adminSummary()})}))}catch(error){console.error('table_registry_snapshot_failed',{code:this.data.code,error:error.message})}}
async expirePostgame(now=Date.now()){const d=this.data;if(!d||d.street!=='finished')return false;if(!d.postgameExpiredAt)d.postgameExpiredAt=Number(now)||Date.now();await this.revokePostgameAccess();await this.syncGameRegistrySnapshot();await super.save();for(const ws of this.state.getWebSockets()){try{ws.send(JSON.stringify({type:'postgame-expired',code:d.code}))}catch{}try{ws.close(4002,'postgame expired')}catch{}}return true}
startTurnClock(){super.startTurnClock();const d=this.data;if(!d?.turnDeadline)return;d.turnSerial=Math.max(0,Math.trunc(Number(d.turnSerial)||0))+1;this.armTurnReminder()}
clearTurnClock(){super.clearTurnClock();if(this.data)this.data.turnReminderAt=null}
useTimeBank(player,now=Date.now()){const d=this.data;if(!player||!d)throw Error('Invalid player session.');if(player.testBot)throw Error('Test bots do not use time bank.');if(player.sittingOut)throw Error('Sit back in before using time bank.');if(!d.started||d.paused||d.street==='showdown'||d.street==='finished')throw Error('Time bank is not available right now.');if(d.players[d.turnIndex]?.id!==player.id)throw Error('Time bank is only available on your turn.');if(player.folded||player.eliminated||player.chips<=0)throw Error('You cannot use time bank from this seat.');if(!d.turnDeadline||now>=Number(d.turnDeadline))throw Error('Your action clock has already expired.');const bank=spendTimeBank(player.timeBankMs,TIME_BANK_CHUNK_MS);if(!bank.spent)throw Error('Your time bank is empty.');player.timeBankMs=bank.remaining;d.turnDeadline=Number(d.turnDeadline)+bank.spent;d.turnReminderAt=null;const reminder=this.armTurnReminder(now);if(!reminder)this.state.storage.setAlarm(d.turnDeadline);this.logAction({type:'timebank',playerId:player.id,text:`${player.name} used ${Math.round(bank.spent/1000)}s of time bank • ${Math.round(bank.remaining/1000)}s left`});return bank}
armTurnReminder(now=Date.now()){const d=this.data,p=d?.players?.[d.turnIndex];if(!d?.started||d.paused||d.street==='showdown'||d.street==='finished'||!d.turnDeadline||!p?.accountId||p.testBot||p.sittingOut){if(d)d.turnReminderAt=null;return null}if(Number(d.turnReminderSentSerial)===Number(d.turnSerial)){d.turnReminderAt=null;return null}if(Number(d.turnDeadline)-now<=TURN_REMINDER_MIN_BUFFER_MS){d.turnReminderAt=null;this.state.storage.setAlarm(d.turnDeadline);return null}const latest=Number(d.turnDeadline)-TURN_REMINDER_MIN_BUFFER_MS,at=Math.min(now+turnReminderDelayMs(d.turnSeconds),latest);if(at>=Number(d.turnDeadline)){d.turnReminderAt=null;return null}d.turnReminderAt=at;this.state.storage.setAlarm(at);return at}
async sendTurnReminderIfDue(now=Date.now()){const d=this.data;if(!d?.turnReminderAt||now<Number(d.turnReminderAt)||!d.turnDeadline||now>=Number(d.turnDeadline)||Number(d.turnReminderSentSerial)===Number(d.turnSerial))return false;const p=d.players?.[d.turnIndex];if(!p?.accountId||p.testBot||p.sittingOut||p.eliminated||p.folded||p.chips<=0){d.turnReminderAt=null;if(d.turnDeadline>now)this.state.storage.setAlarm(d.turnDeadline);return false}d.turnReminderAt=null;const handled=await enqueueAccountNotification(this.env,p.accountId,{id:`turn:${this.isMTT()?d.tournamentCode:d.code}:${d.handNumber||0}:${d.turnSerial}:${p.id}`,kind:'turn-reminder',code:this.isMTT()?d.tournamentCode:d.code,tournamentCode:this.isMTT()?d.tournamentCode:null,tableNumber:this.isMTT()?d.tournamentTableNumber:null,playerId:p.id});if(handled)d.turnReminderSentSerial=d.turnSerial;else if(Number(d.turnDeadline)-now>TURN_REMINDER_MIN_BUFFER_MS+2000)d.turnReminderAt=now+2000;const next=d.turnReminderAt||d.turnDeadline;if(next>now)this.state.storage.setAlarm(next);return handled}
resume(p){super.resume(p);if(this.data?.turnDeadline)this.armTurnReminder();this.driveTestBots()}

async syncMTT(){if(!this.isMTT())return null;const snapshot=await syncTournamentTable(this.env,{tournamentCode:this.data.tournamentCode,tableNumber:this.data.tournamentTableNumber});this.data.tournamentClock=snapshot.clock;this.data.tournamentBreak=snapshot.scheduledBreak||null;this.data.tournamentBreakSchedule=snapshot.breakSchedule||null;this.data.tournamentStatus=snapshot.status||null;return snapshot}
async reportMTT(){if(!this.isMTT())return null;return reportTournamentTable(this.env,{tournamentCode:this.data.tournamentCode,tableNumber:this.data.tournamentTableNumber,...tournamentTableReport(this.data)})}
async acknowledgeMTTMoves(moves){if(!this.isMTT()||!moves?.length)return null;return acknowledgeTournamentMoves(this.env,{tournamentCode:this.data.tournamentCode,tableNumber:this.data.tournamentTableNumber,moves})}
closeMTT(message){const d=this.data;abortActiveHand(d);d.started=false;d.paused=false;d.pausedAt=null;d.turnRemainingMs=null;d.phaseRemainingMs=null;d.mttBoundaryReportedSequence=0;d.mttSyncFailureCount=0;d.street='finished';d.phaseDeadline=null;d.turnDeadline=null;this.state.storage.deleteAlarm();d.message=message}
async provisionMTT(body){
 const snapshot=body?.snapshot,config=body?.config||{},players=snapshot?.players;
 if(!snapshot?.tournamentCode||!snapshot?.tableNumber||!snapshot?.tableKey||!Array.isArray(players)||!players.length)throw Error('Complete tournament table snapshot required.');
 const tournamentCode=String(snapshot.tournamentCode).trim().toUpperCase(),tableNumber=Math.max(1,Math.trunc(Number(snapshot.tableNumber)||1));
 if(this.data){if(!this.isMTT()||this.data.tournamentCode!==tournamentCode||Number(this.data.tournamentTableNumber)!==tableNumber)throw Error('Table is already assigned to another tournament.');if(this.data.started&&this.data.street!=='waiting')return{ok:true,alreadyStarted:true,tableNumber,playerCount:this.data.players.length}}
 else{
  let structure;try{structure=normalizeBlindStructure(config.blindStructure)}catch(e){throw Error(e.message)}
  const first=players[0],init=await this.fetch(new Request('https://table/init',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code:String(config.code||snapshot.tableKey),hostName:first.name,startingChips:Math.max(100,Number(config.startingChips)||2500),blindStructure:structure,blindMinutes:Math.max(1,Number(config.blindMinutes)||10),tournamentCode,tournamentTableNumber:tableNumber})})),j=await init.json().catch(()=>({}));if(!init.ok)throw Error(j.error||`Child table init returned ${init.status}.`)
 }
 this.data.tournamentCode=tournamentCode;this.data.tournamentTableNumber=tableNumber;this.data.tournamentClock=snapshot.clock||null;this.data.mttBoundaryReportedSequence=0;this.data.mttSyncFailureCount=0;applyTournamentBlinds(this.data,snapshot);reconcileTournamentRoster(this.data,snapshot);this.data.started=false;this.data.paused=false;this.data.pausedAt=null;this.data.street='waiting';this.data.turnDeadline=null;this.data.phaseDeadline=null;this.data.board=[];this.data.burned=[];this.data.pot=0;this.data.message='Tournament table ready.';this.state.storage.deleteAlarm();await this.save();this.broadcast();return{ok:true,tableNumber,tableKey:snapshot.tableKey,playerCount:this.data.players.length}
}
async finishMTTBoundary(){
 if(this.mttBoundaryInFlight)return this.mttBoundaryInFlight;
 const work=this.applyMTTBoundary();
 this.mttBoundaryInFlight=work;
 try{return await work}finally{this.mttBoundaryInFlight=null}
}
async applyMTTBoundary(){
 const d=this.data;if(!d||!this.isMTT()||!showdownExpired(d))return false;d.phaseDeadline=null;
 try{
  const boundarySequence=Math.max(0,Math.trunc(Number(d.handNumber)||0)),alreadyReported=boundarySequence>0&&Number(d.mttBoundaryReportedSequence)===boundarySequence;
  let snapshot=alreadyReported?await this.syncMTT():await this.reportMTT();if(!alreadyReported)d.mttBoundaryReportedSequence=boundarySequence;
  if(snapshot.status==='recovering'||snapshot.status==='cancelling')throw Object.assign(Error('Tournament recovery is in progress.'),{status:409});
  applyTournamentBlinds(d,snapshot);let reconciled=reconcileTournamentRoster(d,snapshot);
  if(reconciled.acceptedMoves.length){snapshot=await this.acknowledgeMTTMoves(reconciled.acceptedMoves);applyTournamentBlinds(d,snapshot);reconciled=reconcileTournamentRoster(d,snapshot)}
  d.tournamentClock=snapshot.clock||d.tournamentClock;d.mttSyncFailureCount=0;
  if(snapshot.status==='finished'){const winner=d.players.find(p=>!p.eliminated&&p.chips>0);this.closeMTT(winner?`${winner.name} wins the tournament!`:'Tournament finished.');await this.save();this.broadcast();return true}
  if(snapshot.tableStatus==='closed'){this.closeMTT('Table closed. Remaining players have been moved.');await this.save();this.broadcast();return true}
  if(['paused','break-pending','break'].includes(snapshot.status)){d.paused=true;d.pausedAt=Date.now();d.street='showdown';d.tournamentBreak=snapshot.scheduledBreak||null;d.tournamentBreakSchedule=snapshot.breakSchedule||null;d.tournamentStatus=snapshot.status;d.message=snapshot.status==='break'?'Tournament break.':snapshot.status==='break-pending'?'Break pending • waiting for current hands to finish.':'Tournament paused.';await this.save();this.broadcast();return true}
  if(Number(snapshot.fieldRemaining)>1&&this.active().length<2){d.started=true;d.paused=false;d.street='showdown';d.message='Waiting for tournament table balance.';d.phaseDeadline=Date.now()+MTT_BALANCE_POLL_MS;this.state.storage.setAlarm(d.phaseDeadline);await this.save();this.broadcast();return false}
  d.started=true;d.paused=false;d.mttBoundaryReportedSequence=0;this.newHand();await this.save();this.broadcast();return true;
 }catch(e){d.mttSyncFailureCount=Math.min(20,Math.max(0,Math.trunc(Number(d.mttSyncFailureCount)||0))+1);d.street='showdown';d.message='Tournament state synchronization is pending.';d.phaseDeadline=Date.now()+mttSyncRetryDelay(d.mttSyncFailureCount);this.state.storage.setAlarm(d.phaseDeadline);await this.save();if(d.mttSyncFailureCount===2)this.state.waitUntil?.(this.reportMTTRecovery());this.broadcast();return false}
}
 async reportMTTRecovery(){
  try{
   const d=this.data,stub=tournamentStub(this.env,d.tournamentCode);
   await stub.fetch(new Request('https://tournament/incident',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({table:d.tournamentTableNumber})}));
  }catch{/* The table and the coordinator watchdog can retry after connectivity returns. */}
 }
 async checkMTTAlarmLease(){
  const d=this.data;
  try{
   const stub=tournamentStub(this.env,d.tournamentCode);
   const response=await stub.fetch(new Request('https://tournament/lease',{signal:AbortSignal.timeout(2500)}));
   if(response.ok){
    if(d.mttRecovery?.held&&d.mttRecovery.id==='lease'){await this.reportMTTRecovery();return false}
    return true;
   }
   const data=await response.json().catch(()=>null);
   if(data?.status==='ended'){this.closeMTT('Tournament cancelled.');await this.save();this.broadcast();return false}
   if(data?.incident&&data.incident===d.mttRecovery?.id&&!d.mttRecovery.held)return false;
  }catch{/* Freeze in place before consuming an expired turn or boundary. */}
  if(!d.mttRecovery?.held){holdChildRecovery(d,'lease',Math.min(Date.now(),d.turnDeadline||d.phaseDeadline||Date.now()));await this.save();this.broadcast()}
  return false;
 }
 async recoverMTT(body){
  const d=this.data,{operation,code,number,id,minHand,freezeAt,previousStatus,snapshot}=body;
  if(!this.isMTT()||d.tournamentCode!==code||d.tournamentTableNumber!==number)
   return json({error:'Tournament checkpoint is missing.'},404);
  // Reconciliation between a report and its acknowledgement is allowed to
  // reshape the roster. Validate or fence only after that boundary is stored.
  if(operation==='probe'&&this.mttBoundaryInFlight)return json({ok:true,transition:'boundary'});
  if(operation==='hold'&&this.mttBoundaryInFlight)await this.mttBoundaryInFlight;
  if(operation==='hold'){
   holdChildRecovery(d,id,Math.min(Date.now(),Number(freezeAt)||Date.now()));
   await this.state.storage.deleteAlarm();
   await this.save();
   this.broadcast();
  }
  try{
   // A reported showdown can already have the next roster. The finished hand
   // was checked at settlement, before the roster reconciliation cleared cards.
   const reconciledBoundary=d.street==='showdown'&&d.handNumber>0&&d.pot===0&&
    d.mttBoundaryReportedSequence===d.handNumber&&Number(d.lastResult?.finishedAt)>0&&
    d.players.every(player=>!player.cards?.length&&!player.bet&&!player.contributed);
   if(!Number.isSafeInteger(d.handNumber)||d.handNumber<minHand||
      !Array.isArray(d.players)||!d.players.length&&d.street!=='finished'&&!reconciledBoundary||
      d.players.some(p=>!Number.isSafeInteger(p.chips)||p.chips<0)||
      (d.started&&!['waiting','showdown'].includes(d.street)&&!Number.isSafeInteger(d.turnIndex)))throw Error('Invalid checkpoint');
   if(d.started&&d.street!=='waiting'&&!reconciledBoundary)this.verifyDeck({includeLegacy:true});
  }catch{return json({error:'Tournament checkpoint did not validate.'},422)}
  if(operation==='release'){
   if(!releaseChildRecovery(d,id,Date.now()))return json({error:'Recovery fence is not current.'},409);
   if(previousStatus==='starting'&&!d.started&&d.street==='waiting')await this.controlMTT({type:'start',snapshot});
   else{
    const times=[d.phaseDeadline,d.turnDeadline,d.turnReminderAt].filter(Number.isFinite);
    if(times.length)await this.state.storage.setAlarm(Math.min(...times));
    await this.save();
    this.broadcast();
   }
  }
  return json({ok:true,handNumber:d.handNumber});
 }
async controlMTT(body){
 const d=this.data;if(!this.isMTT())throw Error('Not a tournament child table.');const type=String(body?.type||''),now=Number(body?.now)||Date.now(),snapshot=body?.snapshot;if(snapshot){d.tournamentClock=snapshot.clock||d.tournamentClock;d.tournamentBreak=snapshot.scheduledBreak||null;d.tournamentBreakSchedule=snapshot.breakSchedule||null;d.tournamentStatus=snapshot.status||null}
 if(type==='start'){
  if(d.started&&d.street!=='finished')return{ok:true,status:d.paused?'paused':'running'};
  if(snapshot){applyTournamentBlinds(d,snapshot);reconcileTournamentRoster(d,snapshot);d.tournamentClock=snapshot.clock||null}
  if(this.active().length<2)throw Error('Tournament table needs at least two active players to start.');
  d.started=true;d.paused=false;d.pausedAt=null;d.levelStartedAt=now;d.dealerIndex=secureInt(d.players.length);d.endedByHost=false;d.endedAt=null;d.mttBoundaryReportedSequence=0;d.mttSyncFailureCount=0;this.newHand();
 }else if(type==='pause'){
  if(!d.paused){d.paused=true;d.pausedAt=now;d.turnRemainingMs=d.turnDeadline==null?null:Math.max(0,d.turnDeadline-now);d.phaseRemainingMs=d.phaseDeadline==null?null:Math.max(0,d.phaseDeadline-now);d.turnDeadline=null;d.phaseDeadline=null;this.state.storage.deleteAlarm();d.message=snapshot?.status==='break'?'Tournament break.':'Tournament paused.'}
 }else if(type==='resume'){
  if(!d.started||d.street==='waiting'){if(snapshot){applyTournamentBlinds(d,snapshot);reconcileTournamentRoster(d,snapshot);d.tournamentClock=snapshot.clock||null}if(this.active().length<2)throw Error('Tournament table needs at least two active players to resume.');d.started=true;d.paused=false;d.pausedAt=null;d.levelStartedAt=now;d.dealerIndex=secureInt(d.players.length);d.mttBoundaryReportedSequence=0;d.mttSyncFailureCount=0;this.newHand()}
  else if(d.paused){d.paused=false;d.pausedAt=null;const phase=Number.isFinite(Number(d.phaseRemainingMs))?Math.max(0,Number(d.phaseRemainingMs)):null,turn=Number.isFinite(Number(d.turnRemainingMs))?Math.max(0,Number(d.turnRemainingMs)):null;d.phaseRemainingMs=null;d.turnRemainingMs=null;if(d.street==='showdown'){d.phaseDeadline=resumePhaseDeadline(phase??0,now);this.state.storage.setAlarm(d.phaseDeadline)}else if(turn!=null&&d.started&&d.street!=='finished'){d.turnDeadline=resumeTurnDeadline(turn,now);this.state.storage.setAlarm(d.turnDeadline)}else if(d.started&&d.street!=='finished')this.startTurnClock();d.message=d.street==='showdown'?'Tournament resumed. Finishing hand transition.':`Tournament resumed. ${d.players[d.turnIndex]?.name||'Player'} to act.`}
 }else if(type==='close')this.closeMTT('Tournament table closed.');
 else if(type==='expire-postgame'){d.postgameExpiredAt=now;for(const ws of this.state.getWebSockets()){try{ws.send(JSON.stringify({type:'postgame-expired',code:d.tournamentCode||d.code}))}catch{}try{ws.close(4002,'postgame expired')}catch{}}}
 else throw Error('Unknown tournament table control.');
 if(type==='resume'&&d.turnDeadline)this.armTurnReminder(now);if(type==='resume')this.driveTestBots();await this.save();this.broadcast();return{ok:true,status:d.street==='finished'?'finished':d.paused?'paused':'running',handNumber:d.handNumber||0};
}
async alarm(){await this.load();if(!this.data)return;const d=this.data;
 if(this.isMTT()&&this.env?.TOURNAMENTS&&
   (d.mttRecovery?.id==='lease'&&d.mttRecovery.held||d.started&&!d.paused&&(showdownExpired(d)||d.turnDeadline&&d.turnDeadline<=Date.now()))){
  if(!await this.checkMTTAlarmLease()){if(d.street!=='finished')await this.state.storage.setAlarm(Date.now()+5000);return}
 }
 if(d.street==='finished'&&this.networkMatchPending()&&!await this.finishCoinTable())return;
 if(d.coinTable&&Date.now()>=Date.parse(d.coinTable.deadline)){
  const expiration=this.pokerNightJoinQueue.then(()=>this.expireCoinTable());
  this.pokerNightJoinQueue=expiration.catch(()=>{});
  if(await expiration){await this.syncGameRegistrySnapshot();return}
 }if(!this.isMTT()&&d.street==='finished'&&d.postgameEndsAt){if(postgameExpired(d)){await this.expirePostgame();return}this.state.storage.setAlarm(Number(d.postgameEndsAt));return}if(this.isMTT()&&showdownExpired(d)){await this.finishMTTBoundary();return}let changed=false;if(showdownExpired(d)){d.phaseDeadline=null;this.newHand();changed=true}else if(this.handleTurnTimeout())changed=true;else await this.sendTurnReminderIfDue();if(!this.isMTT()&&this.tickBlinds())changed=true;this.driveTestBots();await this.save();if(d.street==='finished'&&!this.isMTT()){this.armPostgame();await this.save();await this.finishCoinTable();await this.syncGameRegistrySnapshot()}if(changed)this.broadcast()}
viewer(tokenValue){const player=this.data.players.find(p=>p.token===tokenValue);if(player)return{type:'player',id:player.id,name:player.name,token:player.token};const spectator=this.data.spectators?.find(s=>s.token===tokenValue);if(spectator)return{type:'spectator',id:spectator.id,name:spectator.name,token:spectator.token};return null}
createThrowable(sender,targetId,throwableId,now=Date.now()){const event=createThrowableEvent({sender,players:this.data?.players||[],started:!!this.data?.started,street:this.data?.street||'',targetId,throwableId,lastThrownAt:this.throwableCooldowns.get(sender?.id)||0,now,eventId:token(10)});this.throwableCooldowns.set(event.senderId,event.at);return event}
broadcastThrowable(event){for(const ws of this.state.getWebSockets()){try{ws.send(JSON.stringify({type:'throwable',event}))}catch{}}}
logAction(entry){if(!this.data)return;this.data.actionLog??=[];this.data.actionLog.push({id:token(10),at:Date.now(),handNumber:this.data.handNumber||0,street:this.data.street,...entry});this.data.actionLog=this.data.actionLog.slice(-ACTION_LOG_LIMIT)}
captureReplay({type='state',text='',potOverride=null}={}){const d=this.data;if(!d?.handReplay)return;appendReplayStep(d.handReplay,d,{type,text,potOverride})}
beginShowdown(result){const d=this.data;if(!d?.handReplay){d.handReplay=createHandReplay(d);if(d.handReplay){const text=`Hand #${d.handNumber} started • blinds ${d.smallBlind}/${d.bigBlind}${d.ante>0?` • BBA ${d.ante}`:''}`;this.logAction({type:'hand',text});this.captureReplay({type:'hand',text,potOverride:result?.settledPot});this.captureReplay({type:'result',text:result?.summary||'Hand complete',potOverride:result?.settledPot})}}return super.beginShowdown(result)}
recordHand(result){const d=this.data,actionLog=completedHandActionLog(d?.actionLog,d?.handNumber,ACTION_LOG_LIMIT),players=Array.isArray(d?.players)?d.players:[],uncontested=players.length>0&&players.filter(p=>!p.eliminated&&!p.folded&&Array.isArray(p.cards)&&p.cards.length===2).length===1,canRabbit=uncontested&&Array.isArray(d?.board)&&d.board.length<5&&Array.isArray(d?.deck);if(canRabbit){try{d.rabbitCandidate={handNumber:d.handNumber,actualBoardLength:d.board.length,board:rabbitRunout(d.deck,d.board)}}catch{d.rabbitCandidate=null}}else if(d)d.rabbitCandidate=null;const replay=cloneHandReplay(d?.handReplay);return super.recordHand({...result,uncontested,actionLog,replay,...(d.practice&&d.practiceReview?{practiceReview:d.practiceReview}:{})})}
syncShowdownHistory(){const d=this.data,entry=(d.handHistory||[]).find(h=>Number(h.handNumber)===Number(d.handNumber));if(!entry||!d.lastResult)return;const actionLog=completedHandActionLog(d.actionLog,d.handNumber,ACTION_LOG_LIMIT),replay=cloneHandReplay(d.handReplay);entry.revealed=(d.lastResult.revealed||[]).map(r=>({...r,cards:[...(r.cards||[])]}));entry.mucked=(d.lastResult.mucked||[]).map(r=>({...r}));entry.actionLog=actionLog;entry.replay=replay;d.lastResult.actionLog=actionLog;d.lastResult.replay=replay;if(Array.isArray(d.lastResult.rabbitBoard)){entry.rabbitBoard=[...d.lastResult.rabbitBoard];entry.rabbitCards=[...(d.lastResult.rabbitCards||[])];entry.rabbitHuntedBy=d.lastResult.rabbitHuntedBy?{...d.lastResult.rabbitHuntedBy}:null}}
replayHistory(handNumber){const d=this.data,hand=Math.max(0,Math.trunc(Number(handNumber)||0)),entry=(d.handHistory||[]).find(h=>Number(h.handNumber)===hand);if(!entry||!entry.replay?.steps?.length)throw Error('Replay is not available for that hand.');return{...entry,replay:cloneHandReplay(entry.replay),revealed:(entry.revealed||[]).map(r=>({...r,cards:[...(r.cards||[])]})),mucked:(entry.mucked||[]).map(r=>({...r}))}}
rabbitHunt(player){const d=this.data;if(!player)throw Error('Invalid player session.');if(d.street!=='showdown'||!d.lastResult)throw Error('Rabbit Hunt is only available after an uncontested hand.');if(d.phaseDeadline&&Date.now()>=Number(d.phaseDeadline))throw Error('The rabbit window has closed.');if(Array.isArray(d.lastResult.rabbitBoard)&&d.lastResult.rabbitBoard.length===5)return false;const candidate=d.rabbitCandidate;if(!candidate||Number(candidate.handNumber)!==Number(d.handNumber)||!d.lastResult.uncontested)throw Error('Rabbit Hunt is not available for this hand.');const full=[...candidate.board],actual=Math.max(0,Math.min(5,Number(candidate.actualBoardLength)||0));d.lastResult.rabbitBoard=full;d.lastResult.rabbitCards=full.slice(actual);d.lastResult.rabbitHuntedBy={playerId:player.id,name:player.name};this.logAction({type:'rabbit',playerId:player.id,street:'showdown',text:`${player.name} ran the rabbit • hypothetical board only`});this.syncShowdownHistory();return true}
showdownChoice(player,type){const d=this.data;if(!player)throw Error('Invalid player session.');if(d.street!=='showdown'||!d.lastResult)throw Error('Showdown choice is not available right now.');if(d.phaseDeadline&&Date.now()>=Number(d.phaseDeadline))throw Error('The showdown window has closed.');let changed=false;if(type==='showhand'){changed=revealMuckedHand(d.lastResult,player);if(!changed)throw Error('That hand cannot be shown.');this.logAction({type:'showhand',playerId:player.id,street:'showdown',text:`${player.name} showed their hand`})}else if(type==='muck'){changed=confirmMuck(d.lastResult,player);if(!changed)throw Error('That hand is already shown or mucked.');this.logAction({type:'muck',playerId:player.id,street:'showdown',text:`${player.name} mucked`})}else throw Error('Unknown showdown choice.');this.syncShowdownHistory();return changed}
handleTurnTimeout(){const d=this.data;if(!d?.started||d.paused||d.street==='showdown'||!d.turnDeadline||Date.now()<d.turnDeadline)return false;const p=d.players[d.turnIndex];let text='';if(p&&!p.eliminated&&!p.folded&&p.chips>0){const street=d.street,toCall=this.toCall(p);text=`${p.name} timed out and ${toCall===0?'checked':'folded'}`;this.logAction({type:'timeout',playerId:p.id,street,text})}const changed=super.handleTurnTimeout();if(changed){this.captureReplay({type:'timeout',text,potOverride:this.data?.street==='showdown'?this.data?.lastResult?.settledPot:null});if(this.data?.street==='showdown')this.syncShowdownHistory()}return changed}
tickBlinds(){if(this.isMTT())return false;const before=this.data?.blindLevel??0,changed=super.tickBlinds();if(changed&&this.data?.blindLevel!==before)this.logAction({type:'blinds',text:`Blind level advanced • ${this.data.smallBlind}/${this.data.bigBlind} • Level ${this.data.blindLevel+1}`});return changed}
public(tokenValue){const state=super.public(tokenValue),viewer=this.viewer(tokenValue),viewerPlayer=viewer?.type==='player'?this.data.players.find(p=>p.id===viewer.id):null;state.handHistory=(state.handHistory||[]).map(h=>{const{replay,...rest}=h;return{...rest,replayAvailable:!!replay?.steps?.length}});if(state.lastResult){const{replay,...rest}=state.lastResult;state.lastResult={...rest,replayAvailable:!!replay?.steps?.length}}state.players=state.players.map(pub=>{const source=this.data.players.find(p=>p.id===pub.id);return source?{...pub,testBot:!!source.testBot,sittingOut:!!source.sittingOut,timeBankMs:normalizeTimeBankMs(source.timeBankMs,source.testBot?0:TIME_BANK_INITIAL_MS),avatarUrl:cleanAvatarUrl(source.avatarUrl)||null,cards:visibleCards({player:source,viewerToken:tokenValue,street:this.data.street,lastResult:this.data.lastResult})}:pub});return{...state,tableRevision:this.data.tableRevision||0,timeBankChunkMs:TIME_BANK_CHUNK_MS,timeBankInitialMs:TIME_BANK_INITIAL_MS,capacity:this.data.pokerNight||this.data.coinTable?8:9,
   ...(this.data.coinTable?{coinTable:{
     tier:this.data.coinTable.tier,buyIn:this.data.coinTable.buyIn,minPlayers:this.data.coinTable.minPlayers,
     fundedPot:this.data.players.length*this.data.coinTable.buyIn,deadline:this.data.coinTable.deadline,
     finalized:this.data.coinTable.finalized,prizes:this.data.coinTable.prizes
   }}:{}),scheduledStartAt:this.data.pokerNight?.startAt||null,endedByHost:!!this.data.endedByHost,endedAt:this.data.endedAt||null,finishedAt:this.data.finishedAt||null,...postgameFields(this.data),viewer:viewer?{type:viewer.type,id:viewer.id,name:viewer.name}:null,handStrength:viewerPlayer?handStrengthLabel([...(viewerPlayer.cards||[]),...(this.data.board||[])]):'',livePots:livePots(this.data.players),spectatorCount:this.data.spectators?.length||0,chat:(this.data.chat||[]).slice(-CHAT_LIMIT),blindStructure:(this.data.blindStructure||DEFAULT_BLINDS).map(x=>[...x]),actionLog:(this.data.actionLog||[]).slice(-40),tournamentCode:this.data.tournamentCode||null,tournamentTableNumber:this.data.tournamentTableNumber||null,tournamentClock:this.data.tournamentClock||null,tournamentBreak:this.data.tournamentBreak||null,tournamentBreakSchedule:this.data.tournamentBreakSchedule||null,tournamentStatus:this.data.tournamentStatus||null,tableMove:this.data.mttMoveNotices?.[tokenValue]||null}}
newHand(){const oldHand=this.data?.handNumber||0;if(this.data){this.data.rabbitCandidate=null;this.data.handReplay=null;this.data.actionLog=[];this.data.practiceReview=null}super.newHand();if(this.data?.handNumber!==oldHand){this.data.mttBoundaryReportedSequence=0;this.data.handReplay??=createHandReplay(this.data);const hasStart=(this.data.actionLog||[]).some(x=>x.type==='hand'&&Number(x.handNumber)===Number(this.data.handNumber));if(!hasStart){const text=`Hand #${this.data.handNumber} started • blinds ${this.data.smallBlind}/${this.data.bigBlind}${this.data.ante>0?` • BBA ${this.data.ante}`:''}`;this.logAction({type:'hand',text});this.captureReplay({type:'hand',text,potOverride:this.data?.street==='showdown'?this.data?.lastResult?.settledPot:null})}if(this.data.street==='showdown')this.syncShowdownHistory();if(this.data.street==='finished'){this.data.finishedAt??=Date.now();this.armPostgame(this.data.finishedAt)}this.driveTestBots()}}
actOne(p,type,amount){const d=this.data,snapshot={type,name:p.name,beforeBet:p.bet,beforeChips:p.chips,currentBet:this.betToMatch(),amount},street=d.street;super.act(p,type,amount);const text=actionLogText(snapshot);if(text)this.logAction({type,text,playerId:p.id,street});this.captureReplay({type,text,potOverride:d.street==='showdown'?d.lastResult?.settledPot:null});if(d.street==='showdown')this.syncShowdownHistory()}
act(p,type,amount){
 if(p?.sittingOut)throw Error('Sit back in before acting.');
 const d=this.data,review=d.practice&&p&&!p.testBot?practiceDecision({type,toCall:this.toCall(p),pot:d.pot,chips:p.chips,street:d.street}):null;
 const previous=d.practiceReview;
 if(review)d.practiceReview=review;
 try{this.actOne(p,type,amount)}catch(error){d.practiceReview=previous;throw error}
 this.driveTestBots()
}
pause(player){
 super.pause(player);
 if(this.data.coinTable)this.state.storage.setAlarm(Date.parse(this.data.coinTable.deadline));
}
start(p){const blocked=pokerNightStartError(this.data.pokerNight,this.data.players);if(blocked)throw Error(blocked);super.start(p);this.data.endedByHost=false;this.data.endedAt=null;this.data.startedAt??=Date.now();this.driveTestBots()}
driveTestBots(){const d=this.data;if(!d?.started||d.paused||d.street==='showdown'||d.street==='finished')return;for(let guard=0;guard<60;guard++){const p=d.players[d.turnIndex];if(!p||p.eliminated||p.folded||p.chips<=0||d.street==='showdown'||d.street==='finished')break;if(p.sittingOut&&!p.testBot){const street=d.street,name=p.name,text=`${name} sat out — auto-folded`;this.logAction({type:'sitout',playerId:p.id,street,text});super.act(p,'fold',0);this.captureReplay({type:'sitout',text,potOverride:d.street==='showdown'?d.lastResult?.settledPot:null});if(d.street==='showdown')this.syncShowdownHistory();continue}if(!p.testBot)break;const currentBet=this.betToMatch(),toCall=this.toCall(p),raiseOpen=this.raiseIsOpen(p),hasOpponent=this.hasRaiseOpponent(p),canRaise=hasOpponent&&raiseOpen&&p.bet+p.chips>currentBet,canAllIn=p.bet+p.chips<=currentBet||(hasOpponent&&raiseOpen),inputs={toCall,canRaise,canAllIn,raiseTo:currentBet+d.minRaise,chips:p.chips},choice=d.practice?choosePracticeAction({...inputs,style:p.practiceStyle||PRACTICE_BOTS.find(bot=>bot.name===p.name)?.style,hole:p.cards,board:d.board,pot:d.pot}):chooseTestBotAction(inputs);this.actOne(p,choice.type,choice.amount||0)}}
addTestBot(host){const d=this.data;if(!host?.host)throw Error('Host only.');if(d.pokerNight||d.coinTable)throw Error('This table uses player seats.');if(d.started)throw Error('Test bots can only be added before the tournament starts.');if(d.players.length>=9)throw Error('Table is full.');const name=nextTestBotName(d.players),p={id:token(12),token:token(20),name,chips:d.startingChips,bet:0,contributed:0,host:false,testBot:true,accountId:null,timeBankMs:0,folded:false,eliminated:false,finishPlace:null,cards:[],stats:botStats(),handStartChips:0,vpipThisHand:false,pfrThisHand:false};d.players.push(p);d.message=`${name} test bot joined the table.`;return p}
showdown(){const d=this.data;this.clearTurnClock();this.verifyDeck();const settlement=settleShowdown({players:d.players,board:d.board,dealerIndex:d.dealerIndex,pot:d.pot}),presentation=showdownPresentation(d.players,settlement.pots);applySettlement(d.players,settlement);const fairness=this.fairnessSnapshot(),awardList=[...settlement.awards].map(([playerId,amount])=>({playerId,amount,name:d.players.find(p=>p.id===playerId)?.name||''})),returnList=settlementReturnList(d.players,settlement.returns),summaryParts=settlement.pots.map((p,i)=>`${settlement.pots.length>1?`Pot ${i+1}: `:''}${p.winners.join(' & ')} won ${p.amount.toLocaleString()}`);for(const r of returnList)summaryParts.push(`${r.name} had ${r.amount.toLocaleString()} uncalled returned`);const result={summary:summaryParts.join(' • '),board:[...d.board],...presentation,pots:settlement.pots,awards:awardList,returns:returnList,settledPot:settlement.total,contestedPot:settlement.contestedTotal,returnedTotal:settlement.returnedTotal,fairness};d.pot=0;this.beginShowdown(result)}
finalizeStats(result){const d=this.data,{winnings,biggestPot}=handAwards(result.pots||[]);for(const p of d.players){if(p.vpipThisHand)p.stats.vpipHands++;if(p.pfrThisHand)p.stats.pfrHands++;const won=winnings.get(p.id)||0;if(won>0){p.stats.handsWon++;p.stats.biggestPotWon=Math.max(p.stats.biggestPotWon,biggestPot.get(p.id)||0);p.stats.chipsWon=(p.stats.chipsWon||0)+won}}const busted=d.players.filter(p=>!p.eliminated&&p.chips<=0);if(busted.length){const ordered=[...busted].sort((a,b)=>(b.handStartChips||0)-(a.handStartChips||0)||d.players.indexOf(a)-d.players.indexOf(b));if(this.isMTT())ordered.forEach(p=>{p.eliminated=true;p.finishPlace=null});else{const survivors=d.players.filter(p=>!p.eliminated&&p.chips>0).length;ordered.forEach((p,i)=>{p.finishPlace=survivors+i+1;p.eliminated=true;d.placements.push({playerId:p.id,name:p.name,place:p.finishPlace,handNumber:d.handNumber})})}const credits=knockoutCredits(result.pots||[],busted.map(p=>p.id));for(const[wid,credit]of credits){const winner=d.players.find(x=>x.id===wid);if(winner)winner.stats.knockouts=cleanKnockoutCount((winner.stats.knockouts||0)+credit)}}result.knockouts=busted.map(p=>({name:p.name,place:p.finishPlace}));d.accountStatsDirty=true}
adminSummary(){const d=this.data;if(!d)throw Error('Table not found.');const state=this.public(''),status=d.street==='finished'?(d.endedByHost?'ended':'finished'):d.paused?'paused':d.started?'running':'lobby',sourceById=new Map(d.players.map(p=>[p.id,p])),players=(state.players||[]).map(p=>({...p,accountId:sourceById.get(p.id)?.accountId||null})),host=d.players.find(p=>p.host&&!p.testBot)||null,stats=this.tournamentStats(),winnerRow=stats.find(p=>Number(p.finishPlace)===1)||(status==='finished'?stats.find(p=>!p.eliminated&&Number(p.chips)>0):null),lastAction=(d.actionLog||[]).at(-1),lastHand=(d.handHistory||[])[0];return{...state,kind:'table',status,hostName:host?.name||null,hostAccountId:host?.accountId||null,createdAt:d.createdAt||null,startedAt:d.startedAt||d.levelStartedAt||null,finishedAt:d.finishedAt||null,endedAt:d.endedAt||null,...postgameFields(d),lastActivityAt:Number(d.endedAt||d.finishedAt||lastAction?.at||lastHand?.finishedAt||d.startedAt||d.createdAt)||null,playerCount:d.players.filter(p=>!p.testBot).length,capacity:d.pokerNight||d.coinTable?8:9,players,winner:winnerRow?{id:winnerRow.id,name:winnerRow.name,chips:winnerRow.chips}:null}}
async joinTable(req){if(this.data.street==='finished')return json({error:'This game is complete. New seats are closed.'},409);const b=await req.clone().json();
 if(this.data.coinTable){
  const table=this.data.coinTable;
  if(!b.coinIdentity)return json({error:'Use your NetwØrk account to join this CØIN table.'},403);
  const seated=this.data.players.find(p=>p.coinIdentity===b.coinIdentity);
  if(seated)return json({code:this.data.code,token:seated.token});
  if(Date.now()>=Date.parse(table.deadline))return json({error:'This table has expired.'},410);
  if(this.data.started)return json({error:'This table is already in progress.'},409);
  if(this.data.players.length>=8)return json({error:'This table is full.'},409);
  const name=cleanName(b.name);
  if(!name||this.data.players.some(p=>p.name.toLowerCase()===name.toLowerCase()))
    return json({error:'Choose a distinct display name before joining.'},409);
  if(b.coinQuote!==table.buyIn)return json({error:'Confirm the CØIN buy-in.'},409);
  try{await coinCommand(this.env,table.match,'reserve',{player:b.coinIdentity,quote:b.coinQuote})}
  catch(error){return json({error:error.message},error.retryable?503:409)}
 }
 if(this.data.pokerNight){
  const seated=this.data.players.find(p=>p.accountId&&p.accountId===b.accountId);
  if(seated)return json({code:this.data.code,token:seated.token});
  const blocked=pokerNightJoinError(this.data.pokerNight,this.data.players,b.accountId);if(blocked)return json({error:blocked},409);
 }
 const d=this.data;
 const beforeHumans=d.players.filter(p=>!p.testBot&&!p.eliminated).length;
 let joined,response;
 try{
  response=await super.fetch(req,{seat:p=>{
   joined=p;
   p.coinIdentity=b.coinIdentity||null;
   p.accountId=String(b.accountId||'')||null;
   p.avatarUrl=cleanAvatarUrl(b.avatarUrl);
   p.timeBankMs=normalizeTimeBankMs(p.timeBankMs);
   p.stats.chipsWon??=0;
  }});
 }catch(error){
  if(d.coinTable)this.data=null;
  throw error;
 }
 if(!response.ok&&d.coinTable)
  await coinCommand(this.env,d.coinTable.match,'withdraw',{player:b.coinIdentity}).catch(()=>{});
 if(response.ok&&joined&&!this.isMTT()){
  const host=d.players.find(p=>p.host&&!p.testBot);
  const humanCount=d.players.filter(p=>!p.testBot&&!p.eliminated).length;
  const minimum=d.coinTable?.minPlayers||2;
  if(host?.accountId&&joined.id!==host.id){
   const ready=beforeHumans<minimum&&humanCount>=minimum;
   const event=ready?{id:`table-ready:${d.code}:${joined.id}`,kind:'table-ready',code:d.code,playerCount:humanCount}
    :{id:`player-joined:${d.code}:${joined.id}`,kind:'player-joined',code:d.code,playerName:joined.name,playerCount:humanCount};
   await enqueueAccountNotification(this.env,host.accountId,event);
  }
 }
 return response;
}
async practiceSession(req){
 const seat=await req.json();
 if(this.data?.street==='finished'){
  await this.state.storage.deleteAlarm();
  await this.state.storage.delete('game');
  this.data=null;
 }
 if(!this.data){
  const response=await this.fetch(new Request('https://table/init',{
   method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify({code:'PRACTC',hostName:seat.name,startingChips:2500,blindMinutes:10})
  }));
  if(!response.ok)return response;
 }
 const host=this.data.players[0];
 if(!this.data.started){
  this.data.practice=true;
  host.avatarUrl=cleanAvatarUrl(seat.avatarUrl);
  for(const bot of PRACTICE_BOTS){const player=this.addTestBot(host);player.name=bot.name;player.practiceStyle=bot.style}
  this.start(host);
  await this.save();
 }
 return json({token:host.token,practice:true});
}
async initializeTable(req,{funded=false,playChip=false}={}){
 const b=await req.json();
 let terms, config, match;
 if(funded){
  match=b.creationId;
  if(this.data){
   const existing=this.data.coinTable;
   if(existing?.match!==match)return json({error:'Table already exists.'},409);
   if(existing.tier!==b.coinTier||existing.buyIn!==b.coinQuote||existing.finalized||
      this.data.street==='finished'||Date.now()>=Date.parse(existing.deadline))
    return json({error:'This creation request has already been used.'},422);
   const host=this.data.players.find(player=>player.host&&player.coinIdentity===b.coinIdentity);
   return host?json({code:this.data.code,token:host.token}):json({error:'Table already exists.'},409);
  }
  if(!isCoinTier(b.coinTier)||!b.coinIdentity||!Number.isSafeInteger(b.coinQuote)||!match)
   return json({error:'A NetwØrk account and confirmed CØIN buy-in are required.'},400);
  try{
   terms=await coinCommand(this.env,match,'open',{tier:b.coinTier});
   if(terms.buy_in!==b.coinQuote)throw new Error('Buy-in changed. Reopen the table creator.');
   config=fundedTableConfig(b.coinTier,terms.buy_in,this.env);
   await coinCommand(this.env,match,'reserve',{player:b.coinIdentity,quote:b.coinQuote});
  }catch(error){
   // A lost reserve response may already have committed. The same creation
   // request replays the original receipt and never charges a second buy-in.
   if(error.retryable)return json({error:error.message},503);
   await coinCommand(this.env,match,'cancel').catch(()=>{});
   return json({error:error.message},422);
  }
 }else{
  if(playChip&&this.data){
   if(this.data.playChipCreation!==b.creationId)return json({error:'Table already exists.'},409);
   if(this.data.street==='finished')return json({error:'This creation request has already been used.'},422);
   const host=this.data.players.find(player=>player.host&&player.accountId===b.accountId);
   return host?json({code:this.data.code,token:host.token}):json({error:'Table already exists.'},409);
  }
  if(this.data?.pokerNight&&this.data.pokerNight.id===b.pokerNight?.id&&this.data.players[0]?.accountId===b.accountId)
   return json({code:this.data.code});
  try{config={...normalizeTableConfig(b),blindStructure:normalizeBlindStructure(b.blindStructure)}}
  catch(error){return json({error:error.message},400)}
 }
 const input=new Request('https://table/init',{method:'POST',body:JSON.stringify({...b,...config})});
 const initialize=(data,host)=>{
  if(terms){
   data.coinTable={match,tier:b.coinTier,buyIn:terms.buy_in,minPlayers:terms.min_players,deadline:terms.deadline};
   data.startingChips=host.chips=config.startingChips;
  }
  if(playChip)data.playChipCreation=b.creationId;
  data.blindStructure=config.blindStructure;
  [data.smallBlind,data.bigBlind]=config.blindStructure[0];
  data.minRaise=data.bigBlind;
  data.actionLog=[];
  data.tournamentCode=String(b.tournamentCode||'').trim().toUpperCase()||null;
  data.tournamentTableNumber=data.tournamentCode?Math.max(1,Math.trunc(Number(b.tournamentTableNumber)||1)):null;
  data.pokerNight=b.pokerNight||null;
  data.createdAt=Date.now();
  host.accountId=String(b.accountId||'')||null;
  host.coinIdentity=b.coinIdentity||null;
  host.avatarUrl=cleanAvatarUrl(b.avatarUrl);
  host.timeBankMs=normalizeTimeBankMs(host.timeBankMs);
  host.stats.chipsWon??=0;
  if(data.tournamentCode)host.host=false;
 };
 try{
  if(terms)await this.state.storage.setAlarm(Date.parse(terms.deadline));
  const response=await super.fetch(input,{initialize});
  if(!response.ok&&terms)await coinCommand(this.env,match,'cancel').catch(()=>{});
  return response;
 }catch(error){
  this.data=null; // A replay reloads any committed room before deciding whether to retry.
  throw error;
 }
}
async fetch(req){
 await this.load();const u=new URL(req.url);if(u.pathname==='/practice-session'&&req.method==='POST')return this.practiceSession(req);if(u.pathname==='/admin-summary'&&req.method==='GET')return this.data?json(this.adminSummary()):json({error:'Table not found.'},404);if(u.pathname==='/access-exists'&&req.method==='GET'){if(!this.data)return json({error:'Table not found.'},404);if(this.data.street==='finished')return json({error:'This game is complete and no longer accepts new access.',postgameEndsAt:this.data.postgameEndsAt||null},410);return json({ok:true,kind:'table',code:this.data.code,started:!!this.data.started})}if(!this.data&&u.pathname!=='/init'&&u.pathname!=='/funded-init'&&u.pathname!=='/play-chip-init'&&u.pathname!=='/mtt/provision')return json({error:'Table not found.'},404);if(this.data&&postgameExpired(this.data)&&u.pathname!=='/mtt/control'){if(!this.data.postgameExpiredAt)await this.expirePostgame();return json({error:'This game has closed. Return to the PØker lobby.',postgameExpired:true},410)}
 if(u.pathname==='/mtt/provision'&&req.method==='POST'){try{return json(await this.provisionMTT(await req.json()),201)}catch(e){return json({error:e.message},409)}}
 if(['/funded-init','/play-chip-init'].includes(u.pathname)&&req.method==='POST'){
  const pending=this.pokerNightJoinQueue.then(async()=>{await this.load();return this.initializeTable(req,{funded:u.pathname==='/funded-init',playChip:u.pathname==='/play-chip-init'})});
  this.pokerNightJoinQueue=pending.catch(()=>{});
  return pending;
 }
 if(u.pathname==='/init'&&req.method==='POST')return this.initializeTable(req);
 if(u.pathname==='/recover'&&req.method==='POST'){const b=await req.json().catch(()=>({})),accountId=String(b.accountId||'');if(!accountId)return json({error:'Account id required.'},400);const p=this.data.players.find(x=>!x.testBot&&x.accountId===accountId);if(!p)return json({error:'No player seat is linked to this account.'},404);return json({code:this.data.code,token:p.token,playerId:p.id,host:!!p.host,finished:this.data.street==='finished'})}
 if(u.pathname==='/admin-control'&&req.method==='POST'){if(this.isMTT())return json({error:'Tournament child tables are controlled by the tournament coordinator.'},403);const b=await req.json().catch(()=>({})),action=String(b.action||'').toLowerCase(),host=this.data.players.find(p=>p.host&&!p.testBot);if(!host)return json({error:'Host seat unavailable.'},409);try{if(action==='pause')this.pause(host);else if(action==='resume')this.resume(host);else if(action==='end'){endTournamentState(this.data);this.clearTurnClock();this.armPostgame(this.data.endedAt);this.logAction({type:'admin-end',text:'Game ended by Crashout owner console.'})}else return json({error:'Action must be pause, resume, or end.'},400);await this.save();if(action==='end'){await this.finishCoinTable();await this.syncGameRegistrySnapshot()}this.broadcast();return json(this.adminSummary())}catch(e){return json({error:e.message},409)}}
 if(u.pathname==='/mtt/control'&&req.method==='POST'){if(!this.isMTT())return json({error:'Not a tournament child table.'},403);try{return json(await this.controlMTT(await req.json()))}catch(e){return json({error:e.message},400)}}
 if(u.pathname==='/mtt/recovery'&&req.method==='POST')return this.recoverMTT(await req.json());
 if(u.pathname==='/join'&&req.method==='POST'){
  if(!this.data.pokerNight&&!this.data.coinTable)return this.joinTable(req);
  const joining=this.pokerNightJoinQueue.then(async()=>{await this.load();return this.joinTable(req)});
  this.pokerNightJoinQueue=joining.catch(()=>{});
  return joining
 }
 if(this.data.coinTable&&u.pathname==='/action'&&req.method==='POST'){
  const b=await req.clone().json(),d=this.data,c=d.coinTable;
  if(b.type!=='replay'){
   const actor=d.players.find(p=>p.token===b.token&&p.coinIdentity===b.coinIdentity);
   if(!actor)return json({error:'Sign in to the NetwØrk account funding this seat.'},403);
  }
  if(['pause','end'].includes(b.type))return json({error:'Funded games run to completion.'},409);
  if(['start','kick','cancelCoin','withdrawCoin'].includes(b.type)){
   const caller=d.players.find(p=>p.token===b.token);
   if((b.type!=='withdrawCoin'&&!caller.host)||(b.type==='withdrawCoin'&&caller.host))
     return json({error:'This seat cannot perform that action.'},403);
   const pending=this.pokerNightJoinQueue.then(async()=>{
    if(d.started||d.street!=='waiting')return json({error:'This table has already started or closed.'},409);
    if(Date.now()>=Date.parse(c.deadline))return json({error:'This table has expired.'},410);
    if(!d.players.includes(caller))return json({error:'The funded seat is closed.'},409);
    try{
     if(b.type==='start'){
      const receipt=await coinCommand(this.env,c.match,'start',{players:d.players.map(p=>p.coinIdentity)});
      c.deadline=receipt.deadline;
      this.start(caller);
     }else if(b.type==='kick'||b.type==='withdrawCoin'){
      const target=b.type==='withdrawCoin'?caller:d.players.find(p=>p.id===b.targetId&&!p.host);
      if(!target)return json({error:'Player not found.'},404);
      await coinCommand(this.env,c.match,'withdraw',{player:target.coinIdentity});
      this.kick(d.players.find(p=>p.host),target.id);
     }else{
      endTournamentState(d);
      d.endedByHost=true;
      this.armPostgame(d.endedAt);
     }
     await this.save();
     if(b.type==='cancelCoin')await this.syncGameRegistrySnapshot();
     if(b.type==='cancelCoin'&&!await this.finishCoinTable())return json({error:'Refund pending. Check back shortly.'},503);
     this.broadcast();
     return json(this.public(b.token));
    }catch(error){return json({error:error.message},409)}
   });
   this.pokerNightJoinQueue=pending.catch(()=>{});
   return pending;
  }
 }
 if(this.isMTT()&&showdownExpired(this.data))await this.finishMTTBoundary();
 if(u.pathname==='/action'&&req.method==='POST'){const b=await req.clone().json();if(String(b.type||'')==='profile'){const player=this.data.players.find(p=>p.token===b.token);if(!player)return json({error:'Invalid player session.'},403);player.avatarUrl=cleanAvatarUrl(b.avatarUrl);if(b.displayName)player.name=cleanName(b.displayName)||player.name;await this.save();this.broadcast();return json(this.public(b.token))}if(this.data.street==='finished'&&String(b.type||'')!=='replay')return json({error:'This game is complete. Postgame is read-only.'},409);if(this.isMTT()&&MTT_CONTROL_TYPES.has(String(b.type||'')))return json({error:'Tournament controls belong to the coordinator.'},403);if(b.type==='replay'){const viewer=this.viewer(String(b.token||''));if(!viewer)return json({error:'Invalid table session.'},403);try{return json({hand:this.replayHistory(b.handNumber)})}catch(e){return json({error:e.message},404)}}if(b.type==='rabbit'){const player=this.data.players.find(p=>p.token===b.token);try{this.rabbitHunt(player);await this.save();this.broadcast();return json(this.public(b.token))}catch(e){return json({error:e.message},400)}}if(b.type==='showhand'||b.type==='muck'){const player=this.data.players.find(p=>p.token===b.token);try{this.showdownChoice(player,b.type);await this.save();this.broadcast();return json(this.public(b.token))}catch(e){return json({error:e.message},400)}}if(b.type==='timebank'){const player=this.data.players.find(p=>p.token===b.token);try{this.useTimeBank(player);await this.save();this.broadcast();return json(this.public(b.token))}catch(e){return json({error:e.message},400)}}if(b.type==='sitout'||b.type==='sitin'){const player=this.data.players.find(p=>p.token===b.token);if(!player)return json({error:'Invalid player session.'},403);if(player.testBot||player.eliminated||player.chips<=0)return json({error:'That seat cannot change sit-out status.'},400);const sittingOut=b.type==='sitout';if(player.sittingOut!==sittingOut){player.sittingOut=sittingOut;this.logAction({type:'sitout',playerId:player.id,text:sittingOut?`${player.name} is sitting out.`:`${player.name} sat back in.`});if(sittingOut&&this.data.started&&!this.data.paused&&this.data.street!=='showdown'&&this.data.players[this.data.turnIndex]?.id===player.id)this.driveTestBots();await this.save();this.broadcast()}return json(this.public(b.token))}if(b.type==='end'){const host=this.data.players.find(p=>p.token===b.token);if(!host)return json({error:'Invalid player session.'},403);if(!host.host)return json({error:'Host only.'},400);if(!this.data.started&&this.data.street!=='showdown')return json({error:'Game is not running.'},400);endTournamentState(this.data);this.clearTurnClock();this.armPostgame(this.data.endedAt);this.logAction({type:'end',text:this.data.message});await this.save();await this.finishCoinTable();await this.syncGameRegistrySnapshot();this.broadcast();return json(this.public(b.token))}if(b.type==='addbot'){const host=this.data.players.find(p=>p.token===b.token);try{this.addTestBot(host);await this.save();this.broadcast();return json(this.public(b.token))}catch(e){return json({error:e.message},400)}}}
 if(u.pathname==='/spectate'&&req.method==='POST'){if(this.data.street==='finished')return json({error:'This game is complete. The rail is closed to new spectators.'},409);const b=await req.json(),name=cleanName(b.name);if(!name)return json({error:'Display name required.'},400);if((this.data.spectators?.length||0)>=SPECTATOR_LIMIT)return json({error:'Spectator room is full.'},409);if(this.data.players.some(p=>p.name.toLowerCase()===name.toLowerCase())||this.data.spectators.some(s=>s.name.toLowerCase()===name.toLowerCase()))return json({error:'That display name is already in use.'},409);const s={id:token(12),token:token(20),name,accountId:String(b.accountId||'')||null,joinedAt:Date.now()};this.data.spectators.push(s);this.data.chat.push({id:token(10),type:'system',name:'TABLE',message:`${name} is watching.`,at:Date.now()});this.data.chat=this.data.chat.slice(-CHAT_LIMIT);await this.save();this.broadcast();return json({code:this.data.code,token:s.token,viewer:'spectator'})}
 if(u.pathname==='/throwable'&&req.method==='POST'){const b=await req.json().catch(()=>({})),sender=this.data.players.find(p=>p.token===String(b.token||''));try{const event=this.createThrowable(sender,b.targetId,b.throwableId);this.broadcastThrowable(event);return json({ok:true,event})}catch(e){return json({error:e.message},e.status||400)}}
 if(u.pathname==='/chat'&&req.method==='POST'){const b=await req.json(),viewer=this.viewer(String(b.token||''));if(!viewer)return json({error:'Invalid table session.'},403);const message=cleanMessage(b.message);if(!message)return json({error:'Message required.'},400);const now=Date.now(),last=(this.data.chat||[]).filter(m=>m.senderId===viewer.id).at(-1);if(last&&now-last.at<700)return json({error:'Slow down.'},429);this.data.chat.push({id:token(10),type:'message',senderId:viewer.id,viewerType:viewer.type,name:viewer.name,message,at:now});this.data.chat=this.data.chat.slice(-CHAT_LIMIT);await this.save();this.broadcast();return json({ok:true})}
 if(u.pathname==='/websocket'&&!this.viewer(u.searchParams.get('token')||''))return json({error:'Invalid table session.'},403);
 return super.fetch(req)
}
webSocketError(ws){try{ws.close(1011,'socket error')}catch{}}
}
