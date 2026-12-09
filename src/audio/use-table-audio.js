import { useEffect, useRef } from 'react';
import { usePokerAudio } from './audio-context.js';
import { createPokerCueStream } from './poker-cues.js';

export function useTableAudio(key, state, snapshotKind, playerId) {
  const tableCue = usePokerAudio()?.tableCue;
  const tracker = useRef(null);

  useEffect(() => {
    const session = { stream: createPokerCueStream(), signal: new AbortController() };
    tracker.current = session;
    return () => session.signal.abort();
  }, [key]);

  useEffect(() => {
    if (!tableCue || !state) return;
    const session = tracker.current;
    const live = snapshotKind === 'live' && document.visibilityState === 'visible';
    if (!live) {
      session.signal.abort();
      session.signal = new AbortController();
    }
    const { stream, signal } = session;
    for (const event of stream.accept(state, { live, playerId })) {
      tableCue(event.cue, { delay: event.delay, signal: signal.signal });
    }

    if (!state.turnDeadline || state.paused || !state.players?.some(player => player.id === playerId && player.turn)) return;
    const left = state.turnDeadline - Date.now();
    if (left <= 0) return;
    const warning = setTimeout(() => {
      if (document.visibilityState === 'visible' && stream.warn(state, playerId)) {
        tableCue('warning', { signal: signal.signal });
      }
    }, Math.max(0, left - 6000));
    return () => clearTimeout(warning);
  }, [key, state, snapshotKind, playerId, tableCue]);
}
