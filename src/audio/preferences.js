import { styles } from './sound-library.js';

export const audioPreferenceKey = 'poker.audio.v1';
export const audioDefaults = Object.freeze({
  masterVolume: .78, masterMuted: false, gameEnabled: true, sfxMuted: false,
  gameVolume: .64, interfaceVolume: .30, style: 'default',
  ambienceEnabled: true, ambienceVolume: .32, loungeEnabled: false, loungeVolume: .25,
  cardsVolume: 1, chipsVolume: 1
});

function volume(value, fallback) {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
}

export function normalizeAudio(saved = {}) {
  return {
    masterVolume: volume(saved?.masterVolume, audioDefaults.masterVolume),
    masterMuted: saved?.masterMuted === true,
    gameEnabled: saved?.gameEnabled !== false,
    sfxMuted: saved?.sfxMuted === true,
    gameVolume: volume(saved?.gameVolume, audioDefaults.gameVolume),
    interfaceVolume: volume(saved?.interfaceVolume, audioDefaults.interfaceVolume),
    style: Object.hasOwn(styles, saved?.style) ? saved.style : audioDefaults.style,
    ambienceEnabled: saved?.ambienceEnabled !== false,
    ambienceVolume: volume(saved?.ambienceVolume, audioDefaults.ambienceVolume),
    loungeEnabled: saved?.loungeEnabled === true,
    loungeVolume: volume(saved?.loungeVolume, audioDefaults.loungeVolume),
    cardsVolume: volume(saved?.cardsVolume, audioDefaults.cardsVolume),
    chipsVolume: volume(saved?.chipsVolume, audioDefaults.chipsVolume)
  };
}

export function loadAudioPreferences(storage) {
  try {
    const store = storage ?? globalThis.localStorage;
    const newer = store.getItem(audioPreferenceKey);
    if (newer) return normalizeAudio(JSON.parse(newer));
    const legacyVolume = store.getItem('crashout_sfx_volume');
    return normalizeAudio({
      gameVolume: legacyVolume == null ? undefined : Number(legacyVolume),
      sfxMuted: store.getItem('crashout_sfx_muted') === '1'
    });
  } catch {
    return { ...audioDefaults };
  }
}

export function masterLevel(prefs) {
  return prefs.masterMuted ? 0 : prefs.masterVolume;
}
