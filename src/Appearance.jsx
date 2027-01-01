import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useInterfaceFeedback } from './audio/interface-feedback.js';
import { usePokerAudio } from './audio/audio-context.js';

export const SKINS = [
  { id: 'default', name: 'Default', subtitle: 'The regular table', glyph: 'Ø' },
  { id: 'neon', name: 'Neon', subtitle: 'After dark', glyph: '✦' },
  { id: 'satanic', name: 'Satanic', subtitle: 'The circle', glyph: '⛧' },
  { id: 'baddie', name: 'Baddie', subtitle: 'The reunion', glyph: '✧' },
  { id: 'royalty', name: 'Royalty', subtitle: 'The high room', glyph: '♛' },
  { id: 'junkie', name: 'Junkie', subtitle: 'The last call', glyph: '⚡' }
];
const preferenceKey = 'poker.appearance.v1';
const defaults = { skin: 'default', deck: 'plain', motion: 'system' };
const validSkin = value => SKINS.some(skin => skin.id === value);
const AppearanceContext = createContext(null);

function loadAppearance() {
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey));
    return {
      skin: validSkin(saved?.skin) ? saved.skin : defaults.skin,
      deck: saved?.deck === 'graphic' ? 'graphic' : defaults.deck,
      motion: saved?.motion === 'reduced' ? 'reduced' : defaults.motion
    };
  } catch {
    return defaults;
  }
}

export function AppearanceProvider({ children }) {
  const [preferences, setPreferences] = useState(loadAppearance);
  const [draft, setDraft] = useState(null);
  const dialog = useRef(null);
  const trigger = useRef(null);
  const audio = usePokerAudio();
  const feedback = useInterfaceFeedback();
  const selected = SKINS.find(skin => skin.id === preferences.skin) || SKINS[0];

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.pokerSkin = preferences.skin;
    root.dataset.pokerDeck = preferences.deck;
    root.dataset.pokerMotion = preferences.motion;
    try { localStorage.setItem(preferenceKey, JSON.stringify(preferences)); } catch { /* Use session state. */ }
  }, [preferences]);

  useEffect(() => {
    if (draft && !dialog.current.open) dialog.current.showModal();
  }, [draft]);

  function open(event, skin) {
    trigger.current = event?.currentTarget || document.activeElement;
    setDraft({ ...preferences, skin: validSkin(skin) ? skin : preferences.skin });
    if (!draft) feedback.notify('panel');
  }
  function close() {
    if (dialog.current.open) dialog.current.close();
    setDraft(null);
    trigger.current?.focus();
  }

  return <AppearanceContext.Provider value={{ selected, open, preferences }}>
    {children}
    <dialog className="pokerAppearance" ref={dialog} aria-labelledby="appearance-title"
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      {draft && <form onSubmit={event => { event.preventDefault();
        if (Object.keys(draft).some(key => draft[key] !== preferences[key])) {
          setPreferences(draft);
          feedback.notify('confirm');
        }
        close(); }}>
        <header><div><h2 id="appearance-title">Appearance</h2>
          <p>Your appearance settings only change your view.</p></div>
          <button type="button" className="pokerIconButton" aria-label="Close appearance" onClick={() => close()}>×</button>
        </header>
        <div className="pokerSkinChoices" role="group" aria-label="Interface skin">
          {SKINS.map(skin => <button type="button" className="pokerSkinTile" key={skin.id} data-skin-preview={skin.id}
            aria-pressed={draft.skin === skin.id} onClick={() => setDraft({ ...draft, skin: skin.id })}>
            <span className="pokerSkinTileArt" aria-hidden="true"><i>{skin.glyph}</i></span><strong>{skin.name}</strong>
            <small>{skin.subtitle}</small>
          </button>)}
        </div>
        <div className="pokerAppearanceOptions">
          <label>Card faces<select value={draft.deck} onChange={event => setDraft({ ...draft, deck: event.target.value })}>
            <option value="plain">Jumbo · clear ranks and suits</option><option value="graphic">House · engraved double index</option>
          </select></label>
          <label>Motion<select value={draft.motion} onChange={event => setDraft({ ...draft, motion: event.target.value })}>
            <option value="system">Follow device</option><option value="reduced">Reduced</option>
          </select></label>
        </div>
        {audio && <button type="button" className="pokerSecondary" onClick={() => {
          close();
          audio.open('settings', trigger.current);
        }}>Audio settings</button>}
        <footer><button type="button" className="pokerTextButton" onClick={() => setDraft({ ...draft, skin: 'default' })}>Use Default</button>
          <button type="button" className="pokerSecondary" onClick={() => close()}>Cancel</button><button className="pokerPrimary" type="submit">Apply</button>
        </footer>
      </form>}
    </dialog>
  </AppearanceContext.Provider>;
}

export function useAppearance() { return useContext(AppearanceContext); }

export function AppearanceButton({ className = '' }) {
  const appearance = useAppearance();
  if (!appearance) return null;
  return <button type="button" className={`pokerAppearanceButton ${className}`} onClick={event => appearance.open(event)}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3M19 5l-3 3m-8 8-3 3"/><circle cx="12" cy="12" r="4"/></svg>Appearance
  </button>;
}
