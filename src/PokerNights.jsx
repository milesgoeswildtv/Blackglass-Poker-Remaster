import { useInterfaceFeedback, useConfirmedArrival, useSeatAttention } from './audio/interface-feedback.js';
import React, { useEffect, useState } from 'react';
import { PokerCopy, PokerName } from './PokerName.jsx';
import HandReplay from './HandReplay.jsx';
import './poker-nights.css';

const path = '/api/poker-nights';
const nightLink = id => '#/night/' + id;
const shortDate = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
const labels = { open: 'Room open', cancelled: 'Cancelled', missed: 'Room never opened', finished: 'Finished' };

async function request(url, body, signal) {
  const options = body ? {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
  } : {};
  const response = await fetch(url, { ...options, cache: 'no-store', signal });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Poker nights are unavailable.');
  return data;
}

function DateStamp({ time }) {
  return <time dateTime={new Date(time).toISOString()} className="nightDate">
    <strong>{shortDate.format(time)}</strong><span>{clock.format(time)}</span>
  </time>;
}

function Night({ night, onAction, pending, detailed, live }) {
  const [sharedLink, setSharedLink] = useState('');
  const [copied, setCopied] = useState(false);
  const { id, title, startAt, reservation, status, capacity, seatCount, waitCount, waitPosition } = night;
  const isFree = seatCount < capacity;
  useSeatAttention(reservation ? id : null,
    !!night.code && (reservation === 'confirmed' || reservation === 'host'), live);
  const state = reservation === 'host' ? 'You’re hosting' : reservation === 'confirmed' ? 'Seat confirmed'
    : reservation === 'waitlist' ? `Waitlist #${waitPosition}` : '';
  async function share() {
    const url = new URL(nightLink(id), location.href).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setSharedLink(url);
    }
  }
  return <article className="nightRow">
    <DateStamp time={startAt}/>
    <div className="nightDetails">
      <h3>{detailed ? title : <a href={nightLink(id)}>{title}</a>}</h3>
      <p>{night.host} · {night.weekly ? 'Weekly' : 'One night'}{night.listed ? '' : ' · Invite link'}</p>
      <p>{labels[status] || `${seatCount} / ${capacity} confirmed${waitCount ? ` · ${waitCount} waiting` : ''}`}{state && status !== 'cancelled' ? ` · ${state}` : ''}</p>
      {night.recapSummary && <p>{night.recapSummary}</p>}
    </div>
    <div className="nightActions">
      {night.code && <a className="nightPrimary" href={'#/table/' + night.code}>Enter room</a>}
      {night.canOpen && <button type="button" className="nightPrimary" disabled={pending} onClick={() => onAction(id, 'open')}>Open room</button>}
      {night.canRsvp && !reservation && <button type="button" className="nightPrimary" disabled={pending} onClick={() => onAction(id, 'seat', { going: true })}>{isFree ? 'Reserve seat' : 'Join waitlist'}</button>}
      {night.canRsvp && reservation && <button type="button" disabled={pending} onClick={() => onAction(id, 'seat', { going: false })}>{reservation === 'waitlist' ? 'Leave waitlist' : 'Release seat'}</button>}
      {night.canSeeRecap && <button type="button" className="nightPrimary" disabled={pending} onClick={() => onAction(id, 'recap')}>Watch highlighted hand</button>}
      {night.nextId && <a href={nightLink(night.nextId)}>Next night →</a>}
      {status === 'upcoming' && <button type="button" onClick={share}>{copied ? 'Link copied' : 'Share night'}</button>}
      {night.canCancel && detailed && <button type="button" disabled={pending} onClick={() => {
        if (window.confirm(night.weekly ? 'Cancel this night and stop future weekly nights?' : 'Cancel this poker night?')) onAction(id, 'cancel');
      }}>Cancel {night.weekly ? 'weekly night' : 'night'}</button>}
    </div>
    {sharedLink && <label className="nightShare">Share this link<input readOnly value={sharedLink} onFocus={event => event.target.select()}/></label>}
  </article>;
}

function NightForm({ onCreate, onClose, pending }) {
  return <form className="nightForm" onSubmit={event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    onCreate({ title: fields.get('title'), startAt: Date.parse(fields.get('time')), weekly: fields.has('weekly'), listed: fields.has('listed') });
  }}>
    <label>Game name<input name="title" maxLength={72} required placeholder="Friday night"/></label>
    <label>Start time in your time zone<input name="time" type="datetime-local" required/></label>
    <label className="nightCheck"><input type="checkbox" name="weekly"/>Repeat weekly at the same UTC time</label>
    <label className="nightCheck"><input type="checkbox" name="listed" defaultChecked/><span>List in the <PokerName/> lobby</span></label>
    <p>Eight seats including yours. Open the room up to 15 minutes early. Confirmed seats are held until 15 minutes after the start time.</p>
    <div className="nightActions">
      <button type="submit" className="nightPrimary" disabled={pending}>{pending ? 'Scheduling…' : 'Schedule night'}</button>
      <button type="button" onClick={onClose}>Cancel</button>
    </div>
  </form>;
}

export default function PokerNights({ nightId = '' }) {
  const feedback = useInterfaceFeedback();
  const lock = React.useRef(false);
  const { begin } = feedback;
  const lastPoll = React.useRef(null);
  const [live, setLive] = useState(false);
  const [nights, setNights] = useState(null);
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [form, setForm] = useState(false);
  const [replay, setReplay] = useState(null);
  const endpoint = nightId ? `${path}/${nightId}` : path;

  useEffect(() => {
    if (pending) return;
    const controller = new AbortController();
    let sequence = 0;
    async function load() {
      const current = ++sequence, ticket = begin?.();
      try {
        const data = await request(endpoint, undefined, controller.signal);
        if (controller.signal.aborted || sequence !== current) return;
        const previous = lastPoll.current, now = performance.now();
        setLive(previous?.ticket === ticket && !ticket?.aborted && now - previous?.at < 30_000);
        lastPoll.current = { ticket, at: now };
        setNights(data.nights || [data.night]);
        setFailure('');
      } catch (error) {
        if (!controller.signal.aborted && sequence === current) {
          lastPoll.current = null;
          setLive(false);
          setFailure(error.message);
        }
      }
    }
    void load();
    const interval = setInterval(load, 20_000);
    return () => { controller.abort(); clearInterval(interval); };
  }, [endpoint, revision, pending, begin]);

  useConfirmedArrival(nightId ? nightLink(nightId) : '', !!nightId && !!nights?.length);

  async function change(id, action, body = {}) {
    if (lock.current) return;
    lock.current = true;
    const ticket = feedback.begin?.();
    setPending(true);
    setLive(false);
    setNotice('');
    try {
      const data = await request(id ? `${path}/${id}/${action}` : path, action === 'recap' ? undefined : body);
      if (action === 'recap') { setReplay(data.hand); feedback.notify('panel', ticket); }
      if (action === 'open') {
        const destination = '#/table/' + data.code;
        feedback.arriving?.(destination, ticket);
        location.hash = destination;
      }
      if (action === 'create') {
        setForm(false);
        const destination = nightLink(data.night.id);
        feedback.arriving?.(destination, ticket);
        location.hash = destination;
      }
      if (action === 'seat') {
        setNights(rows => rows.map(night => night.id === id ? data.night : night));
        if (body.going && data.night.reservation) feedback.notify('confirm', ticket);
        setNotice(data.night.reservation === 'waitlist' ? 'You’re on the waitlist.' : data.night.reservation === 'confirmed' ? 'Your seat is confirmed.' : 'Your reservation was removed.');
      }
    } catch (error) {
      setNotice(error.message);
      feedback.notify('reject', ticket);
    } finally {
      lock.current = false;
      setPending(false);
      setRevision(value => value + 1);
    }
  }

  const upcoming = nights?.filter(night => night.status !== 'finished') || [];
  const starting = upcoming.find(night => night.startsSoon);
  const completed = nights?.filter(night => night.status === 'finished') || [];
  return <section className="pokerNights" aria-labelledby="night-heading">
    <header className="nightHeader">
      <div><h2 id="night-heading">{!nightId && 'Upcoming '}<PokerName/> {nightId ? 'Night' : 'Nights'}</h2>
        {!nightId && <p>Save a seat for the next game, or set a regular night with friends.</p>}</div>
      {!nightId && <button type="button" className="nightPrimary" aria-expanded={form} onClick={() => { if (!form) feedback.notify('panel'); setForm(value => !value); }}>Schedule a night</button>}
    </header>
    {form && <NightForm pending={pending} onClose={() => setForm(false)} onCreate={body => change('', 'create', body)}/>}
    {starting && <p role="status" className="nightNotice">
      {starting.title} starts soon. {starting.code ? 'Your room is open.' : 'Check here for room access.'}
    </p>}
    {notice && <p role="status" className="nightNotice"><PokerCopy>{notice}</PokerCopy></p>}
    {failure && <p role="status"><PokerCopy>{failure}</PokerCopy> <button type="button" onClick={() => setRevision(value => value + 1)}>Retry</button></p>}
    {!nights && !failure && <p role="status">Checking the calendar…</p>}
    {!!nights && !nightId && !upcoming.length && <p>No poker nights are scheduled yet.</p>}
    {upcoming.map(night => <Night key={night.id} night={night} detailed={!!nightId} onAction={change} pending={pending} live={live}/>)}
    {!!completed.length && !nightId && <h3 className="nightRecapsTitle">Your recent nights</h3>}
    {completed.map(night => <Night key={night.id} night={night} detailed={!!nightId} onAction={change} pending={pending} live={live}/>)}
    {nightId && upcoming.some(night => night.status === 'upcoming') && <p className="nightNotice">The host opens the room. Confirmed seats are held until 15 minutes after the scheduled start.</p>}
    {replay && <HandReplay hand={replay} onClose={() => setReplay(null)}/>}
  </section>;
}

export function PokerNightPage({ id }) {
  return <main className="homeShell"><div className="homeFrame nightRoute">
    <a className="pokerSecondary" href="#/">‹ Back to lobby</a>
    <PokerNights nightId={id}/>
  </div></main>;
}
