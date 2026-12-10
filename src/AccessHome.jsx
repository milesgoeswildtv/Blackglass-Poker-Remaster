import React, { useEffect, useState } from 'react';

export const NETWORK_BASE = 'https://crashout-network.pages.dev';
export const NETWORK_HOST_STORE = `${NETWORK_BASE}/#shop/poker`;

export function networkSignIn(next = '') {
  return '/api/auth/crashout/start' + (next ? `?next=${encodeURIComponent(next)}` : '');
}

export function HostedGames() {
  const [joinCode, setJoinCode] = useState('');
  const [games, setGames] = useState([]);
  const [status, setStatus] = useState('loading');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/hosted-games', { signal: controller.signal, cache: 'no-store' }).then(async response => {
      if (!response.ok) throw new Error('Lobby unavailable.');
      const result = await response.json();
      setGames(result.games);
      setStatus('ready');
    }).catch(() => {
      if (!controller.signal.aborted) setStatus('error');
    });
    const timer = setInterval(() => setRefresh(current => current + 1), 30000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [refresh]);

  return <section className="bgHostedGames" aria-label="Open games">
    <header><h2>Open games</h2>
      <button type="button" onClick={() => { setStatus('loading'); setRefresh(current => current + 1); }}
        disabled={status === 'loading'}>Refresh</button>
    </header>
    {status === 'loading' && <p role="status">Finding open seats…</p>}
    {status === 'error' && <p role="status">Hosted games could not be loaded.</p>}
    {status === 'ready' && (games.length ? <ul>{games.map(game =>
      <li key={`${game.kind}-${game.code}`}>
        <a href={`#/${game.kind}/${game.code}`}>
          <span><b>{game.host}</b><small>{game.kind === 'tournament' ? 'Tournament' : 'Table'}</small></span>
          <span>{game.seated}{game.capacity ? ` / ${game.capacity}` : ' seated'} <b>Join →</b></span>
        </a>
      </li>
    )}</ul> : <p>No public games are open right now.</p>)}
    <form className="lobbyJoinCode" onSubmit={event => {
      event.preventDefault();
      if (/^[A-Z0-9]{6}$/.test(joinCode)) location.hash = '#/table/' + joinCode;
    }}>
      <label>Friend’s table code<input value={joinCode} onChange={event => setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))} placeholder="6 characters" autoComplete="off" spellCheck={false}/></label>
      <button type="submit" disabled={joinCode.length !== 6}>Join table</button>
    </form>
  </section>;
}

export default function AccessHome({ account, authLoading, authError, onCreate, tableFirst = false }) {
  const callback = new URLSearchParams(location.search).get('network');
  const callbackMessage = {
    cancelled: 'Sign-in was cancelled.',
    expired: 'The sign-in request expired. Try again.',
    failed: 'CrashØut NetwØrk could not complete sign-in. Try again.'
  }[callback];

  if (authLoading) return <p className="accountLoading" role="status">Checking your Network session…</p>;
  if (!account) return <section className="bgNetworkEntry">
    {(authError || callbackMessage) && <p className="authError" role="status">{authError || callbackMessage}</p>}
    <a className="pokerPrimary" href={networkSignIn()}>Log in through CrashØut NetwØrk <span aria-hidden="true">→</span></a>
  </section>;

  const practice = <a className={tableFirst ? 'pokerSecondary' : 'pokerPrimary'} href="#/practice">
    Play bots <span aria-hidden="true">→</span>
  </a>;
  const create = <button type="button" className={tableFirst ? 'pokerPrimary' : 'pokerSecondary'}
    onClick={onCreate}>Create a table</button>;

  return <div className="pokerLobbyActions">
    <div className="bgLobbyActions">{tableFirst ? <>{create}{practice}</> : <>{practice}{create}</>}</div>
  </div>;
}
