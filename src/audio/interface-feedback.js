import { useEffect, useRef, useState } from 'react';
import { usePokerAudio } from './audio-context.js';

export function createInterfaceFeedback(play, {
  route = () => location.hash, visible = () => document.visibilityState === 'visible',
  now = () => performance.now()
} = {}) {
  const routeKey = value => value.split('?')[0].toLowerCase().replace(/^#\/?$/, '');
  let current = routeKey(route());
  let scope = new AbortController();
  let receipt = null;
  let suspended = false;

  function reset() {
    scope.abort();
    scope = new AbortController();
    receipt = null;
  }

  function capture() {
    const next = routeKey(route());
    if (next !== current) {
      scope.abort();
      scope = new AbortController();
      current = next;
      if (receipt?.target !== current) receipt = null;
    }
    return scope.signal;
  }

  function valid(ticket) { return ticket === capture() && visible() && !suspended; }

  return {
    capture, valid, reset,
    suspend(value) { suspended = value; reset(); },
    present(cue, ticket = capture()) {
      if (valid(ticket)) void play(cue, { bus: 'interface', signal: ticket });
    },
    arriving(target, ticket) {
      if (valid(ticket)) receipt = { target: routeKey(target), expires: now() + 8000 };
    },
    arrived(target) {
      const ticket = capture();
      if (receipt?.target !== routeKey(target) || current !== receipt.target) return false;
      const fresh = receipt.expires >= now();
      receipt = null;
      if (fresh && valid(ticket)) void play('confirm', { bus: 'interface', signal: ticket });
      return fresh;
    }
  };
}

// An action creates a ticket before requesting anything. React publishes the cue
// only after committing the corresponding panel, result, or error to the DOM.
export function useInterfaceFeedback() {
  const feedback = usePokerAudio()?.interfaceFeedback;
  const [event, setEvent] = useState(null);
  useEffect(() => {
    if (event) feedback?.present(event.cue, event.ticket);
  }, [event, feedback]);
  return {
    begin: feedback?.capture,
    notify(cue, ticket) { setEvent({ cue, ticket: ticket ?? feedback?.capture() }); },
    arriving: feedback?.arriving
  };
}

export function useConfirmedArrival(path, ready) {
  const feedback = usePokerAudio()?.interfaceFeedback;
  useEffect(() => {
    if (ready) feedback?.arrived(path);
  }, [path, ready, feedback]);
}

export function useSeatAttention(key, ready, live) {
  const feedback = usePokerAudio()?.interfaceFeedback;
  const last = useRef(null);
  useEffect(() => {
    if (!key) { last.current = null; return; }
    const before = last.current;
    if (before?.key !== key) {
      // A first snapshot may describe an already-ready room or an active hand.
      last.current = { key, announced: ready };
      return;
    }
    if (!ready || before.announced) return;
    before.announced = true;
    if (live) feedback?.present('ready');
  }, [key, ready, live, feedback]);
}
