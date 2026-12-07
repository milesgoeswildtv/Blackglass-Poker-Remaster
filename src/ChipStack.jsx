import React from 'react';
import { chipFor, normalizeCosmetic } from './assets.js';
import { chipBreakdown } from './black-glass-presentation.js';

const cosmeticColor = { 1: 'black', 5: 'red', 25: 'green', 100: 'black', 500: 'purple', 1000: 'blue' };

function ClayChip({ clay, value }) {
  return <svg viewBox="0 0 40 29" aria-hidden="true">
    <path d="M1 12h38v5c0 6-8.5 11-19 11S1 23 1 17Z" fill={clay} stroke="#131616"/>
    <path d="M5 20v3m10 1v3m11-3v3m9-7v4" stroke="#d5cbb6" strokeOpacity=".55" strokeWidth="2.6"/>
    <ellipse cx="20" cy="12" rx="19" ry="11" fill={clay} stroke="#0d1110"/>
    <ellipse cx="20" cy="11.7" rx="16.8" ry="9.4" fill="none" stroke="#e6ddc7" strokeOpacity=".42" strokeWidth=".7"/>
    <path d="M4 10l4 1m2-7 3 3m13-3-2 3m12 3-4 1m-3 7-3-3m-13 3 3-3" stroke="#e6ddc7" strokeWidth="2.5"/>
    <ellipse cx="20" cy="12" rx="9" ry="5.8" fill="#15191a" stroke="#a9afb3" strokeWidth=".55"/>
    <text x="20" y="14.2" textAnchor="middle" fill="#f2eee2" fontFamily="Arial" fontWeight="bold"
      fontSize={value >= 1000 ? 5.4 : 6.5}>{value}</text>
  </svg>;
}

export function ChipStack({ amount, player }) {
  const groups = chipBreakdown(amount);
  if (!groups.length) return null;
  const cosmetic = normalizeCosmetic(player?.cosmetic) !== 'default';
  const summary = groups.map(({ value, count }) => `${count.toLocaleString()} × ${value.toLocaleString()}`).join(', ');
  return <span className="bgChipStack" aria-hidden="true" title={summary}>
    {groups.slice(0, 3).map(({ value, count, clay }) => <span className="bgChipColumn" key={value}>
      {Array.from({ length: Math.min(count, 3) }, (_, index) => <span className="bgChip"
        style={{ '--chip-layer': index }} key={index}>
        {cosmetic ? <img src={chipFor(player, cosmeticColor[value])} alt=""/> : <ClayChip clay={clay} value={value}/>}
      </span>)}
    </span>)}
  </span>;
}
