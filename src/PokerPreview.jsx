import React from 'react';
import { Card } from './PlayingCard.jsx';
import { AppearanceButton, SKINS, useAppearance } from './Appearance.jsx';

export function Wordmark() {
  return <span className="pokerWordmark" aria-label="PØker">P<span>Ø</span>ker</span>;
}

export function TablePreview({ occupants, capacity = 8 }) {
  const displayCapacity = capacity === 9 ? 9 : 8;
  return <div className="pokerTableIllustration" data-preview-capacity={displayCapacity} aria-hidden="true">
    <div className="pokerMiniFelt"><span className="pokerMiniMark">Ø</span>
      {!occupants && <div className="pokerMiniBoard">{['Ks','8h','4c','7d','2s'].map(card => <Card key={card} c={card}/>)}</div>}
    </div>
    {Array.from({ length: displayCapacity }, (_, index) => {
      const player = occupants?.[index];
      return <span key={index} className="pokerMiniSeat" data-empty={occupants && !player ? 'true' : undefined}
        data-seat-index={index}>
        <i>{player ? player.name?.trim().slice(0, 1).toUpperCase() || 'P' : occupants ? '+' : (index === 0 ? 'Ø' : '·')}</i>
        {player && <b title={player.name}>{player.name}</b>}
      </span>;
    })}
  </div>;
}

export function SkinGallery() {
  const { selected, open } = useAppearance();
  return <section className="pokerGallery" aria-labelledby="poker-gallery-title">
    <div className="pokerSectionHeading"><div><h2 id="poker-gallery-title">Your view. Your choice.</h2>
      <p>Same hand, a different room. Your skin is always yours.</p></div><AppearanceButton/></div>
    <div className="pokerGalleryGrid">
      {SKINS.map(skin => <button type="button" className="pokerSkinTile" key={skin.id} data-skin-preview={skin.id}
        aria-label={`Preview ${skin.name} skin`} aria-current={skin.id === selected.id || undefined}
        onClick={event => open(event, skin.id)}>
        <span className="pokerSkinTileArt" aria-hidden="true"><i>{skin.glyph}</i></span><strong>{skin.name}</strong>
      </button>)}
    </div>
  </section>;
}
