const actionTypes = new Set(['check', 'fold', 'call', 'raise', 'allin']);

export function tableAction(entry) {
  if (actionTypes.has(entry.type)) return entry.type;
  if (entry.type !== 'timeout' && entry.type !== 'sitout') return null;
  if (/\bfold(?:ed)?\b/i.test(entry.text)) return 'fold';
  if (/\bcheck(?:ed)?\b/i.test(entry.text)) return 'check';
  return null;
}

// A snapshot can hide intermediate actions (e.g. several bots acted before broadcast).
// There is only one visible action per seat in that commit.
export function seatActions(state) {
  const actions = new Map();
  for (const entry of state.actionLog || []) {
    if (!entry.id || !entry.playerId || (entry.handNumber != null && Number(entry.handNumber) !== Number(state.handNumber))) continue;
    const type = tableAction(entry);
    if (type) {
      actions.delete(entry.playerId);
      actions.set(entry.playerId, { ...entry, type });
    }
  }
  return actions;
}

export function awardedPots(result) {
  const pots = (result?.pots || []).filter(pot => pot.amount > 0 && pot.winnerIds?.length);
  if (pots.length) return pots;
  const awards = (result?.awards || []).filter(award => award.amount > 0 && award.playerId);
  return awards.length ? [{ amount: awards.reduce((sum, award) => sum + Number(award.amount), 0),
    winnerIds: awards.map(award => award.playerId) }] : [];
}

export function awardTotals(result) {
  const totals = new Map();
  if (result?.awards?.length) {
    for (const { playerId, amount } of result.awards) {
      totals.set(playerId, (totals.get(playerId) || 0) + Number(amount));
    }
  } else {
    // The engine orders tied winners clockwise so the first winners receive odd chips.
    for (const { amount, winnerIds } of awardedPots(result)) {
      winnerIds.forEach((id, index) => {
        const share = Math.floor(amount / winnerIds.length) + Number(index < amount % winnerIds.length);
        totals.set(id, (totals.get(id) || 0) + share);
      });
    }
  }
  return totals;
}

export function createTablePresentation() {
  let previous;
  const seen = new Set();

  return function present(state, { live, actions = seatActions(state) } = {}) {
    const before = previous;
    const newHand = !before || state.handNumber !== before.handNumber;
    if (newHand) seen.clear();
    previous = state;

    const fresh = [];
    for (const [id, action] of actions) {
      if (!seen.has(action.id)) fresh.push([id, action]);
    }
    // Seed the entire log including intermediate actions that did not reach a seat.
    for (const { id } of state.actionLog || []) if (id) seen.add(id);

    if (!before || !live || !state.started || state.tableMove || state.street === 'finished') return null;
    const result = state.street === 'showdown' && (state.lastResult?.handNumber == null ||
      Number(state.lastResult.handNumber) === Number(state.handNumber)) ? state.lastResult : null;
    const firstResult = result && (newHand || before.street !== 'showdown' || !before.lastResult);
    const revealed = newHand || before.street !== 'showdown' ? [] : before.lastResult?.revealed || [];
    return {
      deal: newHand,
      actions: fresh,
      boardFrom: newHand ? 0 : before.board.length,
      reveals: (result?.revealed || []).filter(entry => !revealed.some(old => old.playerId === entry.playerId)),
      pots: firstResult ? awardedPots(result) : []
    };
  };
}
