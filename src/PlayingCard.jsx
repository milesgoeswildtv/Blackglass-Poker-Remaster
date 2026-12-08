import React from 'react';
import { cardIdentity } from './black-glass-presentation.js';

export function Card({ c, backAsset }) {
  const card = cardIdentity(c);
  if (!card) return <div className="card back productionCardBack pokerCardBack" role="img" aria-label="Face-down card"
    data-owned-back={backAsset ? 'true' : undefined}
    style={backAsset ? { backgroundImage: `url(${backAsset})` } : undefined}>
    {!backAsset && <i className="pokerBackGlyph" aria-hidden="true"/>}
  </div>;
  return <div className={`card bgCardFace pokerCardFace ${card.red ? 'red' : ''}`} role="img" aria-label={card.label}>
    <b aria-hidden="true">{card.index}</b><span aria-hidden="true">{card.suit}</span>
    <span className="pokerCenterPip" aria-hidden="true">{card.suit}</span>
    <i className="bgCardIndexBottom" aria-hidden="true">{card.index}<br/>{card.suit}</i>
  </div>;
}
