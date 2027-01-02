import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { code, reviewAccount, reviewState, token } from './poker-review-fixtures.mjs';

const evidence = 'artifacts/poker-audio';
const stationName = 'CrashØut FM';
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
  const headers = { 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' };
  if (!range) return route.fulfill({ status: 200, contentType: 'audio/wav', headers, body: data });
  const start = Number(range[1]);
  const end = range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
  if (start > end) return route.fulfill({ status: 416, headers: { 'Content-Range': `bytes */${data.length}` } });
  return route.fulfill({ status: 206, contentType: 'audio/wav',
    headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${data.length}` }, body: data.subarray(start, end + 1) });
}

async function fixture(page, { catalog = false, denyOnce = false, initialMute = false, hostedCatalog = false } = {}) {
  const table = reviewState('hand', Date.now());
  await page.addInitScript(({ denyOnce, initialMute }) => {
    if (initialMute) localStorage.setItem('crashout_sfx_muted', '1');
    window.testAudio = { media: 0, mediaPlay: 0, sources: 0, webAudioMix: 0, ui: [], table: [], contacts: [] };
    const OriginalAudio = window.Audio;
    window.Audio = function Audio(...args) {
      window.testAudio.media++;
      const media = new OriginalAudio(...args);
      window.testAudio.element = media;
      return media;
    };
    const nativePlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function play() {
      window.testAudio.mediaPlay++;
      if (denyOnce && window.testAudio.mediaPlay === 1) {
        return Promise.reject(new DOMException('Activation required', 'NotAllowedError'));
      }
      return nativePlay.call(this);
    };
    const urls = new WeakMap(), buffers = new WeakMap();
    const read = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = async function(...args) {
      const bytes = await read.apply(this, args);
      urls.set(bytes, this.url);
      return bytes;
    };
    for (const context of [window.AudioContext, window.OfflineAudioContext].filter(Boolean)) {
      const decode = context.prototype.decodeAudioData;
      context.prototype.decodeAudioData = async function(bytes, ...args) {
        const buffer = await decode.call(this, bytes, ...args);
        buffers.set(buffer, urls.get(bytes));
        return buffer;
      };
    }
    const animate = Element.prototype.animate;
    Element.prototype.animate = function(...args) {
      const animation = animate.apply(this, args);
      const label = this.matches('.bgFlyingPiece--chip') ? 'chip' : this.closest('.ftp3Board') ? 'board' : null;
      if (label) animation.finished.then(() => {
        window.testAudio.contacts.push({ label, time: performance.now() });
      }, () => {});
      return animation;
    };
    const nativeStart = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function start(...args) {
      window.testAudio.sources++;
      const url = buffers.get(this.buffer);
      if (url?.includes('/poker-foley/interface/')) window.testAudio.ui.push(
        url.split('/').at(-1).replace(/-\d+\.mp3$/, '')
      );
      if (url?.includes('/poker-foley/table/')) window.testAudio.table.push({
        cue: url.split('/').at(-1).replace(/-\d+\.mp3$/, ''), time: performance.now(),
        check: Array.from(document.querySelectorAll('[data-bg-action]')).some(node => node.textContent === 'Check')
      });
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
  if (!hostedCatalog) {
    await page.route('**/station/manifest.json', route => route.fulfill({
      json: catalog ? manifest : { version: 1, tracks: [], playlists: [] },
      headers: { 'Access-Control-Allow-Origin': '*' }
    }));
  }
  if (catalog) await page.route('**/qa-only/*.wav', provideSignal);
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

test('FM starts on a lobby gesture and respects pause across later interactions', async ({ page }) => {
  await fixture(page, { catalog: true });
  await page.goto('/');
  await openStation(page);
  const dialog = stationDialog(page);
  await expect(dialog.getByText('Fixture signal A')).toBeVisible();
  expect(await page.evaluate(() => window.testAudio.mediaPlay)).toBe(0);
  await dialog.getByRole('button', { name: 'Close audio controls' }).click();
  expect(await page.evaluate(() => window.testAudio.mediaPlay)).toBe(0);
  await page.locator('#cinema-home-title').click();
  await openStation(page);
  await expect(dialog.getByText('Now playing', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Pause station' }).click();
  const playCalls = await page.evaluate(() => window.testAudio.mediaPlay);
  await dialog.getByRole('button', { name: 'Close audio controls' }).click();
  await page.locator('#cinema-home-title').click();
  await openStation(page);
  await expect(dialog.getByText('Paused', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.testAudio.mediaPlay)).toBe(playCalls);
});

test('audio settings persist independently through reload and interface skin changes', async ({ page }) => {
  await fixture(page, { catalog: true, initialMute: true });
  await page.goto('/');
  await openSettings(page);
  const panel = audioDialog(page);
  await expect(panel.getByRole('button', { name: 'Mute PØker SFX' })).toHaveAttribute('aria-pressed', 'true');
  await panel.getByRole('button', { name: 'Mute PØker SFX' }).click();
  await panel.getByRole('slider', { name: 'SFX volume' }).fill('38');
  await panel.getByRole('slider', { name: 'Station volume' }).fill('71');
  await panel.getByRole('slider', { name: 'Interface SFX level' }).fill('24');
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
  await page.reload();
  await openSettings(page);
  await expect(panel.getByRole('slider', { name: 'SFX volume' })).toHaveValue('38');
  await expect(panel.getByRole('slider', { name: 'Station volume' })).toHaveValue('71');
  await expect(panel.getByRole('slider', { name: 'Interface SFX level' })).toHaveValue('24');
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
    ? route.fulfill({ json: manifest, headers: { 'Access-Control-Allow-Origin': '*' } }) : route.fulfill({ status: 503, body: 'Unavailable in fixture' }));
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
  await expect(dialog.getByText('Now playing', { exact: true })).toBeVisible();
});

const send = (page, state) => page.evaluate(value => window.qaSockets.at(-1).onmessage({
  data: JSON.stringify({ type: 'state', state: value })
}), state);
const played = page => page.evaluate(() => window.testAudio.table.map(event => event.cue));
const action = (state, id, player, type) => ({
  id, playerId: player.id, type, handNumber: state.handNumber, street: state.street
});

async function openFelt(page, table, unlock = true) {
  await page.goto(`/#/table/${code}?token=${token}`);
  await expect(page.locator('.ftp3Stage')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.qaSockets.at(-1)?.readyState)).toBe(1);
  await send(page, table);
  if (unlock) {
    const loaded = page.waitForResponse(response => response.url().includes('/poker-foley/table/raise-1.mp3'));
    await page.keyboard.press('Shift');
    await loaded;
  }
}

test('a local action waits for acceptance, reaches the chip contact, and plays once across POST and WebSocket', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const table = await fixture(page);
  table.tableRevision = 1;
  const hero = table.players[0];
  await openFelt(page, table);
  let accept;
  const server = new Promise(resolve => { accept = resolve; });
  let request;
  await page.route(`**/api/tables/${code}/action`, async route => {
    if (route.request().postDataJSON().type !== 'call') return route.fallback();
    request = route;
    await server;
  });
  await page.getByRole('button', { name: /^Call / }).click();
  await expect.poll(() => Boolean(request)).toBe(true);
  expect(await played(page)).toEqual([]);
  const confirmed = { ...table, tableRevision: 2, actionLog: [action(table, 'hero-call', hero, 'call')],
    players: table.players.map((player, i) => i === 0 ? { ...player, bet: 480, chips: 2020, turn: false } :
      i === 1 ? { ...player, turn: true } : player) };
  await request.fulfill({ json: confirmed });
  accept();
  await expect(page.locator('.bgFlyingPiece--chip')).toHaveCount(1);
  expect(await played(page)).toEqual([]);
  await send(page, confirmed);
  await send(page, table); // A belated older HTTP/WS state cannot undo the call.
  await expect.poll(() => played(page)).toEqual(['call']);
  const [contact, source] = await page.evaluate(() => [window.testAudio.contacts[0], window.testAudio.table[0]]);
  expect(source.time - contact.time).toBeGreaterThanOrEqual(0);
  expect(source.time - contact.time).toBeLessThan(35);
  await expect(page.locator('.bgHeroBet')).toContainText('480');
  await page.waitForTimeout(280);
  expect(await played(page)).toEqual(['call']);
});

test('animated runout reveals separate streets, then real cards, split and side awards', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const table = await fixture(page);
  Object.assign(table, { tableRevision: 1, board: [], street: 'preflop' });
  await openFelt(page, table);
  const result = reviewState('showdown');
  result.tableRevision = 2;
  result.actionLog = [action(table, 'shove', table.players[3], 'allin')];
  await send(page, result);
  await expect(page.locator('.ftp3Stage')).toHaveAttribute('data-street', 'showdown');
  const river = page.locator('.ftp3Board .card').last();
  expect(await river.evaluate(element => Number(getComputedStyle(element).opacity))).toBe(0);
  await expect.poll(() => played(page)).toEqual(['allin', 'flop', 'flip', 'flip', 'showdown', 'split', 'win']);
  await expect(river).toHaveCSS('opacity', '1');
  await expect(page.locator('.ftp3SidePots')).toContainText('MAIN · SPLIT');
  await expect(page.locator('.ftp3SidePots')).toContainText('SIDE 1');
  await send(page, result);
  await page.waitForTimeout(280);
  expect(await played(page)).toHaveLength(7);
});

test('rapid remote checks in reduced motion sound at their labels and reconnect seeds silently', async ({ page }) => {
  const table = await fixture(page);
  Object.assign(table, { tableRevision: 1, street: 'flop', board: table.board.slice(0, 3) });
  await openFelt(page, table);
  const first = action(table, 'check-a', table.players[1], 'check');
  const second = action(table, 'check-b', table.players[4], 'check');
  const checked = { ...table, tableRevision: 2, actionLog: [first] };
  await send(page, checked);
  await expect.poll(() => played(page)).toEqual(['check']);
  await send(page, { ...checked, tableRevision: 3, actionLog: [first, second] });
  await expect.poll(() => played(page)).toEqual(['check', 'check']);
  expect(await page.evaluate(() => window.testAudio.table.every(event => event.check))).toBe(true);
  await expect(page.locator('.bgFlyingPiece')).toHaveCount(0);
  await page.evaluate(() => window.qaSockets.at(-1).close());
  await expect.poll(() => page.evaluate(() => window.qaSockets.length)).toBe(2);
  const settled = { ...reviewState('showdown'), tableRevision: 4 };
  await send(page, settled);
  await send(page, settled);
  await expect(page.locator('.ftp3Board .card')).toHaveCount(5);
  await page.waitForTimeout(260);
  expect(await played(page)).toEqual(['check', 'check']);
});

test('touch unlock discards past cues, uncontested payout skips reveal, and background cancels pending motion', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: phone, isMobile: true, hasTouch: true, reducedMotion: 'no-preference' });
  try {
    const table = await fixture(page);
    table.tableRevision = 1;
    await openFelt(page, table, false);
    const first = action(table, 'before-unlock', table.players[1], 'check');
    await send(page, { ...table, tableRevision: 2, actionLog: [first] });
    await expect(page.locator('[data-bg-action="before-unlock"]')).toBeVisible();
    expect(await played(page)).toEqual([]);
    const loaded = page.waitForResponse(response => response.url().includes('/poker-foley/table/win-1.mp3'));
    await page.touchscreen.tap(170, 80);
    await loaded;
    expect(await played(page)).toEqual([]);
    const fold = action(table, 'fold', table.players[1], 'fold');
    const result = { ...table, tableRevision: 3, actionLog: [first, fold], street: 'showdown', lastResult: {
      pots: [{ amount: 120, winnerIds: [table.players[2].id] }], uncontested: true, revealed: []
    }, players: table.players.map((player, index) => index === 1 ? { ...player, folded: true } : player) };
    await send(page, result);
    await expect.poll(() => played(page)).toEqual(['fold', 'win']);
    const next = { ...table, handNumber: table.handNumber + 1, tableRevision: 4, street: 'preflop', board: [], actionLog: [] };
    await send(page, next);
    await expect(page.locator('.bgFlyingPiece--card')).toHaveCount(16);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page.locator('.bgFlyingPiece')).toHaveCount(0);
    await page.evaluate(() => {
      delete document.visibilityState;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await send(page, { ...next, tableRevision: 5 });
    await page.waitForTimeout(450);
    expect(await played(page)).toEqual(['fold', 'win']);
  } finally {
    await page.close();
  }
});

test('moving to another table cancels an in-flight chip cue', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const table = await fixture(page);
  table.tableRevision = 1;
  await openFelt(page, table);
  const newCode = 'QA2NEW';
  const other = { ...reviewState('showdown'), code: newCode, tableRevision: 1 };
  await page.route(`**/api/tables/${newCode}**`, route => route.fulfill({ json: other }));
  const next = { ...table, tableRevision: 2,
    actionLog: [action(table, 'remote-shove', table.players[3], 'allin')] };
  // Switch the hash in the same frame that presents the accepted action.
  await page.evaluate(({ next, newCode, token }) => {
    const observer = new MutationObserver(() => {
      if (document.querySelector('.bgFlyingPiece--chip')) {
        observer.disconnect();
        location.hash = `#/table/${newCode}?token=${token}`;
      }
    });
    observer.observe(document.querySelector('main'), { childList: true, subtree: true });
    window.qaSockets.at(-1).onmessage({ data: JSON.stringify({ type: 'state', state: next }) });
  }, { next, newCode, token });
  await expect(page.locator('.ftp3HeaderBrand')).toContainText(newCode);
  await expect(page.locator('.ftp3Stage')).toHaveAttribute('data-street', 'showdown');
  await page.waitForTimeout(450);
  expect(await played(page)).toEqual([]);
});

test('hosted FM plays both playlists and holds position from lobby to table with SFX independent', async ({ page }, info) => {
  test.skip(!process.env.FM_VERIFY_HOSTED, 'Run with FM_VERIFY_HOSTED=1 to use the real hosted MP3s.');
  if (info.project.use.browserName === 'webkit') await page.setViewportSize({ width: 390, height: 844 });
  const table = await fixture(page, { hostedCatalog: true });
  await page.goto('/');
  await openStation(page);
  const dialog = stationDialog(page);
  const track = dialog.locator('.stationMetadata h3');
  const radio = title => dialog.getByRole('radio', { name: title, exact: true });
  const media = () => page.evaluate(() => ({
    count: window.testAudio.media, src: window.testAudio.element?.currentSrc,
    time: window.testAudio.element?.currentTime, paused: window.testAudio.element?.paused,
    muted: window.testAudio.element?.muted
  }));
  async function confirmPlaying(title) {
    await expect(track).toHaveText(title);
    await expect(dialog.getByRole('status')).toHaveText('Now playing');
    await expect.poll(async () => (await media()).time).toBeGreaterThan(0);
  }
  await expect(radio('FØlded')).toBeChecked();
  await expect(track).toHaveText('PØCKET ACES');
  expect((await media()).count).toBe(0);
  await radio('CrashØut NetwØrk').check();
  await expect(track).toHaveText('BØØTLEG BITCH');
  await radio('FØlded').check();
  await expect(track).toHaveText('PØCKET ACES');
  expect((await media()).count).toBe(0);
  await dialog.getByRole('button', { name: 'Play station' }).click();
  await confirmPlaying('PØCKET ACES');
  for (const title of ['RAISE IT', 'RENT ØN RIVER', 'UNDER THE FELT']) {
    await dialog.getByRole('button', { name: 'Next', exact: true }).click();
    await confirmPlaying(title);
  }
  await radio('CrashØut NetwØrk').check();
  await confirmPlaying('BØØTLEG BITCH');
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await confirmPlaying('TIME HØP');
  await radio('FØlded').check();
  await confirmPlaying('PØCKET ACES');
  await dialog.getByRole('button', { name: 'Pause station' }).click();
  for (const [playlist, title] of [['CrashØut NetwØrk', 'BØØTLEG BITCH'], ['FØlded', 'PØCKET ACES']]) {
    await radio(playlist).check();
    await expect(track).toHaveText(title);
    await expect(dialog.getByRole('status')).toHaveText('Paused');
    expect((await media()).paused).toBe(true);
  }
  await dialog.getByRole('button', { name: 'Play station' }).click();
  await confirmPlaying('PØCKET ACES');
  const before = await media();
  await dialog.getByRole('button', { name: 'Close audio controls' }).click();
  await page.evaluate(({ code, token }) => { location.hash = `#/table/${code}?token=${token}`; }, { code, token });
  await expect(page.locator('.ftp3Stage')).toBeVisible();
  await openStation(page);
  await expect(track).toHaveText('PØCKET ACES');
  const after = await media();
  expect(after.src).toBe(before.src);
  expect(after.time).toBeGreaterThanOrEqual(before.time);
  expect(after.count).toBe(1);
  await dialog.getByRole('button', { name: 'Mute station', exact: true }).click();
  expect((await media()).muted).toBe(true);
  await dialog.getByRole('button', { name: 'Close audio controls' }).click();
  await send(page, table);
  await expect.poll(() => page.evaluate(() => window.testAudio.element.currentTime)).toBeGreaterThan(after.time);
  const checked = { ...table, actionLog: [action(table, 'fm-check', table.players[1], 'check')] };
  await send(page, checked);
  await expect.poll(() => played(page)).toContain('check');
});

const interfacePlayed = page => page.evaluate(() => window.testAudio.ui);

test('room browser is quiet during input and a seat confirms only on displayed acceptance', async ({ browser, baseURL }, info) => {
  const touch = info.project.use.browserName === 'webkit';
  const page = await browser.newPage({ baseURL, viewport: touch ? phone : { width: 1280, height: 800 }, hasTouch: touch });
  try {
    const table = await fixture(page);
    const room = reviewState('room');
    Object.assign(room, { players: table.players.slice(1, 2), tableRevision: 1 });
    const seated = { ...room, tableRevision: 2, players: [table.players[0], ...room.players] };
    let accepted = false, joins = 0;
    let allowJoin;
    const pending = new Promise(resolve => { allowJoin = resolve; });
    await page.route(`**/api/tables/${code}/**`, async route => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/entry')) return route.fulfill({ json: { table: { code } } });
      if (path.endsWith('/recover')) return route.fulfill({ status: 404, json: {} });
      if (path.endsWith('/join')) {
        if (++joins === 1) {
          await pending;
          return route.fulfill({ status: 409, json: { error: 'Seat unavailable. Try again.' } });
        }
        accepted = true;
        return route.fulfill({ json: { code, token } });
      }
      return route.fulfill({ json: seated });
    });
    await page.route(new RegExp(`/api/tables/${code}(?:\\?|$)`), route =>
      route.fulfill({ json: accepted ? seated : room }));
    await page.goto('/');
    const browserButton = page.getByRole('button', { name: 'Join table', exact: true });
    if (touch) await browserButton.tap();
    else { await browserButton.focus(); await page.keyboard.press('Enter'); }
    const listing = page.getByRole('dialog', { name: 'Find an open seat.' });
    await expect(listing).toBeVisible();
    await expect.poll(() => interfacePlayed(page)).toEqual(['panel']);
    const invite = listing.getByRole('textbox', { name: 'Invitation code or link' });
    await invite.fill(code);
    await invite.focus();
    await page.keyboard.press('Tab');
    expect(await interfacePlayed(page)).toEqual(['panel']);
    await listing.getByRole('button', { name: 'Find table' }).click();
    const takeSeat = page.getByRole('button', { name: 'Take a Seat' });
    await takeSeat.click();
    await expect(page.getByRole('button', { name: 'Joining…' })).toBeDisabled();
    expect(await interfacePlayed(page)).toEqual(['panel']);
    allowJoin();
    await expect(page.getByRole('alert')).toContainText('Seat unavailable');
    await expect.poll(() => interfacePlayed(page)).toEqual(['panel', 'reject']);
    await takeSeat.click();
    await expect(page.locator('.pregameRoom')).toBeVisible();
    await expect.poll(() => interfacePlayed(page)).toEqual(['panel', 'reject', 'confirm']);
    await send(page, seated);
    await send(page, seated);
    await page.waitForTimeout(150);
    expect(await interfacePlayed(page)).toEqual(['panel', 'reject', 'confirm']);
    expect(joins).toBe(2);
  } finally {
    await page.close();
  }
});

test('live room readiness cues once and reconnect establishes readiness silently', async ({ page }) => {
  const table = await fixture(page);
  const waiting = { ...reviewState('room'), tableRevision: 1, players: [table.players[0]] };
  await page.route(new RegExp(`/api/tables/${code}(?:\\?|$)`), route => route.fulfill({ json: waiting }));
  await openFelt(page, waiting);
  const ready = { ...waiting, tableRevision: 2, players: [table.players[0], table.players[1]] };
  await send(page, ready);
  await expect(page.getByRole('heading', { name: 'THE TABLE IS READY.' })).toBeVisible();
  await expect.poll(() => interfacePlayed(page)).toEqual(['ready']);
  await send(page, ready);
  await page.evaluate(() => window.qaSockets.at(-1).close());
  await expect.poll(() => page.evaluate(() => window.qaSockets.length)).toBe(2);
  await send(page, { ...ready, tableRevision: 3 });
  await send(page, { ...ready, tableRevision: 4 });
  await page.waitForTimeout(200);
  expect(await interfacePlayed(page)).toEqual(['ready']);
});

test('tournament registration and provisioning have separate confirmed cues', async ({ page }) => {
  const table = await fixture(page);
  const hero = table.players[0];
  let registered = false, provisioned = false;
  const event = () => ({ status: provisioned ? 'running' : 'lobby', players: [hero],
    tables: [{ tableNumber: 1, playerIds: [hero.id] }], fieldRemaining: 8 });
  await page.route(`**/api/tournaments/${code}**`, async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/recover')) return route.fulfill({ status: 404, json: {} });
    if (path.endsWith('/join')) {
      registered = true;
      return route.fulfill({ json: { code, token } });
    }
    if (path.endsWith('/session')) return route.fulfill({ json: { tournament: event(), session: {
      playerId: hero.id, tableNumber: 1, seat: 1, provisioned
    } } });
    if (path.includes('/table')) return route.fulfill({ json: table });
    return route.fulfill({ json: event() });
  });
  await page.goto(`/#/tournament/${code}`);
  await page.getByRole('button', { name: 'Join Tournament' }).waitFor();
  await page.keyboard.press('Shift');
  await page.getByRole('button', { name: 'Join Tournament' }).click();
  await expect(page.getByText('You’re registered. The host controls the start.')).toBeVisible();
  expect(registered).toBe(true);
  await expect.poll(() => interfacePlayed(page)).toEqual(['confirm']);
  provisioned = true;
  await expect(page.locator('.ftp3Stage')).toBeVisible();
  await expect.poll(() => interfacePlayed(page)).toEqual(['confirm', 'ready']);
  await page.waitForTimeout(1700);
  expect(await interfacePlayed(page)).toEqual(['confirm', 'ready']);
});

test('settings feedback is deliberate and the two mute controls stay independent', async ({ page }) => {
  await fixture(page, { catalog: true });
  await page.goto('/');
  await openStation(page);
  await expect.poll(() => interfacePlayed(page)).toEqual(['panel']);
  const station = stationDialog(page);
  await station.getByRole('button', { name: 'Play station' }).click();
  await expect(station.getByText('Now playing')).toBeVisible();
  await station.getByRole('button', { name: 'All audio settings' }).click();
  const settings = audioDialog(page);
  await expect(settings).toBeVisible();
  await expect.poll(() => interfacePlayed(page)).toEqual(['panel', 'panel']);
  await settings.getByRole('slider', { name: 'SFX volume', exact: true }).fill('52');
  await settings.getByRole('slider', { name: 'Interface SFX level' }).fill('23');
  expect(await interfacePlayed(page)).toEqual(['panel', 'panel']);
  await settings.getByRole('button', { name: 'Mute PØker SFX' }).click();
  await expect.poll(() => page.evaluate(() => ({
    playing: !window.testAudio.element.paused, muted: window.testAudio.element.muted
  }))).toEqual({ playing: true, muted: false });
  await settings.getByRole('button', { name: 'Close audio controls' }).click();
  await page.getByRole('button', { name: 'Appearance', exact: true }).click();
  const appearance = page.getByRole('dialog', { name: 'Appearance', exact: true });
  await appearance.getByRole('button', { name: /^Neon/ }).click();
  await appearance.getByRole('button', { name: 'Apply' }).click();
  expect(await interfacePlayed(page)).toEqual(['panel', 'panel']);
  await openSettings(page);
  await settings.getByRole('button', { name: 'Mute PØker SFX' }).click();
  await settings.getByRole('button', { name: 'Mute station', exact: true }).click();
  expect(await page.evaluate(() => window.testAudio.element.muted)).toBe(true);
  const previewCount = (await played(page)).length;
  await settings.getByRole('button', { name: 'Preview sound' }).click();
  await expect.poll(() => played(page)).toHaveLength(previewCount + 1);
  await settings.getByRole('button', { name: 'Close audio controls' }).click();
  await page.getByRole('button', { name: 'Appearance', exact: true }).click();
  await expect.poll(() => interfacePlayed(page)).toEqual(['panel', 'panel', 'panel']);
  await appearance.getByRole('button', { name: /^Royalty/ }).click();
  await appearance.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(() => interfacePlayed(page)).toEqual(['panel', 'panel', 'panel', 'confirm']);
});
