import { parseTelegramStartParam } from '../platform.js';

export const animationPresets = ['still', 'drift', 'push', 'light'];
export const transitionPresets = Object.freeze({ dissolve: 1100, 'dark-cut': 650, 'light-wipe': 1000, focus: 950 });

export function shuffleScenes(scenes, categoryWeights, previousId, random = Math.random) {
  const pool = scenes.filter(scene => scene.enabled !== false && scene.weight > 0 && categoryWeights[scene.category] > 0);
  const sizes = new Map();
  for (const scene of pool) sizes.set(scene.category, (sizes.get(scene.category) || 0) + scene.weight);
  const ordered = pool.map(scene => {
    const weight = categoryWeights[scene.category] * scene.weight / sizes.get(scene.category);
    return { scene, key: -Math.log(Math.max(Number.EPSILON, random())) / weight };
  }).sort((a, b) => a.key - b.key).map(entry => entry.scene);
  if (ordered.length > 1 && ordered[0].id === previousId) ordered.push(ordered.shift());
  return ordered;
}

export function selectMedia(scene, economy, still = false) {
  if (scene.type === 'video') {
    return { image: scene.poster, video: economy || still ? '' : scene.source };
  }
  return { image: economy && scene.economy ? scene.economy : scene.source, video: '' };
}

export function parseInvite(value) {
  const input = value.trim();
  if (/^[a-z0-9]{6}$/i.test(input)) return `#/table/${input.toUpperCase()}`;
  const match = input.match(/^(?:https?:\/\/[^#\s]+)?#\/(table|tournament)\/([a-z0-9]{6})(?:\?[^\s]*)?$/i);
  if (match) return `#/${match[1].toLowerCase()}/${match[2].toUpperCase()}`;
  try {
    const url = new URL(input);
    const telegram = url.protocol === 'https:' && url.hostname === 't.me' && parseTelegramStartParam(url.searchParams.get('startapp'));
    return telegram ? `#/${telegram.kind}/${telegram.code}` : null;
  } catch { return null; }
}
