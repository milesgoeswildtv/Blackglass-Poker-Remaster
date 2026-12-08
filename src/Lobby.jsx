import React,{useEffect,useMemo,useState}from'react';
import'./home.css';
import'./home-internal-surfaces.css';
import'./create-game.css';
import'./shop-modal.css';
import BoosterShop from'./BoosterShop.jsx';
import PurchaseHistory from'./PurchaseHistory.jsx';
import EngineProofModal from'./EngineProofModal.jsx';
import { AppearanceButton, useAppearance } from './Appearance.jsx';
import { SkinGallery, TablePreview, Wordmark } from './PokerPreview.jsx';
import AccessHome, { HostedGames, NETWORK_BASE, NETWORK_HOST_STORE } from'./AccessHome.jsx';
import{selectedBlindStructure}from'./blind-structure.js';
import{rememberPlayerSession,rememberTournamentSession}from'./session.js';
import{assets,cosmeticOptions}from'./assets.js';
import{accountIdentity}from'./platform.js';

const CHIP_PRESETS=[1000,2500,5000,10000],BLIND_PRESETS=[5,10,15,20,30],NOTIFICATION_OPTIONS=[['tournamentStart','Tournament starts','When a tournament you entered goes live.'],['tableMove','Table moves','When an MTT moves your stack to another table.'],['tournamentResult','Tournament results','Your final place when an MTT ends.'],['tableReady','Table ready','When your hosted quick table has enough players.'],['playerJoined','Player joined','When another player joins your hosted quick table.'],['turnReminder','Turn reminders','Telegram ping after 18 seconds when action is still waiting on you.']];
function avatarFallback(name='PØ'){return String(name).slice(0,2).toUpperCase()}
function Stat({label,value}){return <div className="profileStat"><b>{Number(value||0).toLocaleString()}</b><span>{label}</span></div>}
function checkoutReturn(){try{return new URLSearchParams(location.search).has('shop')}catch{return false}}

export default function Lobby(){
 const { selected } = useAppearance();
 const[account,setAccount]=useState(null),[authLoading,setAuthLoading]=useState(true),[authError,setAuthError]=useState(''),[chips,setChips]=useState(2500),[blindMins,setBlindMins]=useState(10),[customChips,setCustomChips]=useState(''),[customBlind,setCustomBlind]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(''),[panel,setPanel]=useState(''),[profileOpen,setProfileOpen]=useState(false),[shopOpen,setShopOpen]=useState(checkoutReturn),[engineOpen,setEngineOpen]=useState(false),[notificationBusy,setNotificationBusy]=useState(''),[mttBreaks,setMttBreaks]=useState(true),[mttBreakEvery,setMttBreakEvery]=useState('55'),[mttBreakDuration,setMttBreakDuration]=useState('5'),[mttBigBlindAnte,setMttBigBlindAnte]=useState(false),identity=accountIdentity(account);
 const effectiveChips=customChips?Math.max(100,Number(customChips)):chips,effectiveBlind=customBlind?Math.max(1,Number(customBlind)):blindMins,name=identity?.displayName||identity?.username||'';
 async function loadAccount(){setAuthLoading(true);try{const r=await fetch('/api/auth/me',{cache:'no-store'});if(r.status===401){setAccount(null);setAuthError('');return}const j=await r.json();if(!r.ok){setAuthError(j.error||'Account unavailable.');setAccount(null);return}setAccount(j);const who=accountIdentity(j);if(j.account?.equipped)localStorage.setItem('ftp_cosmetic',j.account.equipped);if(who?.displayName)localStorage.setItem('ftp_name',who.displayName)}catch{setAuthError('Could not reach account services.')}finally{setAuthLoading(false)}}
 useEffect(()=>{if(panel!=='create')return;const priorOverflow=document.body.style.overflow;document.body.style.overflow='hidden';const closeOnEscape=e=>{if(e.key==='Escape')setPanel('')};addEventListener('keydown',closeOnEscape);return()=>{document.body.style.overflow=priorOverflow;removeEventListener('keydown',closeOnEscape)}},[panel]);
 useEffect(()=>{void loadAccount()},[]);
 useEffect(()=>{
  if(!profileOpen)return;
  document.getElementById('poker-profile-close')?.focus();
  const escape=event=>{
   if(event.key==='Escape'&&!document.querySelector('.pokerAppearance[open], .refundConfirmShade'))setProfileOpen(false);
  };
  addEventListener('keydown',escape);
  return()=>{removeEventListener('keydown',escape);document.querySelector('.homeIdentityTicket')?.focus()};
 },[profileOpen]);
 async function logout(){await fetch('/api/auth/logout',{method:'POST'});setProfileOpen(false);setShopOpen(false);setPanel('');setAccount(null);localStorage.removeItem('ftp_name')}
 async function updateNotification(key,value){if(notificationBusy)return;setNotificationBusy(key);try{const notifications={...(account?.account?.notifications||{}),[key]:!!value},r=await fetch('/api/account/notifications',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({notifications})}),j=await r.json();if(!r.ok)return setMsg(j.error||'Could not update notifications.');setAccount(v=>({...v,account:j.account}))}catch{setMsg('Could not update notifications.')}finally{setNotificationBusy('')}}
 async function createTable(){if(!account)return;setBusy('table');try{const r=await fetch('/api/tables',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({startingChips:effectiveChips,blindMinutes:effectiveBlind,blindStructure:selectedBlindStructure()})}),j=await r.json();if(!r.ok)return setMsg(j.error||'Could not create table.');rememberPlayerSession(j.code,j.token);location.hash=`#/table/${j.code}`}finally{setBusy('')}}
 async function createTournament(){if(!account)return;setBusy('mtt');try{const r=await fetch('/api/tournaments',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({startingChips:effectiveChips,blindMinutes:effectiveBlind,blindStructure:selectedBlindStructure(),breaksEnabled:mttBreaks,breakEveryMinutes:Math.max(5,Number(mttBreakEvery)||55),breakDurationMinutes:Math.max(1,Number(mttBreakDuration)||5),bigBlindAnte:mttBigBlindAnte})}),j=await r.json();if(!r.ok)return setMsg(j.error||'Could not create tournament.');rememberTournamentSession(j.code,j.token);location.hash=`#/tournament/${j.code}`}finally{setBusy('')}}
 async function equip(cosmetic){const r=await fetch('/api/account/equip',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({cosmetic})}),j=await r.json();if(!r.ok)return setMsg(j.error||'Could not equip booster.');setAccount(v=>({...v,account:j.account}));localStorage.setItem('ftp_cosmetic',j.account.equipped);setMsg(`${cosmeticOptions.find(x=>x.key===cosmetic)?.label||'Booster'} equipped.`)}
 const telegramLink=account?.account?.links?.telegram||null,hasTelegram=identity?.provider==='telegram'||!!telegramLink,notifications=account?.account?.notifications||{},canHost=account?.hostAccess===true;
 const packs=useMemo(()=>cosmeticOptions.filter(x=>x.key!=='default').map(option=>({...option,art:assets.cosmetics[option.key]?.cardBack,owned:account?.account?.inventory?.includes(option.key)})),[account]);
 return <main className="homeShell"><div className="homeFrame">
  <header className="homeTopline pokerHomeHeader">
   <a className="pokerHomeLogo" href="#/" aria-label="PØker home"><Wordmark/></a>
   <nav aria-label="Main navigation">
    <AppearanceButton/>
    {account&&identity&&<button className="homeIdentityTicket" onClick={()=>setProfileOpen(true)} aria-label="Open player profile">
     <span className="homeIdentityAvatar">{identity.avatarUrl?<img src={identity.avatarUrl} alt=""/>:<i>{avatarFallback(name)}</i>}</span>
     <span className="homeIdentityCopy"><strong>{name}</strong><small>Profile</small></span>
    </button>}
   </nav>
  </header>
  <section className="pokerHomeHero">
   <div className="pokerHeroIntro">
    <div className="pokerEyebrow"><span/>NO-LIMIT HOLD’EM</div>
    <h1>{account?'Pull up a chair.':<>Your table.<br/><em>Your mood.</em></>}</h1>
    <p>{account?'Practice a hand, find an open game, or bring your people to the table.':'Play-chip poker with friends. Sharpen your game against bots, or grab a seat at a hosted table.'}</p>
    <AccessHome account={account} authLoading={authLoading} authError={authError} onCreate={()=>setPanel('create')} onShop={()=>setShopOpen(true)}/>
   </div>
   <div className="pokerHeroArt"><div className="pokerPreviewLabel"><span>TABLE PREVIEW</span><strong>{selected.name}</strong></div>
    <TablePreview/><div className="pokerPreviewFoot"><Wordmark/><span>Eight-seat layout</span></div>
   </div>
  </section>
  {account&&<HostedGames/>}
  <SkinGallery/>
  {!account&&<section className="pokerPlayPaths" aria-label="Ways to play">
   <article><span>♣</span><div><h2>Practice with bots</h2><p>Play on your own, for free.</p></div></article>
   <article><span>↗</span><div><h2>Join a hosted game</h2><p>Take an open seat for free.</p></div></article>
   <article><span>♢</span><div><h2>Host a game</h2><p>Host access lives in the Network Store.</p></div></article>
  </section>}
  {account&&canHost&&panel==='create'&&<div className="homeCreateShade" onMouseDown={e=>{if(e.target===e.currentTarget)setPanel('')}}><section className="homeCreateModal" role="dialog" aria-modal="true" aria-labelledby="create-game-title"><button type="button" className="homeCreateClose" onClick={()=>setPanel('')} aria-label="Close create game settings">× CLOSE</button><div className="homeCreateTitle"><span>CREATE GAME</span><h2 id="create-game-title">Build the room.</h2></div><div className="homeCreateStackPresets" aria-label="Starting stack presets">{CHIP_PRESETS.map(v=><button type="button" key={v} className={!customChips&&chips===v?'active':''} onClick={()=>{setChips(v);setCustomChips('')}}><small>STACK</small><b>{v.toLocaleString()}</b></button>)}</div><label className="homeCreateCustomStack"><span>STARTING STACK</span><input value={customChips} onChange={e=>setCustomChips(e.target.value.replace(/\D/g,''))} placeholder="CUSTOM STACK" inputMode="numeric"/></label><div className="homeCreateBlindPresets" aria-label="Blind timer presets">{BLIND_PRESETS.map(v=><button type="button" key={v} className={!customBlind&&blindMins===v?'active':''} onClick={()=>{setBlindMins(v);setCustomBlind('')}}><small>BLINDS</small><b>{v}m</b></button>)}</div><label className="homeCreateCustomBlind"><span>BLIND TIMER</span><input value={customBlind} onChange={e=>setCustomBlind(e.target.value.replace(/\D/g,''))} placeholder="CUSTOM MINUTES" inputMode="numeric"/></label><div className="homeCreateAnteCopy"><span>BIG BLIND ANTE</span><b>{mttBigBlindAnte?'BBA enabled':'No ante'}</b><small>{mttBigBlindAnte?'Big blind posts an extra ante equal to the BB before posting the blind.':'Traditional blinds only.'}</small></div><button type="button" className={`homeCreateToggle homeCreateAnteToggle ${mttBigBlindAnte?'on':''}`} onClick={()=>setMttBigBlindAnte(v=>!v)}>{mttBigBlindAnte?'ON':'OFF'}</button><div className="homeCreateBreakCopy"><span>MTT BREAKS</span><b>{mttBreaks?'Scheduled breaks enabled':'Scheduled breaks off'}</b><small>{mttBreaks?`${mttBreakDuration||5}m break every ${mttBreakEvery||55}m • starts after current hands finish`:'Tournament runs continuously unless the host pauses it.'}</small></div><button type="button" className={`homeCreateToggle homeCreateBreakToggle ${mttBreaks?'on':''}`} onClick={()=>setMttBreaks(v=>!v)}>{mttBreaks?'ON':'OFF'}</button>{mttBreaks&&<><label className="homeCreateBreakField homeCreateBreakEvery"><span>EVERY</span><input value={mttBreakEvery} onChange={e=>setMttBreakEvery(e.target.value.replace(/\D/g,'').slice(0,3))} inputMode="numeric"/><i>MIN</i></label><label className="homeCreateBreakField homeCreateBreakFor"><span>FOR</span><input value={mttBreakDuration} onChange={e=>setMttBreakDuration(e.target.value.replace(/\D/g,'').slice(0,2))} inputMode="numeric"/><i>MIN</i></label></>}<button type="button" className="homeCreatePrimary homeCreateTournament" disabled={!!busy} onClick={createTournament}><b>{busy==='mtt'?'OPENING REGISTRATION…':'MULTI-TABLE TOURNAMENT'}</b><span>2–50 players • automatic 8-max tables</span></button><button type="button" className="homeCreatePrimary homeCreateQuick" disabled={!!busy} onClick={createTable}><b>{busy==='table'?'BUILDING TABLE…':'QUICK TABLE'}</b><span>2–9 players • one table</span></button></section></div>}
  <section className="homeUtilityEntry"><button type="button" onClick={()=>setEngineOpen(true)}><span>ENGINE + FAIRNESS</span><small>Architecture, fairness and published mass-simulation audit</small><em>OPEN REPORT →</em></button></section>
  <footer className="homeFooter">
   <div className="studioCredit">
    <img src={assets.default.studioLogo} alt="Lost Crashout Studios"/>
    <p><strong>PØker</strong> is owned and operated by <strong>Lost Crashout Studios.</strong></p>
   </div>
   <div className="homeLegal"><span>PØker</span><span>PLAY-CHIP PØKER</span></div>
  </footer>
 </div>
 {engineOpen&&<EngineProofModal onClose={()=>setEngineOpen(false)}/>} 
 {shopOpen&&account&&<div className="shopShade" onMouseDown={e=>{if(e.target===e.currentTarget)setShopOpen(false)}}><section className="shopModal" role="dialog" aria-modal="true" aria-label="Booster Shop"><button className="shopClose" onClick={()=>setShopOpen(false)} aria-label="Close shop">×</button><BoosterShop packs={packs} account={account} onAccount={setAccount} onEquip={equip} setMsg={setMsg}/></section></div>}
 {profileOpen&&account&&identity&&<div className="profileShade" onMouseDown={e=>{if(e.target===e.currentTarget)setProfileOpen(false)}}><aside className="profileDrawer" role="dialog" aria-modal="true" aria-label="Player profile"><header><button id="poker-profile-close" type="button" onClick={()=>setProfileOpen(false)} aria-label="Close player profile">×</button>{identity.avatarUrl?<img src={identity.avatarUrl} alt=""/>:<div className="profileFallback">{avatarFallback(name)}</div>}<h2>{name}</h2><p>{identity.username?`@${identity.username}`:''}</p><span>PØker player</span></header><section className="pokerProfileAppearance"><div><b>Appearance</b><p>{selected.name} skin</p></div><AppearanceButton/></section><section><div className="profileSectionTitle"><b>Career record</b><small>Lifetime stats</small></div>{!account.account?.stats?.handsPlayed&&<p>Your career record starts with your first hand.</p>}<div className="profileStats"><Stat label="Hands" value={account.account?.stats?.handsPlayed}/><Stat label="Tournaments" value={account.account?.stats?.tournamentsPlayed}/><Stat label="Wins" value={account.account?.stats?.tournamentWins}/><Stat label="Final Tables" value={account.account?.stats?.finalTables}/><Stat label="Knockouts" value={account.account?.stats?.knockouts}/><Stat label="Biggest Pot" value={account.account?.stats?.biggestPot}/></div></section><section><div className="profileSectionTitle"><b>Booster Loadout</b><small>Equipped across your tables</small></div><div className="inventoryList"><button className={account.account?.equipped==='default'?'equipped':''} onClick={()=>equip('default')}><i className="pokerStarterIcon" aria-hidden="true">Ø</i><span><b>PØker Starter</b><small>{account.account?.equipped==='default'?'Equipped':'Owned'}</small></span></button>{packs.filter(x=>x.owned).map(pack=><button key={pack.key} className={account.account?.equipped===pack.key?'equipped':''} onClick={()=>equip(pack.key)}><img src={pack.art} alt=""/><span><b>{pack.label}</b><small>{account.account?.equipped===pack.key?'Equipped':'Owned'}</small></span></button>)}</div></section><section className="providerLinks"><div className="profileSectionTitle"><b>Host access</b><small>{canHost?'Enabled':'Network Store'}</small></div><a className="providerLinkButton" href={NETWORK_HOST_STORE}>View permanent host access</a></section><section className="providerLinks"><div className="profileSectionTitle"><b>CrashØut NetwØrk account</b></div><a className="providerLinkButton" href={NETWORK_BASE+'/#account'}>Manage your Network account</a></section>{hasTelegram&&<section className="notificationSettings"><div className="profileSectionTitle"><b>Telegram Notifications</b><small>Bot alerts</small></div><div className="notificationList">{NOTIFICATION_OPTIONS.map(([key,label,description])=>{const enabled=notifications[key]===true;return <button key={key} type="button" className={`notificationToggle ${enabled?'on':''}`} disabled={!!notificationBusy} aria-pressed={enabled} onClick={()=>updateNotification(key,!enabled)}><span><b>{label}</b><small>{description}</small></span><i>{notificationBusy===key?'…':enabled?'ON':'OFF'}</i></button>})}</div><p className="notificationFootnote">Turn reminders fire once per turn after 18 seconds of inactivity, before the 30-second table timeout.</p></section>}<PurchaseHistory purchases={account.account?.purchases} onAccount={next=>setAccount(v=>({...v,account:next}))} setMsg={setMsg}/><button className="logoutButton" onClick={logout}>Log out of PØker</button></aside></div>}
 {msg&&<div className="homeToast" onClick={()=>setMsg('')}>{msg}</div>}
 </main>
}