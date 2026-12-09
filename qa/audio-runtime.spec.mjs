import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { code, reviewAccount, reviewState, token } from './poker-review-fixtures.mjs';

const evidence = 'artifacts/poker-audio';
const stationName = 'CrashØut StatiØn';
const phone = { width: 360, height: 640 };
const track = (id, title, duration) => ({
  id, title, duration, creator: 'QA fixture', kind: 'interlude', sources: [{ type: 'audio/wav', url: `/qa-only/${id}.wav` }]
});
const manifest = {
  version: 1, defaultPlaylist: 'test',
  tracks: [track('signal-a', 'Fixture signal A', 1.7), track('signal-b', 'Fixture signal B', 4)],
  playlists: [{ id: 'test', title: 'QA only', tracks: ['signal-a', 'signal-b'] }]
};

function fixtureSignal(rate, seconds) {
  const samples = Math.round(rate * seconds);
  const result = Buffer.alloc(44 + samples * 2);
  result.write('RIFF'); result.writeUInt32LE(result.length - 8, 4); result.write('WAVEfmt ', 8);
  result.writeUInt32LE(16, 16); result.writeUInt16LE(1, 20); result.writeUInt16LE(1, 22);
  result.writeUInt32LE(rate, 24); result.writeUInt32LE(rate * 2, 28);
  result.writeUInt16LE(2, 32); result.writeUInt16LE(16, 34);
  result.write('data', 36); result.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) {
    const fade = Math.min(1, i / 200, (samples - i - 1) / 200);
    result.writeInt16LE(Math.round(750 * fade * Math.sin(i / rate * 220 * 2 * Math.PI)), 44 + i * 2);
  }
  return result;
}

async function provideSignal(route) {
  const data = fixtureSignal(16000, route.request().url().endsWith('signal-a.wav') ? 1.7 : 4);
  const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? '');
  const headers = { 'Accept-Ranges': 'bytes' };
  if (!range) return route.fulfill({ status: 200, contentType: 'audio/wav', headers, body: data });
  const start = Number(range[1]);
  const end = range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
  if (start > end) return route.fulfill({ status: 416, headers: { 'Content-Range': `bytes */${data.length}` } });
  return route.fulfill({ status: 206, contentType: 'audio/wav',
    headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${data.length}` }, body: data.subarray(start, end + 1) });
}

async function fixture(page, { catalog = false, denyOnce = false, initialMute = false } = {}) {
  const table = reviewState('hand', Date.now());
  await page.addInitScript(({ denyOnce, initialMute }) => {
    if (initialMute) localStorage.setItem('crashout_sfx_muted', '1');
    window.testAudio = { media: 0, mediaPlay: 0, sources: 0, webAudioMix: 0 };
    const OriginalAudio = window.Audio;
    window.Audio = function Audio(...args) {
      window.testAudio.media++;
      return new OriginalAudio(...args);
    };
    const nativePlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function play() {
      window.testAudio.mediaPlay++;
      if (denyOnce && window.testAudio.mediaPlay === 1) {
        return Promise.reject(new DOMException('Activation required', 'NotAllowedError'));
      }
      return nativePlay.call(this);
    };
    const nativeStart = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function start(...args) {
      window.testAudio.sources++;
      return nativeStart.apply(this, args);
    };
    const Context = window.AudioContext || window.webkitAudioContext;
    const nativeMix = Context.prototype.createMediaElementSource;
    Context.prototype.createMediaElementSource = function createMediaElementSource(...args) {
      window.testAudio.webAudioMix++;
      return nativeMix.apply(this, args);
    };
    window.qaSockets = [];
    window.WebSocket = class FixtureSocket {
      static OPEN = 1;
      readyState = 0;
      constructor() {
        window.qaSockets.push(this);
        setTimeout(() => {
          this.readyState = 1;
          this.onopen?.();
        }, 0);
      }
      send() {}
      close(code = 1006) { this.readyState = 3; this.onclose?.({ code }); }
    };
  }, { denyOnce, initialMute });
  await page.route('https://telegram.org/**', route => route.fulfill({ body: '' }));
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/me') return route.fulfill({ json: reviewAccount });
    if (path === '/api/hosted-games') return route.fulfill({ json: { games: [] } });
    if (path.startsWith(`/api/tables/${code}`)) return route.fulfill({ json: table });
    return route.fulfill({ status: 404, json: {} });
  });
  if (catalog) {
    await page.route('**/station/manifest.json', route => route.fulfill({ json: manifest }));
    await page.route('**/qa-only/*.wav', provideSignal);
  }
  return table;
}

async function capture(page, name) {
  await mkdir(evidence, { recursive: true });
  await page.screenshot({ path: `${evidence}/${name}.png`, animations: 'disabled' });
}

const stationDialog = page => page.getByRole('dialog', { name: stationName, exact: true });
const audioDialog = page => page.getByRole('dialog', { name: 'Audio settings', exact: true });

async function openStation(page) {
  await page.getByRole('button', { name: `Open ${stationName}`, exact: true }).click();
  await expect(stationDialog(page)).toBeVisible();
}

async function openSettings(page) {
  await page.getByRole('button', { name: 'Appearance', exact: true }).click();
  await page.getByRole('dialog', { name: 'Appearance', exact: true }).getByRole('button', { name: 'Audio settings', exact: true }).click();
  await expect(audioDialog(page)).toBeVisible();
}

test('empty station has disabled playback and compact access leaves active play unobstructed', async ({ page }) => {
  await page.setViewportSize(phone);
  await fixture(page);
  await page.goto(`/#/table/${code}?token=${token}`);
  const trigger = page.getByRole('button', { name: `Open ${stationName}` });
  await expect(trigger).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.ftp3Board .card')).toHaveCount(5);
  await expect(page.getByRole('button', { name: 'Call 440', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(page.locator('[data-bg-seat]')).toHaveCount(8);
  expect(await page.evaluate(() => window.testAudio.media)).toBe(0);
  await capture(page, 'mobile-table-station-dock');
  await openStation(page);
  await expect(stationDialog(page).getByText('No programming yet')).toBeVisible();
  await expect(stationDialog(page).getByRole('button', { name: 'Play station' })).toBeDisabled();
  await capture(page, 'mobile-empty-station');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(page.getByRole('button', { name: 'Call 440', exact: true })).toBeEnabled();
});

test('station playback requires a gesture and uses one player for ordered media and pause', async ({ page }) => {
  await fixture(page, { catalog: true, denyOnce: true });
  await page.goto('/');
  await openStation(page);
  const dialog = stationDialog(page);
  await expect(dialog.getByText('Fixture signal A')).toBeVisible();
  expect(await page.evaluate(() => window.testAudio.mediaPlay)).toBe(0);
  await dialog.getByRole('button', { name: 'Play station' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Playback needs a tap');
  await dialog.getByRole('button', { name: 'Play station' }).click();
  await expect(dialog.getByText('Now playing', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Fixture signal B')).toBeVisible({ timeout: 8000 });
  await expect(dialog.getByText('Now playing', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Pause station' }).click();
  await expect(dialog.getByText('Paused', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close audio controls' }).click();
  const dock = page.getByRole('group', { name: stationName, exact: true });
  await dock.getByRole('button', { name: 'Mute station', exact: true }).click();
  await expect(dock.getByRole('button', { name: 'Mute station', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.testAudio.media)).toBe(1);
  expect(await page.evaluate(() => window.testAudio.webAudioMix)).toBe(1);
});

test('audio settings persist independently through reload and interface skin changes', async ({ page }) => {
  await fixture(page, { catalog: true, initialMute: true });
  await page.goto('/');
  await openSettings(page);
  const panel = audioDialog(page);
  await expect(panel.getByRole('button', { name: 'Mute PØker SFX' })).toHaveAttribute('aria-pressed', 'true');
  await panel.getByRole('button', { name: 'Mute PØker SFX' }).click();
  await panel.getByRole('slider', { name: 'Gameplay SFX volume' }).fill('38');
  await panel.getByRole('slider', { name: 'Station volume' }).fill('71');
  await panel.getByRole('slider', { name: 'Interface SFX volume' }).fill('24');
  await panel.getByRole('slider', { name: 'Master volume' }).fill('52');
  await panel.getByLabel('SFX personality').selectOption('royalty');
  await panel.getByRole('checkbox', { name: 'Gameplay sound effects' }).uncheck();
  await panel.getByRole('button', { name: 'Mute station', exact: true }).click();
  await panel.getByRole('button', { name: 'Mute all audio' }).click();
  await capture(page, 'desktop-audio-settings');
  await panel.getByRole('button', { name: 'Close audio controls' }).click();
  await page.getByRole('button', { name: 'Appearance', exact: true }).click();
  const appearance = page.getByRole('dialog', { name: 'Appearance', exact: true });
  await appearance.getByRole('button', { name: /^Neon/ }).click();
  await appearance.getByRole('button', { name: 'Apply' }).click();
  expect(await page.evaluate(() => window.testAudio.mediaPlay)).toBe(0);
  await page.reload();
  await openSettings(page);
  await expect(panel.getByRole('slider', { name: 'Gameplay SFX volume' })).toHaveValue('38');
  await expect(panel.getByRole('slider', { name: 'Station volume' })).toHaveValue('71');
  await expect(panel.getByRole('slider', { name: 'Interface SFX volume' })).toHaveValue('24');
  await expect(panel.getByRole('slider', { name: 'Master volume' })).toHaveValue('52');
  await expect(panel.getByRole('checkbox', { name: 'Gameplay sound effects' })).not.toBeChecked();
  await expect(panel.getByLabel('SFX personality')).toHaveValue('royalty');
  await expect(panel.getByRole('button', { name: 'Mute station', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.getByRole('button', { name: 'Mute all audio' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.testAudio.mediaPlay)).toBe(0);
});

test('missing audio and an unavailable catalog report errors and offer recovery', async ({ page }) => {
  await fixture(page, { catalog: true });
  let catalogAvailable = false;
  await page.route('**/station/manifest.json', route => catalogAvailable
    ? route.fulfill({ json: manifest }) : route.fulfill({ status: 503, body: 'Unavailable in fixture' }));
  await page.route('**/qa-only/signal-a.wav', route => route.fulfill({ status: 404, body: 'Missing in fixture' }));
  await page.goto('/');
  await openStation(page);
  const dialog = stationDialog(page);
  await expect(dialog.getByRole('alert')).toContainText('catalog is unavailable');
  catalogAvailable = true;
  await dialog.getByRole('button', { name: 'Reload station' }).click();
  await dialog.getByRole('button', { name: 'Play station' }).click();
  await expect(dialog.getByRole('alert')).toContainText('could not be loaded');
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(dialog.getByText('Fixture signal B')).toBeVisible();
  await dialog.getByRole('button', { name: 'Play station' }).click();
  await expect(dialog.getByText('Now playing', { exact: true })).toBeVisible();
});

test('live effects play after activation and replaying the same actions after reconnect stays silent', async ({ page }) => {
  const table = await fixture(page);
  await page.goto(`/#/table/${code}?token=${token}`);
  const control = page.getByRole('button', { name: 'Appearance', exact: true });
  await expect(control).toBeVisible();
  expect(await page.evaluate(() => window.testAudio.sources)).toBe(0);
  await control.click();
  await page.getByRole('dialog', { name: 'Appearance', exact: true }).getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(() => page.evaluate(() => window.qaSockets.length)).toBe(1);
  table.turnDeadline = Date.now() + 20000;
  const send = state => page.evaluate(value => window.qaSockets.at(-1).onmessage({ data: JSON.stringify({ type: 'state', state: value }) }), state);
  await send(table);
  // Let the user-triggered interface sample clear before observing gameplay audio.
  await expect.poll(() => page.evaluate(() => window.testAudio.sources)).toBeGreaterThan(0);
  await page.waitForTimeout(250);
  const before = await page.evaluate(() => window.testAudio.sources);
  table.actionLog = [{ id: 'new-check', handNumber: table.handNumber, at: Date.now(), type: 'check' }];
  await send(table);
  await expect.poll(() => page.evaluate(() => window.testAudio.sources)).toBe(before + 1);
  await send(table);
  await page.evaluate(() => window.qaSockets.at(-1).close());
  await expect.poll(() => page.evaluate(() => window.qaSockets.length)).toBe(2);
  await send(table);
  await send(table);
  await page.waitForTimeout(240);
  expect(await page.evaluate(() => window.testAudio.sources)).toBe(before + 1);
  expect(await page.evaluate(() => window.testAudio.mediaPlay)).toBe(0);
});
