import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createStation, stationPreferenceKey, STATION_NAME, stationManifestUrl } from '../../packages/crashout-station/index.js';
import { createInterfaceFeedback } from './interface-feedback.js';
import { AudioContext } from './audio-context.js';
import { AudioSettings, StationPanel } from './AudioControls.jsx';
import { createEffects } from './effects.js';
import { audioPreferenceKey, loadAudioPreferences, masterLevel, normalizeAudio } from './preferences.js';
import './audio.css';

function createAudio() {
  const effects = createEffects();
  const station = createStation({
    manifestUrl: import.meta.env.VITE_CRASHOUT_STATION_MANIFEST || stationManifestUrl,
    defaultPlaylistId: 'folded',
    getAudioContext: effects.getContext
  });
  return { effects, station, interfaceFeedback: createInterfaceFeedback(effects.play) };
}

export function PokerAudioProvider({ children }) {
  const [{ effects, station, interfaceFeedback }] = useState(createAudio);
  const [prefs, setPrefs] = useState(loadAudioPreferences);
  const current = useRef(prefs);
  const [view, setView] = useState(null);
  const dialog = useRef(null);
  const trigger = useRef(null);

  const apply = useCallback((next, { persist = true } = {}) => {
    current.current = next;
    setPrefs(next);
    effects.update(next);
    station.setMix({ master: masterLevel(next) });
    if (persist) {
      try { localStorage.setItem(audioPreferenceKey, JSON.stringify(next)); } catch { /* Keep the session values. */ }
    }
  }, [effects, station]);

  useEffect(() => {
    apply(current.current);
    const stopAutoplay = station.startAutoplay();
    effects.prepareInterface();
    const unlock = event => { if (event.isTrusted) effects.unlock(); };
    const wake = () => { if (document.visibilityState === 'visible') effects.resume(); };
    const visibility = () => { interfaceFeedback.reset(); wake(); };
    const sleep = () => interfaceFeedback.suspend(true);
    const activate = () => { interfaceFeedback.suspend(false); wake(); };
    const sync = event => {
      if (event.key === audioPreferenceKey) apply(loadAudioPreferences(), { persist: false });
      if (event.key === stationPreferenceKey && event.newValue) {
        try {
          const { volume, muted, enabled } = JSON.parse(event.newValue);
          station.setPreferences({ volume, muted, enabled }, { persist: false });
        } catch { /* Ignore invalid settings. */ }
      }
    };
    window.addEventListener('pointerup', unlock, true);
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('pageshow', wake);
    window.addEventListener('hashchange', interfaceFeedback.capture);
    window.addEventListener('pagehide', interfaceFeedback.reset);
    window.addEventListener('click', unlock, true);
    window.addEventListener('storage', sync);
    document.addEventListener('visibilitychange', visibility);
    const telegram = window.Telegram?.WebApp;
    try {
      if (telegram?.initData) {
        telegram.onEvent?.('activated', activate);
        telegram.onEvent?.('deactivated', sleep);
      }
    } catch { /* Older Mini Apps still use document visibility. */ }
    return () => {
      window.removeEventListener('pointerup', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('pageshow', wake);
      window.removeEventListener('hashchange', interfaceFeedback.capture);
      window.removeEventListener('pagehide', interfaceFeedback.reset);
      window.removeEventListener('click', unlock, true);
      window.removeEventListener('storage', sync);
      document.removeEventListener('visibilitychange', visibility);
      try {
        if (telegram?.initData) {
          telegram.offEvent?.('activated', activate);
          telegram.offEvent?.('deactivated', sleep);
        }
      } catch { /* The Mini App may be closing. */ }
      interfaceFeedback.reset();
      stopAutoplay();
      station.destroy();
      effects.dispose();
    };
  }, [apply, effects, station, interfaceFeedback]);

  const panelTicket = useRef(null);
  useEffect(() => {
    if (!view) return;
    if (!dialog.current.open) dialog.current.showModal();
    const ticket = panelTicket.current;
    panelTicket.current = null;
    if (ticket) interfaceFeedback.present('panel', ticket);
  }, [view, interfaceFeedback]);

  const update = useCallback(changes => {
    apply(normalizeAudio({ ...current.current, ...changes }));
    effects.unlock();
  }, [apply, effects]);

  const tableCue = useCallback((cue, options) => effects.play(cue, options), [effects]);

  const open = useCallback((requestedView, opener) => {
    trigger.current = opener || null;
    panelTicket.current = interfaceFeedback.capture();
    setView(requestedView);
  }, [interfaceFeedback]);

  function close() {
    dialog.current.close();
    setView(null);
    trigger.current?.focus();
  }

  const audio = useMemo(() => ({ prefs, update, station, open, interfaceFeedback, tableCue }), [
    prefs, update, station, open, interfaceFeedback, tableCue
  ]);

  return <AudioContext.Provider value={audio}>
    {children}
    <dialog className="pokerAudioDialog" data-fm-controls ref={dialog} aria-labelledby="poker-audio-title"
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      {view && <div className="pokerAudioDialogBody">
        <header>
          <h2 id="poker-audio-title">{view === 'station' ? STATION_NAME : 'Audio settings'}</h2>
          <button type="button" className="pokerIconButton" aria-label="Close audio controls" onClick={close}>×</button>
        </header>
        {view === 'station'
          ? <><StationPanel/><button type="button" className="pokerTextButton" onClick={() => open('settings', trigger.current)}>All audio settings</button></>
          : <AudioSettings openStation={() => open('station', trigger.current)}/>}
      </div>}
    </dialog>
  </AudioContext.Provider>;
}
