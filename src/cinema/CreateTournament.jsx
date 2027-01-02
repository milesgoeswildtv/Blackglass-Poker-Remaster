import { useInterfaceFeedback } from '../audio/interface-feedback.js';
import React, { useEffect, useRef, useState } from 'react';
import ClubArrow from './ClubArrow.jsx';
import { selectedBlindStructure } from '../blind-structure.js';
import { PokerCopy } from '../PokerName.jsx';
import { rememberTournamentSession } from '../session.js';
import { normalizeTournamentTerms, tournamentPrizes } from '../../shared/tournament-terms.js';

const blindTimers = [5, 10, 15, 20, 30];
export const defaultTable = { chips: 2500, blinds: 10, customChips: '', customBlinds: '', listed: true,
  mode: 'free', prizes: ['100'], capacity: '', blindPreset: 'standard',
  breaks: true, breakEvery: '55', breakDuration: '5', ante: false };

const percent = share => (share / 100).toLocaleString(undefined, { maximumFractionDigits: 2 }) + '%';
const coin = amount => amount.toLocaleString() + ' CØIN';
function basisPoints(value) {
  return /^\d{1,3}(?:\.\d{0,2})?$/.test(value) ? Math.round(Number(value) * 100) : -1;
}

function Preset({ label, choices, current, custom, onChoose, onEnter, format, placeholder }) {
  return <fieldset className="clubPreset">
    <legend>{label}</legend>
    <div>{choices.map(value => <button key={value} type="button" aria-pressed={!custom && current === value}
      onClick={() => onChoose(value)}>{format(value)}</button>)}</div>
    <label>{placeholder}<input value={custom} onChange={event => onEnter(event.target.value.replace(/\D/g, ''))}
      placeholder={placeholder.toUpperCase()} inputMode="numeric"/></label>
  </fieldset>;
}

export default function CreateTournament({ account, draft, setDraft, pendingChange }) {
  const lock = useRef(false);
  const feedback = useInterfaceFeedback();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [balance, setBalance] = useState(null);
  const [walletUnavailable, setWalletUnavailable] = useState(false);
  const key = 'folded.mtt.create.' + (account?.canonicalAccountId || account?.identity?.id || 'local');
  const [pending, setPending] = useState(null);
  const patch = changes => setDraft(current => ({ ...current, ...changes }));
  useEffect(() => {
    try { setPending(JSON.parse(sessionStorage.getItem(key))); } catch { setPending(null); }
  }, [key]);
  useEffect(() => {
    if ((pending?.mode ?? draft.mode) !== 'coin') return;
    const controller = new AbortController();
    setWalletUnavailable(false);
    fetch('/api/coin-wallet', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('Wallet unavailable');
      setBalance((await response.json()).balance);
    }).catch(() => { if (!controller.signal.aborted) setWalletUnavailable(true); });
    return () => controller.abort();
  }, [draft.mode, key, pending?.mode]);
  if (account?.hostAccess !== true) return null;
  const form = {
    mode: draft.mode || 'free', startingChips: Number(draft.chips), buyIn: Number(draft.chips),
    blindMinutes: draft.customBlinds ? Number(draft.customBlinds) : draft.blinds,
    blindPreset: draft.blindPreset, blindStructure: selectedBlindStructure(),
    maxPlayers: draft.capacity ? Number(draft.capacity) : undefined,
    shares: (draft.prizes ?? ['100']).map(basisPoints),
    listed: draft.listed, bigBlindAnte: draft.ante, breaksEnabled: draft.breaks,
    breakEveryMinutes: Math.max(5, Number(draft.breakEvery) || 55), breakDurationMinutes: Math.max(1, Number(draft.breakDuration) || 5),
  };
  const current = pending || form;
  const funded = current.mode === 'coin';
  let terms, validation = '';
  try {
    terms = normalizeTournamentTerms(current);
    if (!Number.isInteger(current.blindMinutes) || current.blindMinutes < 1 || current.blindMinutes > 1440)
      throw new Error('Choose a blind interval from 1 to 1,440 minutes.');
  } catch (err) { validation = err.message; }
  const allocation = current.shares.reduce((total, value) => total + Math.max(0, value), 0);
  const projectedPlayers = current.maxPlayers ?? 50;
  const projected = funded && terms ? tournamentPrizes(terms.stack, projectedPlayers, terms.shares) : [];

  function rememberAttempt(value) {
    setPending(value);
    try {
      if (value) sessionStorage.setItem(key, JSON.stringify(value));
      else sessionStorage.removeItem(key);
    } catch { /* The open form can still retry in memory. */ }
  }

  async function create() {
    if (lock.current || validation) return;
    const ticket = feedback.begin?.();
    lock.current = true;
    setBusy(true);
    pendingChange(true);
    setError('');
    try {
      const payload = pending || { ...form, requestId: crypto.randomUUID() };
      if (funded) rememberAttempt(payload);
      const response = await fetch('/api/tournaments', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (response.ok || response.status === 400 || response.status === 409) rememberAttempt(null);
      if (!response.ok || !result.code || !result.token) throw new Error(result.error || 'Could not create tournament.');
      rememberTournamentSession(result.code, result.token);
      const destination = `#/tournament/${result.code}`;
      feedback.arriving?.(destination, ticket);
      location.hash = destination;
    } catch (error) {
      setError(error.message);
      feedback.notify('reject', ticket);
    } finally {
      lock.current = false;
      setBusy(false);
      pendingChange(false);
    }
  }

  return <div className="clubForm clubCreate" aria-busy={!!busy}>
    {!pending && <fieldset className="clubTournamentTerms" disabled={busy}>
    <div className="clubCreatePresets">
      <label>Tournament mode<select value={form.mode} onChange={event => patch({ mode: event.target.value })}>
        <option value="free">Free TØurnament</option><option value="coin">CØIN TØurnament</option>
      </select></label>
      <label>Maximum participants<input type="number" min="2" max="50" placeholder="50" value={draft.capacity}
        onChange={event => patch({ capacity: event.target.value })}/></label>
      <label>{funded ? 'CØIN buy-in' : 'Starting stack'}<input type="range" min="100" max="10000" step="1" value={draft.chips}
        onChange={event => patch({ chips: Number(event.target.value) })}/></label>
      <label>Exact {funded ? 'buy-in' : 'starting stack'}<input type="number" min="100" max="10000" value={draft.chips}
        onChange={event => patch({ chips: event.target.value })}/></label>
      <Preset label="Blind timer" placeholder="Custom minutes" choices={blindTimers} current={draft.blinds} custom={draft.customBlinds}
        format={value => `${value}m`} onChoose={blinds => patch({ blinds, customBlinds: '' })} onEnter={customBlinds => patch({ customBlinds })}/>
      <label>Blind progression<select value={draft.blindPreset} onChange={event => patch({ blindPreset: event.target.value })}>
        <option value="standard">Standard</option><option value="deep">Deep</option><option value="turbo">Turbo</option>
        <option value="custom">Saved blind progression</option>
      </select></label>
    </div>
    <label className="clubSetting"><span>List this tournament<small>Unlisted events can be joined by invite.</small></span>
      <input type="checkbox" checked={draft.listed} onChange={event => patch({ listed: event.target.checked })}/></label>
        <label className="clubSetting"><span>Big blind ante</span><input type="checkbox" checked={draft.ante} onChange={event => patch({ ante: event.target.checked })}/></label>
        <label className="clubSetting"><span>Scheduled breaks<small>Begins as current hands finish.</small></span>
          <input type="checkbox" checked={draft.breaks} onChange={event => patch({ breaks: event.target.checked })}/></label>
        {draft.breaks && <div className="clubCreatePresets">
          <label>Every (minutes)<input value={draft.breakEvery} onChange={event => patch({ breakEvery: event.target.value.replace(/\D/g, '').slice(0, 3) })} inputMode="numeric"/></label>
          <label>For (minutes)<input value={draft.breakDuration} onChange={event => patch({ breakDuration: event.target.value.replace(/\D/g, '').slice(0, 2) })} inputMode="numeric"/></label>
        </div>}
    {funded && <section className="clubPrizeEditor" aria-label="Prize distribution">
      <h3>Prize distribution</h3>
      {(draft.prizes ?? ['100']).map((share, index) => <div className="clubPrizeRow" key={index}>
        <label>Place {index + 1} (%)<input type="number" min="0.01" max="100" step="0.01" value={share}
          onChange={event => patch({ prizes: draft.prizes.map((value, place) => place === index ? event.target.value : value) })}/></label>
        {projected[index] != null && <small>{coin(projected[index])} · {projected[index] - terms.stack >= 0 ? '+' : ''}{coin(projected[index] - terms.stack)} net</small>}
        {index > 0 && <button type="button" className="clubTextAction" aria-label={`Remove place ${index + 1}`}
          onClick={() => patch({ prizes: draft.prizes.filter((_, place) => place !== index) })}>Remove</button>}
      </div>)}
      <button type="button" className="clubTextAction" disabled={current.shares.length >= projectedPlayers}
        onClick={() => patch({ prizes: [...draft.prizes, '1'] })}>Add paid position</button>
      <p>Allocated {percent(allocation)} · {allocation <= 10000 ? `${percent(10000 - allocation)} unallocated` : `${percent(allocation - 10000)} overallocated`}</p>
    </section>}
    </fieldset>}
    {terms && <section className="clubTournamentReview" aria-label="Review tournament">
      <h3>Review tournament</h3>
      <p>{terms.stack.toLocaleString()} starting chips · {terms.blindStructure[0].join('/')} blinds · {current.blindMinutes} min levels · {terms.maxPlayers} seats</p>
      {funded ? <><p>Entry {coin(terms.stack)} per player · minimum {terms.minPlayers} registered to start</p>
        <p>Projected pool {coin(terms.stack * projectedPlayers)} at {projectedPlayers} {current.maxPlayers ? 'seats' : 'illustrative entries'}</p>
        {pending && <p>Locked split {current.shares.map(percent).join(' / ')}</p>}
        <p>{balance == null ? 'Checking your NetwØrk balance…' : `NetwØrk balance ${coin(balance)}. Opening registration reserves your buy-in.`}</p>
        <p>Buy-ins are refunded if registration expires after 30 minutes without a start.</p>
        {walletUnavailable && <p role="status">NetwØrk balance is temporarily unavailable.</p>}
      </> : <p>Free entry. Tournament chips have no CØIN value. Organizers handle any external prizes.</p>}
    </section>}
    {validation && <p role="status">{validation}</p>}
    <button type="button" className="clubPrimary clubCreateAction"
      disabled={busy || !!validation || (funded && !pending && (balance == null || balance < current.buyIn))}
      onClick={create}><span><strong>{busy ? 'Opening registration…' : pending ? 'Retry opening registration' : 'Open tournament registration'}</strong>
        <small>{funded ? 'Includes your buy-in' : 'Free entry'} · automatic 8-max tables</small></span><ClubArrow/></button>
    {error && <p role="alert"><PokerCopy>{error}</PokerCopy></p>}
  </div>;
}
