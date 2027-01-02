import { useInterfaceFeedback } from './audio/interface-feedback.js';
import React, { useEffect, useRef, useState } from 'react';
import ClubArrow from './cinema/ClubArrow.jsx';
import './home.css';
import './home-internal-surfaces.css';
import './cinema/cinema.css';
import EngineProofModal from './EngineProofModal.jsx';
import { AppearanceButton, useAppearance } from './Appearance.jsx';
import { PokerCopy, PokerName } from './PokerName.jsx';
import { StationDock } from './audio/AudioControls.jsx';
import { usePokerAudio } from './audio/audio-context.js';
import { SkinGallery, TablePreview, Wordmark } from './PokerPreview.jsx';
import { NETWORK_BASE, NETWORK_HOST_STORE, networkSignIn, signInNotice } from './AccessHome.jsx';
import { assets } from './assets.js';
import { accountIdentity } from './platform.js';
import CinemaStage from './cinema/CinemaStage.jsx';
import ClubDialog from './cinema/ClubDialog.jsx';
import { defaultTable } from './cinema/CreateTournament.jsx';
import { CreateCoinTable, JoinTable, Tournaments } from './cinema/CoinLobby.jsx';
import { ClubSettings } from './cinema/ClubPanels.jsx';
import { cinemaPreferenceKey, loadCinema, normalizeCinema } from './cinema/preferences.js';
import { useIntro } from './cinema/useIntro.js';

const navigation = [
  ['create', 'Create a table', 'Choose your CØIN tier'],
  ['join', 'Join table', 'Find a seat or enter an invite code'],
  ['tournaments', 'Tournaments', 'Join an event or host your own'],
  ['settings', 'Settings', 'Audio and display']
];
const panels = {
  create: ['Create a table', 'Choose your table.'],
  join: ['Join table', 'Find an open seat.'],
  tournaments: ['Tournaments', 'Tournament lobby.'],
  settings: ['', 'Settings']
};
const notificationOptions = [
  ['tournamentStart', 'Tournament starts', 'When a tournament you entered goes live.'],
  ['tableMove', 'Table moves', 'When an MTT moves your stack to another table.'],
  ['tournamentResult', 'Tournament results', 'Your final place when an MTT ends.'],
  ['tableReady', 'Table ready', 'When your hosted quick table has enough players.'],
  ['playerJoined', 'Player joined', 'When another player joins your hosted quick table.'],
  ['pokerNightReminder', 'PØker Night reminders', 'A reminder before your reserved game and an alert if a seat opens for you.'],
  ['turnReminder', 'Turn reminders', 'Telegram ping after 18 seconds when action is still waiting on you.']
];
function avatarFallback(name = 'PØ') { return String(name).slice(0, 2).toUpperCase(); }
function Stat({ label, value }) {
  return <div className="profileStat"><b>{Number(value || 0).toLocaleString()}</b><span>{label}</span></div>;
}

export default function Lobby({ initialPanel = '' }) {
  const appearance = useAppearance();
  const audio = usePokerAudio();
  const [account, setAccount] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const feedback = useInterfaceFeedback();
  const [panel, setPanel] = useState(initialPanel);
  const [draft, setDraft] = useState(defaultTable);
  const pending = useRef(false);
  const opener = useRef(null);
  const mark = useRef(null);
  const [cinema, setCinema] = useState(loadCinema);
  const intro = useIntro(mark, cinema.intro && cinema.motion && appearance.preferences.motion !== 'reduced');
  const [profileOpen, setProfileOpen] = useState(false);
  const [engineOpen, setEngineOpen] = useState(false);
  const [notificationBusy, setNotificationBusy] = useState('');
  const [msg, setMsg] = useState('');
  const identity = accountIdentity(account);
  const name = identity?.displayName || identity?.username || '';
  const telegramLink = account?.account?.links?.telegram || null;
  const hasTelegram = identity?.provider === 'telegram' || !!telegramLink;
  const notifications = account?.account?.notifications || {};
  const canHost = account?.hostAccess === true;
  const selected = appearance.selected;

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/auth/me', { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (response.status === 401) return;
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Account unavailable.');
      if (controller.signal.aborted) return;
      setAccount(result);
      const who = accountIdentity(result);
      if (who?.displayName) localStorage.setItem('ftp_name', who.displayName);
    }).catch(error => {
      if (!controller.signal.aborted) setAuthError(error instanceof TypeError ? 'Could not reach account services.' : error.message);
    }).finally(() => { if (!controller.signal.aborted) setAuthLoading(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!profileOpen) return;
    document.getElementById('poker-profile-close')?.focus();
    const escape = event => {
      if (event.key === 'Escape' && !document.querySelector('.pokerAppearance[open], .pokerAudioDialog[open]')) setProfileOpen(false);
    };
    addEventListener('keydown', escape);
    return () => { removeEventListener('keydown', escape); document.querySelector('.homeIdentityTicket')?.focus(); };
  }, [profileOpen]);

  function openPanel(event, next) {
    opener.current = event.currentTarget;
    if (panel !== next) feedback.notify('panel');
    setPanel(next);
  }

  function closePanel() {
    if (!pending.current) setPanel('');
  }

  function updateCinema(changes) {
    const next = normalizeCinema({ ...cinema, ...changes });
    setCinema(next);
    try { localStorage.setItem(cinemaPreferenceKey, JSON.stringify(next)); } catch { /* Store the current session choice. */ }
  }

  async function logout() {
    const ticket = feedback.begin?.();
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error();
      setProfileOpen(false);
      setPanel('');
      setAccount(null);
      localStorage.removeItem('ftp_name');
    } catch { setMsg('Could not sign out. Try again.'); feedback.notify('reject', ticket); }
  }

  async function updateNotification(key, value) {
    if (notificationBusy) return;
    const ticket = feedback.begin?.();
    setNotificationBusy(key);
    setMsg('');
    try {
      const response = await fetch('/api/account/notifications', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ notifications: { ...notifications, [key]: !!value } }) });
      const result = await response.json();
      if (!response.ok) { setMsg(result.error || 'Could not update notifications.'); feedback.notify('reject', ticket); return; }
      setAccount(current => ({ ...current, account: result.account }));
      feedback.notify('confirm', ticket);
    } catch { setMsg('Could not update notifications.'); feedback.notify('reject', ticket); }
    finally { setNotificationBusy(''); }
  }

  const notice = authError || signInNotice(location.search);
  return <main className="homeShell cinemaHome" data-intro={intro.playing || undefined}>
    <div className="homeFrame cinemaFrameShell">
      <div className="cinemaViewport">
        <CinemaStage preferences={cinema} tableMotion={appearance.preferences.motion}/>
        <header className="homeTopline pokerHomeHeader cinemaHeader">
          <a ref={mark} className="pokerHomeLogo cinemaLogo" href="#/" aria-label="PØker home"><Wordmark/></a>
          <nav aria-label="Main navigation">
            <StationDock/><AppearanceButton/>
            {account && identity && <button type="button" className="homeIdentityTicket"
              onClick={() => { setProfileOpen(true); feedback.notify('panel'); }} aria-label="Open player profile">
              <span className="homeIdentityAvatar">{identity.avatarUrl ? <img src={identity.avatarUrl} alt=""/> : <i>{avatarFallback(name)}</i>}</span>
              <span className="homeIdentityCopy"><strong>{name}</strong><small>Profile</small></span>
            </button>}
          </nav>
        </header>
        <section className="cinemaWelcome" aria-labelledby="cinema-home-title">
          <div className="cinemaKicker"><span/> No-limit Hold’em</div>
          <h1 id="cinema-home-title">{account ? <>Pull up <br/>a chair.</> : <>Your table. <br/><em>Your mood.</em></>}</h1>
          <p className="cinemaDescription">{account ? 'Find an open game or bring your people to the table.' : 'Play-chip poker with friends. Practice against bots or choose a CØIN table.'}</p>
          <nav className="cinemaMenu" aria-label="Poker lobby">
            {navigation.map(([key, label, detail]) => <button key={key} type="button"
              aria-label={label} aria-describedby={`cinema-menu-${key}`} aria-haspopup="dialog" aria-expanded={panel === key} onClick={event => openPanel(event, key)}>
              <span><strong>{label}</strong><small id={`cinema-menu-${key}`}>{detail}</small></span><ClubArrow className="cinemaMenuArrow"/>
            </button>)}
          </nav>
          {notice && <p className="cinemaAuthNotice" role="status">{notice}</p>}
          {account?.account?.tournamentNotices?.slice(0, 2).map(item => <p className="cinemaAuthNotice" key={item.id}>
            Tournament {item.code} was cancelled. {item.refunded && 'Your original buy-in was refunded to NetwØrk.'}
          </p>)}
          {authLoading ? <p className="cinemaAuthNotice" role="status">Checking your Network session…</p> : account
            ? <a className="cinemaSession" href="#/practice">Play bots <ClubArrow/></a>
            : <a className="cinemaSession" href={networkSignIn()}>Log in through CrashØut NetwØrk <ClubArrow/></a>}
        </section>
        <div className="cinemaVenue">
          <a href={NETWORK_BASE}>CrashØut NetwØrk</a><span>THE Ø</span>
        </div>
      </div>
      <div className="cinemaHomeSupport">
        <section className="cinemaTablePreview" aria-labelledby="cinema-table-preview-heading">
          <div><h2 id="cinema-table-preview-heading">Eight seats at the table.</h2><p>Play-chip Hold’em with room for your whole crew.</p></div>
          <TablePreview/>
        </section>
        <SkinGallery/>
        <section className="homeUtilityEntry"><button type="button" onClick={() => { setEngineOpen(true); feedback.notify('panel'); }}>
          <span>ENGINE + FAIRNESS</span><small>Architecture, fairness and published mass-simulation audit</small><em>OPEN REPORT →</em></button></section>
        <footer className="homeFooter">
          <div className="studioCredit"><img src={assets.default.studioLogo} alt="Lost Crashout Studios"/>
            <p><strong><PokerName/></strong> is owned and operated by <strong>Lost Crashout Studios.</strong></p></div>
          <div className="homeLegal"><span><PokerName/></span><span>PLAY-CHIP <PokerName uppercase/></span></div>
        </footer>
      </div>
    </div>
    {intro.playing && <><div className="cinemaIntroShade" aria-hidden="true"/>
      <button className="cinemaSkip" type="button" onClick={() => { intro.finish(); mark.current?.focus(); }}>Skip intro <ClubArrow/></button></>}
    {panel && <ClubDialog key={panel} opener={opener.current} label={panels[panel][0]} title={panels[panel][1]} onClose={() => { if (!pending.current && initialPanel) history.replaceState(null, '', location.pathname + location.search); closePanel(); }}
      className={panel === 'join' ? 'coinJoinDialog' : ''}>
      {panel === 'create' && <CreateCoinTable account={account} loading={authLoading} pendingChange={value => { pending.current = value; }}/>}
      {panel === 'join' && <JoinTable account={account} loading={authLoading} pendingChange={value => { pending.current = value; }}/>}
      {panel === 'tournaments' && <Tournaments account={account} loading={authLoading} draft={draft} setDraft={setDraft}
        pendingChange={value => { pending.current = value; }}/>}
      {panel === 'settings' && <ClubSettings account={account} preferences={cinema} onUpdate={updateCinema}
        openAppearance={() => { closePanel(); appearance.open({ currentTarget: opener.current }); }}
        openAudio={() => { closePanel(); audio?.open('station', opener.current); }}
        openProfile={() => { closePanel(); setProfileOpen(true); feedback.notify('panel'); }}/>}
    </ClubDialog>}
    {engineOpen && <EngineProofModal onClose={() => setEngineOpen(false)}/>}
 {profileOpen&&account&&identity&&<div className="profileShade" onMouseDown={e=>{if(e.target===e.currentTarget)setProfileOpen(false)}}><aside className="profileDrawer" role="dialog" aria-modal="true" aria-label="Player profile"><header><button id="poker-profile-close" type="button" onClick={()=>setProfileOpen(false)} aria-label="Close player profile">×</button>{identity.avatarUrl?<img src={identity.avatarUrl} alt=""/>:<div className="profileFallback">{avatarFallback(name)}</div>}<h2>{name}</h2><p>{identity.username?`@${identity.username}`:''}</p><span><PokerName/> player</span></header><section className="pokerProfileAppearance"><div><b>Appearance</b><p>{selected.name} skin</p></div><AppearanceButton/></section><section><div className="profileSectionTitle"><b>Career record</b><small>Lifetime stats</small></div>{!account.account?.stats?.handsPlayed&&<p>Your career record starts with your first hand.</p>}<div className="profileStats"><Stat label="Hands" value={account.account?.stats?.handsPlayed}/><Stat label="Tournaments" value={account.account?.stats?.tournamentsPlayed}/><Stat label="Wins" value={account.account?.stats?.tournamentWins}/><Stat label="Final Tables" value={account.account?.stats?.finalTables}/><Stat label="Knockouts" value={account.account?.stats?.knockouts}/><Stat label="Biggest Pot" value={account.account?.stats?.biggestPot}/></div></section><section className="providerLinks"><div className="profileSectionTitle"><b>Tournament hosting</b><small>{canHost?'Enabled':'Network Store'}</small></div><a className="providerLinkButton" href={NETWORK_HOST_STORE}>View tournament host license</a></section><section className="providerLinks"><div className="profileSectionTitle"><b>CrashØut NetwØrk account</b></div><a className="providerLinkButton" href={NETWORK_BASE+'/#account'}>Manage your Network account</a></section>{hasTelegram&&<section className="notificationSettings"><div className="profileSectionTitle"><b>Telegram Notifications</b><small>Bot alerts</small></div><div className="notificationList">{notificationOptions.map(([key,label,description])=>{const enabled=notifications[key]===true;return <button key={key} type="button" className={`notificationToggle ${enabled?'on':''}`} disabled={!!notificationBusy} aria-pressed={enabled} onClick={()=>updateNotification(key,!enabled)}><span><b><PokerCopy>{label}</PokerCopy></b><small>{description}</small></span><i>{notificationBusy===key?'…':enabled?'ON':'OFF'}</i></button>})}</div><p className="notificationFootnote">Turn reminders fire once per turn after 18 seconds of inactivity, before the 30-second table timeout.</p></section>}<button className="logoutButton" onClick={logout}>Log out of <PokerName/></button></aside></div>}
    {msg && <div className="homeToast" role="status" onClick={() => setMsg('')}><PokerCopy>{msg}</PokerCopy></div>}
  </main>;
}
