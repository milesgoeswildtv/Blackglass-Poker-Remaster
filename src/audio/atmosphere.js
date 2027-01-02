const stems = [
  { name: 'room', enabled: 'ambienceEnabled', volume: 'ambienceVolume' },
  { name: 'late-lounge', enabled: 'loungeEnabled', volume: 'loungeVolume' }
];

export function createAtmosphere(fetcher) {
  const layers = new Map();
  let intensity = 0;

  function stop(name, layer) {
    layers.delete(name);
    clearTimeout(layer.fade);
    layer.controller.abort();
    layer.source?.stop();
  }

  function fadeOut(name, layer, context) {
    if (!layer.source || context.state !== 'running') {
      stop(name, layer);
    } else if (!layer.fade) {
      layer.gain.gain.setTargetAtTime(0, context.currentTime, .09);
      layer.fade = setTimeout(() => stop(name, layer), 360);
    }
  }

  function setIntensity(value) { intensity = value; }

  function sync(context, master, prefs) {
    for (const stem of stems) {
      const enabled = prefs[stem.enabled] && (stem.name !== 'room' || !prefs.sfxMuted) && !prefs.masterMuted && prefs.masterVolume > 0;
      const level = intensity * (enabled ? prefs[stem.volume] : 0);
      const existing = layers.get(stem.name);
      if (!level || context?.state !== 'running') {
        if (existing) fadeOut(stem.name, existing, context);
        continue;
      }
      if (existing) {
        clearTimeout(existing.fade);
        existing.fade = null;
        existing.level = level;
        existing.gain?.gain.setTargetAtTime(level, context.currentTime, .22);
        continue;
      }

      const controller = new AbortController();
      const layer = { controller, level };
      layers.set(stem.name, layer);
      Promise.resolve().then(() => fetcher(`/cinematics/audio/${stem.name}.mp3`, { signal: controller.signal })).then(response => {
        if (!response.ok) throw new Error('Room audio unavailable.');
        return response.arrayBuffer();
      }).then(bytes => controller.signal.aborted ? null : context.decodeAudioData(bytes)).then(buffer => {
        if (!buffer || controller.signal.aborted || context.state !== 'running') return;
        const source = context.createBufferSource();
        const gain = context.createGain();
        layer.source = source;
        layer.gain = gain;
        source.buffer = buffer;
        source.loop = true;
        gain.gain.value = 0;
        source.connect(gain);
        gain.connect(master);
        source.onended = () => { source.disconnect(); gain.disconnect(); };
        source.start();
        gain.gain.setTargetAtTime(layer.level, context.currentTime, .35);
      }).catch(() => { /* Room audio is optional. */ }).finally(() => {
        if (!layer.source && layers.get(stem.name) === layer) layers.delete(stem.name);
      });
    }
  }

  function dispose() {
    for (const [name, layer] of layers) stop(name, layer);
  }

  return { setIntensity, sync, dispose, get active() { return intensity > 0; } };
}
