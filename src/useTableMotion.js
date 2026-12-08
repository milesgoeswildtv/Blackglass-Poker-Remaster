import { useLayoutEffect, useRef } from 'react';

const travel = { duration: 390, easing: 'cubic-bezier(.24,.77,.27,1)' };

function center(element) {
  if (!element) return null;
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
}

function animateFlight(layer, from, to, type, delay = 0) {
  if (!from || !to || !layer || !layer.animate) return;
  const piece = document.createElement('i');
  piece.className = `bgFlyingPiece bgFlyingPiece--${type}`;
  layer.append(piece);
  const bounds = layer.getBoundingClientRect();
  piece.style.left = `${from.x - bounds.left}px`;
  piece.style.top = `${from.y - bounds.top}px`;
  const x = to.x - from.x;
  const y = to.y - from.y;
  const motion = piece.animate([
    { translate: '0px 0px', rotate: '-12deg', opacity: 0 },
    { translate: `${x * .48}px ${y * .48 - 22}px`, rotate: '9deg', opacity: .95, offset: .52 },
    { translate: `${x}px ${y}px`, rotate: '0deg', opacity: 0 }
  ], { ...travel, delay });
  motion.onfinish = motion.oncancel = () => piece.remove();
}

function seatsAt(layer) {
  const seats = new Map();
  layer.closest('main').querySelectorAll('[data-bg-seat]').forEach(seat => {
    const bet = seat.closest('.ftp3SeatUnit')?.querySelector('.ftp3Bet')
      ?? (seat.closest('.ftp3Hero') ? layer.closest('main').querySelector('.bgHeroBet') : null);
    seats.set(seat.dataset.bgSeat, { plaque: center(seat), bet: center(bet) });
  });
  return seats;
}

export function useTableMotion(state) {
  const layerRef = useRef(null);
  const previous = useRef(null);

  useLayoutEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const seats = seatsAt(layer);
    const current = {
      started: state.started, hand: state.handNumber, street: state.street,
      boardLength: state.board.length, seats,
      players: new Map(state.players.map(player => [player.id, { bet: player.bet, folded: player.folded }]))
    };
    const before = previous.current;
    previous.current = current;
    const reduced = document.documentElement.dataset.pokerMotion === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!before || !current.started || reduced) return;

    const stage = layer.closest('.ftp3Stage');
    const deck = center(stage.querySelector('.bgDeck'));
    const pot = center(stage.querySelector('.ftp3Pot'));
    const muck = center(stage.querySelector('.bgMuck'));
    const send = (from, to, type, delay) => animateFlight(layer, from, to, type, delay);
    const newHand = !before.started || before.hand !== current.hand;
    if (newHand) {
      layer.replaceChildren();
      const scale = Math.min(42, 240 / Math.max(1, seats.size));
      [...seats.values()].forEach((seat, index) => {
        send(deck, seat.plaque, 'card', index * scale);
        send(deck, seat.plaque, 'card', 105 + index * scale);
      });
    }
    if (current.boardLength > (newHand ? 0 : before.boardLength)) {
      const cards = [...stage.querySelectorAll('.ftp3Board .card')];
      cards.slice(newHand ? 0 : before.boardLength).forEach((card, index) => {
        card.animate([
          { opacity: .15, transform: 'perspective(260px) rotateY(-65deg) translateY(-5px)' },
          { opacity: 1, transform: 'perspective(260px) rotateY(0) translateY(0)' }
        ], { ...travel, delay: index * 48 });
      });
    }
    current.players.forEach((player, id) => {
      const prior = newHand ? null : before.players.get(id);
      const seat = seats.get(id);
      if (!seat) return;
      if (player.bet > (prior?.bet || 0)) send(seat.plaque, seat.bet, 'chip');
      if (prior?.bet > 0 && !player.bet && !state.lastResult?.returns?.some(ret => ret.playerId === id)) send(before.seats.get(id)?.bet, pot, 'chip');
      if (prior && player.folded && !prior.folded) send(seat.plaque, muck, 'card');
    });
    if (current.street === 'showdown' && (newHand || before.street !== 'showdown')) {
      const result = state.lastResult;
      const sidePots = [...stage.querySelectorAll('.ftp3SidePots > span')];
      (result?.pots || []).forEach((settled, index) => {
        const origin = center(sidePots[index]) ?? pot;
        (settled.winnerIds || []).forEach(id => send(origin, seats.get(id)?.plaque, 'chip', 200 + index * 90));
      });
      if (!result?.pots?.some(settled => settled.winnerIds?.length)) {
        (result?.awards || []).forEach(award => send(pot, seats.get(award.playerId)?.plaque, 'chip', 260));
      }
      (result?.returns || []).forEach(ret => {
        const seat = seats.get(ret.playerId);
        send(before.seats.get(ret.playerId)?.bet ?? pot, seat?.plaque, 'chip', 150);
      });
    }
  }, [state]);

  return layerRef;
}
