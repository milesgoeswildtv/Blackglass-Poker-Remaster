import { useInterfaceFeedback, useConfirmedArrival, useSeatAttention } from './audio/interface-feedback.js';
import React,{useCallback,useEffect,useRef,useState}from'react';
import'./mtt-lobby.css';
import { PokerCopy } from './PokerName.jsx';
import { AppearanceButton } from './Appearance.jsx';
import{ordinal}from'./TablePanels.jsx';
import{globalTournamentStats,tournamentScreen,tournamentWinner}from'./mtt-view.js';
import{rememberTournamentSession,tournamentSessionToken,clearTournamentSession}from'./session.js';
import{shareGameInvite}from'./platform.js';
import { NETWORK_BASE } from './AccessHome.jsx';

function postgameClock(ms){const total=Math.max(0,Math.ceil(Number(ms||0)/1000)),m=Math.floor(total/60),s=String(total%60).padStart(2,'0');return`${m}:${s}`}
const coinText = amount => Number(amount).toLocaleString() + ' CØIN';
function TournamentFinance({ tournament, balance, placement, finished }) {
 const terms=tournament.finance;
 if(!terms)return <p>Free entry · tournament chips have no CØIN value.</p>;
 const paid=terms.status==='settled';
 const gross=paid?terms.awards.find(award=>award.place===placement)?.amount??0:null;
 return <div className="mttFinance" aria-label="Tournament CØIN">
  {terms.status==='refunded'?<p>Buy-ins refunded to CrashØut NetwØrk.</p>:<>
   <p>Prize pool {coinText(terms.pool)} · entry {coinText(terms.buyIn)}</p>
   {!finished&&balance!=null&&<p>NetwØrk balance {coinText(balance)}</p>}
   {!finished&&terms.joinDeadline&&<p>Registration expires {new Date(terms.joinDeadline).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}.</p>}
   {finished?<p role="status">{paid?(placement==null?'Payouts confirmed.':`Payout confirmed · gross ${coinText(gross)} · net ${gross>=terms.buyIn?'+':''}${coinText(gross-terms.buyIn)}`):'Payout pending. Confirmed prizes will appear in your NetwØrk balance.'}</p>:
    <><p>At least {terms.minPlayers} registered to start. {!terms.canStart&&'The current field cannot fund all prizes.'}</p>
    <details><summary>Projected prizes at {terms.registered} entries</summary>
     <ol>{terms.awards.map(({place,amount})=><li key={place}>{coinText(amount)} · {amount>=terms.buyIn?'+':''}{coinText(amount-terms.buyIn)} net</li>)}</ol>
    </details></>}
  </>}
 </div>;
}
function TournamentStandings({stats,finished,finance}){return <section className="mttResultStandingsPanel"><header><b>{finished?'FINAL STANDINGS':'GLOBAL STANDINGS'}</b><span>{stats.length} player{stats.length===1?'':'s'}</span></header><div>{stats.map((p,i)=><p key={p.id} className={p.finishPlace===1?'winner':''}><i>{p.finishPlace?ordinal(p.finishPlace):`#${i+1}`}</i><strong>{p.name}</strong><span>{!finished&&`${Number(p.chips||0).toLocaleString()} chips`}</span><em>{finance?.status==='settled'?coinText(finance.awards.find(a=>a.place===p.finishPlace)?.amount??0):`${Number(p.stats?.knockouts||0)} KO`}</em></p>)}</div></section>}
function TournamentResult({code,tournament,session,onExit}){const[now,setNow]=useState(Date.now());useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),500);return()=>clearInterval(id)},[]);const postgameLeft=tournament?.postgameEndsAt?Math.max(0,Number(tournament.postgameEndsAt)-now):null;useEffect(()=>{if(!tournament?.postgameEndsAt)return;const delay=Math.max(0,Number(tournament.postgameEndsAt)-Date.now())+150,id=setTimeout(()=>{clearTournamentSession(code);onExit()},delay);return()=>clearTimeout(id)},[code,tournament?.postgameEndsAt,onExit]);const mode=tournamentScreen(tournament,session),stats=globalTournamentStats(tournament),winner=tournamentWinner(tournament),mine=stats.find(p=>p.id===session.playerId),field=Number(tournament.fieldRemaining)||0,won=Number(session.finishPlace)===1,finished=mode==='finished',ended=mode==='ended';return <main className="tablePage mttLobbyPage"><div className="mttLobbyShell mttResultShell"><header className="mttLobbyHeader"><button className="ghost" onClick={onExit}>← Lobby</button><div><span>MULTI-TABLE TOURNAMENT</span><strong>{code}</strong></div><div/></header>{postgameLeft!=null&&<div className="postgameCloseBar">TOURNAMENT CLOSES IN <b>{postgameClock(postgameLeft)}</b></div>}<section className={`mttResultHero ${won?'winner':''} ${ended?'ended':''}`}><span className="eyebrow">{won?'TOURNAMENT CHAMPION':ended?'TOURNAMENT CLOSED':'TOURNAMENT RESULT'}</span><h1>{won?'You won.':ended?'Tournament ended.':finished?'Tournament complete.':`You finished ${ordinal(session.finishPlace)}.`}</h1><p>{won?'Last player standing.':ended?(tournament.cancelled?'This tournament was cancelled.':'The tournament director ended the event before a natural winner was decided.'):finished?`${winner?.name||'The winner'} took it down. You finished ${ordinal(session.finishPlace)}.`:`Your run is over. ${field} player${field===1?'':'s'} still fighting for it.`}</p><div className="mttResultMeta"><span>{stats.length} ENTRIES</span><span>{finished&&winner?`WINNER • ${winner.name}`:`${field} LEFT`}</span>{mine&&<span>{mine.stats.knockouts} KO</span>}</div></section><TournamentFinance tournament={tournament} placement={session.finishPlace} finished/><div className="mttResultStandings"><TournamentStandings stats={stats} finished={finished} finance={tournament.finance}/></div><button className="primary mttReturnButton" onClick={onExit}>Return to Lobby</button></div></main>}
function TournamentMove({code,move}){return <main className="tablePage mttLobbyPage"><div className="mttMoveScreen"><span className="eyebrow">TABLE CHANGE</span><div className="mttMoveRoute"><b>TABLE {move.from}</b><i>→</i><b>TABLE {move.to}</b></div><h2>Pack your chips.</h2><p>You’re moving to Seat {move.seat}. Your stack and tournament session are coming with you.</p><small>{code} • reconnecting automatically</small></div></main>}
function breakClock(ms){const total=Math.max(0,Math.ceil(Number(ms||0)/1000)),m=Math.floor(total/60),s=String(total%60).padStart(2,'0');return`${m}:${s}`}
function TournamentBreak({code,tournament,onExit}){const[tick,setTick]=useState(0);useEffect(()=>{const id=setInterval(()=>setTick(v=>v+1),250);return()=>clearInterval(id)},[]);const active=tournament.scheduledBreak||{},remaining=Math.max(0,Number(active.endsAt||0)-Date.now()),nextLevel=tournament.clock?.blindLevel!=null?Number(tournament.clock.blindLevel)+1:null;return <main className="tablePage mttLobbyPage"><div className="mttBreakScreen"><header><button className="ghost" onClick={onExit}>← Lobby</button><span>{code}</span></header><div className="mttBreakMark">☕</div><span className="eyebrow">TOURNAMENT BREAK</span><h1>{breakClock(remaining)}</h1><p>All tables are paused together. Your seat, stack, and Time Bank are locked in place.</p><div><span>BREAK #{Number(active.sequence||1)}</span>{nextLevel&&<span>LEVEL {nextLevel}</span>}</div><small>Play resumes automatically when the clock hits zero.</small></div></main>}

export default function TournamentRoute({code,onExit,renderTable}){
 const params=new URLSearchParams(location.hash.split('?')[1]||''),queryToken=params.get('token')||'',saved=tournamentSessionToken(code),[token,setToken]=useState(queryToken||saved),[recoveryDone,setRecoveryDone]=useState(!!(queryToken||saved)),[view,setView]=useState(null),[publicState,setPublicState]=useState(null),[name,setName]=useState(localStorage.getItem('ftp_name')||''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[copied,setCopied]=useState(false),[move,setMove]=useState(null),lastTable=useRef(null);
 const feedback=useInterfaceFeedback();
 const scope=feedback.begin;
 const poll=useRef({ sequence:0, applied:0, latest:null });
 const registrationLock=useRef(false);
 const [sessionLive,setSessionLive]=useState(false);
 const load=useCallback(async()=>{
  const sequence=++poll.current.sequence, ticket=scope?.();
  try{
   if(token){
    const r=await fetch(`/api/tournaments/${code}/session?token=${encodeURIComponent(token)}`,{cache:'no-store'}),j=await r.json();
    if(sequence<poll.current.applied)return null;
    poll.current.applied=sequence;
    if(r.status===410){clearTournamentSession(code);onExit();return null}
    if(r.ok){
     const before=poll.current.latest,now=performance.now();
     setSessionLive(!!before&&before.ticket===ticket&&!ticket?.aborted&&now-before.at<3600);
     poll.current.latest={ticket,at:now};
     setView(j);setPublicState(j.tournament);setError('');return j
    }
    poll.current.latest=null;setSessionLive(false);
    if(r.status===403){clearTournamentSession(code);setToken('');setView(null)}
    else setError(j.error||'Could not load tournament.');
   }
   const r=await fetch(`/api/tournaments/${code}`,{cache:'no-store'}),j=await r.json();
   if(sequence<poll.current.applied)return null;
   poll.current.applied=sequence;
   if(r.status===410){clearTournamentSession(code);onExit();return null}
   if(r.ok){setPublicState(j);if(!token)setView(null);return j}
   setError(j.error||'Tournament not found.');
  }catch{
   if(sequence>=poll.current.applied){poll.current.applied=sequence;poll.current.latest=null;setSessionLive(false);setError('Connection interrupted. Reconnecting…')}
  }
  return null;
 },[code,token,onExit,scope]);
 useEffect(()=>{if(queryToken){rememberTournamentSession(code,queryToken);setToken(queryToken);setRecoveryDone(true)}},[code,queryToken]);
 useEffect(()=>{if(token){setRecoveryDone(true);return}let live=true;setRecoveryDone(false);(async()=>{try{const r=await fetch(`/api/tournaments/${code}/recover`,{method:'POST',headers:{'content-type':'application/json'},body:'{}'}),j=await r.json().catch(()=>({}));if(r.status===410){clearTournamentSession(code);if(live)onExit();return}if(r.ok&&j.token&&live){rememberTournamentSession(code,j.token);setToken(j.token)}}catch{}finally{if(live)setRecoveryDone(true)}})();return()=>{live=false}},[code,token,onExit]);
 useEffect(()=>{if(!recoveryDone)return;load();const id=setInterval(load,1500);return()=>{clearInterval(id);poll.current.applied=++poll.current.sequence;poll.current.latest=null}},[load,recoveryDone]);
 const tournament=view?.tournament||publicState,session=view?.session;
 const destination=`#/tournament/${code}`,screen=tournamentScreen(tournament,session);
 useConfirmedArrival(destination,!!session?.playerId);
 useSeatAttention(session?.playerId?`${code}:${session.playerId}`:null,
  !!session?.provisioned&&tournament?.status==='running'&&screen==='play',sessionLive);
 const [balance,setBalance]=useState(null),joinRequest=useRef(null);
 const [showInvite,setShowInvite]=useState(false);
 const inviteLink=new URL(`/#/tournament/${code}`,location.origin).href;
 const feedDraft=new URL('/afterhours',NETWORK_BASE);
 feedDraft.searchParams.set('tournament',code);
 useEffect(()=>{if(!tournament?.finance)return;const controller=new AbortController();
  const refresh=()=>fetch('/api/coin-wallet',{signal:controller.signal}).then(async response=>{if(response.ok)setBalance((await response.json()).balance)}).catch(()=>{});
  refresh();window.addEventListener('focus',refresh);
  return()=>{controller.abort();window.removeEventListener('focus',refresh)};
 },[tournament?.finance?.pool,tournament?.finance?.status,token]);
 useEffect(()=>{const table=Number(session?.tableNumber)||null;if(!session?.provisioned||!table)return;const previous=lastTable.current;lastTable.current=table;if(previous&&previous!==table&&!session.eliminated&&tournament?.status==='running'){setMove({from:previous,to:table,seat:session.seat});const id=setTimeout(()=>setMove(null),1350);return()=>clearTimeout(id)}},[session?.tableNumber,session?.seat,session?.provisioned,session?.eliminated,tournament?.status]);
 if(!recoveryDone)return <main className="tablePage mttLobbyPage clubEntry"><div className="mttLobbyShell"><section className="mttLobbyCard"><h2>Recovering your seat…</h2><p>Checking this Network account for an existing tournament session.</p></section></div></main>;
 async function join(){
  if(registrationLock.current)return;
  const clean=name.trim(),ticket=feedback.begin?.();
  joinRequest.current??=crypto.randomUUID();
  registrationLock.current=true;setBusy(true);setError('');
  try{
   const r=await fetch(`/api/tournaments/${code}/join`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:clean,quote:tournament?.finance?.buyIn,requestId:joinRequest.current})});
   const j=await r.json().catch(()=>({}));
   if(!r.ok||!j.token){
    if(!r.ok&&r.status<500)joinRequest.current=null;
    setError(j.error||'Could not join tournament.');feedback.notify('reject',ticket);return;
   }
   joinRequest.current=null;
   localStorage.setItem('ftp_name',clean);rememberTournamentSession(code,j.token);
   feedback.arriving?.(destination,ticket);
   setToken(j.token);location.hash=`${destination}?token=${encodeURIComponent(j.token)}`;
  }catch{setError('Connection interrupted. Try again.');feedback.notify('reject',ticket)}
  finally{registrationLock.current=false;setBusy(false)}
 }
 async function start(){
  if(registrationLock.current)return;
  const ticket=feedback.begin?.();
  registrationLock.current=true;setBusy(true);
  try{
   const r=await fetch(`/api/tournaments/${code}/start`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token})}),j=await r.json();
   if(!r.ok){setError(j.error||'Could not start tournament.');feedback.notify('reject',ticket);return}
   await load();
  }catch{setError('Connection interrupted. Try again.');feedback.notify('reject',ticket)}
  finally{registrationLock.current=false;setBusy(false)}
 }
 async function copyInvite(){
  const result=await shareGameInvite('tournament',code,inviteLink).catch(()=>null);
  if(result?.copied){setCopied(true);setTimeout(()=>setCopied(false),1500)}
  else if(!result?.shared)setShowInvite(true);
 }
 async function leave(kind){
  if(registrationLock.current)return;
  if(kind==='cancel'&&!window.confirm('Cancel this tournament and return any committed buy-ins?'))return;
  registrationLock.current=true;setBusy(true);
  try{
   const r=await fetch(`/api/tournaments/${code}/${kind}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token})}),j=await r.json();
   if(!r.ok){setError(j.error||'Could not update the registration.');return}
   if(kind==='withdraw'){clearTournamentSession(code);setToken('');setView(null);setPublicState(j);history.replaceState(null,'',destination)}
   else await load();
  }catch{setError('Connection interrupted. Try again.')}finally{registrationLock.current=false;setBusy(false)}
 }
 if(tournament?.status==='recovering'||tournament?.status==='cancelling')return <main className="tablePage mttLobbyPage">
  <div className="mttLobbyShell"><section className="mttLobbyCard" aria-live="polite">
   <span className="eyebrow">TOURNAMENT {code}</span>
   <h2>{tournament.status==='cancelling'?'Cancellation in progress.':'Gameplay suspended.'}</h2>
   <p>{tournament.status==='cancelling'?(tournament.finance?'NetwØrk is confirming the original buy-in refunds.':'The tournament is being closed.'):(tournament.recovery?.status==='review'?'The tournament is awaiting an operator review.':'The server is checking saved tournament state. This page will reconnect when play resumes.')}</p>
   <button className="ghost" onClick={onExit}>← Lobby</button>
  </section></div>
 </main>;
 if(view&&tournament&&session&&(session.provisioned||screen==='ended')&&screen!=='play')return <TournamentResult code={code} tournament={tournament} session={session} onExit={onExit}/>;
 if(view&&tournament&&session?.provisioned&&tournament.status==='break')return <TournamentBreak code={code} tournament={tournament} onExit={onExit}/>;if(view&&tournament&&session?.provisioned&&move)return <TournamentMove code={code} move={move}/>;
 if(view&&tournament&&tournament.status!=='lobby'&&session?.provisioned)return renderTable({token,session:view});
 const players=tournament?.players||[],tables=tournament?.tables||[];
 const canJoin=(tournament?.registrationOpen??tournament?.status==='lobby')&&players.length<(tournament?.maxPlayers??50);
 const isHost=!!session?.host;
 const canLeave=tournament?.status==='lobby'&&(isHost||tournament.registrationOpen);
 const funded=!!tournament?.finance;
 const canStart=players.length>=2&&(!funded||tournament.finance.canStart);
 return <main className="tablePage mttLobbyPage clubEntry">
  <div className="mttLobbyShell">
   <header className="mttLobbyHeader">
    <button className="ghost" onClick={onExit}>← Lobby</button>
    <div><span>MULTI-TABLE TOURNAMENT</span><strong>{code}</strong></div>
    <button className="ghost" onClick={copyInvite}>{copied?'Link copied':'Share link'}</button>
    <AppearanceButton/>
   </header>
   {showInvite&&<label className="mttLobbyCard mttJoinCard mttInviteFallback">Tournament invite link
    <input readOnly value={inviteLink} onFocus={event=>event.currentTarget.select()}/>
   </label>}
   {!tournament?<section className="mttLobbyCard"><h2>Finding tournament…</h2><p><PokerCopy>{error||'Pulling up the registration desk.'}</PokerCopy></p></section>:
    !session?<section className="mttLobbyCard mttJoinCard">
     <span className="eyebrow">TOURNAMENT REGISTRATION</span><h2>{canJoin?'Take your seat.':'Registration is closed.'}</h2>
     <p>{canJoin?`Join ${players.length} registered player${players.length===1?'':'s'}.`:'This tournament is not accepting entries.'}</p>
     <TournamentFinance tournament={tournament} balance={balance} finished={tournament.status==='finished'}/>
     {canJoin&&<button className="primary" disabled={busy||(funded&&(balance==null||balance<tournament.finance.buyIn))} onClick={join}>
      {busy?'Registering…':funded?`Join for ${coinText(tournament.finance.buyIn)}`:'Join Tournament'}
     </button>}
     {error&&<div className="inlineError"><PokerCopy>{error}</PokerCopy></div>}
    </section>:<>
     <section className="mttLobbyCard mttStatusCard">
      <div><span className="eyebrow">{tournament.registrationOpen?'REGISTRATION OPEN':'REGISTRATION LOCKED'}</span>
       <h2>{players.length} / {tournament.maxPlayers??50} players</h2>
       <p>{isHost?'Starting provisions every table and locks registration.':'You’re registered. The host controls the start.'}
        {tournament.anteMode==='big-blind'&&<small className="mttBreakSummary"> • BBA ON</small>}
        {tournament.breakSchedule?.enabled&&<small className="mttBreakSummary"> • {Math.round(tournament.breakSchedule.durationMs/60000)}m break every {Math.round(tournament.breakSchedule.everyMs/60000)}m</small>}
       </p>
       <TournamentFinance tournament={tournament} balance={balance}/>
       {isHost&&canJoin&&tournament.listed!==false&&<a className="ghost mttFeedLink" href={feedDraft.href} target="_blank" rel="noopener">Post to NetwØrk Feed</a>}
      </div>
      <div className="mttSeatStamp"><small>YOUR SEAT</small><b>TABLE {session.tableNumber}</b><span>SEAT {session.seat}</span></div>
     </section>
     <section className="mttLobbyCard">
      <div className="mttRosterHead">
       <div><span className="eyebrow">LIVE SEATING MAP</span><h3>{tables.length} table{tables.length===1?'':'s'} allocated</h3></div>
       {isHost&&<button className="primary mttStart" disabled={busy||!canStart} onClick={start}>
        {busy?'Working…':players.length<2?'Need 2 Players':!canStart?'Need more entries':'Start Tournament'}
       </button>}
      </div>
      <div className="mttTables">{tables.map(table=><div className="mttTableCard" key={table.tableNumber}>
       <b>TABLE {table.tableNumber}</b><span>{table.playerIds.length}/8</span><div>{table.playerIds.map(id=>{
        const player=players.find(row=>row.id===id);
        return <p className={id===session.playerId?'me':''} key={id}><i>{player?.seat}</i><span>{player?.name}{player?.host?' ★':''}</span></p>;
       })}</div>
      </div>)}</div>
      {canLeave&&<button className="ghost mttRegistrationExit" disabled={busy} onClick={()=>leave(isHost?'cancel':'withdraw')}>
       {isHost?(funded?'Cancel and refund buy-ins':'Cancel tournament'):(funded?'Withdraw and refund buy-in':'Withdraw registration')}
      </button>}
      {error&&<div className="inlineError"><PokerCopy>{error}</PokerCopy></div>}
     </section>
    </>}
  </div>
 </main>;
}
