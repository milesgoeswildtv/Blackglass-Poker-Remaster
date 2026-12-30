import React, { useEffect, useRef, useState } from 'react';
import ClubArrow from './ClubArrow.jsx';
import { NETWORK_HOST_STORE, networkSignIn } from '../AccessHome.jsx';
import { selectedBlindStructure } from '../blind-structure.js';
import { PokerCopy } from '../PokerName.jsx';
import { rememberPlayerSession, rememberTournamentSession } from '../session.js';

const stacks = [1000, 2500, 5000, 10000];
const blindTimers = [5, 10, 15, 20, 30];
export const defaultTable = { chips: 2500, blinds: 10, customChips: '', customBlinds: '', listed: false,
  breaks: true, breakEvery: '55', breakDuration: '5', ante: false };

function Preset({ label, choices, current, custom, onChoose, onEnter, format, placeholder }) {
  return <fieldset className="clubPreset">
    <legend>{label}</legend>
    <div>{choices.map(value => <button key={value} type="button" aria-pressed={!custom && current === value}
      onClick={() => onChoose(value)}>{format(value)}</button>)}</div>
    <label>{placeholder}<input value={custom} onChange={event => onEnter(event.target.value.replace(/\D/g, ''))}
      placeholder={placeholder.toUpperCase()} inputMode="numeric"/></label>
  </fieldset>;
}

export default function CreateTable({ account, loading, draft, setDraft, pendingChange }) {
  const lock = useRef(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const patch = changes => setDraft(current => ({ ...current, ...changes }));
  const canHost = account?.hostAccess === true;
  const [terms, setTerms] = useState(null);
  const [tier, setTier] = useState('');
  useEffect(() => {
    if (!account) return;
    const request = new AbortController();
    fetch('/api/tables/coin-terms', { signal: request.signal })
      .then(response => response.ok ? response.json() : null)
      .then(setTerms).catch(() => {});
    return () => request.abort();
  }, [account]);

  async function create(tournament) {
    if (!account || lock.current || tournament && !canHost) return;
    lock.current = true;
    setBusy(tournament ? 'mtt' : 'table');
    pendingChange(true);
    setError('');
    const message = tournament ? 'Could not create tournament.' : 'Could not create table.';
    try {
      const params = {
        startingChips: draft.customChips ? Math.max(100, Number(draft.customChips)) : draft.chips,
        blindMinutes: draft.customBlinds ? Math.max(1, Number(draft.customBlinds)) : draft.blinds,
        blindStructure: selectedBlindStructure(),
        ...(tournament ? { breaksEnabled: draft.breaks, breakEveryMinutes: Math.max(5, Number(draft.breakEvery) || 55),
          breakDurationMinutes: Math.max(1, Number(draft.breakDuration) || 5), bigBlindAnte: draft.ante } : { listed: draft.listed, ...(tier && terms?.available ? { coinTier: tier, coinQuote: terms.buy_ins[tier] } : {}) })
      };
      const response = await fetch(tournament ? '/api/tournaments' : '/api/tables', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(params)
      });
      const result = await response.json();
      if (!response.ok || !result.code || !result.token) { setError(result.error || message); return; }
      const remember = tournament ? rememberTournamentSession : rememberPlayerSession;
      remember(result.code, result.token);
      location.hash = `#/${tournament ? 'tournament' : 'table'}/${result.code}`;
    } catch {
      setError(message);
    } finally {
      lock.current = false;
      setBusy('');
      pendingChange(false);
    }
  }

  if (loading) return <p role="status">Checking your Network session…</p>;
  if (!account) return <div className="clubForm">
    <p>Sign in to create a free table and invite friends.</p>
    <a className="clubPrimary" href={networkSignIn()}>Log in through CrashØut NetwØrk <ClubArrow/></a>
  </div>;

  return <div className="clubForm clubCreate" aria-busy={!!busy}>
    <div className="clubCreatePresets">
      <Preset label="Starting stack" placeholder="Custom stack" choices={stacks} current={draft.chips} custom={draft.customChips}
        format={value => value.toLocaleString()} onChoose={chips => patch({ chips, customChips: '' })} onEnter={customChips => patch({ customChips })}/>
      <Preset label="Blind timer" placeholder="Custom minutes" choices={blindTimers} current={draft.blinds} custom={draft.customBlinds}
        format={value => `${value}m`} onChoose={blinds => patch({ blinds, customBlinds: '' })} onEnter={customBlinds => patch({ customBlinds })}/>
    </div>
    <label className="clubSetting"><span>List this table in the lobby<small>Private tables can be joined by invite.</small></span>
      <input type="checkbox" checked={draft.listed} onChange={event => patch({ listed: event.target.checked })}/></label>
    {terms?.available && <label className="clubSetting"><span>Table buy-in</span>
      <select value={tier} disabled={!!busy} onChange={event => setTier(event.target.value)}>
        <option value="">Free</option>
        {Object.entries({ d: 'Ð', a: 'A', o: 'Ø' }).map(([key, label]) =>
          <option key={key} value={key}>{label} Tier · {terms.buy_ins[key].toLocaleString()} CØIN</option>)}
      </select>
    </label>}
    <button type="button" className="clubPrimary clubCreateAction" data-poker-ui-sound="confirm" disabled={!!busy}
      onClick={() => create(false)}><span><strong>{busy === 'table' ? 'Building table…' : 'Quick table'}</strong>
        <small>{tier && terms?.available
          ? `${terms.buy_ins[tier].toLocaleString()} CØIN buy-in · ${terms.min_players}–8 players`
          : 'Free · 2–9 players · one table'}</small></span><ClubArrow/></button>
    {canHost ? <details className="clubTournament">
      <summary>Multi-table tournament</summary>
      <div className="clubForm">
        <label className="clubSetting"><span>Big blind ante</span><input type="checkbox" checked={draft.ante} onChange={event => patch({ ante: event.target.checked })}/></label>
        <label className="clubSetting"><span>Scheduled breaks<small>Begins as current hands finish.</small></span>
          <input type="checkbox" checked={draft.breaks} onChange={event => patch({ breaks: event.target.checked })}/></label>
        {draft.breaks && <div className="clubCreatePresets">
          <label>Every (minutes)<input value={draft.breakEvery} onChange={event => patch({ breakEvery: event.target.value.replace(/\D/g, '').slice(0, 3) })} inputMode="numeric"/></label>
          <label>For (minutes)<input value={draft.breakDuration} onChange={event => patch({ breakDuration: event.target.value.replace(/\D/g, '').slice(0, 2) })} inputMode="numeric"/></label>
        </div>}
        <button type="button" className="clubPrimary clubCreateAction" data-poker-ui-sound="confirm" disabled={!!busy}
          onClick={() => create(true)}><span><strong>{busy === 'mtt' ? 'Opening registration…' : 'Open tournament registration'}</strong>
            <small>2–50 players · automatic 8-max tables</small></span><ClubArrow/></button>
      </div>
    </details> : <a className="clubTextAction hostingStoreLink" href={NETWORK_HOST_STORE}>
      {account.hostAccess === null ? 'Verify tournament access in the Network Store' : 'Tournament host license · $25'} <ClubArrow/></a>}
    {error && <p role="alert"><PokerCopy>{error}</PokerCopy></p>}
  </div>;
}
