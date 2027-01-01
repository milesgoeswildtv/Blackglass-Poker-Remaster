import React, { useMemo } from 'react';
import { Card } from './PlayingCard.jsx';
import { CoralRailLights } from './CoralRoom.jsx';
import { ClubMark } from './TableDrawers.jsx';
import { ChipStack } from './ChipStack.jsx';
import { AppearanceButton, useAppearance } from './Appearance.jsx';
import { StationDock } from './audio/AudioControls.jsx';
import { Wordmark } from './PokerPreview.jsx';
import { awardTotals, seatActions } from './audio/poker-cues.js';
import { useTableMotion } from './useTableMotion.js';
import './gameplay.css';
import './pregame.css';

// Relative to the table stage. The viewer's own seat is always on the near rail.
const SLOT_PRESETS = {
  1: [[50, 6]],
  2: [[21, 14], [79, 14]],
  3: [[13, 42], [50, 6], [87, 42]],
  4: [[10, 40], [29, 9], [71, 9], [90, 40]],
  5: [[13, 73], [10, 35], [50, 6], [90, 35], [87, 73]],
  6: [[15, 76], [7, 42], [28, 8], [72, 8], [93, 42], [85, 76]],
  7: [[14, 75], [10, 40], [24, 15], [50, 10], [76, 15], [90, 40], [86, 75]],
  8: [[15, 80], [7, 54], [10, 29], [32, 10], [68, 10], [90, 29], [93, 54], [85, 80]],
  9: [[15, 79], [7, 52], [10, 27], [31, 9], [69, 9], [90, 27], [93, 52], [85, 79], [50, 90]]
};
const PORTRAIT_SLOTS = {
  7: [[15, 75], [15, 37], [17, 15], [50, 9], [83, 15], [85, 37], [85, 75]],
  8: [[15, 79], [15, 36], [17, 20], [34, 8], [66, 8], [83, 20], [85, 36], [85, 79]],
  9: [[15, 79], [15, 36], [17, 20], [34, 8], [66, 8], [83, 20], [85, 36], [85, 79], [50, 91]]
};
const formatChips = value => Number(value || 0).toLocaleString();

function AvatarVisual({ player, className = '' }) {
  const initials = (player?.name || 'Player').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  return <span className={`ftp3IdentityAvatar ${className}`}>
    <span className="ftp3AvatarFallback">{initials || 'P'}</span>
    {player?.avatarUrl && <img key={player.avatarUrl} className="ftp3AvatarPhoto" src={player.avatarUrl} alt=""
      referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }}/>}
  </span>;
}

function showdownWinners(state) {
  return state.street === 'showdown' ? awardTotals(state.lastResult) : new Map();
}

function opponentEntries(players, me) {
  const origin = me ? players.findIndex(player => player.id === me.id) : -1;
  const entries = origin < 0 ? players : [...players.slice(origin + 1), ...players.slice(0, origin)];
  const slots = SLOT_PRESETS[entries.length] || [];
  const mobileSlots = PORTRAIT_SLOTS[entries.length] || slots.map(([x, y]) => [Math.max(15, Math.min(85, x)), Math.max(9, y)]);
  return entries.map((player, seatIndex) => ({
    player, seatIndex, index: players.indexOf(player), xy: slots[seatIndex], mobile: mobileSlots[seatIndex]
  }));
}

function ChatIcon(){return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h16v11H9l-5 3v-14Z"/><path d="M8 10h.01M12 10h.01M16 10h.01"/></svg>}
function LogIcon(){return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18H6zM9 8h6M9 12h6M9 16h4"/></svg>}

export function TableTopbar({ code, state, onExit, showRoom, onToggleRoom, panelsOpen, onImmersion, realtime }) {
  return <header className="ftp3Header">
    <div className="bgTableBrand">
      <button type="button" className="ftp3Back" onClick={onExit} aria-label="Back to lobby"><ClubMark/></button>
      <Wordmark/>
    </div>
    <div className="ftp3HeaderBrand">
      <strong>{formatChips(state.smallBlind)} / {formatChips(state.bigBlind)} NLH</strong>
      <span title={`Table ${code}, hand ${state.handNumber || 0}`}>{code} · #{state.handNumber || 0}</span>
    </div>
    <div className="bgTableNavigation">
      {realtime !== 'live' && <span role="status" className="bgConnection">Reconnecting</span>}
      <button type="button" data-poker-ui-sound="navigate" id="bg-room-toggle" aria-controls="room-drawer" aria-expanded={showRoom} onClick={onToggleRoom}>Room</button>
      <AppearanceButton/>
      {panelsOpen && <button type="button" className="bgImmersion" onClick={onImmersion} aria-label="Return to immersion" title="Return to immersion"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 3H3v4m10-4h4v4M3 13v4h4m10-4v4h-4"/></svg></button>}
    </div>
  </header>;
}

function TurnMeter({ ratio }) {
  return <span className="bgTurnMeter" aria-hidden="true"><i style={{ '--turn-remaining': ratio }}/></span>;
}

function Bet({ amount, className = '' }) {
  if (!(amount > 0)) return <span className={`bgBetTarget ${className}`} aria-hidden="true"/>;
  return <div className={`ftp3Bet ${className}`}>
    <ChipStack amount={amount}/><b>{formatChips(amount)}</b>
  </div>;
}

function OpponentSeat({ entry, state, pos, turnLeft, turnRatio, winners, action, me, onKick, onThrowTarget, throwingEnabled }) {
  const { player, index, xy: [x, y], mobile: [mx, my], seatIndex } = entry;
  const showdown = state.street === 'showdown';
  const revealed = showdown && Array.isArray(player.cards) && player.cards.some(Boolean);
  const showCards = state.started && (revealed || (!player.eliminated && !player.folded));
  const cards = revealed ? player.cards.slice(0, 2) : ['', ''];
  const won = winners.has(player.id);
  const allIn = player.chips === 0 && !player.eliminated && !player.folded && state.started && !showdown;
  const actionLabel = !showdown && !player.sittingOut && !player.turn && player.bet > 0
    ? { call: 'Call', raise: 'Raise', allin: 'All in' }[action?.type] : null;
  return <div className="ftp3SeatUnit" data-seat={seatIndex}
    style={{ '--seat-dx': `${x}%`, '--seat-dy': `${y}%`, '--seat-mx': `${mx}%`, '--seat-my': `${my}%` }}>
    <div className={`ftp3Seat ${player.turn ? 'turn' : ''} ${player.folded ? 'folded' : ''} ${player.eliminated ? 'out' : ''} ${player.sittingOut ? 'sittingout' : ''} ${allIn ? 'allin' : ''} ${showdown && winners.size ? won ? 'winner' : 'showdownDim' : ''}`}>
      <div className="ftp3SeatCards">{showCards && cards.map((card, i) =>
        <Card key={i} c={card}/>)}</div>
      <div className={`ftp3SeatPlaque ${throwingEnabled ? 'throwableTarget' : ''}`} data-throw-player={player.id}
        data-bg-seat={player.id} role={throwingEnabled ? 'button' : undefined} tabIndex={throwingEnabled ? 0 : undefined}
        aria-label={throwingEnabled ? `Throw at ${player.name}` : undefined}
        onClick={throwingEnabled ? () => onThrowTarget?.(player) : undefined}
        onKeyDown={throwingEnabled ? event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onThrowTarget?.(player); }
        } : undefined}>
        <AvatarVisual player={player} className="ftp3Avatar"/>
        <span className="ftp3SeatCopy"><b title={player.name}>{player.name}</b><strong>{formatChips(player.chips)}</strong></span>
        {pos[index] && <em className="ftp3Pos" title={{ D: 'Dealer', SB: 'Small blind', BB: 'Big blind', 'D/SB': 'Dealer and small blind' }[pos[index]]}>{pos[index]}</em>}
        {player.turn && turnLeft != null && <><i className="ftp3Clock">{turnLeft}s</i><TurnMeter ratio={turnRatio}/></>}
        {player.sittingOut && <i className="ftp3Away">AWAY</i>}
        {won && <i className="ftp3Win">+{formatChips(winners.get(player.id))}</i>}
        {(player.eliminated || player.folded || allIn || actionLabel) && !player.sittingOut && !player.turn &&
          <i className="bgSeatAction">{player.eliminated ? 'Out' : player.folded ? 'Folded' : allIn ? 'All in' : actionLabel}</i>}
        <PresentationLabel action={action} player={player} state={state}/>
        {me?.host && !state.started && !player.host && <button type="button" className="ftp3SeatKick" onClick={event => {
          event.stopPropagation(); onKick?.(player.id);
        }} aria-label={`Remove ${player.name}`}>×</button>}
      </div>
    </div>
    {state.started && <Bet amount={showdown ? 0 : player.bet}/>}
  </div>;
}

function PresentationLabel({ action, player, state }) {
  if (!state.started || !action || player.folded || (player.eliminated && state.street !== 'showdown')) return null;
  const street = action.street;
  const previous = { flop: 'preflop', turn: 'flop', river: 'turn', showdown: 'river' }[state.street];
  if (street && street !== state.street && street !== previous
      && !(state.street === 'showdown' && action.type !== 'check')) return null;
  const label = action.type === 'check' && !player.turn ? 'Check' :
    !player.bet || state.street === 'showdown' ? { call: 'Call', raise: 'Raise', allin: 'All in' }[action.type] : null;
  return label && <i className="bgSeatAction" data-bg-action={action.id}>{label}</i>;
}

export function PokerFelt({ state, snapshotKind, realtime, finished, pos, turnLeft, turnRatio, me, onKick, onThrowTarget, throwingEnabled = false }) {
  const winners = showdownWinners(state);
  const entries = opponentEntries(state.players, me);
  const showdown = state.street === 'showdown';
  const pots = showdown ? state.lastResult?.pots || [] : state.livePots || [];
  const pot = showdown
    ? state.lastResult?.contestedPot ?? state.lastResult?.settledPot ?? 0
    : state.pot || 0;
  const actions = useMemo(() => seatActions(state), [state]);
  const latest = Array.from(actions.values()).at(-1);
  const appearance = useAppearance();
  const motionLayer = useTableMotion(state, snapshotKind, realtime, actions, appearance?.preferences.motion);
  return <section className="ftp3Stage" data-opponents={entries.length} data-player-count={state.players.length}
    data-street={state.street} data-hero-turn={me?.turn && state.started && !state.paused ? 'true' : undefined} aria-label="Poker table">
    <div className="pokerTableRail" aria-hidden="true">
      <div className="pokerTableFelt"><span/></div>
      {appearance?.selected.id === 'default' && <CoralRailLights/>}
    </div>
    <span className="bgDeck" aria-hidden="true"/><span className="bgMuck" aria-hidden="true"/>
    {!state.started && !finished && entries.length === 0 && SLOT_PRESETS[me ? 8 : 9].map(([x, y]) =>
      <span className="bgEmptySeat" key={`${x}-${y}`} title="Open seat"
        style={{ '--empty-x': `${x}%`, '--empty-y': `${y}%` }} aria-hidden="true">+</span>)}
    {entries.map(entry => <OpponentSeat key={entry.player.id} entry={entry} state={state} pos={pos}
      turnLeft={turnLeft} turnRatio={turnRatio} winners={winners} action={latest?.playerId === entry.player.id ? latest : null} me={me}
      onKick={onKick} onThrowTarget={onThrowTarget} throwingEnabled={throwingEnabled && state.started}/>)}
    <div className="ftp3Board" aria-label="Community cards">{Array.from({length: 5}, (_, index) => state.board[index]
      ? <Card key={`${state.handNumber}-${index}`} c={state.board[index]}/>
      : <span key={index} className="pokerBoardSlot" aria-hidden="true"/>)}
      {state.board.length === 0 && <span className="ftp3Street">
        {state.started ? state.paused ? 'Paused' : 'Pre-flop' : finished ? 'Game complete' : 'Waiting for start'}
      </span>}
    </div>
    {(state.started || finished) && <div className="ftp3Pot"><ChipStack amount={pot}/><div><small>{showdown ? 'AWARDED' : 'POT'}</small><strong>{formatChips(pot)}</strong></div></div>}
    {pots.length > 1 && <div className="ftp3SidePots">{pots.map((sidePot, index) =>
      <span key={index}><small>{index ? `SIDE ${index}` : 'MAIN'}{showdown && sidePot.winnerIds?.length > 1 ? ' · SPLIT' : ''}</small><b>{formatChips(sidePot.amount)}</b></span>)}</div>}
    {me && state.started && <Bet amount={showdown ? 0 : me.bet} className="bgHeroBet"/>}
    <div className="bgTableMotion" ref={motionLayer} aria-hidden="true"/>
  </section>;
}

export function TableHUD({
  state, me, isSpectator, strength, turnLeft, raise, setRaise, showHistory, setShowHistory,
  showChat, chatEnabled = true, unreadChat = 0, onToggleChat, turnRatio, position, actionPending, preAction,
  onPreAction, showTestBot = false, onAction
}) {
  const sittingOut = !!me?.sittingOut;
  const showdown = state.street === 'showdown';
  const muckEntry = showdown ? state.lastResult?.mucked?.find(entry => entry.playerId === me?.id) : null;
  const shownEntry = showdown ? state.lastResult?.revealed?.find(entry => entry.playerId === me?.id) : null;
  const rabbitRevealed = showdown && state.lastResult?.rabbitBoard?.length === 5;
  const rabbitAvailable = showdown && me && !isSpectator && state.lastResult?.uncontested
    && !rabbitRevealed && (state.lastResult?.board?.length || 0) < 5;

  const hasDecision = me && state.started && !state.paused && !showdown
    && !me.folded && !me.eliminated && me.chips > 0 && !sittingOut;
  const canAct = !!(hasDecision && me.turn);
  const canQueue = !!(hasDecision && !me.turn);
  const canTimeBank = canAct && Number(me.timeBankMs || 0) > 0;
  const toCall = Math.min(Number(me?.chips || 0), Math.max(0, Number(state.toCall || 0)));
  const minRaise = Math.max(0, Number(state.raiseTo || 0));
  const maxRaise = Math.max(minRaise, Number(me?.bet || 0) + Number(me?.chips || 0));
  const target = Math.min(maxRaise, Math.max(minRaise, Math.trunc(Number(raise || minRaise))));
  const check = state.toCall === 0;
  const cards = Array.isArray(me?.cards) ? me.cards : [];
  const winners = showdownWinners(state);
  const latest = useMemo(() => Array.from(seatActions(state).values()).at(-1), [state]);
  const heroWon = !!(me && winners.has(me.id));
  const heroDim = !!(winners.size && me && !heroWon);
  const chatLabel = unreadChat ? `Chat, ${unreadChat} unread message${unreadChat === 1 ? '' : 's'}` : 'Chat';

  function quickBet(fraction) {
    if (!state.canRaise) return;
    const call = Math.max(0, Number(state.toCall || 0));
    const pot = Math.max(0, Number(state.pot || 0));
    const suggested = Math.round(Number(state.currentBet || 0) + call + pot * fraction);
    setRaise(String(Math.min(maxRaise, Math.max(minRaise, suggested))));
  }

  return <>
    {!isSpectator && <div className={`ftp3Hero ${canAct ? 'turn' : ''} ${me?.folded ? 'folded' : ''} ${heroWon ? 'winner' : ''} ${heroDim ? 'showdownDim' : ''}`}>
      <div className="ftp3HeroCards">{(cards.length ? cards : state.started ? ['', ''] : []).map((card, index) =>
        <Card key={index} c={card}/>)}</div>
      {strength && state.started && !me?.folded && !showdown && <div className="ftp3Strength">{strength}</div>}
      <div className="ftp3HeroPlaque" data-throw-player={me?.id || ''} data-bg-seat={me?.id}>
        <AvatarVisual player={me} className="ftp3HeroAvatar"/>
        <div><small title={me?.name}>{me?.name || 'You'} <span>· YOU</span></small><b>{formatChips(me?.chips)}</b></div>
        {position && <em className="ftp3Pos">{position}</em>}
        {canTimeBank && <button type="button" className="ftp3ExtraTime"
          title="Add 15 seconds of decision time" onClick={() => onAction('timebank')}>+15s</button>}
        {canAct && turnLeft != null && <><em className="bgHeroSeconds">{turnLeft}s</em><TurnMeter ratio={turnRatio}/></>}
        {me && latest?.playerId === me.id && <PresentationLabel action={latest} player={me} state={state}/>}
        {heroWon && <i className="ftp3Win">+{formatChips(winners.get(me.id))}</i>}
      </div>
    </div>}

    <section className="ftp3ActionDock" aria-label="Table controls">
      {!state.started && (state.street === 'finished' || state.endedByHost
        ? <div className="ftp3Watching">Game complete</div>
        : me?.host
          ? <div className="ftp3PregameControls">
              <button type="button" className="ftp3Start"
                disabled={!!state.coinTable && state.players.length < state.coinTable.minPlayers}
                onClick={() => onAction('start')}>Start Game</button>
              {showTestBot && <button type="button" className="ftp3OwnerBotControl" onClick={() => onAction('addbot')}>+ Test Bot</button>}
            </div>
          : <div className="ftp3Watching">Waiting for the host to start</div>)}

      {state.started && isSpectator && <div className="ftp3Watching">Watching table • read only</div>}

      {state.started && !isSpectator && <>
        {muckEntry && !muckEntry.confirmed && <div className="ftp3ShowdownChoice">
          <span><small>LOSING HAND</small><b>Show it or muck it?</b></span>
          <button type="button" onClick={() => onAction('showhand')}>Show Hand</button>
          <button type="button" onClick={() => onAction('muck')}>Muck</button>
        </div>}
        {muckEntry?.confirmed && <div className="ftp3StateNotice">HAND MUCKED</div>}
        {shownEntry?.reason === 'voluntary' && <div className="ftp3StateNotice">HAND SHOWN</div>}
        {rabbitAvailable && <div className="ftp3Rabbit">
          <button type="button" onClick={() => onAction('rabbit')}>Rabbit Hunt</button>
          <small>Reveal the board that would have run out</small>
        </div>}
        {rabbitRevealed && <div className="ftp3StateNotice">RABBIT RAN • HYPOTHETICAL ONLY</div>}
        {sittingOut && <div className="ftp3Watching ftp3SittingOut">SITTING OUT • BLINDS STILL POST • YOU AUTO-FOLD</div>}

        {canAct && <>
          <div className="ftp3ActionRow" aria-busy={actionPending}>
            <button type="button" className="fold" disabled={actionPending} onClick={() => onAction('fold')}>Fold</button>
            <button type="button" className="call" disabled={actionPending} onClick={() => onAction(check ? 'check' : 'call')}>
              {check ? 'Check' : 'Call'}{state.toCall > 0 && <small>{formatChips(toCall)}</small>}
            </button>
            {state.canRaise && <button type="button" className="raise" disabled={actionPending} onClick={() => onAction('raise', target)}>
              Raise<small>to {formatChips(target)}</small>
            </button>}
            {state.canAllIn && <button type="button" className="allin" disabled={actionPending} onClick={() => onAction('allin')}>
              All In<small>{formatChips(me.chips)}</small>
            </button>}
          </div>
          {state.canRaise && <div className="ftp3RaiseRow">
            <label className="bgBetEntry"><span>Bet size</span>
              <input type="number" inputMode="numeric" min={minRaise} max={maxRaise} step="1"
                value={raise ?? target} onChange={event => setRaise(event.target.value)} onBlur={() => setRaise(String(target))}/>
            </label>
            <input aria-label="Bet size slider" type="range" min={minRaise} max={maxRaise} step="1"
              value={target} onChange={event => setRaise(event.target.value)}/>
            <div>
              <button type="button" className="ftp3Bet25" onClick={() => quickBet(.25)}>25%</button>
              <button type="button" className="ftp3Bet50" onClick={() => quickBet(.5)}>50%</button>
              <button type="button" className="ftp3Bet75" onClick={() => quickBet(.75)}>75%</button>
              <button type="button" className="ftp3BetMax" onClick={() => setRaise(String(maxRaise))}>Max</button>
            </div>
          </div>}
        </>}

        {canQueue && <div className="ftp3PreActions">
          <small>PRE-ACTION</small>
          <div>{[['checkfold','Check / Fold'], ['check','Check'], ['callany','Call Any']].map(([key, label]) =>
            <button type="button" key={key} className={preAction === key ? 'active' : ''}
              aria-pressed={preAction === key} onClick={() => onPreAction(key)}>{label}</button>)}</div>
        </div>}
        {!showdown && !sittingOut && !canAct && !canQueue && <div className="ftp3Watching">Waiting for action…</div>}
      </>}

      <div className="ftp3UtilityBar">
        {chatEnabled && <button type="button" className={`ftp3Chat ${showChat ? 'active' : ''}`} data-poker-ui-sound="navigate" onClick={onToggleChat}
          aria-expanded={showChat} aria-controls="chat-drawer" aria-label={chatLabel}>
          <ChatIcon/>Chat{unreadChat > 0 ? ` (${unreadChat})` : ''}
        </button>}
        <button type="button" className={`ftp3HandLog ${showHistory ? 'active' : ''}`}
          data-poker-ui-sound="navigate" onClick={() => setShowHistory(open => !open)} aria-expanded={showHistory} aria-controls="session-drawer">
          <LogIcon/>Hand Log
        </button>
        <StationDock/>
      </div>
    </section>
  </>;
}
