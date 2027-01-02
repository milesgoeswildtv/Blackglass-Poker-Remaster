import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { createTablePresentation, awardTotals } from '../src/audio/poker-cues.js';
import { loadAudioPreferences, audioPreferenceKey, masterLevel } from '../src/audio/preferences.js';
import { sampleCounts, samplePath, styles } from '../src/audio/sound-library.js';

const me = 'me';
const rival = 'other';
const preset = (overrides = {}) => ({
  handNumber: 3, started: true, street: 'preflop', board: [], bigBlind: 20,
  players: [{ id: me }, { id: rival }], actionLog: [], ...overrides
});
const action = (id, playerId, type) => ({ id, playerId, type, handNumber: 3 });

test('initial and resync snapshots seed unseen actions and boards silently', () => {
  const present = createTablePresentation();
  const first = action('check', me, 'check');
  const second = action('call', rival, 'call');
  const third = action('fold', me, 'fold');
  assert.equal(present(preset({ actionLog: [first] }), { live: true }), null);
  const board = { board: ['A', 'B', 'C'], street: 'flop', actionLog: [first, second] };
  assert.equal(present(preset(board), { live: false }), null);
  assert.deepEqual(present(preset(board), { live: true }), {
    actions: [], deal: false, boardFrom: 3, reveals: [], pots: []
  });
  const next = preset({ ...board, actionLog: [second, third] });
  assert.deepEqual(present(next, { live: true }).actions, [[me, third]]);
  assert.deepEqual(present(next, { live: true }).actions, []);
});

test('one displayed action per seat can sound and the rest of a batch is consumed', () => {
  const present = createTablePresentation();
  present(preset(), { live: false });
  const call = action('call', me, 'call');
  const raise = action('raise', me, 'raise');
  const fold = action('fold', rival, 'fold');
  const bookkeeping = action('time', rival, 'timebank');
  const next = preset({ actionLog: [call, raise, fold, bookkeeping] });
  assert.deepEqual(present(next, { live: true }).actions, [[me, raise], [rival, fold]]);
  assert.deepEqual(present(preset({ actionLog: [call] }), { live: true }).actions, []);
});

test('runout uses the actual board and actual pot winners, including odd chips', () => {
  const present = createTablePresentation();
  present(preset(), { live: false });
  const open = preset({ handNumber: 4 });
  assert.equal(present(open, { live: true }).deal, true);
  const pots = [{ amount: 121, winnerIds: [me, rival] }, { amount: 85, winnerIds: [rival] }];
  const revealed = [{ playerId: rival }];
  const state = { ...open, street: 'showdown', board: ['A','B','C','D','E'],
    lastResult: { handNumber: 4, revealed, pots, returns: [{ playerId: me, amount: 30 }] }
  };
  const step = present(state, { live: true });
  assert.equal(step.boardFrom, 0);
  assert.deepEqual(step.reveals, revealed);
  assert.deepEqual(step.pots, pots);
  assert.deepEqual([...awardTotals(state.lastResult)], [[me, 61], [rival, 145]]);
  assert.deepEqual(present(state, { live: true }).pots, []);
  assert.deepEqual(present(state, { live: true }).reveals, []);
  const voluntary = { playerId: me };
  assert.deepEqual(present({ ...state, lastResult: { ...state.lastResult, revealed: [...revealed, voluntary] } },
    { live: true }).reveals, [voluntary]);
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

test('all active table and interface samples are packaged', async () => {
  assert.equal(Object.keys(styles).length, 6);
  await Promise.all(Object.entries(sampleCounts).flatMap(([cue, count]) =>
    Array.from({ length: count }, (_, i) => stat(new URL(`../public${samplePath(cue, i + 1)}`, import.meta.url))
      .then(file => assert.ok(file.size > 400, `Missing sound for ${cue}`)))));
});
