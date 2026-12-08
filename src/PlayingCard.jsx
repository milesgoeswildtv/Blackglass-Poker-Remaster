import React from 'react';
import { cardIdentity } from './black-glass-presentation.js';

const rankPaths = {
  A: 'M3 29 12 4l9 25M6.5 20h11',
  K: 'M4.5 4v25M4.5 18 20 4M11 12.2l10 16.8',
  Q: 'M12 4c-5.5 0-8 4.3-8 9v7c0 5 2.5 9 8 9s8-4.3 8-9v-7c0-5-2.5-9-8-9ZM14 23l8 8',
  J: 'M7 4h14m-3.5 0v16c0 5.5-2.3 9-7 9-4.4 0-6.5-2.7-6.5-7',
  9: 'M20 12c0-5.5-3.2-8-8-8-4.5 0-7.7 3.2-7.7 7.5 0 4.4 3 7.3 7.3 7.3 4.1 0 7.1-2.4 8.4-6.8v3.6C20 24 16.5 29 8 29',
  8: 'M12 4c-4.5 0-7 2.6-7 5.8 0 3.4 2.6 5.4 7 6.2 4.5.8 8 3.1 8 6.7 0 3.8-3.1 6.3-8 6.3s-8-2.5-8-6.3c0-3.6 3.5-5.9 8-6.7 4.4-.8 7-2.8 7-6.2C19 6.6 16.5 4 12 4Z',
  7: 'M4 4H21C15 11 11.3 19.3 10 29',
  6: 'M16.5 4C8 4 4 9.5 4 18.7V21c0 5.2 3.2 8 8 8 4.5 0 7.7-3.2 7.7-7.6 0-4.3-3-7.2-7.3-7.2-4 0-7 2.2-8.4 6.8',
  5: 'M19.5 4H6l-1.2 11.7c2-1.4 4.2-2 7-2 5 0 8.2 3 8.2 7.5S16.8 29 11.8 29c-3.2 0-5.7-1.2-7.8-3',
  4: 'M16.5 29V4L3 22h18',
  3: 'M4.5 7c1.9-1.9 4.3-3 7.6-3 4.6 0 7.1 2.6 7.1 6.1 0 3.1-2.2 5.4-7.6 5.7H10m1.6 0c5.7.1 8.5 2.7 8.5 6.5 0 4.2-3.3 6.7-8.2 6.7-3.3 0-6.1-1.2-8-3.3',
  2: 'M4.5 9.3C5.4 6.2 8 4 12.1 4c4.8 0 7.8 2.8 7.8 7 0 3.6-2.6 6.6-6.9 9.5L4.5 29h15.8',
  1: 'M6 10l6-6v25m-5 0h10',
  0: 'M12 4c-5.2 0-8 4.7-8 12.5S6.8 29 12 29s8-4.7 8-12.5S17.2 4 12 4Z'
};

const suitPaths = {
  '♠': 'M16 2C11 8 3 13 3 20c0 4 2.8 6.5 6.4 6.5 2.3 0 4.1-1.2 5.5-3.1-.3 3.2-1.3 5-2.9 6.6h8c-1.6-1.6-2.6-3.4-2.9-6.6 1.4 1.9 3.2 3.1 5.5 3.1 3.6 0 6.4-2.5 6.4-6.5C29 13 21 8 16 2Z',
  '♥': 'M16 29C12 24 3 19.1 3 11.9 3 7.3 6.2 4 10.4 4c2.7 0 4.6 1.4 5.6 3.4C17 5.4 18.9 4 21.6 4 25.8 4 29 7.3 29 11.9 29 19.1 20 24 16 29Z',
  '♦': 'M16 1.5 28 16 16 30.5 4 16Z',
  '♣': 'M16 2a6.7 6.7 0 0 1 5.1 11.1A6.7 6.7 0 1 1 17.2 23c.2 3 1.3 5.2 2.8 7h-8c1.5-1.8 2.6-4 2.8-7a6.7 6.7 0 1 1-3.9-9.9A6.7 6.7 0 0 1 16 2Z'
};

const courtMarks = {
  J: 'M7 13V2l5 4-5 4M3 13h8M5 2h4',
  Q: 'M2 7l3.2 2L7 3l1.8 6L12 7l-1 5H3ZM4 14h6',
  K: 'M2 4l3 3 2-5 2 5 3-3-1 8H3ZM4 14h6'
};

function Rank({ rank, transform, className }) {
  return <g className={className} transform={transform} fill="none" stroke="currentColor"
    strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round">
    {rank === 'T'
      ? <><path d={rankPaths[1]} transform="translate(-10 0)"/><path d={rankPaths[0]} transform="translate(10 0)"/></>
      : <path d={rankPaths[rank]}/>}
  </g>;
}

export function Card({ c }) {
  const card = cardIdentity(c);
  if (!card) return <div className="card back productionCardBack pokerCardBack" role="img" aria-label="Face-down card">
    <i className="pokerBackGlyph" aria-hidden="true"/>
  </div>;

  const suit = suitPaths[card.suit];
  return <div className={`card pokerCardFace ${card.red ? 'red' : ''}`} role="img" aria-label={card.label}>
    <svg className="pokerCardPrint" viewBox="0 0 100 140" aria-hidden="true">
      <Rank rank={card.rank} className="pokerCardRank" transform="translate(26 8) scale(2)"/>
      <path className="pokerCardSuit" d={suit} fill="currentColor" transform="translate(31 80) scale(1.19)"/>
      <g className="pokerCardEngraving">
        <path d="M19 8H8v19m73-19h11v19M8 113v19h11m62 0h11v-19" fill="none" stroke="currentColor" strokeWidth="1.5" opacity=".33"/>
        <path d="M8 43v54m84-54v54" fill="none" stroke="currentColor" strokeWidth="1.25" opacity=".24"/>
        <g transform="translate(11 108)" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" opacity=".66">
          {courtMarks[card.rank] ? <path d={courtMarks[card.rank]}/> : <>
            <ellipse cx="7" cy="8" rx="4.8" ry="5.2"/><path d="m2 13 10-10"/>
          </>}
        </g>
        <g transform="translate(80 127) rotate(180) scale(.40)">
          <Rank rank={card.rank} transform="translate(-12 0)"/>
          <path d={suit} fill="currentColor" transform="translate(-10 35) scale(.625)"/>
        </g>
      </g>
    </svg>
  </div>;
}
