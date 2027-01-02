import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStation, parseManifest } from '../packages/crashout-station/index.js';

const base = 'https://radio.example/library/manifest.json';
const track = (id, extra = {}) => ({ id, title: id, sources: [{ url: id + '.mp3', type: 'audio/mpeg' }], ...extra });
const content = {
  version: 1, defaultPlaylist: 'main',
  tracks: [track('intro', { kind: 'announcement', creator: 'Test author', duration: 12, artwork: 'cover.webp' }),
    track('private', { enabled: false }), track('cue', { kind: 'interlude' })],
  playlists: [{ id: 'main', title: 'Test order', tracks: ['intro', 'private', 'cue'] }]
};

class Media extends EventTarget {
  paused = true;
  ended = false;
  src = '';
  currentTime = 0;
  duration = 12;
  playCount = 0;
  failures = [];
  error = null;
  volume = 1;
  muted = false;

  canPlayType() { return 'maybe'; }
  load() {}
  removeAttribute(name) { if (name === 'src') this.src = ''; }
  play() {
    this.playCount++;
    const failure = this.failures.shift();
    if (failure) return Promise.reject(failure);
    this.paused = false;
    this.error = null;
    this.ended = false;
    this.dispatchEvent(new Event('playing'));
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  }
  fail() {
    this.error = { code: 4 };
    this.dispatchEvent(new Event('error'));
  }
  end() {
    this.ended = true;
    this.paused = true;
    this.dispatchEvent(new Event('ended'));
  }
}

function fakeStation({ library = content, saved = null } = {}) {
  const media = new Media();
  let read = saved;
  let instances = 0;
  const options = {
    manifestUrl: base,
    fetcher: async () => ({ ok: true, url: base, json: async () => library }),
    createMedia: () => { instances++; return media; },
    preferenceAdapter: { read: () => read, write: value => { read = value; } }
  };
  return { station: createStation(options), media, options, count: () => instances, saved: () => read };
}

test('station catalog validates version, URLs, ordering, disabled media and metadata', () => {
  const catalog = parseManifest(content, base);
  assert.deepEqual(catalog.playlists[0].tracks.map(item => item.id), ['intro', 'cue']);
  assert.equal(catalog.playlists[0].tracks[0].artwork, 'https://radio.example/library/cover.webp');
  assert.equal(catalog.playlists[0].tracks[0].creator, 'Test author');
  assert.equal(catalog.playlists[0].tracks[0].duration, 12);
  assert.throws(() => parseManifest({ ...content, version: 5 }, base), /version 1/);
  assert.throws(() => parseManifest({ ...content, tracks: [track('a', { sources: [{ url: 'javascript:bad', type: 'audio/mpeg' }] })] }, base), /HTTPS/);
  assert.throws(() => parseManifest({ ...content, tracks: [track('a')] }, base), /unknown track/);
});

test('the player creates one media element only on Play and advances in playlist order', async () => {
  const { station, media, count } = fakeStation();
  await station.load();
  assert.equal(station.getSnapshot().status, 'ready');
  assert.equal(count(), 0);
  assert.equal(station.play(), true);
  assert.equal(station.getSnapshot().status, 'playing');
  assert.equal(count(), 1);
  assert.equal(media.playCount, 1);
  station.play();
  assert.equal(media.playCount, 1);
  media.end();
  assert.equal(station.getSnapshot().track.id, 'cue');
  assert.equal(station.getSnapshot().status, 'playing');
  media.end();
  assert.equal(station.getSnapshot().track.id, 'intro');
  station.setPreferences({ enabled: false });
  assert.equal(media.paused, true);
  assert.equal(station.play(), false);
  station.setPreferences({ enabled: true });
  assert.equal(media.paused, true);
  station.destroy();
});

test('volume and mute persist independently from the host mix without autoplay on reload', async () => {
  const f = fakeStation();
  await f.station.load();
  f.station.setPreferences({ volume: .7, muted: true });
  f.station.setMix({ master: .4, duck: .75 });
  f.station.play();
  assert.equal(f.media.muted, true);
  f.station.setPreferences({ muted: false });
  assert.equal(f.media.muted, false);
  assert.ok(Math.abs(f.media.volume - .21) < .001);
  assert.equal(f.saved().volume, .7);
  const another = createStation(f.options);
  await another.load();
  assert.equal(another.getSnapshot().preferences.volume, .7);
  assert.equal(another.getSnapshot().status, 'ready');
  assert.equal(f.media.playCount, 1);
  another.destroy();
  f.station.destroy();
});

test('empty catalogs, denied autoplay and failed media have recoverable states', async () => {
  const empty = fakeStation({ library: { version: 1, tracks: [], playlists: [] } });
  await empty.station.load();
  assert.equal(empty.station.getSnapshot().status, 'empty');
  assert.equal(empty.station.play(), false);
  assert.equal(empty.count(), 0);
  empty.station.destroy();

  const { station, media } = fakeStation();
  await station.load();
  media.failures.push(new DOMException('User activation required', 'NotAllowedError'));
  station.play();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(station.getSnapshot().status, 'blocked');
  station.play();
  assert.equal(station.getSnapshot().status, 'playing');
  media.fail();
  await Promise.resolve();
  assert.equal(station.getSnapshot().status, 'error');
  assert.match(station.getSnapshot().error, /Retry/);
  station.play();
  assert.equal(station.getSnapshot().status, 'playing');
  station.destroy();
});

test('catalog requests can be retried and published alternative audio sources recover', async () => {
  const accent = track('intro', { sources: [{ url: 'intro.aac', type: 'audio/aac' }, { url: 'intro.mp3', type: 'audio/mpeg' }] });
  const fixture = { ...content, tracks: [accent, ...content.tracks.slice(1)] };
  const media = new Media();
  let available = false;
  const station = createStation({ manifestUrl: base, createMedia: () => media, preferenceAdapter: { read: () => null },
    fetcher: async () => available ? { ok: true, json: async () => fixture } : { ok: false } });
  await station.load();
  assert.equal(station.getSnapshot().status, 'error');
  available = true;
  await station.load();
  assert.equal(station.getSnapshot().status, 'ready');
  station.play();
  assert.match(media.src, /intro\.aac$/);
  media.fail();
  await Promise.resolve();
  assert.match(media.src, /intro\.mp3$/);
  assert.equal(station.getSnapshot().status, 'playing');
  station.destroy();
});

test('host default applies to fresh sessions and playlist choice keeps playback intent', async () => {
  const library = { ...content, playlists: [...content.playlists, { id: 'other', title: 'Other', tracks: ['cue'] }] };
  const f = fakeStation({ library });
  const station = createStation({ ...f.options, defaultPlaylistId: 'other' });
  await station.load();
  assert.equal(station.getSnapshot().playlistId, 'other');
  station.play();
  station.setPlaylist('main');
  station.setPlaylist('other');
  station.setPlaylist('main');
  assert.equal(station.getSnapshot().playlistId, 'main');
  assert.equal(station.getSnapshot().track.id, 'intro');
  assert.equal(f.media.paused, false);
  assert.equal(f.count(), 1);
  station.previous();
  assert.equal(station.getSnapshot().track.id, 'cue');
  station.pause();
  station.setPlaylist('other');
  assert.equal(station.getSnapshot().status, 'paused');
  assert.equal(f.media.paused, true);
  const next = createStation({ ...f.options, defaultPlaylistId: 'main' });
  await next.load();
  assert.equal(next.getSnapshot().playlistId, 'other');
  assert.equal(next.getSnapshot().status, 'ready');
  station.destroy();
  next.destroy();
});
