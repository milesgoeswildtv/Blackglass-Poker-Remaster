import { gameplayCues, sampleCounts, styles } from './sound-library.js';
import { createAtmosphere } from './atmosphere.js';
import { audioDefaults, masterLevel } from './preferences.js';

const priority = new Set(['turn', 'warning', 'allin', 'win', 'split', 'major']);
const cueGroups = { deal: 'cardsVolume', flip: 'cardsVolume', flop: 'cardsVolume', fold: 'cardsVolume', chips: 'chipsVolume',
  call: 'chipsVolume', raise: 'chipsVolume', allin: 'chipsVolume', collect: 'chipsVolume', turn: 'alertsVolume', warning: 'alertsVolume' };
const precache = ['navigate', 'confirm', 'cancel', 'turn', 'warning', 'deal', 'flip', 'check', 'call'];

export function createEffects({
  AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext,
  fetcher = globalThis.fetch, now = () => performance.now()
} = {}) {
  const buffers = new Map();
  const variants = new Map();
  const recent = new Map();
  const voices = new Set();
  const atmosphere = createAtmosphere(fetcher);
  let prefs = audioDefaults;
  let context, master, game, ui, room, roomLevel, disposed = false;
  let warmStarted = false;

  function gain(value, next) {
    const node = context.createGain();
    node.gain.value = value;
    node.connect(next);
    return node;
  }

  function makeRoom(destination) {
    const convolution = context.createConvolver();
    const impulse = context.createBuffer(2, Math.floor(context.sampleRate * .24), context.sampleRate);
    let seed = 7513;
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < data.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const time = i / context.sampleRate;
        data[i] = (time < .012 ? 0 : seed / 2147483648 - 1) * Math.exp(-time * 25);
      }
    }
    convolution.buffer = impulse;
    roomLevel = gain(0, destination);
    convolution.connect(roomLevel);
    return convolution;
  }

  function getContext() {
    if (!AudioContext || disposed) return null;
    if (!context) {
      try {
        context = new AudioContext({ latencyHint: 'interactive' });
        const limiter = context.createDynamicsCompressor();
        limiter.threshold.value = -17;
        limiter.knee.value = 12;
        limiter.ratio.value = 5;
        limiter.attack.value = .004;
        limiter.release.value = .12;
        limiter.connect(context.destination);
        master = gain(masterLevel(prefs), limiter);
        game = gain(prefs.gameEnabled && !prefs.sfxMuted ? prefs.gameVolume : 0, master);
        ui = gain(prefs.sfxMuted ? 0 : prefs.interfaceVolume, master);
        room = makeRoom(game);
        roomLevel.gain.value = styles[prefs.style].room;
      } catch {
        Promise.resolve(context?.close()).catch(() => {});
        context = master = game = ui = room = roomLevel = null;
      }
    }
    return context;
  }

  function load(cue, variant) {
    const name = `${cue}-${variant}`;
    if (!buffers.has(name)) {
      const request = Promise.resolve().then(() => fetcher(`/assets/poker-foley/${name}.mp3`)).then(response => {
        if (!response.ok) throw Error('Sound file unavailable.');
        return response.arrayBuffer();
      }).then(bytes => context.decodeAudioData(bytes)).catch(() => {
        buffers.delete(name);
        return null;
      });
      buffers.set(name, request);
    }
    return buffers.get(name);
  }

  function warm() {
    if (warmStarted) return;
    warmStarted = true;
    const cues = [...precache, ...Object.keys(gameplayCues).filter(cue => !precache.includes(cue))];
    async function worker() {
      while (cues.length && !disposed) await load(cues.shift(), 1);
    }
    for (let i = 0; i < 3; i++) void worker();
  }

  function syncAtmosphere() { atmosphere.sync(context, master, prefs); }
  function setAtmosphere(intensity) {
    atmosphere.setIntensity(intensity);
    syncAtmosphere();
  }

  function resume() {
    if (!context || disposed) return;
    if (context.state === 'running') syncAtmosphere();
    else Promise.resolve(context.resume()).then(syncAtmosphere).catch(() => {});
  }

  function unlock() {
    const sounds = !prefs.sfxMuted && (prefs.gameEnabled || prefs.interfaceVolume > 0);
    const environment = atmosphere.active && (prefs.ambienceEnabled || prefs.loungeEnabled);
    if (!masterLevel(prefs) || (!sounds && !environment) || !getContext()) return;
    resume();
    if (sounds) warm();
  }

  function update(next) {
    prefs = next;
    if (!master) return;
    const at = context.currentTime;
    master.gain.setTargetAtTime(masterLevel(prefs), at, .035);
    game.gain.setTargetAtTime(prefs.gameEnabled && !prefs.sfxMuted ? prefs.gameVolume : 0, at, .035);
    ui.gain.setTargetAtTime(prefs.sfxMuted ? 0 : prefs.interfaceVolume, at, .035);
    roomLevel.gain.setTargetAtTime(styles[prefs.style].room, at, .065);
    syncAtmosphere();
  }

  function canPlay(bus) {
    return !disposed && context?.state === 'running' && !prefs.sfxMuted && masterLevel(prefs) > 0 &&
      (bus === 'interface' ? prefs.interfaceVolume > 0 : prefs.gameEnabled && prefs.gameVolume > 0);
  }

  async function play(cue, { bus = 'game', delay = 0, signal, strength = gameplayCues[cue] ?? .55, accent = true } = {}) {
    const group = cueGroups[cue];
    if (!sampleCounts[cue] || !canPlay(bus) || signal?.aborted || (group && !prefs[group])) return false;
    const started = now();
    const scheduled = started + delay;
    const previous = recent.get(cue) ?? -Infinity;
    if (Math.abs(scheduled - previous) < 72) return false;
    recent.set(cue, scheduled);
    const variant = (variants.get(cue) ?? 0) % sampleCounts[cue] + 1;
    variants.set(cue, variant);
    const treatment = styles[prefs.style], styleName = prefs.style;
    const buffer = await load(cue, variant);
    if (!buffer || !canPlay(bus) || signal?.aborted || now() - scheduled > 380) return false;
    if (voices.size >= 6) {
      const expendable = [...voices].find(voice => !voice.important);
      if (!priority.has(cue) || !expendable) return false;
      expendable.cut();
    }

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = treatment.speed;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(treatment.cutoff, context.sampleRate * .46);
    filter.Q.value = .55;
    const shelf = context.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.value = 2800;
    shelf.gain.value = treatment.presence;
    const envelope = gain(strength * (group ? prefs[group] : 1), bus === 'interface' ? ui : game);
    source.connect(filter);
    filter.connect(shelf);
    shelf.connect(envelope);
    if (bus === 'game' && treatment.room) envelope.connect(room);

    const cut = () => {
      try { source.stop(); } catch { /* The sample already ended. */ }
    };
    const voice = { important: priority.has(cue), cut };
    voices.add(voice);
    signal?.addEventListener('abort', cut, { once: true });
    source.onended = () => {
      voices.delete(voice);
      signal?.removeEventListener('abort', cut);
      for (const node of [source, filter, shelf, envelope]) node.disconnect();
    };
    source.start(context.currentTime + Math.max(0, scheduled - now()) / 1000);
    if (bus === 'game' && accent && priority.has(cue) && styleName !== 'default') {
      void play(`accent-${styleName}`, { delay: Math.max(25, scheduled - now() + 43), signal,
        strength: (cue === 'warning' || cue === 'turn' ? .20 : .30) * (group ? prefs[group] : 1), accent: false });
    }
    return true;
  }

  function dispose() {
    disposed = true;
    atmosphere.dispose();
    for (const voice of voices) voice.cut();
    buffers.clear();
    Promise.resolve(context?.close()).catch(() => {});
  }

  return { getContext, unlock, resume, update, play, setAtmosphere, dispose };
}
