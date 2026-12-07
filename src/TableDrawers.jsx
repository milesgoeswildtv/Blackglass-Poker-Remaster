import React, { useState } from 'react';
import { ChatPanel, HistoryPanel } from './TablePanels.jsx';
import { pokerAudio } from './poker-audio.js';

export function ClubMark() {
  return <span className="bgClubMark" aria-hidden="true">
    <svg viewBox="0 0 26 32"><path d="M13 1 24 16 13 31 2 16Z"/><path d="M10 10h4a3 3 0 0 1 0 6h-4m0-6v12h5a3 3 0 0 0 0-6m-7 9L19 7"/></svg>
  </span>;
}

function Drawer({ id, title, open, onClose, children }) {
  function close() {
    onClose();
    document.querySelector(`[aria-controls="${id}"]`)?.focus();
  }

  return <aside className={`bgDrawer bgDrawer--${id}`} id={id} aria-label={title} inert={!open} hidden={!open}
    onKeyDown={event => {
      if (event.key === 'Escape' && !event.defaultPrevented) { event.stopPropagation(); close(); }
    }}>
    <header className="bgDrawerHeader"><h2>{title}</h2><button type="button" onClick={close} aria-label={`Close ${title.toLowerCase()}`}>×</button></header>
    <div className="bgDrawerBody">{children}</div>
  </aside>;
}

function TableAudio() {
  const [muted, setMuted] = useState(pokerAudio.muted);
  const [volume, setVolume] = useState(pokerAudio.volume);
  return <div className="bgTableAudio">
    <button type="button" aria-pressed={muted} onClick={() => {
      pokerAudio.setMuted(!muted);
      setMuted(!muted);
    }}>Mute table sounds</button>
    <label>Volume <output>{Math.round(volume * 100)}%</output>
      <input type="range" min="0" max="1" step=".01" value={volume} disabled={muted}
        onChange={event => {
          const next = Number(event.target.value);
          pokerAudio.setVolume(next);
          setVolume(next);
        }}/>
    </label>
  </div>;
}

export function TableDrawers({ state, code, kind, left, right, chat, closeLeft, closeRight,
  closeChat, onExit, onInvite, copied, onReplay, chatDraft, setChatDraft, onSend, viewer,
  realtime, blindLeft, next, me, onAction }) {
  return <div className="bgDrawers" data-open={(left || right || chat) ? 'true' : undefined}>
    <Drawer id="room-drawer" title="Club Room" open={left} onClose={closeLeft}>
      <div className="bgDrawerCurrent"><small>{kind==='practice'?'Practice table':kind==='tournament'?'Current tournament':'Current table'}</small>
        <b>{code}</b><span>No-limit Hold’em</span></div>
      {onInvite && <button type="button" onClick={onInvite}>{copied ? 'Link copied' : 'Share game link'}</button>}
      <button type="button" onClick={onExit}>Return to lobby</button>
    </Drawer>
    <Drawer id="session-drawer" title="Table & Hand Log" open={right} onClose={closeRight}>
      <dl className="bgTableDetails">
        <div><dt>Connection</dt><dd>{realtime === 'live' ? 'Live' : realtime === 'moving' ? 'Moving seats' : 'Connecting'}</dd></div>
        <div><dt>Seated</dt><dd>{state.players.length} / 9</dd></div>
        <div><dt>On the rail</dt><dd>{state.spectatorCount || 0}</dd></div>
        <div><dt>Next blinds</dt><dd>{next.map(value => Number(value).toLocaleString()).join(' / ')}</dd></div>
        <div><dt>Level clock</dt><dd>{blindLeft}</dd></div>
      </dl>
      {state.started && state.street !== 'showdown' && me?.chips > 0 && !me.eliminated &&
        <button type="button" onClick={() => onAction(me.sittingOut ? 'sitin' : 'sitout')}>
          {me.sittingOut ? 'Sit In' : 'Sit Out'}
        </button>}
      {kind !== 'tournament' && state.started && me?.host && <>
        {state.street !== 'showdown' && <button type="button" onClick={() => onAction(state.paused ? 'resume' : 'pause')}>{state.paused ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="bgEndGame" onClick={() => {
          if (window.confirm('End this game for everyone at this table?')) onAction('end');
        }}>End Game</button>
      </>}
      <HistoryPanel history={state.handHistory} onReplay={onReplay}/>
      <TableAudio/>
    </Drawer>
    <Drawer id="chat-drawer" title="Table Chat" open={chat} onClose={closeChat}>
      <ChatPanel messages={state.chat} draft={chatDraft} setDraft={setChatDraft} onSend={onSend} viewer={viewer}/>
    </Drawer>
  </div>;
}
