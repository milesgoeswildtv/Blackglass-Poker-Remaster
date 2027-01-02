import{initialAssignments,MTT_MAX_PLAYERS,MTT_TABLE_CAPACITY,MTT_MAX_TABLES}from'./mtt.js';
import{createTournamentClock,tournamentClockState,blindsForNewHand,pauseTournamentClock,resumeTournamentClock}from'./tournament-clock.js';
import{tournamentTableKey,childTablePayload}from'./mtt-provision.js';
import{nextTournamentMove,planTableBreak,movePlayer}from'./mtt-moves.js';
import{validateBoundaryHeader,validateCompleteRoster,validateNextBigBlind,assertBoundaryChipConservation,eliminationEvent,recomputeEliminationPlaces}from'./mtt-protocol.js';
import{sendTelegramTournamentNotification}from'./telegram-notifications.js';
import{enqueueAccountNotification}from'./account-notifications.js';
import{TIME_BANK_INITIAL_MS,normalizeTimeBankMs}from'./time-bank.js';
import{normalizeBreakSchedule,scheduleFirstBreak,scheduledBreakDue,shiftScheduledBreak,nextScheduledBreak,breakCountdown}from'./tournament-breaks.js';
import{POSTGAME_WINDOW_MS,armPostgame as armPostgameWindow,postgameExpired,postgameFields}from'./postgame.js';
import{validPayout}from'../shared/tournament-terms.js';
import{coinTerms,commandId,tournamentCoinCommand}from'./coin-tables.js';
import{netMember,tournamentFinance,verifySettlement}from'./tournament-funding.js';
import{TOURNAMENT_WATCHDOG_MS,advanceTournamentRecovery,beginTournamentRecovery,canApproveRecoveryCancel,probeRecoveryTables,recoveryDeadline,recoveryView}from'./tournament-recovery.js';

const KEY='tournament';
const FUNDING_RETRY_MS=5000;
const REGISTRATION_BATCH=24;
const REGISTRATION_WINDOW_MS=12;
const FUNDING_MAX_ATTEMPTS=8;
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','cache-control':'no-store'}})}
function cleanName(v){return String(v||'').trim().replace(/\s+/g,' ').slice(0,24)}
function cleanAvatarUrl(v){const s=String(v||'').trim();return /^https:\/\//i.test(s)?s.slice(0,2048):''}
function playerId(i){return`p${String(i+1).padStart(2,'0')}`}
function sessionToken(){return crypto.randomUUID().replace(/-/g,'')}
function nonNegativeInt(v){return Math.max(0,Math.trunc(Number(v)||0))}
function positiveInt(v,fallback=1){const n=Math.trunc(Number(v));return Number.isInteger(n)&&n>0?n:fallback}
function validSeat(v){return v!=null&&Number.isInteger(Number(v))&&Number(v)>=1}
function cleanStats(stats={}){return{handsPlayed:nonNegativeInt(stats.handsPlayed),handsWon:nonNegativeInt(stats.handsWon),vpipHands:nonNegativeInt(stats.vpipHands),pfrHands:nonNegativeInt(stats.pfrHands),biggestPotWon:nonNegativeInt(stats.biggestPotWon),knockouts:Math.max(0,Number(stats.knockouts)||0),chipsWon:nonNegativeInt(stats.chipsWon)}}
function activeField(d){return d.players.filter(p=>!p.eliminated&&p.chips>0)}
function registrationExpiry(data){
 const deadline=Date.parse(data.coin?.receipt?.join_deadline);
 return data.status==='lobby'&&data.coin?.receipt?.status==='open'&&Number.isFinite(deadline)?deadline:null;
}
function publicState(d,now=Date.now()){
 const deadline=registrationExpiry(d);
 const clock=d.clock?tournamentClockState(d.clock,now):null,pendingMoves=(d.pendingMoves||[]).map(({playerToken,...move})=>move),controlTransition=d.status==='starting'?'start':d.transition?.type||null;
 const players=d.players.map(({token,accountId,member,reportOwnerTable,pendingMoveId,ownershipGeneration,...p})=>p),tables=d.tables.map(({lastBoundaryFingerprint,...table})=>table),anteMode=d.anteMode==='big-blind'?'big-blind':'none',breakSchedule=d.breakSchedule?{enabled:!!d.breakSchedule.enabled,everyMs:Number(d.breakSchedule.everyMs)||0,durationMs:Number(d.breakSchedule.durationMs)||0,nextDueAt:Number(d.breakSchedule.nextDueAt)||null,sequence:nonNegativeInt(d.breakSchedule.sequence)}:null,scheduledBreak=d.scheduledBreak?{...d.scheduledBreak,remainingMs:breakCountdown(d.scheduledBreak,now)}:null;
 return{code:d.code,status:d.status,controlTransition,registrationOpen:d.status==='lobby'&&!controlTransition&&!d.tables?.some(t=>t.provisioned)&&(!d.coin||!!d.coin.receipt)&&(deadline==null||deadline>now),listed:d.listed,startingChips:d.startingChips,mode:d.coin?'coin':'free',finance:tournamentFinance(d),recovery:recoveryView(d),cancelled:!!d.cancelled,maxPlayers:d.maxPlayers??MTT_MAX_PLAYERS,tableCapacity:MTT_TABLE_CAPACITY,maxTables:MTT_MAX_TABLES,clock,anteMode,breakSchedule,scheduledBreak,fieldRemaining:activeField(d).length,players,tables,pendingMoves,createdAt:d.createdAt,startedAt:d.startedAt||null,finishedAt:d.finishedAt||null,endedAt:d.endedAt||null,endedByHost:!!d.endedByHost,...postgameFields(d,now)};
}
async function body(response){const b=await response.json().catch(()=>({}));if(!response.ok)throw Error(b.error||`Child table returned ${response.status}.`);return b}

export class TournamentCoordinator{
 constructor(state,env){this.state=state;this.env=env;this.data=null;this.transitionInFlight=null;this.entryQueue=Promise.resolve();this.joinBatch=null;this.registrationQueueDepth=0;this.registrationQueuePeak=0}
 async load(){
  if(this.data)return;this.data=await this.state.storage.get(KEY)||null;if(!this.data)return;
  const d=this.data;d.pendingMoves??=[];d.eliminationLedger??=[];d.telegramNotifications??=[];d.endedAt??=null;d.postgameEndsAt??=null;d.postgameExpiredAt??=null;d.endedByHost=!!d.endedByHost;d.resultsSyncedAt??=null;d.breakSchedule??=normalizeBreakSchedule({breaksEnabled:false});d.anteMode??=(d.clock?.blindStructure?.some(level=>Number(level?.[2])>0)?'big-blind':'none');d.scheduledBreak??=null;d.lastScheduledBreak??=null;if(d.status==='starting')d.transition={type:'start',...(d.transition||{})};else d.transition=null;
  if(d.status==='finished'&&d.coin&&d.coin.receipt?.status!=='settled')d.postgameEndsAt=null;
  if(d.startedAt&&['running','paused','break','break-pending'].includes(d.status)&&!d.watchdogAt){
   d.watchdogAt=Date.now()+TOURNAMENT_WATCHDOG_MS;
   await this.save();
   this.scheduleCoordinatorAlarm();
  }
  for(const table of d.tables||[]){table.reportGeneration=positiveInt(table.reportGeneration);table.lastBoundarySequence=nonNegativeInt(table.lastBoundarySequence??table.handNumber);table.lastBoundaryFingerprint??=null;table.handNumber=nonNegativeInt(table.handNumber);table.nextBigBlindPlayerId??=null;table.breakBoundaryAt=nonNegativeInt(table.breakBoundaryAt)}
  for(const p of d.players||[]){p.stats={...cleanStats(),...cleanStats(p.stats)};p.host=!!p.host;p.accountId=String(p.accountId||'')||null;p.avatarUrl=cleanAvatarUrl(p.avatarUrl);p.sittingOut=!!p.sittingOut;p.timeBankMs=normalizeTimeBankMs(p.timeBankMs);p.ownershipGeneration=positiveInt(p.ownershipGeneration);if(p.reportOwnerTable===undefined)p.reportOwnerTable=p.eliminated?null:p.tableNumber;p.pendingMoveId??=null}
  for(const move of d.pendingMoves.filter(m=>!m.acknowledged)){const p=this.player(move.playerId);if(!p)continue;move.fromOwnershipGeneration=positiveInt(move.fromOwnershipGeneration,p.ownershipGeneration);move.toOwnershipGeneration=positiveInt(move.toOwnershipGeneration,p.ownershipGeneration);p.ownershipGeneration=move.toOwnershipGeneration;p.reportOwnerTable=null;p.pendingMoveId=move.id;if(move.toSeat==null)p.seat=null}
  if(d.players?.length&&!d.players.some(p=>p.host))d.players[0].host=true;recomputeEliminationPlaces(d)
 }
 async save(){
  const d=this.data,storage=this.state.storage,now=Date.now();
  const needsRecovery=!d.coin?.pending&&!d.coin?.settlementFault&&
   (d.status==='starting'||d.coin&&d.status==='finished'&&d.coin.receipt?.status!=='settled');
  const times=[d.coin?.pending?.retryAt,needsRecovery?now+FUNDING_RETRY_MS:registrationExpiry(d),recoveryDeadline(d),d.status==='cancelling'&&!d.coin?.pending?now+50:null].filter(Number.isFinite);
  const retry=times.length?Math.min(...times):null;
  if(retry==null||typeof storage.transaction!=='function'){await storage.put(KEY,d);return}
  // Persist the intent (or the state that requires it) and its recovery wakeup together.
  await storage.transaction(async txn=>{
   await txn.put(KEY,d);
   const existing=await txn.getAlarm();
   if(existing==null||existing<=now||existing>retry)await txn.setAlarm(Math.max(now+50,retry));
  });
 }
 queueEntry(run){const queued=this.entryQueue.then(run);this.entryQueue=queued.catch(()=>{});return queued}
 enqueueJoin(req){
  return new Promise(resolve=>{
   if(!this.joinBatch){
    const batch=[];
    this.joinBatch=batch;
    void this.queueEntry(async()=>{
     await new Promise(done=>setTimeout(done,REGISTRATION_WINDOW_MS));
     this.joinBatch=null;
     for(let offset=0;offset<batch.length;offset+=REGISTRATION_BATCH)
      await this.registerBatch(batch.slice(offset,offset+REGISTRATION_BATCH));
    }).catch(()=>{batch.forEach(job=>job.reply({error:'Registration interrupted. Retry to confirm your seat.'},503))});
   }
   const queued=performance.now();
   this.registrationQueueDepth++;
   this.registrationQueuePeak=Math.max(this.registrationQueuePeak,this.registrationQueueDepth);
   const job={req,reply:(value,status=201)=>{
    if(job.replied)return;
    job.replied=true;
    this.registrationQueueDepth--;
    const response=json(value,status);
    if(this.env?.CRASHOUT_MTT_TIMINGS==='1'&&job.started!=null)
     response.headers.set('server-timing',`mtt-queue;dur=${(job.started-queued).toFixed(1)}, mtt-write;dur=${(performance.now()-job.started).toFixed(1)}`);
    resolve(response);
   }};
   this.joinBatch.push(job);
  });
 }
 registrationReceipt(player){
  return{code:this.data.code,token:player.token,playerId:player.id,tableNumber:player.tableNumber,seat:player.seat};
 }
 async registerBatch(jobs){
  const d=this.data,coin=d.coin,accepted=[],members=new Map(),names=new Set();
  const started=performance.now();
  for(const job of jobs)job.started=started;
  try{
   if(jobs.length===1){
    const response=await this.dispatch(jobs[0].req);
    jobs[0].reply(await response.json(),response.status);
    return;
   }
   if(coin.pending)await this.flushFunding();
   if(!coin.receipt)throw Object.assign(Error('Tournament funding has not been confirmed.'),{status:503});
   for(const job of jobs){
    try{
     const b=await job.req.clone().json();
     const member=netMember(b.coinIdentity);
     if(!member||!b.accountId){job.reply({error:'Use your NetwØrk account to register.'},403);continue}
     const seated=d.players.find(p=>p.member===member||p.accountId===b.accountId);
     if(seated){
      if(seated.accountId!==b.accountId||seated.member!==member)job.reply({error:'Recover the account that owns this seat.'},403);
      else job.reply(this.registrationReceipt(seated));
      continue;
     }
     if(b.quote!==coin.buyIn)throw Error('Confirm the listed tournament buy-in.');
     if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(b.requestId||'')){
      job.reply({error:'A registration request reference is required.'},400);continue;
     }
     const request=await commandId([coin.eventId,'reserve',member,b.requestId]);
     if(coin.joinRequests?.[request])throw Error('This registration request was already used. Confirm a new entry.');
     if(members.has(member)){
      if(members.get(member).entry.accountId!==b.accountId){job.reply({error:'Recover the account that owns this seat.'},403);continue}
      members.get(member).jobs.push(job);continue;
     }
     const name=this.validateJoin(b.name);
     if(d.players.length+accepted.length>=(d.maxPlayers??MTT_MAX_PLAYERS)){
      if(accepted.length)job.defer=true;
      else job.reply({error:`Tournament is capped at ${d.maxPlayers??MTT_MAX_PLAYERS} players.`},409);
      continue;
     }
     if(names.has(name.toLowerCase()))throw Error('That display name is already registered.');
     const row={request,entry:{name,accountId:b.accountId,avatarUrl:b.avatarUrl,member},jobs:[job]};
     names.add(name.toLowerCase());members.set(member,row);accepted.push(row);
    }catch(error){job.reply({error:error.message},409)}
   }
   if(accepted.length){
    const rows=accepted.map(({entry,request})=>({entry,request}));
    const receipt=await this.fund('reserve_batch',{entries:rows.map(({entry,request})=>({member:entry.member,request}))},rows);
    for(const row of accepted){
     const outcome=receipt.results[row.request];
     const player=this.player(coin.joinRequests[row.request]);
     for(const job of row.jobs)job.reply(outcome.ok?this.registrationReceipt(player):{error:outcome.error},outcome.ok?201:409);
    }
   }
   for(const job of jobs.filter(item=>item.defer)){
    const response=await this.dispatch(job.req);
    job.reply(await response.json(),response.status);
   }
  }catch(error){
   for(const job of jobs)job.reply({error:error.message},error.status??503);
  }
 }
 async fund(action,fields={},entry=null,request=crypto.randomUUID()){
  const coin=this.data.coin;
  if(!coin.pending){
   coin.pending={action,fields,entry,request,retryAt:Date.now()+FUNDING_RETRY_MS};
   await this.save();
  }
  if(coin.pending.action!==action)throw Object.assign(Error('A tournament transaction is still pending. Try again.'),{status:503});
  return this.flushFunding();
 }
 async flushFunding(){
  const d=this.data,coin=d.coin,intent=coin.pending;
  if(!intent)return coin.receipt;
  if(intent.retryAt==null)throw Object.assign(Error('Tournament funding is awaiting operator review.'),{status:503});
  this.scheduleCoordinatorAlarm();
  try{
   const receipt=await tournamentCoinCommand(this.env,coin.eventId,intent);
   if(intent.action==='settle')verifySettlement(d,receipt);
   if(intent.action==='reserve'){
    const player=this.joinLobby(intent.entry.name,intent.entry);
    coin.joinRequests??={};
    coin.joinRequests[intent.request]=player.id;
   }
   if(intent.action==='reserve_batch'){
    const rows=intent.entry;
    if(rows.some(({request})=>typeof receipt.results?.[request]?.ok!=='boolean'))
     throw Error('The registration receipt is incomplete.');
    const committed=rows.filter(({request})=>receipt.results[request].ok);
    if(receipt.registered!==d.players.length+committed.length||receipt.pool!==receipt.registered*coin.buyIn)
     throw Error('The registration receipt does not match tournament escrow.');
    coin.joinRequests??={};
    for(const {entry,request} of committed){
     const player=this.joinLobby(entry.name,entry,false);
     coin.joinRequests[request]=player.id;
    }
    if(committed.length)this.rebuildLobbySeating();
   }
   if(intent.action==='withdraw')this.removeLobbyPlayer(intent.entry.playerId);
   if(intent.action==='cancel'||intent.action==='recovery_cancel'){
    if(receipt.status!=='cancelled'||receipt.pool!==0||receipt.registered!==0||receipt.awards.length)
     throw Error('Tournament refund receipt did not reconcile.');
    this.closeLobby(intent.action==='recovery_cancel');
   }
   coin.receipt=receipt;
   coin.pending=null;
   if(intent.action==='settle'){
    d.postgameEndsAt=Date.now()+POSTGAME_WINDOW_MS;
    d.postgameExpiredAt=null;
    this.armPostgame();
   }
   await this.save();
   this.scheduleCoordinatorAlarm();
   return receipt;
  }catch(error){
   if(error.status===409&&['open','reserve','reserve_batch','withdraw','start'].includes(intent.action))coin.pending=null;
   else{
    intent.attempts=(intent.attempts??0)+1;
    intent.retryAt=intent.attempts<FUNDING_MAX_ATTEMPTS?Date.now()+Math.min(60_000,FUNDING_RETRY_MS*2**(intent.attempts-1)):null;
    if(intent.retryAt==null)console.error('tournament_funding_review',{code:d.code,action:intent.action,attempts:intent.attempts});
   }
   await this.save();
   this.scheduleCoordinatorAlarm();
   throw Object.assign(error,{status:error.status===409?409:503});
  }
 }
 closeLobby(recovery=false){
  const d=this.data;
  d.status='ended';d.endedByHost=!recovery;d.endedAt=Date.now();d.pendingMoves=[];
  if(recovery){d.recovery.status='cancelled';d.recovery.nextAt=null;d.recovery.resolvedAt=d.endedAt}
  d.cancelled=true;
  for(const p of d.players)if(p.accountId)this.queueTelegramNotification({
   id:`cancel:${d.code}:${p.id}`,kind:'tournament-cancelled',code:d.code,playerId:p.id,refunded:!!d.coin,
  });
  this.armPostgame(d.endedAt);
 }
 async completeRecoveryCancellation(){
  const d=this.data,incident=d.recovery;
  if(d.status!=='cancelling'||!incident?.decision)return;
  if(d.coin)await this.fund('recovery_cancel',{incident:incident.id,attempts:incident.attempts,decision:incident.decision});
  else this.closeLobby(true);
  await this.save();
  await this.controlTables('close');
  await this.syncGameRegistrySnapshot();
 }
 async settleFunding(){
  const d=this.data;
  if(!d.coin||d.status!=='finished'||d.coin.receipt?.status==='settled'||d.coin.settlementFault)return;
  const ranked=[...d.players].sort((a,b)=>a.finishPlace-b.finishPlace);
  if(ranked.some((player,index)=>!player.member||player.finishPlace!==index+1)||
     d.coin.receipt?.pool!==d.coin.buyIn*ranked.length){
   d.coin.settlementFault={at:Date.now(),reason:'Final roster or escrow receipt did not validate.'};
   await this.save();
   console.error('tournament_settlement_review',{code:d.code});
   return;
  }
  await this.fund('settle',{players:ranked.map(p=>p.member)});
 }
 armPostgame(now=Date.now()){if(!this.data||!['finished','ended'].includes(this.data.status)||this.data.coin&&this.data.status==='finished'&&this.data.coin.receipt?.status!=='settled')return null;const endsAt=armPostgameWindow(this.data,now);this.scheduleCoordinatorAlarm(now);return endsAt}
 async revokePostgameAccess(){if(!this.data||!this.env?.ACCOUNTS)return;const ids=new Set((this.data.players||[]).map(p=>p.accountId).filter(Boolean));await Promise.allSettled([...ids].map(async accountId=>{const stub=this.env.ACCOUNTS.get(this.env.ACCOUNTS.idFromName(accountId));await stub.fetch(new Request('https://account.internal/access/invite-revoke',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({kind:'tournament',code:this.data.code})}))}))}
 async syncGameRegistrySnapshot(){if(!this.data||!this.env?.GAME_REGISTRY)return;try{const stub=this.env.GAME_REGISTRY.get(this.env.GAME_REGISTRY.idFromName('crashout-games'));await stub.fetch(new Request('https://games.internal/snapshot',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({kind:'tournament',code:this.data.code,summary:this.adminSummary()})}))}catch(error){console.error('tournament_registry_snapshot_failed',{code:this.data.code,error:error.message})}}
 async expirePostgameTables(now=Date.now()){const failures=[];for(const table of(this.data?.tables||[]).filter(t=>t.provisioned))try{await this.controlTable(table,'expire-postgame',now)}catch(error){failures.push({tableNumber:table.tableNumber,error:error.message})}return failures}
 async expirePostgame(now=Date.now()){const d=this.data;if(!d||!['finished','ended'].includes(d.status))return false;if(!d.postgameExpiredAt)d.postgameExpiredAt=Number(now)||Date.now();await this.revokePostgameAccess();await this.syncGameRegistrySnapshot();await this.save();d.postgameExpireFailures=await this.expirePostgameTables(now);await this.save();return true}
 assertTournamentChipSupply(){const d=this.data,expected=nonNegativeInt(d.startingChips)*d.players.length,actual=d.players.reduce((sum,p)=>sum+nonNegativeInt(p.chips),0);if(actual!==expected)throw Error(`Tournament chip invariant failed: expected ${expected}, found ${actual}.`);return actual}
 async syncTournamentResults(){if(!this.data||this.data.status!=='finished'||this.data.resultsSyncedAt||!this.env?.ACCOUNTS)return true;const linked=this.data.players.filter(p=>p.accountId&&Number.isInteger(p.finishPlace));if(!linked.length){this.data.resultsSyncedAt=Date.now();await this.save();return true}const fieldSize=this.data.players.length,results=await Promise.allSettled(linked.map(async p=>{const stub=this.env.ACCOUNTS.get(this.env.ACCOUNTS.idFromName(p.accountId)),r=await stub.fetch(new Request('https://account.internal/stats/tournament',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({tournamentCode:this.data.code,finishPlace:p.finishPlace,fieldSize})}));if(!r.ok){const b=await r.json().catch(()=>({}));throw Error(b.error||`Tournament account sync failed with ${r.status}.`)}}));if(results.every(r=>r.status==='fulfilled')){this.data.resultsSyncedAt=Date.now();await this.save();return true}return false}
 table(tableNumber){return this.data?.tables.find(t=>t.tableNumber===Number(tableNumber))||null}
 player(id){return this.data?.players.find(p=>p.id===id)||null}
 sessionPlayer(token){return this.data?.players.find(p=>p.token===String(token||''))||null}
 reportOwners(tableNumber){return(this.data?.players||[]).filter(p=>!p.eliminated&&p.chips>0&&Number(p.reportOwnerTable)===Number(tableNumber))}
 busy(type){if(!this.transitionInFlight)return null;return json({error:`Tournament ${this.transitionInFlight} is already in progress.`,requested:type,state:publicState(this.data)},409)}
 sessionState(token,now=Date.now()){
  const p=this.sessionPlayer(token);if(!p)throw Error('Invalid tournament session.');const table=this.table(p.tableNumber);
  return{tournament:publicState(this.data,now),session:{playerId:p.id,name:p.name,host:!!p.host,chips:p.chips,eliminated:!!p.eliminated,finishPlace:p.finishPlace,tableNumber:p.tableNumber,seat:validSeat(p.seat)?Number(p.seat):null,tableKey:table?.tableKey||null,tableStatus:table?.status||null,provisioned:!!table?.provisioned}};
 }
 rebuildLobbySeating(){
  if(this.data.status!=='lobby')throw Error('Tournament seating is locked.');if(this.data.tables?.some(t=>t.provisioned))throw Error('Tournament tables are already provisioned.');
  const seating=initialAssignments(this.data.players);for(const p of this.data.players){p.tableNumber=null;p.seat=null;p.reportOwnerTable=null;p.pendingMoveId=null;p.ownershipGeneration=positiveInt(p.ownershipGeneration)}for(const a of seating.assignments){const p=this.player(a.playerId);p.tableNumber=a.tableNumber;p.seat=a.seat;p.reportOwnerTable=a.tableNumber}
  this.data.tables=seating.tables.map(t=>({tableNumber:t.tableNumber,tableKey:tournamentTableKey(this.data.code,t.tableNumber),capacity:t.capacity,playerIds:t.players.map(p=>p.playerId),status:'waiting',handNumber:0,reportGeneration:1,lastBoundarySequence:0,lastBoundaryFingerprint:null,lastReportAt:null,nextBigBlindPlayerId:null,breakBoundaryAt:0,provisioned:false,provisionedAt:null,provisionError:null}));return this.data.tables;
 }
 validateJoin(name){
  if(this.data.status==='starting'||this.data.transition?.type==='start')throw Error('Tournament start is in progress. Registration is locked.');if(this.data.status!=='lobby')throw Error('Tournament already started.');if(this.data.tables?.some(t=>t.provisioned))throw Error('Tournament seating is locked for start.');const cap=this.data.maxPlayers??MTT_MAX_PLAYERS;if(this.data.players.length>=cap)throw Error(`Tournament is capped at ${cap} players.`);
  const clean=cleanName(name);if(!clean)throw Error('Display name required.');if(this.data.players.some(p=>p.name.toLowerCase()===clean.toLowerCase()))throw Error('That display name is already registered.');
  return clean;
 }
 joinLobby(name,meta={},assign=true){
  const clean=this.validateJoin(name),d=this.data;
  d.nextPlayerIndex??=d.players.length;
  const p={id:playerId(d.nextPlayerIndex++),token:sessionToken(),accountId:String(meta.accountId||'')||null,member:meta.member??null,avatarUrl:cleanAvatarUrl(meta.avatarUrl),name:clean,chips:d.startingChips,eliminated:false,finishPlace:null,moveCount:0,tableNumber:null,seat:null,handStartChips:d.startingChips,stats:cleanStats(),sittingOut:false,timeBankMs:TIME_BANK_INITIAL_MS,host:false,ownershipGeneration:1,reportOwnerTable:null,pendingMoveId:null};d.players.push(p);if(assign)this.rebuildLobbySeating();return p;
 }
 removeLobbyPlayer(id){
  const d=this.data;
  d.nextPlayerIndex??=d.players.length;
  d.players=d.players.filter(p=>p.id!==id);
  this.rebuildLobbySeating();
 }
 tableSnapshot(tableNumber,now=Date.now()){
  const table=this.table(tableNumber);if(!table)throw Error('Tournament table not found.');
  const players=table.playerIds.map(id=>this.player(id)).filter(p=>p&&!p.eliminated&&p.chips>0).sort((a,b)=>(validSeat(a.seat)?Number(a.seat):99)-(validSeat(b.seat)?Number(b.seat):99)).map(p=>({id:p.id,token:p.token,accountId:p.accountId||null,avatarUrl:cleanAvatarUrl(p.avatarUrl)||null,name:p.name,chips:p.chips,eliminated:false,finishPlace:p.finishPlace,moveCount:p.moveCount,tableNumber:p.tableNumber,seat:validSeat(p.seat)?Number(p.seat):null,ownershipGeneration:positiveInt(p.ownershipGeneration),stats:cleanStats(p.stats),sittingOut:!!p.sittingOut,timeBankMs:normalizeTimeBankMs(p.timeBankMs)}));
  const moves=(this.data.pendingMoves||[]).filter(m=>!m.acknowledged&&(m.fromTable===table.tableNumber||m.toTable===table.tableNumber)).map(m=>({...m}));
  return{tournamentCode:this.data.code,tableNumber:table.tableNumber,tableKey:table.tableKey,capacity:table.capacity,reportGeneration:positiveInt(table.reportGeneration),status:this.data.status,tableStatus:table.status,fieldRemaining:activeField(this.data).length,players,moves,clock:tournamentClockState(this.data.clock,now),handBlinds:blindsForNewHand(this.data.clock,now),anteMode:this.data.anteMode==='big-blind'?'big-blind':'none',breakSchedule:this.data.breakSchedule?{enabled:!!this.data.breakSchedule.enabled,everyMs:Number(this.data.breakSchedule.everyMs)||0,durationMs:Number(this.data.breakSchedule.durationMs)||0,nextDueAt:Number(this.data.breakSchedule.nextDueAt)||null,sequence:nonNegativeInt(this.data.breakSchedule.sequence)}:null,scheduledBreak:this.data.scheduledBreak?{...this.data.scheduledBreak,remainingMs:breakCountdown(this.data.scheduledBreak,now)}:null};
 }
 reportTable(tableNumber,rawReport){
  const table=this.table(tableNumber),checked=validateBoundaryHeader(table,rawReport);if(checked.kind==='duplicate')return{kind:'duplicate',newlyBusted:[]};
  const report=checked.report,expected=this.reportOwners(tableNumber);validateCompleteRoster(expected,report.players);validateNextBigBlind(report);assertBoundaryChipConservation(expected,report.players);
  const newlyBusted=[];for(const row of report.players){const p=this.player(row.id);if(!p)throw Error('Tournament report player is missing from coordinator state.');const wasAlive=!p.eliminated&&p.chips>0;p.chips=row.chips;p.stats=cleanStats(row.stats||p.stats);p.avatarUrl=cleanAvatarUrl(row.avatarUrl||p.avatarUrl);p.sittingOut=!!row.sittingOut;p.timeBankMs=normalizeTimeBankMs(row.timeBankMs,p.timeBankMs);p.handStartChips=row.handStartChips;if(wasAlive&&row.chips===0){p.eliminated=true;p.reportOwnerTable=null;p.pendingMoveId=null;newlyBusted.push(p);const event=eliminationEvent({tableNumber,report,player:p});if(!this.data.eliminationLedger.some(e=>e.id===event.id))this.data.eliminationLedger.push(event)}}
  table.lastReportAt=Date.now();table.breakBoundaryAt=Math.max(nonNegativeInt(table.breakBoundaryAt),nonNegativeInt(report.completedAt||Date.now()));table.handNumber=report.handNumber;table.lastBoundarySequence=report.boundarySequence;table.lastBoundaryFingerprint=checked.fingerprint;table.nextBigBlindPlayerId=report.nextBigBlindPlayerId;if(table.status!=='closed')table.status=report.status||table.status||'running';
  const survivors=recomputeEliminationPlaces(this.data);this.assertTournamentChipSupply();if(survivors.length===1){this.data.status='finished';this.data.finishedAt??=report.completedAt||Date.now();this.data.endedByHost=false;if(!this.data.coin)armPostgameWindow(this.data,this.data.finishedAt)}
  return{kind:'new',newlyBusted:newlyBusted.map(p=>p.id)};
 }
 bumpReportGeneration(tableNumber){const table=this.table(tableNumber);if(table)table.reportGeneration=positiveInt(table.reportGeneration)+1}
 queueTelegramNotification(event){const d=this.data;if(!d)return false;d.telegramNotifications??=[];const id=String(event?.id||'');if(!id||d.telegramNotifications.some(x=>x.id===id))return false;d.telegramNotifications.push({...event,id,status:'pending',attempts:0,createdAt:Date.now(),nextAttemptAt:Date.now()});if(d.telegramNotifications.length>500)d.telegramNotifications=d.telegramNotifications.slice(-500);return true}
 scheduleCoordinatorAlarm(now=Date.now()){if(typeof this.state.storage.setAlarm!=='function'||!this.data)return;const d=this.data,times=[],watch=recoveryDeadline(d),q=(d.telegramNotifications||[]).filter(x=>x.status==='pending');if(q.length)times.push(Math.min(...q.map(x=>Math.max(now+50,Number(x.nextAttemptAt)||now))));if(d.status==='break'&&Number(d.scheduledBreak?.endsAt)>now)times.push(Number(d.scheduledBreak.endsAt));if(['finished','ended'].includes(d.status)&&!d.postgameExpiredAt&&Number(d.postgameEndsAt)>now)times.push(Number(d.postgameEndsAt));const expires=registrationExpiry(d);if(expires!=null&&!d.coin.pending)times.push(Math.max(now+50,expires));if(watch!=null)times.push(Math.max(now+50,watch));if(d.status==='cancelling'&&!d.coin?.pending)times.push(now+50);if(d.coin?.pending){if(d.coin.pending.retryAt!=null)times.push(Math.max(now+50,d.coin.pending.retryAt))}else if(!d.coin?.settlementFault&&(d.status==='starting'||d.coin&&d.status==='finished'&&d.coin.receipt?.status!=='settled'))times.push(now+FUNDING_RETRY_MS);if(times.length)this.state.storage.setAlarm(Math.min(...times))}
 scheduleTelegramNotifications(){this.scheduleCoordinatorAlarm()}
 queueTournamentResultNotifications(){if(!this.data||this.data.status!=='finished')return 0;let added=0;const fieldSize=this.data.players.length;for(const p of this.data.players){if(!p.accountId||!Number.isInteger(p.finishPlace))continue;if(this.queueTelegramNotification({id:`result:${this.data.code}:${p.id}`,kind:'tournament-result',playerId:p.id,code:this.data.code,finishPlace:p.finishPlace,fieldSize}))added++}return added}
 async flushTelegramNotifications(now=Date.now()){const q=(this.data?.telegramNotifications||[]).filter(x=>x.status==='pending'&&(Number(x.nextAttemptAt)||0)<=now).slice(0,8);for(const event of q){const p=this.player(event.playerId),result=p?.accountId?(event.kind==='tournament-cancelled'?{sent:await enqueueAccountNotification(this.env,p.accountId,event),retryable:true}:await sendTelegramTournamentNotification(this.env,p.accountId,event)):{sent:false,retryable:false,reason:'no-account'};event.attempts=nonNegativeInt(event.attempts)+1;event.lastAttemptAt=Date.now();if(result.sent){event.status='delivered';event.deliveredAt=Date.now();event.lastError=null}else if(result.retryable&&event.attempts<5){event.nextAttemptAt=Date.now()+Math.min(30000,1000*(2**Math.max(0,event.attempts-1)));event.lastError=result.reason||'Telegram delivery failed.'}else{event.status='failed';event.failedAt=Date.now();event.lastError=result.reason||'Telegram delivery failed.'}}if(q.length)await this.save();this.scheduleCoordinatorAlarm(now)}
 openBreakTables(){return(this.data?.tables||[]).filter(t=>t.provisioned&&t.status!=='closed'&&t.playerIds.some(id=>{const p=this.player(id);return p&&!p.eliminated&&p.chips>0}))}
 observeBreakBoundary(tableNumber,now=Date.now()){const table=this.table(tableNumber);if(!table)return false;table.breakBoundaryAt=Math.max(nonNegativeInt(table.breakBoundaryAt),nonNegativeInt(now));return true}
 breakTablesReady(){const due=Number(this.data?.scheduledBreak?.dueAt)||0,tables=this.openBreakTables();return!!(due&&tables.length&&tables.every(t=>Number(t.breakBoundaryAt||0)>=due))}
 async maybeStartScheduledBreak(now=Date.now()){const d=this.data;if(!d||!d.breakSchedule?.enabled||activeField(d).length<=1||['finished','ended','paused','break'].includes(d.status))return false;if(d.status==='running'&&scheduledBreakDue(d.breakSchedule,now)){pauseTournamentClock(d.clock,now);d.status='break-pending';d.scheduledBreak={sequence:nonNegativeInt(d.breakSchedule.sequence)+1,dueAt:Number(d.breakSchedule.nextDueAt),pendingAt:now,startedAt:null,endsAt:null};await this.save()}if(d.status!=='break-pending'||!this.breakTablesReady())return false;d.status='break';d.scheduledBreak.startedAt=now;d.scheduledBreak.endsAt=now+Number(d.breakSchedule.durationMs);await this.save();const failures=await this.controlTables('pause',now);d.scheduledBreak.pauseFailures=failures;await this.save();this.scheduleCoordinatorAlarm(now);return true}
 async finishScheduledBreak(now=Date.now()){const d=this.data;if(!d||d.status!=='break'||!d.scheduledBreak||Number(d.scheduledBreak.endsAt)>now)return false;const finished={...d.scheduledBreak,endedAt:now};resumeTournamentClock(d.clock,now);nextScheduledBreak(d.breakSchedule,now);d.status='running';d.lastScheduledBreak=finished;d.scheduledBreak=null;await this.save();const failures=await this.controlTables('resume',now);if(failures.length){const failedAt=Date.now();pauseTournamentClock(d.clock,failedAt);d.status='paused';d.lastScheduledBreak={...finished,resumeFailures:failures};await this.controlTables('pause',failedAt)}await this.save();this.scheduleCoordinatorAlarm(now);return true}
 async alarm(){
  await this.load();if(!this.data)return;
  const now=Date.now(),d=this.data;
  await this.queueEntry(async()=>{
   try{
    if(d.status==='cancelling'&&!d.coin?.pending)await this.completeRecoveryCancellation();
    if(d.coin?.pending?.retryAt!=null&&d.coin.pending.retryAt<=now){
     if(d.status==='cancelling')await this.completeRecoveryCancellation();
     else await this.flushFunding();
    }
    if(d.coin&&!d.coin.pending&&d.status==='finished')await this.settleFunding();
    const expires=registrationExpiry(d);
    if(!d.coin?.pending&&expires!=null&&expires<=now){await this.fund('cancel');await this.syncGameRegistrySnapshot()}
    if(!d.coin?.pending&&d.status==='starting')await this.dispatch(new Request('https://tournament/start',{method:'POST'}));
    if(d.status==='recovering'&&d.recovery?.nextAt!=null&&d.recovery.nextAt<=now)await advanceTournamentRecovery(this,now);
    if(['running','paused','break','break-pending'].includes(d.status)&&d.watchdogAt&&d.watchdogAt<=now){
     d.watchdogAt=now+TOURNAMENT_WATCHDOG_MS;
     const failures=await probeRecoveryTables(this,'probe');
     if(failures.length)await beginTournamentRecovery(this,'watchdog',now);
     else if(d.coin){
      try{await coinTerms(this.env);await this.save()}
      catch{await beginTournamentRecovery(this,'ledger-unavailable',now)}
     }else await this.save();
    }
   }catch(error){console.error('tournament_operational_retry',{code:d.code,status:error.status??503})}
  });
  if(d.status==='break'&&Number(d.scheduledBreak?.endsAt)<=now)await this.finishScheduledBreak(now);
  if(['finished','ended'].includes(d.status)&&postgameExpired(d,now)&&!d.postgameExpiredAt)await this.expirePostgame(now);
  await this.flushTelegramNotifications(now);this.scheduleCoordinatorAlarm(now);
 }
 maybeScheduleMoves(boundaryTableNumber){
  if(this.data.status!=='running'||activeField(this.data).length<=1||scheduledBreakDue(this.data.breakSchedule))return[];
  if((this.data.pendingMoves||[]).some(m=>!m.acknowledged))return[];
  const next=nextTournamentMove(this.data);if(!next)return[];
  if(next.kind==='balance'){if(next.move.fromTable!==Number(boundaryTableNumber))return[];const move=movePlayer(this.data,next.move);this.bumpReportGeneration(move.fromTable);return[move]}
  const plan=planTableBreak(this.data);if(!plan||plan.sourceTable!==Number(boundaryTableNumber))return[];
  const moves=plan.moves.map(spec=>movePlayer(this.data,spec)),source=this.table(plan.sourceTable);this.bumpReportGeneration(source.tableNumber);source.status='closed';source.closedAt=Date.now();return moves;
 }
 acknowledgeMoves(tableNumber,acks){
  const items=Array.isArray(acks)?acks:[],byId=new Map(items.map(item=>typeof item==='string'?[item,{id:item}]:[String(item?.id||''),item]).filter(([id])=>id)),acked=[],table=this.table(tableNumber);if(!table)throw Error('Tournament table not found.');
  for(const move of this.data.pendingMoves||[]){if(move.acknowledged||move.toTable!==Number(tableNumber)||!byId.has(move.id))continue;const p=this.player(move.playerId),ack=byId.get(move.id);if(!p||p.pendingMoveId!==move.id||positiveInt(p.ownershipGeneration)!==positiveInt(move.toOwnershipGeneration))throw Error('Tournament move ownership acknowledgement is stale.');
   if(move.toSeat==null){const seat=Number(ack?.seat);if(!Number.isInteger(seat)||seat<1||seat>table.capacity)throw Error('Balancing move acknowledgement requires a valid destination seat.');const occupied=table.playerIds.map(id=>this.player(id)).filter(x=>x&&x.id!==p.id&&!x.eliminated&&x.chips>0).some(x=>validSeat(x.seat)&&Number(x.seat)===seat);if(occupied)throw Error('Balancing move destination seat is occupied.');move.toSeat=seat;p.seat=seat}
   else if(ack?.seat!=null&&Number(ack.seat)!==Number(move.toSeat))throw Error('Tournament move acknowledgement seat does not match its assigned seat.');
   move.acknowledged=true;move.acknowledgedAt=Date.now();p.reportOwnerTable=Number(tableNumber);p.pendingMoveId=null;acked.push(move.id);this.queueTelegramNotification({id:`move:${move.id}`,kind:'table-move',playerId:p.id,code:this.data.code,toTable:Number(tableNumber),toSeat:Number(p.seat)})}if(acked.length)this.bumpReportGeneration(tableNumber);return acked;
 }
 async controlTable(table,type,now=Date.now()){
  if(!this.env?.TABLES)throw Error('Poker table binding unavailable.');if(!table?.tableKey)throw Error('Tournament table key unavailable.');
  const stub=this.env.TABLES.get(this.env.TABLES.idFromName(table.tableKey)),payload={type,now,snapshot:this.tableSnapshot(table.tableNumber,now)};
  return body(await stub.fetch(new Request('https://table/mtt/control',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)})));
 }
 async controlTables(type,now=Date.now()){
  const failures=[];for(const table of this.data.tables.filter(t=>t.provisioned&&t.status!=='closed'))try{await this.controlTable(table,type,now)}catch(e){failures.push({tableNumber:table.tableNumber,error:e.message})}return failures;
 }
 async provisionTables(){
  if(!this.env?.TABLES)throw Error('Poker table binding unavailable.');const results=[];
  for(const table of this.data.tables){
   table.tableKey??=tournamentTableKey(this.data.code,table.tableNumber);const payload=childTablePayload(this.data,table),snapshot=this.tableSnapshot(table.tableNumber),stub=this.env.TABLES.get(this.env.TABLES.idFromName(table.tableKey));
   if(!table.provisioned){
    try{await body(await stub.fetch(new Request('https://table/mtt/provision',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({snapshot,config:{code:table.tableKey,startingChips:this.data.startingChips,blindStructure:this.data.clock.blindStructure,blindMinutes:this.data.clock.levelDurationMs/60000},players:payload.players})})));table.provisioned=true;table.provisionedAt=Date.now();table.provisionError=null;await this.save()}
    catch(e){table.provisionError=e.message;await this.save();throw e}
   }
   results.push({tableNumber:table.tableNumber,tableKey:table.tableKey,playerCount:table.playerIds.length,provisioned:true});
  }
  return results;
 }
 adminSummary(now=Date.now()){const d=this.data;if(!d)throw Error('Tournament not found.');const state=publicState(d,now),players=d.players.map(({token,reportOwnerTable,pendingMoveId,ownershipGeneration,...p})=>({...p,accountId:p.accountId||null})),host=d.players.find(p=>p.host)||null,winnerRow=d.players.find(p=>Number(p.finishPlace)===1)||(d.status==='finished'?activeField(d)[0]:null),lastReport=Math.max(0,...(d.tables||[]).map(t=>Number(t.lastReportAt)||0));return{...state,recoveryDetails:d.recovery??null,financialReview:d.coin?.pending?{action:d.coin.pending.action,attempts:d.coin.pending.attempts??0,nextAt:d.coin.pending.retryAt}:d.coin?.settlementFault??null,kind:'tournament',hostName:host?.name||null,hostAccountId:host?.accountId||null,playerCount:d.players.length,players,winner:winnerRow?{id:winnerRow.id,name:winnerRow.name,chips:winnerRow.chips,finishPlace:winnerRow.finishPlace}:null,lastActivityAt:Number(d.endedAt||d.finishedAt||lastReport||d.startedAt||d.createdAt)||null}}
 async fetch(req){
  const path=new URL(req.url).pathname;
  if(req.method==='POST'&&this.transitionInFlight==='start'&&['/join','/withdraw','/cancel','/start'].includes(path)){
   if(path==='/join')return json({error:'Tournament start is in progress. Registration is locked.'},409);
   return this.busy(path.slice(1));
  }
  if(req.method==='POST'&&this.transitionInFlight&&['/pause','/resume','/end'].includes(path))
   return this.busy(path.slice(1));
  if(req.method==='POST'&&path==='/join'&&this.env?.CRASHOUT_MTT_BATCH!=='off'){
   await this.load();
   if(this.data?.coin)return this.enqueueJoin(req);
  }
  if(req.method==='POST'&&path==='/join'&&this.env?.CRASHOUT_MTT_TIMINGS==='1'){
   const queued=performance.now();
   return this.queueEntry(async()=>{
    const started=performance.now(),response=await this.dispatch(req);
    response.headers.set('server-timing',`mtt-queue;dur=${(started-queued).toFixed(1)}, mtt-write;dur=${(performance.now()-started).toFixed(1)}`);
    return response;
   });
  }
  if(req.method==='POST'&&['/init','/join','/withdraw','/cancel','/start','/incident','/recovery-begin','/recovery-retry','/recovery-cancel','/funding-retry','/pause','/resume','/end'].includes(path))
   return this.queueEntry(()=>this.dispatch(req));
  return this.dispatch(req);
 }
 async dispatch(req){
  await this.load();const u=new URL(req.url);
  if(u.pathname==='/access-exists'&&req.method==='GET'){if(!this.data)return json({error:'Tournament not found.'},404);if(['finished','ended'].includes(this.data.status))return json({error:'This tournament is complete and no longer accepts new access.',postgameEndsAt:this.data.postgameEndsAt||null},410);return json({ok:true,kind:'tournament',code:this.data.code,status:this.data.status})}
  if(u.pathname==='/init'&&req.method==='POST'){
   const b=await req.json();
   if(this.data&&(!b.coin||this.data.coin?.eventId!==b.coin.eventId))return json({error:'Tournament already exists.',codeTaken:true},409);
   const entries=Array.isArray(b.players)?b.players.map(x=>({name:cleanName(x?.name||x),accountId:String(x?.accountId||'')||null,avatarUrl:cleanAvatarUrl(x?.avatarUrl),member:x?.member??null})).filter(x=>x.name):[],names=entries.map(x=>x.name);
   if(names.length<1)return json({error:'At least one player is required.'},400);
   if(names.length>MTT_MAX_PLAYERS)return json({error:`Tournament is capped at ${MTT_MAX_PLAYERS} players.`},400);
   if(new Set(names.map(n=>n.toLowerCase())).size!==names.length)return json({error:'Tournament display names must be unique.'},400);
   const startingChips=Math.max(1,Math.trunc(Number(b.startingChips)||2500));
   const players=entries.map((entry,i)=>({id:playerId(i),token:sessionToken(),accountId:entry.accountId,member:entry.member,avatarUrl:entry.avatarUrl,name:entry.name,chips:startingChips,eliminated:false,finishPlace:null,moveCount:0,tableNumber:null,seat:null,handStartChips:startingChips,stats:cleanStats(),sittingOut:false,timeBankMs:TIME_BANK_INITIAL_MS,host:i===0,ownershipGeneration:1,reportOwnerTable:null,pendingMoveId:null}));
   const code=String(b.code||'').trim().toUpperCase();if(!code)return json({error:'Tournament code required.'},400);
   if(!this.data){
    this.data={code,status:'lobby',transition:null,startingChips,maxPlayers:b.maxPlayers??MTT_MAX_PLAYERS,listed:b.listed,coin:b.coin??null,players,tables:[],pendingMoves:[],eliminationLedger:[],telegramNotifications:[],clock:createTournamentClock({blindStructure:b.blindStructure,levelDurationMs:b.levelDurationMs,now:Number(b.now)||Date.now()}),anteMode:b.bigBlindAnte?'big-blind':'none',breakSchedule:normalizeBreakSchedule(b),scheduledBreak:null,lastScheduledBreak:null,createdAt:Date.now(),startedAt:null,finishedAt:null,endedAt:null,postgameEndsAt:null,postgameExpiredAt:null,endedByHost:false,resultsSyncedAt:null};this.rebuildLobbySeating();
    await this.save();
   }
   const d=this.data,host=d.players[0];
   if(d.coin&&!d.coin.receipt){
    try{await this.fund('open',{member:host.member,buy_in:d.coin.buyIn,capacity:d.maxPlayers,shares:d.coin.shares})}
    catch(error){return json({error:error.message},error.status??503)}
   }
   return json({...publicState(d,Number(b.now)||Date.now()),token:host.token,host:true},201)
  }
  if(!this.data)return json({error:'Tournament not found.'},404);
  if(this.data.coin&&!this.data.coin.receipt)return json({error:'Tournament funding has not been confirmed.'},503);
  if(u.pathname==='/admin-summary'&&req.method==='GET')return json(this.adminSummary());
  if(u.pathname==='/operations-registration'&&req.method==='GET')return json({
   depth:this.registrationQueueDepth,peak:this.registrationQueuePeak,
  });
  if(u.pathname==='/lease'&&req.method==='GET')return json({status:this.data.status,incident:this.data.recovery?.id},
   ['recovering','cancelling','ended'].includes(this.data.status)?503:200);
  if(u.pathname==='/incident'&&req.method==='POST'){
   const {table}=await req.json().catch(()=>({}));
   if(!this.table(table)?.provisioned)return json({error:'Unknown tournament child table.'},404);
   await beginTournamentRecovery(this,'child-synchronization');
   return json({ok:true});
  }
  if(['/recovery-begin','/recovery-retry','/recovery-cancel','/funding-retry'].includes(u.pathname)&&req.method==='POST'){
   const d=this.data,b=await req.json().catch(()=>({}));
   try{
    if(u.pathname==='/recovery-begin'){
     if(!await beginTournamentRecovery(this,'operator'))return json({error:'No active tournament to recover.'},409);
    }else if(u.pathname==='/recovery-retry'){
     if(d.status!=='recovering'||d.recovery.status!=='review'||d.recovery.id!==b.incident)
      return json({error:'This incident is not awaiting review.'},409);
     d.recovery.status='holding';d.recovery.attempts=0;d.recovery.nextAt=Date.now()+50;
     await this.save();this.scheduleCoordinatorAlarm();
    }else if(u.pathname==='/funding-retry'){
     if(d.coin?.settlementFault){
      d.coin.settlementFault=null;await this.save();await this.settleFunding();
     }else{
      if(!d.coin?.pending||d.coin.pending.retryAt!=null)return json({error:'No pending transaction requires review.'},409);
      d.coin.pending.retryAt=Date.now()+50;d.coin.pending.attempts=0;
      await this.save();this.scheduleCoordinatorAlarm();
     }
    }else{
     if(!canApproveRecoveryCancel(d,b.incident,b.decision))return json({error:'This incident does not qualify for cancellation.'},409);
     const failures=await probeRecoveryTables(this,'probe',d.recovery);
     if(!failures.some(item=>['missing','invalid'].includes(item.kind)))
      return json({error:'No authoritative checkpoint loss was confirmed. Retry recovery.'},409);
     d.status='cancelling';d.recovery.status='refunding';d.recovery.nextAt=null;
     d.recovery.failures=failures;d.recovery.decision=b.decision.trim();d.recovery.decidedAt=Date.now();
     await this.save();
     await this.completeRecoveryCancellation();
    }
    return json(publicState(d),202);
   }catch(error){return json({error:'Recovery operation is pending.',state:publicState(d)},error.status??503)}
  }
  if(!(this.data.status==='finished'&&this.data.coin&&this.data.coin.receipt?.status!=='settled')&&postgameExpired(this.data)){if(!this.data.postgameExpiredAt)await this.expirePostgame();return json({error:'This tournament has closed. Return to the PØker lobby.',postgameExpired:true},410)}
  if(u.pathname==='/state'&&req.method==='GET')return json(publicState(this.data));
  if(u.pathname==='/session'&&req.method==='GET'){
   const token=u.searchParams.get('token')||'',accountId=u.searchParams.get('accountId'),player=this.sessionPlayer(token);
   if(!player||accountId&&player.accountId&&player.accountId!==accountId)return json({error:'Invalid tournament session.'},403);
   return json(this.sessionState(token));
  }
  if(u.pathname==='/recover'&&req.method==='POST'){const b=await req.json().catch(()=>({})),accountId=String(b.accountId||'');if(!accountId)return json({error:'Account id required.'},400);const p=this.data.players.find(x=>x.accountId===accountId);if(!p)return json({error:'No tournament seat is linked to this account.'},404);return json({code:this.data.code,token:p.token,playerId:p.id,host:!!p.host,session:this.sessionState(p.token)})}
  if(u.pathname==='/join'&&req.method==='POST'){
   try{
    const b=await req.json(),d=this.data;
    if(d.coin?.pending)await this.flushFunding();
    let p=b.accountId?d.players.find(x=>x.accountId===b.accountId):null;
    if(!p&&d.coin){
     const member=netMember(b.coinIdentity);
     if(!member)return json({error:'Use your NetwØrk account to register.'},403);
     if(d.players.some(player=>player.member===member))return json({error:'Recover the NetwØrk account that owns this seat.'},403);
     if(b.quote!==d.coin.buyIn)return json({error:'Confirm the listed tournament buy-in.'},409);
     if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(b.requestId||''))
      return json({error:'A registration request reference is required.'},400);
     const request=await commandId([d.coin.eventId,'reserve',member,b.requestId]);
     if(d.coin.joinRequests?.[request])return json({error:'This registration request was already used. Confirm a new entry.'},409);
     this.validateJoin(b.name);
     await this.fund('reserve',{member,quote:d.coin.buyIn},{name:b.name,accountId:b.accountId,avatarUrl:b.avatarUrl,member},request);
     p=d.players.find(x=>x.member===member);
    }
    if(!p){p=this.joinLobby(b.name,b);await this.save()}
    return json({code:d.code,token:p.token,playerId:p.id,tableNumber:p.tableNumber,seat:p.seat},201);
   }catch(e){return json({error:e.message},e.status??409)}
  }
  if(['/withdraw','/cancel'].includes(u.pathname)&&req.method==='POST'){
   const d=this.data,b=await req.json(),cancel=u.pathname==='/cancel';
   try{
    if(d.coin?.pending)await this.flushFunding();
    if(cancel&&d.status==='ended')return json(publicState(d));
    if(d.status!=='lobby'||(!cancel&&d.tables.some(t=>t.provisioned)))return json({error:'Registration is already locked.'},409);
    const p=this.player(b.playerId);
    if(!p||cancel!==p.host)return json({error:'This seat cannot perform that action.'},403);
    if(d.coin)await (cancel?this.fund('cancel'):this.fund('withdraw',{member:p.member},{playerId:p.id}));
    else{if(cancel)this.closeLobby();else this.removeLobbyPlayer(p.id);await this.save()}
    if(cancel)await this.syncGameRegistrySnapshot();
    return json(publicState(d));
   }catch(error){return json({error:error.message},error.status??409)}
  }
  if(u.pathname==='/provision'&&req.method==='POST'){
   if(this.transitionInFlight)return this.busy('provision');if(this.data.status!=='lobby')return json({error:'Tables can only be provisioned before the tournament starts.'},409);if(this.data.players.length<2)return json({error:'At least two players are required to provision tables.'},409);
   this.transitionInFlight='provision';try{return json({tables:await this.provisionTables()},201)}catch(e){return json({error:e.message},503)}finally{this.transitionInFlight=null}
  }
  if(u.pathname==='/start'&&req.method==='POST'){
   if(this.transitionInFlight)return this.busy('start');
   if(['running','paused','break-pending','break'].includes(this.data.status)&&this.data.startedAt)return json(publicState(this.data));
   if(['finished','ended'].includes(this.data.status))return json({error:'Tournament is already complete.',state:publicState(this.data)},409);
   if(!['lobby','starting'].includes(this.data.status))return json({error:'Tournament cannot start from its current state.',state:publicState(this.data)},409);if(this.data.players.length<2)return json({error:'At least two players are required to start.'},409);
   if(this.data.coin?.pending){
    try{await this.flushFunding()}catch(error){return json({error:error.message},error.status??503)}
   }
   if(this.data.status==='ended')return json({error:'Tournament was cancelled.'},409);
   if(this.data.coin&&!validPayout(this.data.coin.buyIn,this.data.players.length,this.data.coin.shares))
    return json({error:'Current registrations cannot fund the locked prize distribution.',state:publicState(this.data)},409);
   this.transitionInFlight='start';
   try{
    const b=await req.json().catch(()=>({}));
    if(this.data.status==='lobby'){this.data.status='starting';this.data.transition={type:'start',startedAt:Date.now(),effectiveAt:null};await this.save();this.scheduleCoordinatorAlarm()}
    else if(!this.data.transition){this.data.transition={type:'start',startedAt:Date.now(),effectiveAt:null};await this.save()}
    try{if(this.data.tables.some(t=>!t.provisioned))await this.provisionTables()}catch(e){this.data.status='lobby';this.data.transition=null;await this.save();return json({error:`Tournament table provisioning failed: ${e.message}`,state:publicState(this.data)},503)}
    if(this.data.coin&&this.data.coin.receipt.status!=='started'){
     try{await this.fund('start',{players:this.data.players.map(p=>p.member)})}
     catch(error){
      if(!this.data.coin.pending){this.data.status='lobby';this.data.transition=null;await this.save()}
      return json({error:error.message,state:publicState(this.data)},error.status??503);
     }
    }
    const now=Number(this.data.transition?.effectiveAt)||Number(b.now)||Date.now();if(!this.data.transition.effectiveAt){this.data.transition.effectiveAt=now;this.data.startedAt=now;this.data.clock.levelStartedAt=now;this.data.clock.paused=false;this.data.clock.pausedAt=null;scheduleFirstBreak(this.data.breakSchedule,now);this.data.endedAt=null;this.data.endedByHost=false;await this.save()}
    const failures=await this.controlTables('start',now);if(failures.length){
     await beginTournamentRecovery(this,'child-start',Date.now());this.data.transition=null;await this.save();
     return json({error:'One or more child tables could not start.',failures,state:publicState(this.data)},503);
    }
    this.data.status='running';this.data.watchdogAt=Date.now()+TOURNAMENT_WATCHDOG_MS;this.data.transition=null;this.data.tables.forEach(t=>{if(t.status!=='closed')t.status='running'});for(const p of this.data.players)if(!p.eliminated&&p.accountId)this.queueTelegramNotification({id:`start:${this.data.startedAt}:${p.id}`,kind:'tournament-start',playerId:p.id,code:this.data.code,tableNumber:Number(p.tableNumber),seat:Number(p.seat)});await this.save();this.scheduleTelegramNotifications();return json(publicState(this.data,now));
   }finally{this.transitionInFlight=null}
  }
  if(u.pathname==='/clock'&&req.method==='GET')return json(tournamentClockState(this.data.clock));
  if(u.pathname==='/hand-blinds'&&req.method==='GET')return json(blindsForNewHand(this.data.clock));
  const tableMatch=u.pathname.match(/^\/tables\/(\d+)\/(sync|report|ack-moves)$/);
  if(tableMatch&&tableMatch[2]==='sync'&&req.method==='GET'){try{const n=Number(tableMatch[1]),now=Date.now(),atBoundary=u.searchParams.get('atBoundary')==='1';if(atBoundary){this.observeBreakBoundary(n,now);await this.maybeStartScheduledBreak(now)}if(atBoundary&&this.data.status==='running'){const moves=this.maybeScheduleMoves(n);if(moves.length)this.assertTournamentChipSupply()}await this.save();return json(this.tableSnapshot(n,now))}catch(e){return json({error:e.message},404)}}
  if(tableMatch&&tableMatch[2]==='report'&&req.method==='POST'){if(['recovering','cancelling','ended'].includes(this.data.status))return json({error:'Tournament gameplay is suspended.'},409);try{const n=Number(tableMatch[1]),raw=await req.json(),outcome=this.reportTable(n,raw),now=Number(raw?.completedAt)||Date.now();if(outcome.kind==='new')await this.maybeStartScheduledBreak(now);if(outcome.kind==='new'&&this.data.status==='running')this.maybeScheduleMoves(n);if(this.data.status==='finished')this.queueTournamentResultNotifications();await this.save();if(this.data.status==='finished'){this.armPostgame(this.data.finishedAt||now);this.scheduleTelegramNotifications();await this.syncTournamentResults();await this.syncGameRegistrySnapshot()}return json(this.tableSnapshot(n,now))}catch(e){return json({error:e.message},400)}}
  if(tableMatch&&tableMatch[2]==='ack-moves'&&req.method==='POST'){try{const n=Number(tableMatch[1]),b=await req.json();this.acknowledgeMoves(n,b.moves||b.moveIds);this.assertTournamentChipSupply();await this.save();this.scheduleTelegramNotifications();return json(this.tableSnapshot(n))}catch(e){return json({error:e.message},400)}}
  if(u.pathname==='/pause'&&req.method==='POST'){
   if(this.transitionInFlight)return this.busy('pause');if(this.data.status==='paused'&&!this.data.transition)return json(publicState(this.data));if(!['running','paused'].includes(this.data.status))return json({error:'Tournament is not running.',state:publicState(this.data)},409);
   this.transitionInFlight='pause';try{const b=await req.json().catch(()=>({})),now=Number(b.now)||Date.now();if(this.data.status==='running'){pauseTournamentClock(this.data.clock,now);this.data.manualPauseStartedAt=now}this.data.status='paused';this.data.transition={type:'pause',startedAt:now};await this.save();const failures=await this.controlTables('pause',now);this.data.transition=null;await this.save();return json({...publicState(this.data,now),childFailures:failures},failures.length?503:200)}finally{this.transitionInFlight=null}
  }
  if(u.pathname==='/resume'&&req.method==='POST'){
   if(this.transitionInFlight)return this.busy('resume');if(this.data.status==='running'&&!this.data.transition)return json(publicState(this.data));if(!['paused','running'].includes(this.data.status))return json({error:'Tournament is not paused.',state:publicState(this.data)},409);
   this.transitionInFlight='resume';try{const b=await req.json().catch(()=>({})),now=Number(b.now)||Date.now();if(this.data.status==='paused'){const pausedFor=Math.max(0,now-Number(this.data.clock?.pausedAt||now));shiftScheduledBreak(this.data.breakSchedule,pausedFor);resumeTournamentClock(this.data.clock,now);this.data.manualPauseStartedAt=null}this.data.status='running';this.data.transition={type:'resume',startedAt:now};await this.save();const failures=await this.controlTables('resume',now);if(failures.length){const failedAt=Date.now();pauseTournamentClock(this.data.clock,failedAt);this.data.status='paused';this.data.transition={type:'pause',startedAt:failedAt};await this.controlTables('pause',failedAt);this.data.transition=null;await this.save();return json({error:'One or more child tables could not resume.',failures,state:publicState(this.data,failedAt)},503)}this.data.transition=null;await this.save();return json(publicState(this.data,now))}finally{this.transitionInFlight=null}
  }
  if(u.pathname==='/end'&&req.method==='POST'){
   if(['recovering','cancelling'].includes(this.data.status))return json({error:'This tournament requires operator recovery.'},409);
   if(this.data.coin)return json({error:'A funded tournament must resume and finish. Contact support for recovery.'},409);
   if(this.transitionInFlight)return this.busy('end');if(this.data.status==='ended')return json(publicState(this.data));if(!['running','paused','break-pending','break'].includes(this.data.status))return json({error:'Tournament is not active.',state:publicState(this.data)},409);
   this.transitionInFlight='end';try{const b=await req.json().catch(()=>({})),now=Number(b.now)||Date.now();this.data.status='ended';this.data.transition={type:'end',startedAt:now};this.data.endedByHost=true;this.data.endedAt=now;this.data.pendingMoves=[];armPostgameWindow(this.data,now);await this.save();const failures=await this.controlTables('close',now);this.data.tables.forEach(t=>{if(t.provisioned){t.status='closed';t.closedAt??=now}});this.data.transition=null;await this.save();this.scheduleCoordinatorAlarm(now);await this.syncGameRegistrySnapshot();return json({...publicState(this.data,now),childFailures:failures})}finally{this.transitionInFlight=null}
  }
  return json({error:'Not found.'},404)
 }
}
