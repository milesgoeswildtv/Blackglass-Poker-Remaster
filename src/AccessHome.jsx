import React, { useEffect, useState } from 'react';

export const NETWORK_BASE = 'https://crashout-network.pages.dev';
export const NETWORK_HOST_STORE = `${NETWORK_BASE}/#shop/poker`;

export function networkSignIn(next = '') {
  return '/api/auth/crashout/start' + (next ? `?next=${encodeURIComponent(next)}` : '');
}

function HostedGames() {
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
    return () => controller.abort();
  }, [refresh]);

  return <section className="bgHostedGames" aria-label="Hosted games">
    <header><h2>Hosted games</h2>
      <button type="button" onClick={() => { setStatus('loading'); setRefresh(current => current + 1); }}
        disabled={status === 'loading'}>Refresh</button>
    </header>
    {status === 'loading' && <p role="status">Finding open seats…</p>}
    {status === 'error' && <p role="status">Hosted games could not be loaded.</p>}
    {status === 'ready' && (games.length ? <ul>{games.map(game =>
      <li key={`${game.kind}-${game.code}`}>
        <a href={`#/${game.kind}/${game.code}`}>
          <span><b>{game.host}</b><small>{game.kind === 'tournament' ? 'Tournament' : 'Quick table'}</small></span>
          <span>{game.seated}{game.capacity ? ` / ${game.capacity}` : ' seated'} <b>Join →</b></span>
        </a>
      </li>
    )}</ul> : <p>No hosted games are open right now.</p>)}
  </section>;
}

export default function AccessHome({ account, authLoading, authError, onCreate, onShop }) {
  const callback = new URLSearchParams(location.search).get('network');
  const callbackMessage = {
    cancelled: 'Sign-in was cancelled.',
    expired: 'The sign-in request expired. Try again.',
    failed: 'CrashØut NetwØrk could not complete sign-in. Try again.'
  }[callback];

  if (authLoading) return <p className="accountLoading" role="status">Checking your Network session…</p>;
  if (!account) return <section className="bgNetworkEntry">
    <h2>Take a seat.</h2>
    <p>Use your CrashØut NetwØrk account to play. Sign in or create an account there and return to PØker.</p>
    {(authError || callbackMessage) && <p className="authError" role="status">{authError || callbackMessage}</p>}
    <a className="bgEntryPrimary" href={networkSignIn()}>Continue to CrashØut NetwØrk <span aria-hidden="true">→</span></a>
  </section>;

  return <div className="homeHostBoard bgNetworkLobby">
    <div className="bgLobbyActions">
      <a className="bgEntryPrimary" href="#/practice">Play bots <span aria-hidden="true">→</span></a>
      {account.hostAccess === true
        ? <button type="button" className="bgEntrySecondary" onClick={onCreate}>Create game</button>
        : account.hostAccess === null
          ? <p role="status">Host access could not be checked.</p>
          : <a className="bgEntrySecondary" href={NETWORK_HOST_STORE}>Get permanent host access <b>$25</b></a>}
    </div>
    <HostedGames/>
    <button type="button" className="bgEntrySecondary" onClick={onShop}>Booster shop</button>
  </div>;
}
