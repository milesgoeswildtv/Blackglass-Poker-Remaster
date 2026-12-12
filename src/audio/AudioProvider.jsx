import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createStation, stationPreferenceKey, STATION_NAME } from '../../packages/crashout-station/index.js';
import { AudioContext } from './audio-context.js';
import { AudioSettings, StationPanel } from './AudioControls.jsx';
import { createEffects } from './effects.js';
import { audioPreferenceKey, loadAudioPreferences, masterLevel, normalizeAudio } from './preferences.js';
import './audio.css';

function createAudio() {
  const effects = createEffects();
  const station = createStation({
    manifestUrl: import.meta.env.VITE_CRASHOUT_STATION_MANIFEST || '/station/manifest.json',
    getAudioContext: effects.getContext
  });
  return { effects, station };
}

export function PokerAudioProvider({ children }) {
  const [{ effects, station }] = useState(createAudio);
  const [prefs, setPrefs] = useState(loadAudioPreferences);
  const current = useRef(prefs);
  const [view, setView] = useState(null);
  const dialog = useRef(null);
  const trigger = useRef(null);
  const duckTimer = useRef(null);
  const duck = useRef(1);

  const apply = useCallback((next, { persist = true } = {}) => {
    current.current = next;
    setPrefs(next);
    effects.update(next);
    if (!next.ducking) {
      clearTimeout(duckTimer.current);
      duck.current = 1;
    }
    station.setMix({ master: masterLevel(next), duck: duck.current });
    if (persist) {
      try { localStorage.setItem(audioPreferenceKey, JSON.stringify(next)); } catch { /* Keep the session values. */ }
    }
  }, [effects, station]);

  useEffect(() => {
    apply(current.current);
    void station.load();
    const unlock = event => { if (event.isTrusted) effects.unlock(); };
    const wake = () => { if (document.visibilityState === 'visible') effects.resume(); };
    const navigate = () => { void effects.play('navigate', { bus: 'interface' }); };
    const uiAction = event => {
      const cue = event.target?.closest?.('[data-poker-ui-sound]')?.dataset.pokerUiSound;
      if (event.isTrusted && cue) void effects.play(cue, { bus: 'interface' });
    };
    const sync = event => {
      if (event.key === audioPreferenceKey) apply(loadAudioPreferences(), { persist: false });
      if (event.key === stationPreferenceKey && event.newValue) {
        try { station.setPreferences(JSON.parse(event.newValue), { persist: false }); } catch { /* Ignore invalid settings. */ }
      }
    };
    window.addEventListener('pointerup', unlock, true);
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('pageshow', wake);
    window.addEventListener('hashchange', navigate);
    window.addEventListener('click', uiAction, true);
    window.addEventListener('storage', sync);
    document.addEventListener('visibilitychange', wake);
    const telegram = window.Telegram?.WebApp;
    try {
      if (telegram?.initData) telegram.onEvent?.('activated', wake);
    } catch { /* Older Mini Apps still use document visibility. */ }
    return () => {
      window.removeEventListener('pointerup', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('pageshow', wake);
      window.removeEventListener('hashchange', navigate);
      window.removeEventListener('click', uiAction, true);
      window.removeEventListener('storage', sync);
      document.removeEventListener('visibilitychange', wake);
      try {
        if (telegram?.initData) telegram.offEvent?.('activated', wake);
      } catch { /* The Mini App may be closing. */ }
      clearTimeout(duckTimer.current);
      station.destroy();
      effects.dispose();
    };
  }, [apply, effects, station]);

  useEffect(() => {
    if (view && !dialog.current.open) dialog.current.showModal();
  }, [view]);

  const update = useCallback(changes => {
    apply(normalizeAudio({ ...current.current, ...changes }));
    effects.unlock();
  }, [apply, effects]);

  const interfaceCue = useCallback(cue => {
    void effects.play(cue, { bus: 'interface' });
  }, [effects]);

  const tableCue = useCallback(async (cue, options) => {
    const played = await effects.play(cue, options);
    if (!played || options?.signal?.aborted || !current.current.ducking || (cue !== 'turn' && cue !== 'warning') ||
      station.getSnapshot().status !== 'playing') return;
    duck.current = .75;
    station.setMix({ master: masterLevel(current.current), duck: duck.current });
    clearTimeout(duckTimer.current);
    duckTimer.current = setTimeout(() => {
      duck.current = 1;
      station.setMix({ master: masterLevel(current.current) });
    }, 630);
  }, [effects, station]);

  const open = useCallback((requestedView, opener) => {
    trigger.current = opener || null;
    setView(requestedView);
    interfaceCue('navigate');
  }, [interfaceCue]);

  function close() {
    dialog.current.close();
    setView(null);
    trigger.current?.focus();
    interfaceCue('cancel');
  }

  const audio = useMemo(() => ({ prefs, update, station, open, interfaceCue, tableCue, setAtmosphere: effects.setAtmosphere }), [
    prefs, update, station, open, interfaceCue, tableCue, effects
  ]);

  return <AudioContext.Provider value={audio}>
    {children}
    <dialog className="pokerAudioDialog" ref={dialog} aria-labelledby="poker-audio-title"
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      {view && <div className="pokerAudioDialogBody">
        <header>
          <h2 id="poker-audio-title">{view === 'station' ? STATION_NAME : 'Audio settings'}</h2>
          <button type="button" className="pokerIconButton" aria-label="Close audio controls" onClick={close}>×</button>
        </header>
        {view === 'station'
          ? <><StationPanel/><button type="button" className="pokerTextButton" onClick={() => setView('settings')}>All audio settings</button></>
          : <AudioSettings openStation={() => setView('station')}/>}
      </div>}
    </dialog>
  </AudioContext.Provider>;
}
