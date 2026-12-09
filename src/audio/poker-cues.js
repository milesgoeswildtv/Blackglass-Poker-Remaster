const actionCues = Object.freeze({
  fold: 'fold', muck: 'fold', check: 'check', call: 'call', raise: 'raise', allin: 'allin', showhand: 'flip'
});

const activeStreets = new Set(['preflop', 'flop', 'turn', 'river']);
const activeTurn = snapshot => snapshot.started && !snapshot.paused && activeStreets.has(snapshot.street)
  ? snapshot.players?.find(player => player.turn)?.id ?? null : null;

function fromAction(action) {
  if (Object.hasOwn(actionCues, action.type)) return actionCues[action.type];
  if (action.type !== 'timeout' && action.type !== 'sitout') return null;
  const text = String(action.text || '').toLowerCase();
  if (text.includes('fold')) return 'fold';
  if (text.includes('check')) return 'check';
  return null;
}

function awardCue(result, blind) {
  if (result.pots?.some(pot => pot.winnerIds?.length > 1)) return 'split';
  return Number(result.settledPot) >= Math.max(1, Number(blind) || 1) * 20 ? 'major' : 'win';
}

export function createPokerCueStream() {
  const knownActions = new Set();
  const announcedTurns = new Set();
  let hand = -1, board = 0, settled = false, turn = null, warningPlayed = true;

  function accept(snapshot, { live, playerId, now = Date.now() } = {}) {
    if (!snapshot) return [];
    const nextHand = Number(snapshot.handNumber) || 0;
    const nextBoard = snapshot.board?.length ?? 0;
    const nextSettled = snapshot.street === 'showdown' || snapshot.street === 'finished';
    if (nextHand < hand || (nextHand === hand && (nextBoard < board || (settled && !nextSettled)))) return [];

    const audible = live && hand >= 0;
    const newHand = nextHand > hand;
    const events = [];
    let cursor = 0;
    const push = (cue, spacing) => {
      events.push({ cue, delay: cursor });
      cursor += spacing;
    };

    if (newHand) {
      knownActions.clear();
      announcedTurns.clear();
      if (audible && snapshot.started && nextHand > 0) {
        push('chips', 105);
        push('deal', 118);
      }
      settled = false;
      board = 0;
    }
    const actionSounds = [];
    for (const entry of snapshot.actionLog || []) {
      if (!entry?.id || (entry.handNumber != null && Number(entry.handNumber) !== nextHand)) continue;
      if (!knownActions.has(entry.id) && audible && (!entry.at || now - entry.at < 6500)) {
        const cue = fromAction(entry);
        if (cue) actionSounds.push(cue);
      }
      knownActions.add(entry.id);
    }
    for (const cue of actionSounds.slice(-3)) push(cue, 87);

    if (audible) {
      for (const [count, cue] of [[3, 'flop'], [4, 'flip'], [5, 'flip']]) {
        if (board < count && nextBoard >= count) push(cue, 160);
      }
      if (nextSettled && !settled && snapshot.lastResult && (snapshot.lastResult.handNumber == null ||
        Number(snapshot.lastResult.handNumber) === nextHand)) {
        const result = snapshot.lastResult;
        if (result.revealed?.length) push('showdown', 185);
        if (result.awards?.length || result.pots?.length || result.settledPot > 0) {
          push('collect', 155);
          push(awardCue(result, snapshot.bigBlind), 0);
        }
        if (result.knockouts?.length) push('bust', 0);
      }
    }

    const nextTurn = activeTurn(snapshot);
    const deadline = Number(snapshot.turnDeadline);
    const turnKey = nextTurn && deadline > 0 ? `${nextTurn}:${deadline}` : null;
    const announced = !turnKey || announcedTurns.has(turnKey);
    if (turnKey) announcedTurns.add(turnKey);
    if (newHand || nextTurn !== turn) {
      warningPlayed = announced || !nextTurn || (!audible && deadline - now <= 6000);
      if (audible && !announced && nextTurn && nextTurn === playerId && deadline > now) {
        events.push({ cue: 'turn', delay: Math.min(cursor, 105) });
      }
    }
    hand = nextHand;
    board = nextBoard;
    settled = nextSettled;
    turn = nextTurn;
    return events;
  }

  function warn(snapshot, playerId, now = Date.now()) {
    if (warningPlayed || !playerId || turn !== playerId || activeTurn(snapshot) !== playerId ||
      Number(snapshot.handNumber) !== hand || Number(snapshot.turnDeadline) <= now ||
      Number(snapshot.turnDeadline) - now > 6100) return false;
    warningPlayed = true;
    return true;
  }

  return { accept, warn };
}
