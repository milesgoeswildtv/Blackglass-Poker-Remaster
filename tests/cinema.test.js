import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { animationPresets, parseInvite, selectMedia, shuffleScenes, transitionPresets } from '../src/cinema/sequence.js';
import { defaultCinema, loadCinema, normalizeCinema } from '../src/cinema/preferences.js';
import { normalizeAudio } from '../src/audio/preferences.js';

const manifest = JSON.parse(readFileSync(new URL('../src/cinema/manifest.json', import.meta.url)));

test('the 32 enabled cinematics each include usable full and mobile WebP files', () => {
  const { scenes, categoryWeights } = manifest;
  const counts = {};
  for (const scene of scenes) {
    assert.ok(categoryWeights[scene.category] > 0);
    counts[scene.category] = (counts[scene.category] || 0) + 1;
    assert.ok(scene.enabled && scene.duration >= 12000 && scene.duration <= 20000);
    assert.ok(animationPresets.includes(scene.animation));
    assert.ok(transitionPresets[scene.transition]);
    for (const file of [scene.source, scene.economy]) {
      const target = new URL(`../public${file}`, import.meta.url);
      assert.equal(readFileSync(target).toString('utf8', 8, 12), 'WEBP');
      assert.ok(statSync(target).size <= 200 * 1024);
    }
  }
  assert.deepEqual(counts, { club: 6, deck: 6, stack: 6, table: 6, player: 4, glass: 4 });
  assert.equal(new Set(scenes.map(scene => scene.id)).size, scenes.length);
});

test('weighted sequencing exhausts its bag before repeating and honors disabled categories', () => {
  const { scenes, categoryWeights } = manifest;
  const bag = shuffleScenes(scenes, categoryWeights, null, () => .5);
  assert.equal(bag.length, 32);
  assert.equal(new Set(bag.map(scene => scene.id)).size, 32);
  assert.equal(bag[0].id, 'club-main');
  assert.notEqual(shuffleScenes(scenes, categoryWeights, 'club-main', () => .5)[0].id, 'club-main');
  assert.ok(shuffleScenes(scenes, { ...categoryWeights, club: 0 }, null, () => .5).every(scene => scene.category !== 'club'));
  const limited = shuffleScenes([{ id: 'off', enabled: false, weight: 2, category: 'club' }, ...scenes], categoryWeights);
  assert.ok(!limited.find(scene => scene.id === 'off'));
});

test('reduced motion stops video and data saver uses compact art', () => {
  const still = manifest.scenes[0];
  assert.equal(selectMedia(still, false, true).image, still.source);
  assert.equal(selectMedia(still, true).image, still.economy);
  const video = { type: 'video', source: '/loop.webm', poster: '/poster.webp' };
  assert.deepEqual(selectMedia(video, false), { image: '/poster.webp', video: '/loop.webm' });
  for (const [economy, reduced] of [[true, false], [false, true]]) {
    assert.deepEqual(selectMedia(video, economy, reduced), { image: '/poster.webp', video: '' });
  }
});

test('a pasted invite resolves to a local route and drops URL parameters', () => {
  assert.equal(parseInvite(' ab12CD '), '#/table/AB12CD');
  assert.equal(parseInvite('#/table/a1B2c3'), '#/table/A1B2C3');
  assert.equal(parseInvite('https://example.test/preview#/tournament/z9y8x7?token=demo'), '#/tournament/Z9Y8X7');
  assert.equal(parseInvite('https://t.me/example?startapp=table_A1B2C3'), '#/table/A1B2C3');
  for (const bad of ['https://example.test/?startapp=table_A1B2C3', '', 'ABCDE', '#/room/ABC123', 'javascript:alert(1)', '#/table/abcdef/7']) {
    assert.equal(parseInvite(bad), null);
  }
});

test('graphics and new audio levels remain compatible with existing preferences', () => {
  assert.deepEqual(loadCinema({ getItem: () => '{invalid' }), defaultCinema);
  assert.deepEqual(normalizeCinema({ quality: 'wrong', intro: false, motion: false }), { ...defaultCinema, intro: false, motion: false });
  const audio = normalizeAudio({ gameVolume: .18, sfxMuted: true, cardsVolume: -.13,
    ambienceEnabled: true, ambienceVolume: .8, loungeEnabled: true, loungeVolume: 1.2 });
  assert.equal(audio.gameVolume, .18);
  assert.equal(audio.sfxMuted, true);
  assert.equal(audio.cardsVolume, 0);
  for (const retired of ['ambienceEnabled', 'ambienceVolume', 'loungeEnabled', 'loungeVolume']) {
    assert.equal(Object.hasOwn(audio, retired), false);
  }
});
