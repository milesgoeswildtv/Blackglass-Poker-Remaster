import { useInterfaceFeedback } from '../audio/interface-feedback.js';
import React, { useEffect, useRef, useState } from 'react';
import { COIN_CAPACITY, COIN_TIERS, coinText, projectedPrizes } from '../../shared/coin-tiers.js';
import { NETWORK_HOST_STORE, networkSignIn } from '../AccessHome.jsx';
import PokerNights from '../PokerNights.jsx';
import { rememberPlayerSession } from '../session.js';
import ClubArrow from './ClubArrow.jsx';
import CreateTournament from './CreateTournament.jsx';
import { parseInvite } from './sequence.js';
import './coin-lobby.css';

export async function lobbyRequest(path, options = {}) {
  const response = await fetch(path, { cache: 'no-store', ...options });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(result.error || 'The lobby is temporarily unavailable. Try again.'), { status: response.status });
  }
  return result;
}
const post = body => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

function SignIn({ next } = {}) {
  return <a className="clubPrimary" href={networkSignIn(next)}>Log in through CrashØut NetwØrk <ClubArrow/></a>;
}
function TierMark({ tier }) {
  return <span className="coinTierMark" data-tier={tier} aria-label={`${COIN_TIERS[tier]} tier`}>{COIN_TIERS[tier]}</span>;
}
function Metrics({ items }) {
  return <dl className="coinMetrics">{items.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

export function CreateCoinTable({ account, loading, pendingChange }) {
  const feedback = useInterfaceFeedback();
  const [tier, setTier] = useState('d');
  const [quote, setQuote] = useState(null);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [pendingRequest, setPendingRequest] = useState(null);
  const storageKey = account?.canonicalAccountId ? `folded.create.${account.canonicalAccountId}` : null;
  function saveRequest(value) {
    setPendingRequest(value);
    if (!storageKey) return;
    try {
      if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
      else sessionStorage.removeItem(storageKey);
    } catch { /* The open panel can still retry. */ }
  }
  useEffect(() => {
    if (!storageKey) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey));
      if ((Object.hasOwn(COIN_TIERS, saved?.coinTier) || saved?.mode === 'play-chip') && saved.expiresAt > Date.now()) {
        setPendingRequest(saved);
        if (saved.coinTier) setTier(saved.coinTier);
      }
    } catch { /* A stale browser record does not prevent creation. */ }
  }, [storageKey]);
  useEffect(() => {
    if (!account) return;
    const controller = new AbortController();
    async function loadQuote() {
      const terms = await lobbyRequest('/api/tables/coin-terms', { signal: controller.signal });
      const wallet = terms.available ? await lobbyRequest('/api/coin-wallet', { signal: controller.signal }) : {};
      if (!controller.signal.aborted) setQuote({ terms, ...wallet });
    }
    loadQuote().catch(error => { if (!controller.signal.aborted) setNotice(error.message); });
    return () => controller.abort();
  }, [account]);
  if (loading) return <p role="status">Checking your NetwØrk session…</p>;
  if (!account) return <SignIn/>;
  if (!quote) return <p role="status">{notice || 'Checking table terms and your CØIN balance…'}</p>;

  const { terms, balance } = quote;
  const buyIn = pendingRequest?.coinQuote ?? terms.buy_ins[tier];
  const maximum = buyIn * COIN_CAPACITY;
  const retryingPlayChip = pendingRequest?.mode === 'play-chip';
  async function create(playChip = false) {
    if (lock.current || (playChip ? terms.available : !pendingRequest && (!terms.available || balance < buyIn))) return;
    const ticket = feedback.begin?.();
    lock.current = true;
    pendingChange(true);
    setBusy(true);
    setFailure('');
    const previous = pendingRequest || {
      ...(playChip ? { mode: 'play-chip' } : { coinTier: tier, coinQuote: buyIn }),
      requestId: crypto.randomUUID(), expiresAt: Date.now() + 1800000
    };
    saveRequest(previous);
    const { expiresAt, ...payload } = previous;
    try {
      const result = await lobbyRequest('/api/tables', post(payload));
      saveRequest(null);
      rememberPlayerSession(result.code, result.token);
      const destination = `#/table/${result.code}`;
      feedback.arriving?.(destination, ticket);
      location.hash = destination;
    } catch (error) {
      if (error.status && error.status < 500) saveRequest(null);
      setFailure(error.message);
      feedback.notify('reject', ticket);
    } finally {
      lock.current = false;
      pendingChange(false);
      setBusy(false);
    }
  }
  return <div className="clubForm coinPanel" aria-busy={busy}>
    <div className="coinTierGrid" role="group" aria-label="CØIN tiers">
      {Object.keys(COIN_TIERS).map(key => <button type="button" key={key} data-tier={key}
        aria-pressed={tier === key} disabled={busy || !!pendingRequest} onClick={() => { setTier(key); setFailure(''); }}>
        <span><TierMark tier={key}/> {COIN_TIERS[key]} TIER</span>
        <strong>{coinText(terms.buy_ins[key])}</strong><small>{terms.buy_ins[key].toLocaleString()} starting chips</small>
      </button>)}
    </div>
    <Metrics items={ [['Starting stack', `${buyIn.toLocaleString()} chips`], ['Seats', `${terms.min_players}–${COIN_CAPACITY}`],
      ['Maximum prize pool', coinText(maximum)]] }/>
    <Metrics items={projectedPrizes(maximum).map((prize, index) => [`${['1st', '2nd', '3rd'][index]} at a full table`, coinText(prize)])}/>
    <div className="coinPanelFooter"><span>Public table · Invite code included{balance != null && <><br/>Balance <b>{coinText(balance)}</b></>}</span>
      <button className="clubPrimary" type="button" disabled={busy || retryingPlayChip || !pendingRequest && (!terms.available || balance < buyIn)} onClick={() => create()}>
        {busy ? 'Creating table…' : pendingRequest && !retryingPlayChip ? 'Retry table creation' : `Create table · ${coinText(buyIn)}`} <ClubArrow/>
      </button></div>
    {!terms.available && <>
      <p role="status">CØIN tables are awaiting release.</p>
      {!pendingRequest?.coinTier && <button className="clubTextAction" type="button" disabled={busy} onClick={() => create(true)}>
        {retryingPlayChip ? 'Retry play-chip table' : 'Create a play-chip table'} <ClubArrow/>
      </button>}
    </>}
    {!pendingRequest && balance < buyIn && <p role="status">Your CØIN balance is below this entry.</p>}
    {failure && <p role="alert">{failure}</p>}
  </div>;
}

function useDirectory(enabled, kind) {
  const [directory, setDirectory] = useState({ games: [], status: 'loading' });
  useEffect(() => {
    if (!enabled) return;
    let controller;
    function refresh() {
      if (document.hidden) return;
      controller?.abort();
      const current = controller = new AbortController();
      lobbyRequest(`/api/hosted-games?kind=${kind}`, { signal: current.signal }).then(({ games }) => {
        if (!current.signal.aborted) setDirectory({ games, status: 'ready' });
      }).catch(() => { if (!current.signal.aborted) setDirectory({ games: [], status: 'error' }); });
    }
    refresh();
    const timer = setInterval(refresh, 5000);
    document.addEventListener('visibilitychange', refresh);
    return () => { controller?.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [enabled, kind]);
  return directory;
}
const statusText = { seating: 'Seating', full: 'Full', 'in-progress': 'In progress' };

function DirectoryState({ status, empty, children }) {
  if (status === 'loading') return <p role="status">Checking the directory…</p>;
  if (status === 'error') return <p role="status">The directory is temporarily unavailable. Reconnecting…</p>;
  return empty ? <p role="status">{empty}</p> : children;
}

export function EntryMetrics({ table, balance }) {
  return <Metrics items={[
    ['Entry', coinText(table.buyIn)], ['Starting stack', `${table.startingChips.toLocaleString()} chips`],
    ['Currently funded', coinText(table.fundedPot)], ['Maximum prize pool', coinText(table.buyIn * COIN_CAPACITY)],
    ['Balance after entry', balance >= table.buyIn ? coinText(balance - table.buyIn) : 'Insufficient CØIN']
  ]}/>;
}
export function JoinTable({ account, loading, pendingChange }) {
  const feedback = useInterfaceFeedback();
  const directory = useDirectory(!!account, 'table');
  const [invite, setInvite] = useState('');
  const [entry, setEntry] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const entryTitle = useRef(null);
  const entryOpener = useRef(null);
  const listing = useRef(null);
  useEffect(() => { if (entry) entryTitle.current?.focus(); }, [entry]);
  const tables = directory.games.filter(game => game.kind === 'table');

  async function select(code, opener) {
    if (lock.current) return;
    const ticket = feedback.begin?.();
    lock.current = true;
    pendingChange(true);
    setBusy(true);
    setError('');
    try {
      const result = await lobbyRequest(`/api/tables/${code}/entry`);
      if (result.table.own || !result.table.tier) { location.hash = `#/table/${code}`; return; }
      entryOpener.current = opener.name === 'invite' ? 'invite' : code;
      setEntry(result);
      feedback.notify('panel', ticket);
    } catch (error) {
      setError(error.message);
      feedback.notify('reject', ticket);
    } finally {
      lock.current = false;
      pendingChange(false);
      setBusy(false);
    }
  }

  async function confirm() {
    if (lock.current) return;
    const ticket = feedback.begin?.();
    lock.current = true;
    pendingChange(true);
    setBusy(true);
    setError('');
    try {
      const { code, token } = await lobbyRequest(`/api/tables/${entry.table.code}/join`, post({ coinQuote: entry.table.buyIn }));
      rememberPlayerSession(code, token);
      const destination = `#/table/${code}`;
      feedback.arriving?.(destination, ticket);
      location.hash = destination;
    } catch (error) {
      setError(error.message);
      feedback.notify('reject', ticket);
    } finally {
      lock.current = false;
      pendingChange(false);
      setBusy(false);
    }
  }

  function find(event) {
    event.preventDefault();
    const target = parseInvite(invite);
    if (!target) { setError('Enter a six-character code or paste an invitation link.'); feedback.notify('reject'); return; }
    if (!account || target.startsWith('#/tournament/')) { location.hash = target; return; }
    void select(target.split('/')[2].split('?')[0], event.currentTarget.elements.invite);
  }

  if (entry) {
    const { table, balance } = entry;
    return <div className="clubForm coinPanel" aria-busy={busy}>
      <div className="coinFeature">
        <TierMark tier={table.tier}/>
        <div><h3 ref={entryTitle} tabIndex={-1}>{table.host} · {table.code}</h3><p>{table.seated}/{table.capacity} seats filled</p></div>
      </div>
      <EntryMetrics table={table} balance={balance}/>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="clubPrimary" disabled={busy || balance < table.buyIn} onClick={confirm}>
        {busy ? 'Reserving your seat…' : `Join for ${coinText(table.buyIn)}`} <ClubArrow/>
      </button>
      <button type="button" className="clubTextAction" disabled={busy} onClick={() => {
        setEntry(null);
        setError('');
        requestAnimationFrame(() => {
          const root = listing.current;
          const button = root?.querySelector(`[data-table-code="${entryOpener.current}"]`);
          (button || root?.querySelector('[name="invite"]'))?.focus();
        });
      }}>Back to active tables</button>
    </div>;
  }
  return <div ref={listing} className="clubForm coinPanel" aria-busy={busy}>
    {account ? <section aria-label="Active tables" className="coinDirectory">
      <h3>Active tables</h3>
      <DirectoryState status={directory.status} empty={!tables.length && 'No public tables are active right now.'}>
        <ul>{tables.map(game => <li key={game.code} className="coinDirectoryRow">
          <div className="coinDirectoryName">{game.tier && <TierMark tier={game.tier}/>}
            <div><b>{game.host} · {game.code}</b><small>{statusText[game.status]}{game.own && ' · Your table'}</small></div></div>
          <span>{game.tier ? coinText(game.buyIn) : 'Play chips'}</span><span>{game.seated}/{game.capacity} seated</span>
          {game.own ? <a className="clubTextAction" href={`#/table/${game.code}`}>Return <ClubArrow/></a>
            : game.status === 'seating' && <button className="clubTextAction" type="button" data-table-code={game.code} disabled={busy}
              onClick={event => select(game.code, event.currentTarget)}>Join <ClubArrow/></button>}
        </li>)}</ul>
      </DirectoryState>
    </section> : loading ? <p role="status">Checking your NetwØrk session…</p> : <SignIn/>}
    <form className="coinInvite" onSubmit={find}>
      <label>Invitation code or link<input name="invite" value={invite} onChange={event => { setInvite(event.target.value); setError(''); }}
        placeholder="6 characters or an invite link" autoComplete="off" spellCheck={false} autoCapitalize="characters" maxLength={1024}/></label>
      <button className="clubPrimary" type="submit" disabled={busy}>Find table <ClubArrow/></button>
    </form>
    {error && <p role="alert">{error}</p>}
    {account && <details className="clubTournament" onToggle={event => { if (event.currentTarget.open) feedback.notify('panel'); }}><summary>PØker Nights</summary><PokerNights/></details>}
  </div>;
}

export function Tournaments({ account, loading, draft, setDraft, pendingChange }) {
  const feedback = useInterfaceFeedback();
  const directory = useDirectory(!!account, 'tournament');
  const [host, setHost] = useState(false);
  if (loading) return <p role="status">Checking your NetwØrk session…</p>;
  if (!account) return <SignIn next="#/tournaments"/>;
  if (host && account.hostAccess) return <div className="clubForm coinPanel">
    <button className="clubTextAction" type="button" onClick={() => setHost(false)}>Back to tournaments</button>
    <CreateTournament {...{ account, draft, setDraft, pendingChange }}/>
  </div>;
  const events = directory.games.filter(game => game.kind === 'tournament');
  const offer = account.hostOffer;
  return <div className="clubForm coinPanel">
    <div className="coinFeature"><div><h3>Tournament host license</h3>
      <p>Set starting stacks, blind levels, antes, and scheduled breaks.</p></div>
      <strong>{account.hostAccess ? 'Active' : offer ? `$${(offer.amount / 100).toFixed(0)} ${offer.currency.toUpperCase()}` : ''}</strong>
    </div>
    {account.hostAccess
      ? <button className="clubPrimary" type="button" onClick={() => { setHost(true); feedback.notify('panel'); }}>Host tournament <ClubArrow/></button>
      : <a className="clubPrimary" href={NETWORK_HOST_STORE}>{account.hostAccess === null ? 'Check host access' : 'Buy Tournament License'} <ClubArrow/></a>}
    <section className="coinDirectory" aria-label="Tournament registration"><h3>Upcoming tournaments</h3>
      <DirectoryState status={directory.status} empty={!events.length && 'No public tournaments are open for registration.'}>
        <ul>{events.map(event => <li key={event.code} className="coinEvent">
          <div><b>{event.host} · {event.code}</b><small>{event.seated}/{event.capacity} registered · {event.status === 'seating' ? 'Registration open' : statusText[event.status]} · {event.mode==='coin'?coinText(event.buyIn)+' entry':'Free entry'}</small></div>
          <a className="clubTextAction" href={`#/tournament/${event.code}`}>{event.own ? 'Return' : 'View event'} <ClubArrow/></a>
        </li>)}</ul>
      </DirectoryState>
    </section>
  </div>;
}
