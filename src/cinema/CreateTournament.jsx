import { useInterfaceFeedback } from '../audio/interface-feedback.js';
import React, { useRef, useState } from 'react';
import ClubArrow from './ClubArrow.jsx';
import { selectedBlindStructure } from '../blind-structure.js';
import { PokerCopy } from '../PokerName.jsx';
import { rememberTournamentSession } from '../session.js';

const stacks = [1000, 2500, 5000, 10000];
const blindTimers = [5, 10, 15, 20, 30];
export const defaultTable = { chips: 2500, blinds: 10, customChips: '', customBlinds: '', listed: true,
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

export default function CreateTournament({ account, draft, setDraft, pendingChange }) {
  const lock = useRef(false);
  const feedback = useInterfaceFeedback();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const patch = changes => setDraft(current => ({ ...current, ...changes }));
  if (account?.hostAccess !== true) return null;

  async function create() {
    if (lock.current) return;
    const ticket = feedback.begin?.();
    lock.current = true;
    setBusy(true);
    pendingChange(true);
    setError('');
    try {
      const response = await fetch('/api/tournaments', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
          startingChips: draft.customChips ? Math.max(100, Number(draft.customChips)) : draft.chips,
          blindMinutes: draft.customBlinds ? Math.max(1, Number(draft.customBlinds)) : draft.blinds,
          blindStructure: selectedBlindStructure(), listed: draft.listed, bigBlindAnte: draft.ante,
          breaksEnabled: draft.breaks, breakEveryMinutes: Math.max(5, Number(draft.breakEvery) || 55),
          breakDurationMinutes: Math.max(1, Number(draft.breakDuration) || 5)
        })
      });
      const result = await response.json();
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
    <div className="clubCreatePresets">
      <Preset label="Starting stack" placeholder="Custom stack" choices={stacks} current={draft.chips} custom={draft.customChips}
        format={value => value.toLocaleString()} onChoose={chips => patch({ chips, customChips: '' })} onEnter={customChips => patch({ customChips })}/>
      <Preset label="Blind timer" placeholder="Custom minutes" choices={blindTimers} current={draft.blinds} custom={draft.customBlinds}
        format={value => `${value}m`} onChoose={blinds => patch({ blinds, customBlinds: '' })} onEnter={customBlinds => patch({ customBlinds })}/>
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
    <button type="button" className="clubPrimary clubCreateAction" disabled={busy}
      onClick={create}><span><strong>{busy ? 'Opening registration…' : 'Open tournament registration'}</strong>
        <small>2–50 players · automatic 8-max tables</small></span><ClubArrow/></button>
    {error && <p role="alert"><PokerCopy>{error}</PokerCopy></p>}
  </div>;
}
