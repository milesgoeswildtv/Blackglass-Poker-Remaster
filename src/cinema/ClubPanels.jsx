import React, { useEffect, useState } from 'react';
import ClubArrow from './ClubArrow.jsx';
import PokerNights from '../PokerNights.jsx';
import { NETWORK_BASE, networkSignIn } from '../AccessHome.jsx';
import { AudioSettings } from '../audio/AudioControls.jsx';
import { parseInvite } from './sequence.js';

export function JoinTable() {
  const [invite, setInvite] = useState('');
  const [error, setError] = useState('');
  function join(event) {
    event.preventDefault();
    const target = parseInvite(invite);
    if (!target) {
      setError('Enter a six-character table code or paste the invite link.');
      return;
    }
    location.hash = target;
  }

  return <form className="clubForm lobbyJoinCode" onSubmit={join}>
    <p>Enter the code from your host or paste a table or tournament invite.</p>
    <label>Friend’s table code or invite
      <input value={invite} onChange={event => { setInvite(event.target.value); setError(''); }}
        placeholder="6 characters or an invite link" autoComplete="off" spellCheck={false}
        autoCapitalize="characters" maxLength={1024} aria-invalid={!!error} aria-describedby={error ? 'invite-error' : undefined}/>
    </label>
    {error && <p id="invite-error" role="alert">{error}</p>}
    <button className="clubPrimary" type="submit" data-poker-ui-sound="confirm">Open invitation <ClubArrow/></button>
  </form>;
}

function ClubTabs({ tabs, value, onChange, label }) {
  return <div className="clubTabs" role="group" aria-label={label}>
    {tabs.map(([key, text]) => <button key={key} type="button" aria-pressed={value === key}
      data-poker-ui-sound="navigate" onClick={() => onChange(key)}>{text}</button>)}
  </div>;
}

function available(game) { return Math.max(0, (game.capacity || 0) - game.seated); }

function HostedGames() {
  const [directory, setDirectory] = useState({ games: [], status: 'loading' });
  const [refresh, setRefresh] = useState(0);
  const [kind, setKind] = useState('all');
  const [order, setOrder] = useState('listing');
  const [search, setSearch] = useState('');
  const [details, setDetails] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/hosted-games', { signal: controller.signal, cache: 'no-store' }).then(async response => {
      if (!response.ok) throw new Error('Lobby unavailable.');
      const result = await response.json();
      if (!Array.isArray(result.games)) throw new Error('Lobby unavailable.');
      if (!controller.signal.aborted) setDirectory({ games: result.games, status: 'ready' });
    }).catch(() => {
      if (!controller.signal.aborted) setDirectory({ games: [], status: 'error' });
    });
    const timer = setTimeout(() => {
      if (document.visibilityState === 'visible') setRefresh(current => current + 1);
    }, 30000);
    const wake = () => { if (document.visibilityState === 'visible') setRefresh(current => current + 1); };
    document.addEventListener('visibilitychange', wake);
    return () => { controller.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', wake); };
  }, [refresh]);

  const needle = search.trim().toLowerCase();
  const games = directory.games.filter(game => (kind === 'all' || kind === game.kind) &&
    (!needle || `${game.host} ${game.code}`.toLowerCase().includes(needle)));
  if (order === 'seats') games.sort((a, b) => available(b) - available(a));

  return <section className="clubDirectory" aria-label="Open games">
    <div className="clubDirectoryFilters">
      <label>Find a game<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Host or code"/></label>
      <label>Game type<select value={kind} onChange={event => setKind(event.target.value)}>
        <option value="all">All games</option><option value="table">Tables</option><option value="tournament">Tournaments</option>
      </select></label>
      <label>Sort by<select value={order} onChange={event => setOrder(event.target.value)}>
        <option value="listing">Listing order</option><option value="seats">Most open seats</option>
      </select></label>
    </div>
    <div className="clubDirectoryActions">
      <label><input type="checkbox" checked={details} onChange={event => setDetails(event.target.checked)}/> Show details</label>
      <button type="button" disabled={directory.status === 'loading'} onClick={() => {
        setDirectory(current => ({ ...current, status: 'loading' }));
        setRefresh(current => current + 1);
      }}>Refresh</button>
    </div>
    {directory.status === 'loading' && <p role="status">Finding open seats…</p>}
    {directory.status === 'error' && <p role="status">Hosted games could not be loaded. Try refreshing.</p>}
    {directory.status === 'ready' && (games.length ? <ul>{games.map(game =>
      <li key={`${game.kind}-${game.code}`}>
        <a href={`#/${game.kind}/${game.code}`} data-poker-ui-sound="navigate">
          <span><b>{game.host}</b><small>{game.kind === 'tournament' ? 'Tournament' : 'Table'}</small>
            {details && <small>Public listing · {game.code}</small>}</span>
          <span className="clubDirectorySeats">{game.capacity ? `${game.seated} / ${game.capacity}` : game.seated} seated
            {details && game.capacity > 0 && <small>{available(game)} open</small>}</span>
          <strong>Join <ClubArrow/></strong>
        </a>
      </li>
    )}</ul> : <p role="status">{directory.games.length ? 'No games match your filters.' : 'No public games are open right now.'}</p>)}
  </section>;
}

export function BrowseTables({ account, openCreate }) {
  const [tab, setTab] = useState('games');
  if (!account) return <div className="clubForm">
    <p>Sign in to see current public tables, tournaments, and scheduled PØker Nights.</p>
    <a className="clubPrimary" href={networkSignIn()}>Log in through CrashØut NetwØrk <ClubArrow/></a>
  </div>;
  return <><ClubTabs tabs={ [['games', 'Open games'], ['nights', 'PØker Nights']] } value={tab} onChange={setTab} label="Directory views"/>
    {tab === 'games' ? <><HostedGames/><button type="button" className="clubTextAction" onClick={openCreate}>Create a table <ClubArrow/></button></> : <PokerNights/>}
  </>;
}

export function ClubSettings({ account, preferences, onUpdate, openAppearance, openAudio, openProfile }) {
  const [tab, setTab] = useState('display');
  return <>
    <ClubTabs tabs={ [['display', 'Display'], ['audio', 'Audio'], ['account', 'Account']] }
      value={tab} onChange={setTab} label="Settings sections"/>
    {tab === 'display' && <div className="clubForm">
      <label>Cinematic quality<select value={preferences.quality} onChange={event => onUpdate({ quality: event.target.value })}>
        <option value="auto">Automatic</option><option value="detail">High detail</option><option value="economy">Data saver</option>
      </select></label>
      <label className="clubSetting"><span>Background motion<small>Follows your device and table motion preferences.</small></span>
        <input type="checkbox" role="switch" checked={preferences.motion} onChange={event => onUpdate({ motion: event.target.checked })}/></label>
      <label className="clubSetting"><span>Environmental reflections</span>
        <input type="checkbox" role="switch" disabled={!preferences.motion || preferences.quality === 'economy'}
          checked={preferences.reflections} onChange={event => onUpdate({ reflections: event.target.checked })}/></label>
      <label className="clubSetting"><span>Opening introduction</span>
        <input type="checkbox" role="switch" checked={preferences.intro} onChange={event => onUpdate({ intro: event.target.checked })}/></label>
      <button type="button" className="clubTextAction" onClick={openAppearance}>Table appearance &amp; cards <ClubArrow/></button>
    </div>}
    {tab === 'audio' && <AudioSettings openStation={openAudio}/>}
    {tab === 'account' && <div className="clubForm">
      {account ? <><button type="button" className="clubTextAction" onClick={openProfile}>View player profile &amp; notifications <ClubArrow/></button>
        <a className="clubTextAction" href={NETWORK_BASE + '/#account'}>Manage your Network account <ClubArrow/></a></>
        : <a className="clubPrimary" href={networkSignIn()}>Log in through CrashØut NetwØrk <ClubArrow/></a>}
    </div>}
  </>;
}
