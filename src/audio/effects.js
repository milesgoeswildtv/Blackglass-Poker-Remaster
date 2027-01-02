import { gameplayCues, interfaceCues, sampleCounts, samplePath, styles } from './sound-library.js';
import { createAtmosphere } from './atmosphere.js';
import { audioDefaults, masterLevel } from './preferences.js';

const interfaceLevel = prefs => prefs.sfxMuted ? 0 : Math.min(1, prefs.gameVolume * prefs.interfaceVolume / audioDefaults.gameVolume);
const priority = new Set(['allin', 'win', 'split']);
const cueGroups = { deal: 'cardsVolume', flip: 'cardsVolume', flop: 'cardsVolume', fold: 'cardsVolume',
  showdown: 'cardsVolume', call: 'chipsVolume', raise: 'chipsVolume', allin: 'chipsVolume',
  win: 'chipsVolume', split: 'chipsVolume' };

export function createEffects({
  AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext,
  OfflineAudioContext = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext,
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
  let activating;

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
        ui = gain(interfaceLevel(prefs), master);
        room = makeRoom(game);
        roomLevel.gain.value = styles[prefs.style].room;
      } catch {
        Promise.resolve(context?.close()).catch(() => {});
        context = master = game = ui = room = roomLevel = null;
      }
    }
    return context;
  }

  function sampleBytes(cue, variant) {
    return fetcher(samplePath(cue, variant)).then(response => {
      if (!response.ok) throw Error('Sound file unavailable.');
      return response.arrayBuffer();
    });
  }

  function prepareInterface() {
    if (!OfflineAudioContext) return;
    // Decode the short cues without waking an output device or requiring a gesture.
    let decoder;
    try { decoder = new OfflineAudioContext(1, 1, 44100); } catch { return; }
    for (const cue of Object.keys(interfaceCues)) void load(cue, 1, decoder);
  }

  function load(cue, variant, decoder = context) {
    const name = `${cue}-${variant}`;
    if (!buffers.has(name)) {
      const request = sampleBytes(cue, variant).then(bytes => decoder.decodeAudioData(bytes)).catch(() => null).then(buffer => {
        if (!buffer) buffers.delete(name);
        return buffer;
      });
      buffers.set(name, request);
    }
    return buffers.get(name);
  }

  function warm() {
    if (warmStarted) return;
    warmStarted = true;
    const cues = Object.keys(gameplayCues);
    const samples = [1, 2, 3].flatMap(variant => cues.filter(cue => sampleCounts[cue] >= variant).map(cue => [cue, variant]));
    async function worker() {
      while (samples.length && !disposed) await load(...samples.shift());
    }
    for (let i = 0; i < 3; i++) void worker();
    for (const cue of Object.keys(interfaceCues)) void load(cue, 1);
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
    if (context.state === 'running') syncAtmosphere();
    else {
      const ready = Promise.resolve(context.resume()).then(syncAtmosphere).catch(() => {});
      const activation = { ready, at: now() };
      activating = activation;
      ready.finally(() => { if (activating === activation) activating = null; });
    }
    if (sounds) warm();
  }

  function update(next) {
    prefs = next;
    if (!master) return;
    const at = context.currentTime;
    master.gain.setTargetAtTime(masterLevel(prefs), at, .035);
    game.gain.setTargetAtTime(prefs.gameEnabled && !prefs.sfxMuted ? prefs.gameVolume : 0, at, .035);
    ui.gain.setTargetAtTime(interfaceLevel(prefs), at, .035);
    roomLevel.gain.setTargetAtTime(styles[prefs.style].room, at, .065);
    syncAtmosphere();
  }

  function canPlay(bus) {
    return !disposed && context?.state === 'running' && !prefs.sfxMuted && masterLevel(prefs) > 0 &&
      (bus === 'interface' ? interfaceLevel(prefs) > 0 : prefs.gameEnabled && prefs.gameVolume > 0);
  }

  async function play(cue, { bus = 'game', signal, strength = gameplayCues[cue] ?? interfaceCues[cue] ?? .55 } = {}) {
    const started = now();
    // WebKit can take a fraction of a second to start the output device. Give
    // only the panel opened by that gesture a bounded chance to play.
    // Server outcomes and table contacts never wait for an unlock.
    const opening = bus === 'interface' && cue === 'panel' && started - (activating?.at ?? -Infinity) <= 35;
    const deadline = opening ? activating.at + 240 : started + 35;
    if (opening) await activating.ready;
    const group = cueGroups[cue];
    if (!sampleCounts[cue] || !canPlay(bus) || signal?.aborted || now() > deadline || (group && !prefs[group])) return false;
    if (bus === 'interface' && started - (recent.get(cue) ?? -Infinity) < 42) return false;
    const variant = (variants.get(cue) ?? 0) % sampleCounts[cue] + 1;
    variants.set(cue, variant);
    const treatment = styles[bus === 'interface' ? 'default' : prefs.style];
    const buffer = await load(cue, variant);
    if (!buffer || !canPlay(bus) || signal?.aborted || now() > deadline) return false;
    if (bus === 'interface') recent.set(cue, started);
    const active = [...voices].filter(voice => voice.bus === bus);
    if (bus === 'interface' && active.length >= 2) return false;
    if (bus === 'game' && active.length >= 6) {
      const expendable = active.find(voice => !voice.important);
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
    const overlap = bus === 'game' ? 1 / Math.sqrt(1 + .3 * active.length) : 1;
    const envelope = gain(strength * overlap * (group ? prefs[group] : 1), bus === 'interface' ? ui : game);
    source.connect(filter);
    filter.connect(shelf);
    shelf.connect(envelope);
    if (bus === 'game' && treatment.room) envelope.connect(room);

    const cut = () => {
      try { source.stop(); } catch { /* The sample already ended. */ }
    };
    const voice = { bus, important: priority.has(cue), cut };
    voices.add(voice);
    signal?.addEventListener('abort', cut, { once: true });
    source.onended = () => {
      voices.delete(voice);
      signal?.removeEventListener('abort', cut);
      for (const node of [source, filter, shelf, envelope]) node.disconnect();
    };
    source.start();
    return true;
  }

  function dispose() {
    disposed = true;
    atmosphere.dispose();
    for (const voice of voices) voice.cut();
    buffers.clear();
    Promise.resolve(context?.close()).catch(() => {});
  }

  return { getContext, prepareInterface, unlock, resume, update, play, setAtmosphere, dispose };
}
