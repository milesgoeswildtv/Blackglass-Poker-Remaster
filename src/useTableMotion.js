import { useLayoutEffect, useRef } from 'react';
import { createTablePresentation } from './audio/poker-cues.js';
import { usePokerAudio } from './audio/audio-context.js';

const easing = 'cubic-bezier(.24,.77,.27,1)';
const chipTravel = 205;

function center(element) {
  const box = element?.getBoundingClientRect();
  if (!box) return null;
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function seatsAt(layer) {
  const main = layer.closest('main');
  return new Map([...main.querySelectorAll('[data-bg-seat]')].map(plaque => {
    const unit = plaque.closest('.ftp3SeatUnit');
    return [plaque.dataset.bgSeat, {
      plaque, bet: unit ? unit.querySelector('.ftp3Bet,.bgBetTarget') : main.querySelector('.bgHeroBet'),
      cards: (unit || plaque.closest('.ftp3Hero'))?.querySelectorAll(':is(.ftp3SeatCards,.ftp3HeroCards) .card') || [],
      faces: unit?.querySelectorAll('.ftp3SeatCards .pokerCardFace') || []
    }];
  }));
}

function animate(element, frames, timing, signal, contact, remove) {
  const motion = element.animate(frames, { fill: 'both', ...timing });
  const cancel = () => {
    motion.cancel();
    if (remove) element.remove();
  };
  signal.addEventListener('abort', cancel, { once: true });
  motion.finished.then(() => {
    if (signal.aborted) return;
    contact?.();
    if (remove) element.remove();
    motion.cancel();
  }, () => {}).finally(() => signal.removeEventListener('abort', cancel));
  return motion;
}

function flight(layer, from, to, type, { delay = 0, duration = chipTravel } = {}, signal, contact) {
  const start = center(from), end = center(to);
  if (!start || !end) return;
  const piece = document.createElement('i');
  piece.className = `bgFlyingPiece bgFlyingPiece--${type}`;
  const bounds = layer.getBoundingClientRect();
  piece.style.left = `${start.x - bounds.left}px`;
  piece.style.top = `${start.y - bounds.top}px`;
  layer.append(piece);
  const x = end.x - start.x, y = end.y - start.y;
  animate(piece, [
    { translate: '0px 0px', opacity: 0, offset: 0 },
    { translate: `${x * .45}px ${y * .45 - 10}px`, opacity: .95, offset: .45 },
    { translate: `${x}px ${y}px`, opacity: 1, offset: 1 }
  ], { duration, delay, easing }, signal, contact, true);
}

function showAt(element, delay, signal) {
  if (element) animate(element, [{ visibility: 'hidden' }, { visibility: 'visible' }],
    { delay, duration: 0 }, signal);
}

const flip = [
  { opacity: 0, transform: 'perspective(260px) rotateY(-88deg)' },
  { opacity: 1, transform: 'perspective(260px) rotateY(0)' }
];

export function useTableMotion(state, snapshotKind, realtime, actions, motionMode) {
  const layerRef = useRef(null);
  const presentation = useRef(null);
  if (!presentation.current) presentation.current = createTablePresentation();
  const lifetime = useRef(null);
  const last = useRef(null);
  const lastBoard = useRef(null);
  const tableCue = usePokerAudio()?.tableCue;

  useLayoutEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const cancel = () => lifetime.current?.abort();
    const telegram = window.Telegram?.WebApp;
    const shell = telegram?.initData && telegram;
    document.addEventListener('visibilitychange', cancel);
    window.addEventListener('pagehide', cancel);
    motion.addEventListener?.('change', cancel);
    shell?.onEvent?.('deactivated', cancel);
    return () => {
      cancel();
      document.removeEventListener('visibilitychange', cancel);
      window.removeEventListener('pagehide', cancel);
      motion.removeEventListener?.('change', cancel);
      shell?.offEvent?.('deactivated', cancel);
    };
  }, [motionMode]);

  useLayoutEffect(() => {
    const layer = layerRef.current;
    if (!layer || !state) return;
    const visible = document.visibilityState === 'visible';
    const closed = state.tableMove || state.street === 'finished' || !state.started;
    const disconnected = realtime === 'reconnecting' || realtime === 'moving' || realtime === 'closed';
    const reset = snapshotKind !== 'live' || !visible || closed || disconnected || last.current?.hand !== state.handNumber;
    if (reset) {
      lifetime.current?.abort();
      lastBoard.current = null;
    }
    // Clock renders and socket status changes can rerender this same snapshot.
    if (last.current?.state === state) return;
    last.current = { state, hand: state.handNumber };
    const step = presentation.current(state, { live: snapshotKind === 'live' && visible && !disconnected, actions });
    if (!step) return;

    if (!lifetime.current || lifetime.current.signal.aborted) lifetime.current = new AbortController();
    const { signal } = lifetime.current;
    const instant = motionMode === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !layer.animate;
    const stage = layer.closest('.ftp3Stage');
    const seats = seatsAt(layer);
    const touch = cue => {
      if (!signal.aborted && document.visibilityState === 'visible') void tableCue?.(cue, { signal });
    };
    const deck = stage.querySelector('.bgDeck'), muck = stage.querySelector('.bgMuck'), pot = stage.querySelector('.ftp3Pot');
    const spend = cue => () => touch(cue);
    let next = 0;

    if (step.deal) {
      const recipients = state.players.filter(player => !player.eliminated && seats.has(player.id));
      if (recipients.length && instant) touch('deal');
      if (!instant) {
        const stagger = Math.min(30, 170 / Math.max(1, recipients.length));
        recipients.forEach((player, index) => {
          const seat = seats.get(player.id);
          // One quiet brush per pass, even when sixteen cards cross the felt.
          [0, 1].forEach(pass => {
            const delay = pass * 140 + index * stagger;
            const card = seat.cards[pass];
            showAt(card, delay + 155, signal);
            flight(layer, deck, card || seat.plaque, 'card', { delay, duration: 155 },
              signal, index === 0 ? spend('deal') : undefined);
          });
        });
        next = 295 + (recipients.length - 1) * stagger;
      }
    }

    for (const [id, action] of step.actions) {
      const seat = seats.get(id);
      if (!seat) continue;
      const { type } = action;
      const label = seat.plaque.querySelector('[data-bg-action]');
      if (type === 'check') {
        if (label?.dataset.bgAction === action.id) touch('check');
        continue;
      }
      if (type === 'fold') {
        if (instant) touch('fold');
        else {
          flight(layer, seat.plaque, muck, 'card', { duration: 165 }, signal, spend('fold'));
          next = Math.max(next, 165);
        }
        continue;
      }
      if (!seat.bet) continue;
      if (instant) {
        if (seat.bet.matches('.ftp3Bet') || label?.dataset.bgAction === action.id) touch(type);
      } else {
        const duration = type === 'allin' ? 240 : chipTravel;
        if (seat.bet.matches('.ftp3Bet')) showAt(seat.bet, duration, signal);
        flight(layer, seat.plaque, seat.bet, 'chip', { duration }, signal, spend(type));
        next = Math.max(next, duration);
      }
    }

    if (lastBoard.current) {
      const animation = lastBoard.current;
      next = Math.max(next, animation.effect.getComputedTiming().endTime - (animation.currentTime ?? 0));
    }
    const board = [...stage.querySelectorAll('.ftp3Board .card')];
    for (const [count, cue] of [[3, 'flop'], [4, 'flip'], [5, 'flip']]) {
      if (step.boardFrom >= count || board.length < count) continue;
      const cards = board.slice(count === 3 ? 0 : count - 1, count);
      if (instant) {
        // A single instant multi-street update is one visual beat.
        if (count === (step.boardFrom < 3 ? 3 : step.boardFrom + 1)) touch(cue);
        continue;
      }
      const duration = count === 3 ? 145 : 150;
      const delay = next;
      cards.forEach((card, index) => {
        const frames = count === 3 ? [{ opacity: 0, translate: '-12px 4px' }, { opacity: 1, translate: '0 0' }] : flip;
        const lastCard = index === cards.length - 1;
        const reveal = animate(card, frames, { duration, delay: delay + index * 20, easing }, signal,
          lastCard ? spend(cue) : undefined);
        if (lastCard) {
          lastBoard.current = reveal;
          const clear = () => { if (lastBoard.current === reveal) lastBoard.current = null; };
          reveal.finished.then(clear, clear);
        }
      });
      next += duration + (cards.length - 1) * 20 + 115;
    }

    const shown = step.reveals.flatMap(entry => [...(seats.get(entry.playerId)?.faces || [])]);
    if (shown.length) {
      if (instant) touch('showdown');
      else {
        shown.forEach((card, index) => animate(card, flip, { duration: 155, delay: next, easing },
          signal, index === 0 ? spend('showdown') : undefined));
        next += 225;
      }
    }

    const payoutEnds = new Map();
    if (instant && step.pots.some(award => award.winnerIds.some(id => seats.has(id)))) {
      touch(step.pots.some(award => award.winnerIds.length > 1) ? 'split' : 'win');
    }
    if (instant) return;
    step.pots.forEach((award, index) => {
      const receivers = award.winnerIds.map(id => seats.get(id)?.plaque).filter(Boolean);
      if (!receivers.length) return;
      const cue = award.winnerIds.length > 1 ? 'split' : 'win';
      const delay = next + index * 150;
      const origin = stage.querySelectorAll('.ftp3SidePots > span')[index] || pot;
      receivers.forEach((plaque, recipient) => {
        payoutEnds.set(plaque, delay + chipTravel);
        flight(layer, origin, plaque, 'chip', { delay }, signal, recipient === 0 ? spend(cue) : undefined);
      });
    });
    for (const [plaque, delay] of payoutEnds) {
      showAt(plaque.querySelector('.ftp3Win'), delay, signal);
    }
  }, [state, snapshotKind, realtime, actions, tableCue, motionMode]);

  return layerRef;
}
