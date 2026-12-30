import React from 'react';
import { ChatPanel, HistoryPanel } from './TablePanels.jsx';
import { usePokerAudio } from './audio/audio-context.js';

export function ClubMark() {
  return <span className="bgClubMark" aria-hidden="true">
    <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M5 19 19 5"/></svg>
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

export function TableDrawers({ state, code, kind, left, right, chat, closeLeft, closeRight,
  closeChat, onExit, onInvite, copied, onReplay, chatDraft, setChatDraft, onSend, viewer,
  realtime, blindLeft, next, me, onAction }) {
  const audio = usePokerAudio();
  return <div className="bgDrawers" data-open={(left || right || chat) ? 'true' : undefined}>
    <Drawer id="room-drawer" title="Club Room" open={left} onClose={closeLeft}>
      <div className="bgDrawerCurrent"><small>{kind==='practice'?'Practice table':kind==='tournament'?'Current tournament':'Current table'}</small>
        <b>{code}</b><span>No-limit Hold’em</span></div>
      {onInvite && <button type="button" onClick={onInvite}>{copied ? 'Link copied' : 'Share game link'}</button>}
      {audio && <button type="button" onClick={event => audio.open('settings', event.currentTarget)}>Audio settings</button>}
      <button type="button" onClick={onExit}>Return to lobby</button>
    </Drawer>
    <Drawer id="session-drawer" title="Table & Hand Log" open={right} onClose={closeRight}>
      <dl className="bgTableDetails">
        <div><dt>Connection</dt><dd>{realtime === 'live' ? 'Live' : realtime === 'moving' ? 'Moving seats' : 'Connecting'}</dd></div>
        <div><dt>Seated</dt><dd>{state.players.length} / {state.capacity||9}</dd></div>
        <div><dt>On the rail</dt><dd>{state.spectatorCount || 0}</dd></div>
        <div><dt>Next blinds</dt><dd>{next.map(value => Number(value).toLocaleString()).join(' / ')}</dd></div>
        <div><dt>Level clock</dt><dd>{blindLeft}</dd></div>
      </dl>
      {state.started && state.street !== 'showdown' && me?.chips > 0 && !me.eliminated &&
        <button type="button" onClick={() => onAction(me.sittingOut ? 'sitin' : 'sitout')}>
          {me.sittingOut ? 'Sit In' : 'Sit Out'}
        </button>}
      {kind !== 'tournament' && !state.coinTable && state.started && me?.host && <>
        {state.street !== 'showdown' && <button type="button" onClick={() => onAction(state.paused ? 'resume' : 'pause')}>{state.paused ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="bgEndGame" onClick={() => {
          if (window.confirm('End this game for everyone at this table?')) onAction('end');
        }}>End Game</button>
      </>}
      {kind === 'practice' && <section className="practiceReview">
        <h3>Practice review</h3>
        <p>{state.handHistory?.[0]?.practiceReview || 'Finish a hand to review your last decision. Muck Rat plays tight, River Goblin applies pressure, and Call Station calls wide.'}</p>
      </section>}
      <HistoryPanel history={state.handHistory} onReplay={onReplay}/>
    </Drawer>
    <Drawer id="chat-drawer" title="Table Chat" open={chat} onClose={closeChat}>
      <ChatPanel messages={state.chat} draft={chatDraft} setDraft={setChatDraft} onSend={onSend} viewer={viewer}/>
    </Drawer>
  </div>;
}
