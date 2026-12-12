import { useEffect, useRef, useState } from 'react';
import manifest from './manifest.json';
import { selectMedia, shuffleScenes, transitionPresets } from './sequence.js';

const fallback = { id:'room-fallback', name:'The private room', category:'club', audio:'quiet',
  position:{desktop:'center',mobile:'70% center'}, animation:'still', transition:'dissolve', duration:16000,
  image:'/assets/black-glass/environments/club-room.webp', video:'', layers:[] };
const lastSceneKey = 'poker.cinema.last-scene';
const portraitQuery = '(max-width: 800px), (pointer: coarse)';
const motionQuery = '(prefers-reduced-motion: reduce)';

function limitedConnection(connection) {
  return connection?.saveData === true || /^(?:slow-)?2g$/.test(connection?.effectiveType || '');
}

function getLastScene() {
  try { return sessionStorage.getItem(lastSceneKey); } catch { return null; }
}
function saveLastScene(id) {
  try { sessionStorage.setItem(lastSceneKey, id); } catch { /* Placement is still randomized. */ }
}

export function useCinema(preferences, tableMotion) {
  const sequence = useRef({ bag: [], queued: null, failed: new Set(), committed: null });
  const [view, setView] = useState({ active: null, outgoing: null });
  const [media, setMedia] = useState(() => ({
    visible: !document.hidden, small: matchMedia(portraitQuery).matches,
    reduced: matchMedia(motionQuery).matches, saveData: limitedConnection(navigator.connection)
  }));

  useEffect(() => {
    const compact = matchMedia(portraitQuery);
    const reduced = matchMedia(motionQuery);
    const network = navigator.connection;
    const update = () => setMedia({
      visible: !document.hidden, small: compact.matches, reduced: reduced.matches, saveData: limitedConnection(network)
    });
    compact.addEventListener('change', update);
    reduced.addEventListener('change', update);
    network?.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      compact.removeEventListener('change', update);
      reduced.removeEventListener('change', update);
      network?.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  const economy = preferences.quality === 'economy' || preferences.quality === 'auto' && (media.small || media.saveData);
  const still = media.reduced || tableMotion === 'reduced' || !preferences.motion;
  useEffect(() => {
    if (!media.visible) return;
    const state = sequence.current;
    const rejected = state.failed;
    let stopped = false;
    let timer, retire;
    let preload = null;

    function next() {
      if (!state.bag.length) state.bag = shuffleScenes(manifest.scenes, manifest.categoryWeights, state.committed?.id || getLastScene());
      return state.bag.shift();
    }

    function fetchImage(scene) {
      if (!scene) return null;
      const source = selectMedia(scene, economy, still);
      const key = source.image;
      if (!key || rejected.has(key)) return null;
      if (preload?.key === key) return preload;

      const image = new Image();
      let settle;
      const ready = new Promise(resolve => {
        settle = resolve;
        image.onload = () => resolve({ ...scene, ...source });
        image.onerror = () => { rejected.add(key); resolve(null); };
        image.decoding = 'async';
        image.src = key;
      });
      preload = { key, image, ready, settle };
      return preload;
    }

    function cueNext() {
      if (stopped || still) return;
      let upcoming;
      for (let i = 0; i < manifest.scenes.length && !upcoming; i++) {
        const scene = state.queued || next();
        state.queued = null;
        if (scene && scene.id !== state.committed?.id && (scene.tier !== 'detail' || !economy)) upcoming = fetchImage(scene);
        if (upcoming) state.queued = scene;
      }
      if (upcoming) timer = setTimeout(() => { state.queued = null; void advance(upcoming); }, state.committed.duration);
    }

    async function advance(candidate = null, replace = false) {
      let ready = null;
      for (let i = 0; i < manifest.scenes.length && !ready && !stopped; i++) {
        const scene = candidate ? null : next();
        const incoming = candidate || (scene?.tier !== 'detail' || !economy ? fetchImage(scene) : null);
        candidate = null;
        if (incoming) ready = await incoming.ready;
      }
      if (stopped) return;
      const active = ready || fallback;
      clearTimeout(retire);
      const outgoing = replace || still || !ready ? null : state.committed;
      state.committed = active;
      setView({ active, outgoing });
      if (ready) saveLastScene(active.id);
      if (outgoing) retire = setTimeout(() => setView({ active, outgoing: null }), transitionPresets[active.transition] || 900);
      if (ready) cueNext();
    }

    // Keep the same composition when a tab returns or its quality setting changes.
    const committed = manifest.scenes.find(scene => scene.id === state.committed?.id && (scene.tier !== 'detail' || !economy));
    void advance(committed && fetchImage(committed), true);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(retire);
      if (preload) {
        preload.image.onload = preload.image.onerror = null;
        preload.image.removeAttribute('src');
        preload.settle(null);
      }
    };
  }, [media.visible, economy, still]);

  return { ...view, visible: media.visible, economy, still };
}
