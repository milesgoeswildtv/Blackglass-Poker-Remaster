import { useInterfaceFeedback, useConfirmedArrival, useSeatAttention } from './audio/interface-feedback.js';
import React,{useEffect,useRef,useState}from'react';
import'./styles.css';
import'./production-assets.css';
import'./history.css';
import'./social.css';
import'./support-ui.css';
import Lobby from'./Lobby.jsx';
import { EntryMetrics, lobbyRequest } from './cinema/CoinLobby.jsx';
import { coinText, COIN_CAPACITY, COIN_TIERS } from '../shared/coin-tiers.js';
import { PokerCopy } from './PokerName.jsx';
import { PokerNightPage } from './PokerNights.jsx';
import{networkSignIn}from'./AccessHome.jsx';
import AfterdarkPreview from'./AfterdarkPreview.jsx';
import DesktopQA from'./DesktopQA.jsx';
import TournamentRoute from'./TournamentRoute.jsx';
import HandReplay from'./HandReplay.jsx';
import{TableTopbar,PokerFelt,TableHUD}from'./TableSurface.jsx';
import { TableDrawers } from './TableDrawers.jsx';
import{ThrowablePicker,ThrowableEffects}from'./TableThrowables.jsx';
import { AppearanceButton } from './Appearance.jsx';
import { TablePreview, Wordmark } from './PokerPreview.jsx';
import{globalTournamentStats}from'./mtt-view.js';
import{sessionToken,tournamentSessionToken,rememberPlayerSession,rememberSpectatorSession,rememberRouteSession,rememberTournamentSession,clearTableSession}from'./session.js';
import{useTableConnection}from'./useTableConnection.js';
import{shareGameInvite}from'./platform.js';
import{normalizePreAction,resolvePreAction}from'./pre-actions.js';
function nextLive(players,i){for(let k=1;k<=players.length;k++){const n=(i+k)%players.length;if(!players[n]?.eliminated)return n}return i}
function positions(state){if(!state?.started||!state.players.length)return{};const alive=state.players.filter(p=>!p.eliminated),d=state.dealerIndex;let sb,bb;if(alive.length===2){sb=d;bb=nextLive(state.players,sb)}else{sb=nextLive(state.players,d);bb=nextLive(state.players,sb)}return{[d]:'D',[sb]:(d===sb?'D/SB':'SB'),[bb]:'BB'}}
function fmtTime(ms){const s=Math.max(0,Math.ceil(ms/1000));return`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`}
function RouteAccountGate({ children }) {
 const [status,setStatus]=useState('loading');
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/api/auth/me',{cache:'no-store',signal:controller.signal}).then(async response=>{
   if(response.status===401){setStatus('login');return}
   if(!response.ok)throw new Error('Account unavailable.');
   const data=await response.json();
   if(data.identity?.displayName)localStorage.setItem('ftp_name',data.identity.displayName);
   setStatus('ready');
  }).catch(()=>{if(!controller.signal.aborted)setStatus('error')});
  return()=>controller.abort();
 },[]);
 if(status==='ready')return children;
 return <main className="tablePage clubEntry"><a className="ghost top" href="#/">← Lobby</a>
  <section className="inviteJoin productionInvite pokerEntryCard">
   <Wordmark/>
   <h2>{status==='loading'?'Checking your Network session…':status==='error'?'Account unavailable':'Sign in to take a seat'}</h2>
   {status==='login'&&<a className="primary" href={networkSignIn(location.hash)}>Log in through CrashØut NetwØrk</a>}
   {status==='error'&&<button className="primary" onClick={()=>location.reload()}>Retry</button>}
  </section>
 </main>;
}

function Practice({onExit}){
 const [token,setToken]=useState('');
 const [error,setError]=useState('');
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/api/practice',{method:'POST',signal:controller.signal}).then(async response=>{
   const body=await response.json();
   if(!response.ok||!body.token)throw new Error(body.error||'Practice is unavailable.');
   setToken(body.token);
  }).catch(error=>{if(!controller.signal.aborted)setError(error.message)});
  return()=>controller.abort();
 },[]);
 if(token)return <Table code="Practice" kind="practice" fixedToken={token} onExit={onExit}/>;
 return <main className="tablePage clubEntry"><button className="ghost top" onClick={onExit}>← Lobby</button><div className="loading"><PokerCopy>{error||'Setting up your practice table…'}</PokerCopy></div></main>;
}

export default function App(){if(new URLSearchParams(location.search).get('afterdarkPreview')==='1')return <AfterdarkPreview/>;return <LiveApp/>}
function LiveApp(){
 const [route,setRoute]=useState(location.hash);
 useEffect(()=>{const sync=()=>setRoute(location.hash);addEventListener('hashchange',sync);return()=>removeEventListener('hashchange',sync)},[]);
 const exit=()=>{location.hash='';setRoute('')};
 const directory=()=>{location.hash='#/join';setRoute('#/join')};
 if(/^#\/desktop-qa(?:$|\?)/i.test(route))return <DesktopQA/>;
 const night=route.match(/^#\/night\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/);
 if(night)return <RouteAccountGate key={night[1]}><PokerNightPage id={night[1]}/></RouteAccountGate>;
 if(route==='#/practice')return <RouteAccountGate><Practice onExit={exit}/></RouteAccountGate>;
 const match=route.match(/^#\/(table|tournament)\/([A-Z0-9]{6})(?:$|\?)/i);
 if(!match){
  const panel=route==='#/join'?'join':route==='#/tournaments'?'tournaments':'';
  return <Lobby key={panel||'home'} initialPanel={panel}/>;
 }
 const kind=match[1].toLowerCase(),code=match[2].toUpperCase();
 return <RouteAccountGate key={`${kind}:${code}`}>{kind==='table'?<Table code={code} onExit={exit} onDirectory={directory}/>
  :<TournamentRoute code={code} onExit={exit} renderTable={({token,session})=><Table code={code}
   onExit={exit} kind="tournament" fixedToken={token} tournamentSession={session}/>}/>}</RouteAccountGate>;
}
function Table({code,onExit,onDirectory,kind='table',fixedToken='',tournamentSession=null}){const params=new URLSearchParams(location.hash.split('?')[1]||''),queryToken=kind==='practice'?'':params.get('token')||'',savedToken=kind==='tournament'?tournamentSessionToken(code):sessionToken(code),[token,setToken]=useState(fixedToken||queryToken||savedToken),recoveryAttempted=useRef(false);const{state,snapshotKind,error:err,setError:setErr,realtime,action,throwables,throwThrowable,expired}=useTableConnection(code,token,kind),[raise,setRaise]=useState(null),[joining,setJoining]=useState(false),[watching,setWatching]=useState(false),inviteLock=useRef(false),[now,setNow]=useState(Date.now()),[copied,setCopied]=useState(false),[showRoom,setShowRoom]=useState(false),[actionPending,setActionPending]=useState(false),decisionLock=useRef(false),[showHistory,setShowHistory]=useState(false),[showChat,setShowChat]=useState(false),[unreadChat,setUnreadChat]=useState(0),[chatDraft,setChatDraft]=useState(''),[preAction,setPreAction]=useState(null),[replayHand,setReplayHand]=useState(null),[ownerTools,setOwnerTools]=useState(false),[ownerToolsConfigured,setOwnerToolsConfigured]=useState(false),[testBotToolsEnabled,setTestBotToolsEnabled]=useState(true),[throwTarget,setThrowTarget]=useState(''),identityApplied=useRef(''),preActionFiring=useRef(false),chatSeen=useRef(new Set()),chatSeeded=useRef(false);
useEffect(()=>{recoveryAttempted.current=false;setToken(fixedToken||queryToken||savedToken||'')},[code]);useEffect(()=>{if(!queryToken)return;if(kind==='tournament')rememberTournamentSession(code,queryToken);else rememberRouteSession(code,queryToken);setToken(queryToken)},[code,queryToken,kind]);useEffect(()=>{if(fixedToken)setToken(fixedToken)},[fixedToken]);useEffect(()=>{if(kind!=='table'||token||recoveryAttempted.current)return;recoveryAttempted.current=true;let live=true;(async()=>{try{const r=await fetch(`/api/tables/${code}/recover`,{method:'POST',headers:{'content-type':'application/json'},body:'{}'}),j=await r.json().catch(()=>({}));if(r.ok&&j.token&&live){rememberPlayerSession(code,j.token);setToken(j.token);setErr('')}}catch{}})();return()=>{live=false}},[code,kind,token,setErr]);useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),200);return()=>clearInterval(id)},[]);
useEffect(()=>{let live=true;fetch('/api/auth/me',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(j=>{if(!live)return;setOwnerTools(!!j?.ownerTools);setOwnerToolsConfigured(!!j?.ownerToolsConfigured);setTestBotToolsEnabled(j?.testBotToolsEnabled!==false)}).catch(()=>{if(live){setOwnerTools(false);setOwnerToolsConfigured(false);setTestBotToolsEnabled(false)}});return()=>{live=false}},[]);
useEffect(()=>{if(kind==='tournament'||!state?.postgameEndsAt)return;const delay=Math.max(0,Number(state.postgameEndsAt)-Date.now())+150,id=setTimeout(()=>{clearTableSession(code);onExit()},delay);return()=>clearTimeout(id)},[code,kind,state?.postgameEndsAt,onExit]);
useEffect(()=>{if(kind==='tournament'||!expired||!token)return;clearTableSession(code);onExit()},[code,kind,expired,onExit,token]);
const viewer=state?.viewer,isSpectator=viewer?.type==='spectator',me=isSpectator?null:state?.players.find(p=>p.token===token),throwTargetPlayer=state?.players.find(p=>p.id===throwTarget&&p.id!==me?.id)||null;
const feedback=useInterfaceFeedback();
const tablePath=`#/table/${code}`;
useConfirmedArrival(tablePath,kind==='table'&&!!me);
const waiting=kind==='table'&&!!me&&!!state&&!state.started&&state.street==='waiting';
useSeatAttention(waiting?`${code}:${me.id}`:null,
 waiting&&state.players.length>=(state.coinTable?.minPlayers||2),snapshotKind==='live'&&realtime==='live');

const [entryWallet,setEntryWallet]=useState(null);
const needsEntry=kind==='table'&&!!state?.coinTable&&!state.started&&state.street!=='finished'&&!me&&!isSpectator&&state.players.length<COIN_CAPACITY;
useEffect(()=>{
 if(!needsEntry)return;
 const controller=new AbortController();
 lobbyRequest(`/api/tables/${code}/entry`,{signal:controller.signal})
  .then(result=>{if(!controller.signal.aborted)setEntryWallet(result)})
  .catch(error=>{if(!controller.signal.aborted)setEntryWallet({error:error.message})});
 return ()=>controller.abort();
},[code,needsEntry]);
useEffect(()=>{chatSeen.current=new Set();chatSeeded.current=false;setUnreadChat(0)},[code,token]);
useEffect(()=>{const messages=Array.isArray(state?.chat)?state.chat:[],seen=chatSeen.current,selfName=String(viewer?.name||me?.name||'');if(!chatSeeded.current){for(let i=0;i<messages.length;i++){const m=messages[i],key=String(m?.id||`${m?.at||''}:${m?.name||''}:${m?.message||''}:${i}`);seen.add(key)}chatSeeded.current=true;return}let fresh=0;for(let i=0;i<messages.length;i++){const m=messages[i],key=String(m?.id||`${m?.at||''}:${m?.name||''}:${m?.message||''}:${i}`);if(seen.has(key))continue;seen.add(key);const own=selfName&&String(m?.name||'')===selfName;if(!showChat&&!own&&m?.type!=='system')fresh++}while(seen.size>180)seen.delete(seen.values().next().value);if(showChat){if(unreadChat)setUnreadChat(0)}else if(fresh)setUnreadChat(count=>count+fresh)},[state?.chat,showChat,viewer?.name,me?.name]);
function toggleChat(){
 if(!showChat){setUnreadChat(0);feedback.notify('panel')}
 setShowChat(!showChat)
}
function toggleRoom(){if(!showRoom)feedback.notify('panel');setShowRoom(!showRoom)}
function toggleHistory(next){if(!showHistory)feedback.notify('panel');setShowHistory(next)}

useEffect(()=>{if(!preAction)return;if(!state||!me||isSpectator||Number(preAction.handNumber)!==Number(state.handNumber||0)){setPreAction(null);return}const resolved=resolvePreAction(preAction.kind,state,me);if(resolved.status==='cancel'){setPreAction(null);return}if(resolved.status!=='action'||preActionFiring.current)return;preActionFiring.current=true;setPreAction(null);submitDecision(resolved.action).finally(()=>{preActionFiring.current=false})},[preAction,state,me,isSpectator,action]);
function queuePreAction(kind){const next=normalizePreAction(kind);if(!next||!state||!me||isSpectator)return;setPreAction(current=>current?.kind===next&&Number(current.handNumber)===Number(state.handNumber||0)?null:{kind:next,handNumber:Number(state.handNumber||0)})}
useEffect(()=>{if(!me||isSpectator)return;const key=`${code}:${me.id}`;if(identityApplied.current===key)return;identityApplied.current=key;action('profile').then(ok=>{if(!ok)identityApplied.current=''})},[code,me?.id,isSpectator,action]);
async function enterFromInvite(spectator) {
 if(inviteLock.current||!spectator&&state.coinTable&&!(entryWallet?.balance>=state.coinTable.buyIn))return;
 const ticket=feedback.begin?.();
 inviteLock.current=true;
 const setPending=spectator?setWatching:setJoining;
 const endpoint=spectator?'spectate':'join';
 const message=spectator?'Could not watch table.':'Could not take a seat.';
 setPending(true);
 setErr('');
 try{
  const response=await fetch(`/api/tables/${code}/${endpoint}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(!spectator&&state.coinTable?{coinQuote:state.coinTable.buyIn}:{})});
  const result=await response.json();
  if(!response.ok||!result.token){setErr(result.error||message);feedback.notify('reject',ticket);return}
  const remember=spectator?rememberSpectatorSession:rememberPlayerSession;
  remember(code,result.token);
  if(!spectator)feedback.arriving?.(tablePath,ticket);
  setToken(result.token);
  location.hash=`#/table/${code}?token=${result.token}`;
 }catch{setErr(message);feedback.notify('reject',ticket)}finally{inviteLock.current=false;setPending(false)}
}
async function sendChat(){const message=chatDraft.trim();if(!message)return;const base=kind==='practice'?'/api/practice':kind==='tournament'?`/api/tournaments/${code}/table`:`/api/tables/${code}`,r=await fetch(`${base}/chat`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token,message})}),j=await r.json();if(!r.ok)return setErr(j.error||'Could not send message.');setChatDraft('')}
async function openReplay(hand){if(!hand?.handNumber)return;const ticket=feedback.begin?.();const base=kind==='practice'?'/api/practice':kind==='tournament'?`/api/tournaments/${code}/table`:`/api/tables/${code}`;try{const r=await fetch(`${base}/action`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token,type:'replay',handNumber:hand.handNumber})}),j=await r.json();if(!r.ok){setErr(j.error||'Could not load that hand replay.');feedback.notify('reject',ticket);return}setReplayHand(j.hand);setErr('');feedback.notify('panel',ticket)}catch{setErr('Hand replay could not reach the table.');feedback.notify('reject',ticket)}}
async function submitDecision(type,amount,targetId,extra){
 if(decisionLock.current)return false;
 decisionLock.current=true;
 setActionPending(true);
 try{return await action(type,amount,targetId,extra)}
 finally{decisionLock.current=false;setActionPending(false)}
}
function closePanels(){
 setShowRoom(false);setShowHistory(false);setShowChat(false);
 document.getElementById('bg-room-toggle')?.focus()
}
async function performAction(type,amount,targetId,extra){if(['fold','check','call','raise','allin','sitout','sitin','end'].includes(type))setPreAction(null);const decide=['fold','check','call','raise','allin'].includes(type);const ok=await (decide?submitDecision:action)(type,amount,targetId,extra);if(ok&&type==='raise')setRaise(null);return ok}
async function tournamentControl(type){try{const r=await fetch(`/api/tournaments/${code}/${type}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token})}),j=await r.json();if(!r.ok)return setErr(j.error||`Could not ${type} tournament.`);setErr('')}catch{setErr('Tournament control could not reach the coordinator.')}}

if(!state)return <main className="tablePage pokerEntryPage clubEntry">
 <header className="pokerRouteHeader"><button type="button" className="pokerSecondary" onClick={onExit}>← Lobby</button><Wordmark/><AppearanceButton/></header>
 <section className="pokerEntryCard" aria-live="polite">
  <div className="pokerEyebrow">{kind==='practice'?'PRACTICE':`TABLE ${code}`}</div>
  <h1>{expired?'This game has closed.':err?'Table unavailable.':kind==='tournament'?'Your tournament table is ready.':'Pulling up a chair…'}</h1>
  {err&&<p><PokerCopy>{err}</PokerCopy></p>}
  {err&&<button type="button" className="pokerSecondary" onClick={onExit}>Return to lobby</button>}
 </section>
 </main>;
if(kind==='tournament'&&!me)return <main className="tablePage"><button className="ghost top" onClick={onExit}>← Lobby</button><div className="loading">{state.tableMove?'Moving you to your new tournament table…':err||'Resolving your tournament seat…'}</div></main>;
const shareLink=`${location.origin}${location.pathname}${kind==='tournament'?`#/tournament/${code}`:`#/table/${code}`}`;
if(!me&&!isSpectator)return <main className="tablePage pokerEntryPage clubEntry">
 <header className="pokerRouteHeader"><button type="button" className="pokerSecondary" onClick={onExit}>← Lobby</button><Wordmark/><AppearanceButton/></header>
 <section className="inviteJoin productionInvite pokerEntryCard">
  <div className="pokerEyebrow">NO-LIMIT HOLD’EM · TABLE {code}</div>
  <h1>{state.street==='finished'?'This game has closed.':state.started?'This hand is underway.':state.players.length>=(state.capacity||9)?'This table is full.':'Your seat is waiting.'}</h1>
  <p>{state.street==='finished'?'Return to the lobby to find another table.':state.started?'Watch the game from the rail.':state.players.length>=(state.capacity||9)?'You can still watch from the rail.':'Join this table with your Network account.'}</p>
  <TablePreview occupants={state.players} capacity={state.capacity||9}/>
  <p className="pokerEntryOccupancy">{state.players.length} / {state.capacity||9} seats occupied</p>
  {needsEntry&&<div className="coinDirectEntry">
   {entryWallet?.balance!=null?<EntryMetrics table={{...state.coinTable,startingChips:state.startingChips}} balance={entryWallet.balance}/>
    :<p role="status">{entryWallet?.error||'Checking CØIN entry…'}</p>}
  </div>}
  {err&&<p className="inlineError" role="alert"><PokerCopy>{err}</PokerCopy></p>}
  <div className="pokerEntryActions">
   {state.street!=='finished'&&!state.started&&state.players.length<(state.capacity||9)&&<button type="button" className="pokerPrimary" disabled={joining||watching||!!state.coinTable&&!(entryWallet?.balance>=state.coinTable.buyIn)} onClick={()=>enterFromInvite(false)}>{joining?'Joining…':state.coinTable?`Buy in · ${state.coinTable.buyIn.toLocaleString()} CØIN`:'Take a Seat'}</button>}
   {state.street==='finished' ? <button type="button" className="pokerSecondary" onClick={onExit}>Return to lobby</button>
     : <button type="button" className="pokerSecondary" disabled={joining||watching} onClick={()=>enterFromInvite(true)}>{watching?'Connecting…':'Watch as Spectator'}</button>}
  </div>
 </section>
 </main>;
const localAlive=state.players.filter(p=>!p.eliminated).length,strength=state.handStrength||'',turnLeft=state.turnDeadline&&!state.paused?Math.max(0,Math.ceil((state.turnDeadline-now)/1000)):null,postgameLeft=state.postgameEndsAt?Math.max(0,Number(state.postgameEndsAt)-now):null,pos=positions(state),alive=kind==='tournament'?Number(tournamentSession?.tournament?.fieldRemaining??localAlive):localAlive,levels=Array.isArray(state.blindStructure)&&state.blindStructure.length?state.blindStructure:[[state.smallBlind,state.bigBlind]],next=levels[Math.min(levels.length-1,(state.blindLevel||0)+1)],blindLeft=kind==='tournament'&&state.tournamentClock?fmtTime(state.tournamentClock.remainingMs):state.started&&state.levelStartedAt&&!state.paused?fmtTime(state.blindMinutes*60000-(now-state.levelStartedAt)):'—',finished=state.street==='finished',tournamentRanks=kind==='tournament'?globalTournamentStats(tournamentSession?.tournament):[],stackRank=kind==='tournament'?tournamentRanks.findIndex(p=>p.id===tournamentSession?.session?.playerId)+1:0;
async function copyInvite(){await shareGameInvite(kind,code,shareLink);setCopied(true);setTimeout(()=>setCopied(false),1500)}
async function sendThrowable(throwableId){if(!throwTargetPlayer)return false;const ok=await throwThrowable(throwTargetPlayer.id,throwableId);if(ok)setThrowTarget('');return ok}
const turnRatio=state.turnDeadline&&!state.paused?Math.min(1,Math.max(0,(state.turnDeadline-now)/((state.turnSeconds||30)*1000))):0;
const pregame=!state.started&&!finished,ready=state.players.length>=(state.coinTable?.minPlayers||2),displayCode=kind==='tournament'?`${code} • T${state.tournamentTableNumber||'?'}`:code;
return <main className={`tablePage cinemaTableEntry ${state.started||finished?'gameplayV3Page':'pregameTablePage'}`} data-panels={(showRoom || showHistory || showChat) ? 'open' : undefined}>
<TableTopbar code={displayCode} state={state} onExit={state.coinTable&&!finished?onDirectory||onExit:onExit} showRoom={showRoom}
  onToggleRoom={toggleRoom} realtime={realtime} panelsOpen={showRoom||showHistory||showChat} onImmersion={closePanels}/>{finished&&state.coinTable&&<div className="postgameCloseBar">
  {state.coinTable.finalized==='settled'?state.coinTable.prizes.map(({place,coin})=>`#${place} ${coin.toLocaleString()} CØIN`).slice(0,3).join(' · ')
    :state.coinTable.finalized==='cancelled'?'Buy-ins refunded':'CØIN settlement pending'}</div>}{finished&&postgameLeft!=null&&<div className="postgameCloseBar">TABLE CLOSES IN <b>{fmtTime(postgameLeft)}</b></div>}{isSpectator&&<div className="spectatorRibbon productionSpectator">◉ WATCHING AS {viewer.name.toUpperCase()} • READ ONLY</div>}{kind==='tournament'&&<div className={`mttFieldBar ${alive<=8?'finalTable':''}`}><span>{alive<=8?'FINAL TABLE':`${alive} LEFT`}</span><b>{stackRank>0?`STACK RANK #${stackRank}`:'GLOBAL FIELD'}</b><span>TABLE {state.tournamentTableNumber||'?'}</span></div>}{kind==='tournament'&&tournamentSession?.session?.host&&state.started&&<div className="mttHostBar"><small>TOURNAMENT DIRECTOR</small><button className="ghost" onClick={()=>tournamentControl(state.paused?'resume':'pause')}>{state.paused?'Resume All Tables':'Pause All Tables'}</button>{tournamentSession.tournament?.mode!=='coin'&&<button className="ghost mttEnd" onClick={()=>{if(window.confirm('End this tournament for every table? This cannot be resumed.'))tournamentControl('end')}}>End Tournament</button>}</div>}{pregame&&kind==='table'&&<section className="pregameRoom" aria-label="PØker staging room"><div className="pregameHeaderLeft"><span>TABLE STAGING</span><h2>{ready?'THE TABLE IS READY.':'WAITING FOR PLAYERS.'}</h2><p>{me?.host?(state.scheduledStartAt?`Scheduled start ${new Date(state.scheduledStartAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}. Wait for confirmed seats or the end of the 15-minute hold.`:ready?'Everyone seated? Start when you’re ready to deal.':`Send the code or invite link. You need ${state.coinTable?.minPlayers||2} players to start.`):'You’re seated. The host will start when the room is ready.'}</p></div><div className="pregameHeaderRight"><div className="pregameCount"><b>{state.players.length}<small>/{state.capacity||9}</small></b><span>SEATED</span></div><div className="pregameInviteCluster">{me?.host&&<button className="pregameInviteButton" onClick={copyInvite}>{copied?'COPIED ✓':'SHARE LINK'}</button>}<strong className="pregameCode">{code}</strong></div></div>{state.coinTable&&<div className="coinStaging">
 <span>{COIN_TIERS[state.coinTable.tier]} tier · {state.startingChips.toLocaleString()} starting chips</span>
 <b>{coinText(state.coinTable.fundedPot)} funded</b><span>{coinText(state.coinTable.buyIn*COIN_CAPACITY)} maximum</span>
 <button type="button" className="pokerSecondary" onClick={onDirectory}>View table directory</button>
 {me&&<button type="button" className="pokerSecondary"
  onClick={async()=>{if(await action(me.host?'cancelCoin':'withdrawCoin')&&!me.host){clearTableSession(code);(onDirectory||onExit)()}}}>
  {me.host?'Cancel and refund table':'Leave and refund buy-in'}</button>}
 </div>}<div className="pregameBlindBadge">{Number(state.smallBlind||0).toLocaleString()} / {Number(state.bigBlind||0).toLocaleString()} NLH</div></section>}<div className="pokerPlayZone"><PokerFelt key={`${state.code}:${state.tournamentTableNumber ?? ""}:${token}`} state={state} snapshotKind={snapshotKind} realtime={realtime} finished={finished} pos={pos} turnLeft={turnLeft} turnRatio={turnRatio} me={me} onKick={id=>performAction('kick',0,id)} onThrowTarget={player=>setThrowTarget(player.id)} throwingEnabled={kind!=='practice'&&!!me&&!isSpectator&&!finished}/><ThrowableEffects events={throwables}/>{throwTargetPlayer&&!finished&&!isSpectator&&<ThrowablePicker target={throwTargetPlayer} onThrow={sendThrowable} onClose={()=>setThrowTarget('')}/>}<TableHUD state={state} me={me} isSpectator={isSpectator} strength={strength} turnLeft={turnLeft} turnRatio={turnRatio} position={pos[state.players.indexOf(me)]} actionPending={actionPending} raise={raise} setRaise={setRaise} showHistory={showHistory} setShowHistory={toggleHistory} showChat={showChat} chatEnabled={kind!=='practice'} unreadChat={unreadChat} onToggleChat={toggleChat} preAction={preAction?.kind||''} onPreAction={queuePreAction} showTestBot={!state.coinTable&&!state.scheduledStartAt&&testBotToolsEnabled&&(ownerTools||(!ownerToolsConfigured&&!!me?.host))} onAction={performAction}/></div><TableDrawers state={state} code={displayCode} kind={kind} left={showRoom} right={showHistory} chat={showChat}
  closeLeft={()=>setShowRoom(false)} closeRight={()=>setShowHistory(false)} closeChat={()=>setShowChat(false)}
  onExit={onExit} onInvite={kind==='practice'?null:copyInvite} copied={copied} onReplay={openReplay} chatDraft={chatDraft}
  setChatDraft={setChatDraft} onSend={sendChat} viewer={viewer} realtime={realtime}
  blindLeft={blindLeft} next={next} me={me} onAction={performAction}/>
{replayHand&&<HandReplay hand={replayHand} onClose={()=>setReplayHand(null)}/>} {err&&<div className="toast" onClick={()=>setErr('')}><PokerCopy>{err}</PokerCopy></div>}</main>}
