import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { createPokerCueStream } from '../src/audio/poker-cues.js';
import { loadAudioPreferences, audioPreferenceKey, masterLevel } from '../src/audio/preferences.js';
import { sampleCounts, styles } from '../src/audio/sound-library.js';

const me = 'me';
const rival = 'other';
const now = 1_000_000;
const preset = (overrides = {}) => ({
  handNumber: 3, started: true, street: 'preflop', board: [], bigBlind: 20, turnDeadline: now + 10000,
  players: [{ id: me, turn: false }, { id: rival, turn: true }], actionLog: [], ...overrides
});
const cueNames = events => events.map(({ cue }) => cue);

test('initial, resync and stale snapshots do not replay gameplay effects', () => {
  const stream = createPokerCueStream();
  const action = { id: 'action', type: 'check', handNumber: 3, at: now };
  assert.deepEqual(stream.accept(preset({ actionLog: [action] }), { live: true, playerId: me, now }), []);
  const call = { id: 'call', type: 'call', handNumber: 3, at: now };
  const board = { board: ['x','x','x'], street: 'flop', actionLog: [action, call] };
  assert.deepEqual(stream.accept(preset(board), { live: false, playerId: me, now }), []);
  assert.deepEqual(stream.accept(preset(board), { live: true, playerId: me, now }), []);
  assert.deepEqual(stream.accept(preset(), { live: true, playerId: me, now }), []);
  const fold = { id: 'fold', type: 'fold', handNumber: 3, at: now };
  const next = preset({ ...board, actionLog: [call, fold] });
  assert.deepEqual(cueNames(stream.accept(next, { live: true, playerId: me, now })), ['fold']);
  assert.deepEqual(stream.accept(next, { live: true, playerId: me, now }), []);
});

test('a live hand cues deal, rule-driven board releases and tied pots once', () => {
  const stream = createPokerCueStream();
  stream.accept(preset(), { live: false, playerId: me, now });
  const open = preset({ handNumber: 4 });
  assert.deepEqual(cueNames(stream.accept(open, { live: true, playerId: me, now })), ['chips', 'deal']);
  const settled = { ...open, street: 'showdown', board: ['x','x','x','x','x'], lastResult: {
    handNumber: 4, revealed: [{ id: me }], settledPot: 1540, pots: [{ winnerIds: [me, rival] }], awards: [{ playerId: me }]
  } };
  assert.deepEqual(cueNames(stream.accept(settled, { live: true, playerId: me, now })),
    ['flop', 'flip', 'flip', 'showdown', 'collect', 'split']);
  assert.deepEqual(stream.accept(settled, { live: true, playerId: me, now }), []);
});

test('turn and low time notifications only target the local player and warn once', () => {
  const stream = createPokerCueStream();
  stream.accept(preset(), { live: false, playerId: me, now });
  assert.equal(stream.warn(preset(), me, now + 4000), false);
  const hero = preset({ players: [{ id: me, turn: true }, { id: rival, turn: false }] });
  assert.deepEqual(cueNames(stream.accept(hero, { live: true, playerId: me, now })), ['turn']);
  assert.equal(stream.warn(hero, me, now + 3900), true);
  const timeBank = { ...hero, turnDeadline: now + 26000 };
  assert.deepEqual(stream.accept(timeBank, { live: true, playerId: me, now }), []);
  assert.equal(stream.warn(timeBank, me, now + 20000), false);
  assert.deepEqual(stream.accept(timeBank, { live: false, playerId: me, now }), []);
  assert.equal(stream.warn(timeBank, me, now + 21000), false);
});

test('legacy table volume and mute migrate to SFX preferences without muting master or station', () => {
  const map = new Map([['crashout_sfx_volume', '0.41'], ['crashout_sfx_muted', '1']]);
  const storage = { getItem: key => map.get(key) ?? null };
  const migrated = loadAudioPreferences(storage);
  assert.equal(migrated.gameVolume, .41);
  assert.equal(migrated.sfxMuted, true);
  assert.ok(masterLevel(migrated) > 0);
  map.set(audioPreferenceKey, JSON.stringify({ ...migrated, gameVolume: .26, interfaceVolume: .69, style: 'royalty' }));
  const current = loadAudioPreferences(storage);
  assert.equal(current.gameVolume, .26);
  assert.equal(current.interfaceVolume, .69);
  assert.equal(current.style, 'royalty');
});

test('all licensed-original SFX variants and six personality accents are packaged', async () => {
  assert.equal(Object.keys(styles).length, 6);
  await Promise.all(Object.entries(sampleCounts).flatMap(([cue, count]) =>
    Array.from({ length: count }, (_, i) => stat(new URL(`../public/assets/poker-foley/${cue}-${i + 1}.mp3`, import.meta.url))
      .then(file => assert.ok(file.size > 400, `Missing sound for ${cue}`)))));
});
