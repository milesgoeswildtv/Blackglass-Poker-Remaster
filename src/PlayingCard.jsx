import React from 'react';
import { assets } from './assets.js';
import { cardIdentity } from './black-glass-presentation.js';

const suitPaths = {
  '♠': 'M20 2C16 9 3 17 3 25a8 8 0 0 0 14 5c0 4-2 6-5 8h16c-3-2-5-4-5-8a8 8 0 0 0 14-5C37 17 24 9 20 2Z',
  '♥': 'M20 37C16 33 2 22 2 12 2 3 13-1 20 8c7-9 18-5 18 4 0 10-14 21-18 25Z',
  '♦': 'M20 1 36 20 20 39 4 20Z',
  '♣': 'M20 2a8.8 8.8 0 0 0-7.8 13c-6-3-11 2-11 8a8.7 8.7 0 0 0 16 4c0 5-2 8-5 11h15c-3-3-5-6-5-11a8.7 8.7 0 0 0 16-4c0-6-5-11-11-8A8.8 8.8 0 0 0 20 2Z'
};
const leftRight = y => [[26, y], [54, y]];
const pipLayouts = {
  A: [[40, 56]], 2: [[40, 25], [40, 87]], 3: [[40, 25], [40, 56], [40, 87]],
  4: [...leftRight(25), ...leftRight(87)],
  5: [...leftRight(25), [40, 56], ...leftRight(87)],
  6: [...leftRight(25), ...leftRight(56), ...leftRight(87)],
  7: [...leftRight(25), [40, 41], ...leftRight(56), ...leftRight(87)],
  8: [...leftRight(25), [40, 41], ...leftRight(56), [40, 72], ...leftRight(87)],
  9: [...leftRight(24), ...leftRight(45), [40, 56], ...leftRight(67), ...leftRight(88)],
  T: [...leftRight(24), [40, 35], ...leftRight(45), ...leftRight(67), [40, 77], ...leftRight(88)]
};

function CourtHalf({ rank, suit }) {
  const king = rank === 'K';
  const queen = rank === 'Q';
  return <>
    <path fill="currentColor" d="M16 56V46l15-17h16l18 13v14Z"/>
    <path fill="#ddd3bc" d="m26 55 8-23 4 2 1 21Zm19 0 2-20 5 3 6 17Z"/>
    <path fill="#25282b" d="m19 52 14-5 8 7 8-8 13 5v5H19Z"/>
    <path fill="#e7d8b9" stroke="#292725" strokeWidth=".8" d="m33 14 13-2 7 5-1 5 4 4-5 2-3 8-10 1-7-9Z"/>
    {king ? <path fill="#25282b" d="m30 16-2-9 7 4 4-7 5 7 8-5-2 10Zm7 12 6 4 9-4-4 9-10 1-3-7Z"/>
      : queen ? <path fill="currentColor" d="m29 17 1-8 5 3 5-7 5 7 6-4-1 9-8-1-5 3-2 14-7 5 2-11Z"/>
      : <path fill="#25282b" d="m28 18 4-10 13-2 12 7-10 3-10-2-4 9-3 8-3-2Z"/>}
    <path d="M45 20h3m-2 9 4 1M27 48l4 2m22-2 3 2" fill="none" stroke="#272724" strokeWidth="1.1"/>
    {queen ? <path d="m58 46 3-21m0 1-4-4 1-4 3 2 3-2 2 4-5 4" fill="none" stroke="#e7d8b9" strokeWidth="1.4"/>
      : <path d={king ? 'm58 47 5-34m-8 27 9 2' : 'm59 47 3-31m-2-4 2-4 2 4-2 4Z'} fill="none" stroke="#e7d8b9" strokeWidth="1.6"/>}
    <path d={suitPaths[suit]} transform="translate(19 23) scale(.18)" fill="currentColor"/>
  </>;
}

function Face({ rank, suit }) {
  const pips = pipLayouts[rank];
  return <svg className="bgCardArtwork" viewBox="0 0 80 112" aria-hidden="true">
    {pips ? pips.map(([x, y]) => {
      const scale = rank === 'A' ? .87 : .32;
      return <path key={`${x}-${y}`} fill="currentColor" d={suitPaths[suit]}
        transform={`translate(${x} ${y}) rotate(${y > 56 ? 180 : 0}) scale(${scale}) translate(-20 -20)`}/>;
    }) : <>
      <path d="M15 5h50v102H15z" fill="#e9e2d4" stroke="currentColor" strokeWidth=".8"/>
      <CourtHalf rank={rank} suit={suit}/>
      <g transform="rotate(180 40 56)"><CourtHalf rank={rank} suit={suit}/></g>
      <path d="M15 56h50" stroke="currentColor" strokeWidth=".8"/>
    </>}
  </svg>;
}

export function Card({ c, backAsset }) {
  const card = cardIdentity(c);
  if (!card) return <div className="card back productionCardBack" role="img" aria-label="Face-down card"
    style={{ backgroundImage: `url(${backAsset || assets.default.starterCardBack})` }}/>;
  return <div className={`card bgCardFace ${card.red ? 'red' : ''}`} role="img" aria-label={card.label}>
    <b aria-hidden="true">{card.index}</b><span aria-hidden="true">{card.suit}</span>
    <Face rank={card.rank} suit={card.suit}/>
    <i className="bgCardIndexBottom" aria-hidden="true">{card.index}<br/>{card.suit}</i>
  </div>;
}
