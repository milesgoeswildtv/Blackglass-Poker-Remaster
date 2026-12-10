import React from 'react';

export function PokerName({ uppercase = false }) {
  return <>P<span className="pokerBrandGlyph">Ø</span>{uppercase ? 'KER' : 'ker'}</>;
}

export function PokerCopy({ children }) {
  const parts = String(children ?? '').split(/(\bPØ(?:ker|KER)\b)/g);
  if (parts.length === 1) return parts[0];

  return <span>{parts.map((part, index) =>
    index % 2 ? <PokerName key={index} uppercase={part === 'PØKER'}/> : part
  )}</span>;
}
