import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';

const evidenceDir = 'artifacts/browser-qa';

function accountFixture(displayName = 'Miles QA') {
  return {
    hostAccess: true,
    canonicalAccountId: 'blackglass-qa-account',
    identity: {
      provider: 'network',
      displayName,
      username: 'blackglassqa',
      avatarUrl: ''
    },
    account: {
      notifications: {},
      links: {},
      access: {
        canHost: true,
        permanentHost: false,
        hostCredits: 3,
        invites: []
      }
    }
  };
}

async function mockHomeApis(page, displayName = 'Miles QA') {
  const unexpected = [];
  await page.route('https://telegram.org/js/telegram-web-app.js?*', route =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );
  await page.route('**/api/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/auth/me') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(accountFixture(displayName))
      });
    }
    if (path === '/api/hosted-games') {
      return route.fulfill({ json: { games: [{kind:'table',code:'NEW123',host:'QA Host',seated:2,capacity:9,status:'seating'}] } });
    }
    if (path === '/api/tables/coin-terms') return route.fulfill({ json: { available: true, buy_ins: { d: 50, a: 250, o: 1500 }, min_players: 4 } });
    if (path === '/api/coin-wallet') return route.fulfill({ json: { balance: 2000 } });
    if (/^\/api\/tables\/[A-Z0-9]{6}\/entry$/.test(path)) return route.fulfill({ json: { table: { status: 'seating' } } });
    if (path === '/api/poker-nights') return route.fulfill({ json: { nights: [] } });
    unexpected.push(`${request.method()} ${path}`);
    return route.fulfill({
      status: 501,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Unexpected BLACKGLASS QA API request' })
    });
  });
  return unexpected;
}

async function waitForImageAssets(page, paths) {
  const failed = await page.evaluate(async assetPaths => {
    const results = await Promise.all(assetPaths.map(path => new Promise(resolve => {
      const image = new Image();
      image.onload = () => resolve({ path, loaded: image.naturalWidth > 0 && image.naturalHeight > 0 });
      image.onerror = () => resolve({ path, loaded: false });
      image.src = path;
    })));
    return results.filter(result => !result.loaded).map(result => result.path);
  }, paths);
  expect(failed, `Approved visual assets failed to decode: ${failed.join(', ')}`).toEqual([]);
}

async function openHome(page, displayName = 'Miles QA') {
  const unexpected = await mockHomeApis(page, displayName);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Pull up a chair.' })).toBeVisible();
  await expect(page.getByRole('button', { name: /CREATE A TABLE/i })).toBeVisible();

  await expect(page.getByRole('link', { name: /Play bots/i })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const mobile = (page.viewportSize()?.width || 1440) <= 760;
  await waitForImageAssets(page, [
    mobile ? '/assets/remaster/homescreen/CRASHOUT_MOBILE_BG.PNG' : '/assets/remaster/homescreen/CRASHOUT_DESKTOP_BG.PNG',
    '/assets/remaster/entry-gate/CRASHOUT_LOGO.PNG',
    '/assets/remaster/homescreen/CRASHOUT_PLAYER_IDENTITY.PNG',
    '/assets/remaster/homescreen/CRASHOUT_CREATE_GAME_PANEL.PNG',
    '/assets/remaster/homescreen/CRASHOUT_JOIN_GAME_PANEL.PNG'
  ]);
  expect(unexpected).toEqual([]);
}

async function shot(page, name) {
  await fs.mkdir(evidenceDir, { recursive: true });
  await page.screenshot({
    path: `${evidenceDir}/${name}.png`,
    animations: 'disabled',
    fullPage: false
  });
}

function relativeLuminance([r, g, b]) {
  const channel = value => {
    const s = value / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function ratio(a, b) {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function rgb(value) {
  const match = String(value).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!match) throw new Error(`Could not parse CSS color: ${value}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

test.beforeEach(async () => {
  await fs.mkdir(evidenceDir, { recursive: true });
});

for (const [name, width, height] of [
  ['home-1366x768', 1366, 768],
  ['home-1440x900', 1440, 900],
  ['home-1920x1080', 1920, 1080],
  ['home-mobile-760x1000', 760, 1000],
  ['home-mobile-390x844', 390, 844],
  ['home-short-1100x600', 1100, 600]
]) {
  test(`renders real Home/Lobby at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openHome(page);
    await shot(page, name);
  });
}

test('Practice CTA label meets WCAG AA contrast', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openHome(page);
  const practice = page.getByRole('link', { name: /Play bots/i });
  const values = await practice.evaluate(button => {
    const label = button;
    const labelStyle = getComputedStyle(label);
    const buttonStyle = getComputedStyle(button);
    return {
      color: labelStyle.color,
      backgroundColor: buttonStyle.backgroundColor
    };
  });
  const contrast = ratio(rgb(values.color), rgb(values.backgroundColor));
  expect(contrast).toBeGreaterThanOrEqual(4.5);
});

test('open games have a direct join link and friends can enter a table code', async ({ page }) => {
  await openHome(page);
  await page.getByRole('button', { name: 'Join table' }).click();
  await expect(page.getByText('QA Host · NEW123')).toBeVisible();
  await shot(page, 'home-hosted-games');
  const code = page.getByRole('textbox', { name: 'Invitation code or link' });
  const submit = page.getByRole('button', { name: 'Find table' });
  await code.fill('BAD');
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('six-character code');
  await code.fill('abc789');
  await submit.click();
  await expect(page).toHaveURL(/#\/table\/ABC789$/);
});

test('focus-visible treatment is rendered by the real app', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await openHome(page);
  const join = page.getByRole('button', { name: 'Join table' });
  await join.focus();
  await expect(join).toBeFocused();
  await shot(page, 'home-focus-visible');
});

test('long player identity compresses without replacing Home architecture', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await openHome(page, 'AshesToAshesAndBackAgain');
  await expect(page.getByRole('button', { name: /Open player profile/i })).toContainText('AshesToAshesAndBackAgain');
  await shot(page, 'home-long-name');
});


async function mockEntryGateApis(page) {
  const unexpected = [];
  await page.route('https://telegram.org/js/telegram-web-app.js?*', route =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );
  await page.route('**/api/**', async route => {
    const request = route.request();
    const apiPath = new URL(request.url()).pathname;
    if (apiPath === '/api/auth/me') {
      return route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Account required' })
      });
    }
    unexpected.push(`${request.method()} ${apiPath}`);
    return route.fulfill({
      status: 501,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Unexpected Entry Gate QA API request' })
    });
  });
  return unexpected;
}

async function openEntryGate(page) {
  const unexpected = await mockEntryGateApis(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Your table.*Your mood/i })).toBeVisible();
  await expect(page.getByRole('link', { name: /Log in through CrashØut NetwØrk/i })).toHaveAttribute('href','/api/auth/crashout/start');
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /ENGINE \+ FAIRNESS/i })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const mobile = (page.viewportSize()?.width || 1440) <= 760;
  await waitForImageAssets(page, [
    mobile ? '/assets/remaster/entry-gate/CRASHOUT_MOBILE_BG.PNG' : '/assets/remaster/entry-gate/CRASHOUT_DESKTOP_BG.PNG',
    '/assets/remaster/entry-gate/CRASHOUT_LOGO.PNG',
    '/assets/remaster/entry-gate/CRASHOUT_PRIMARY_ACTION.PNG',
    '/assets/remaster/entry-gate/CRASHOUT_INPUT_FIELD.PNG'
  ]);
  expect(unexpected).toEqual([]);
}

for (const [name, width, height] of [
  ['entry-gate-390x844', 390, 844],
  ['entry-gate-430x932', 430, 932],
  ['entry-gate-landscape-844x390', 844, 390],
  ['entry-gate-desktop-1440x900', 1440, 900]
]) {
  test(`renders approved Entry Gate at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openEntryGate(page);
    await shot(page, name);
  });
}

for (const [name, width, height] of [
  ['home-approved-390x844', 390, 844],
  ['home-approved-430x932', 430, 932],
  ['home-approved-landscape-844x390', 844, 390],
  ['home-approved-desktop-1440x900', 1440, 900]
]) {
  test(`renders approved Home composition at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openHome(page);
    await shot(page, name);
  });
}

test('a signed-out direct room link preserves the return route in Network sign-in', async ({page})=>{
  await mockEntryGateApis(page);
  await page.goto('/#/table/NEW123');
  await expect(page.getByRole('link',{name:/Log in through CrashØut NetwØrk/i}))
    .toHaveAttribute('href','/api/auth/crashout/start?next=%23%2Ftable%2FNEW123');
});

test('the tournament return link opens signed-in hosting and preserves signed-out sign-in', async ({ page }) => {
  await mockHomeApis(page);
  await page.goto('/#/tournaments');
  await expect(page.getByRole('button', { name: 'Host tournament' })).toBeVisible();
  await page.route('**/api/auth/me', route => route.fulfill({ status: 401, json: {} }));
  await page.reload();
  await expect(page.getByRole('dialog').getByRole('link', { name: /Log in through CrashØut NetwØrk/i }))
    .toHaveAttribute('href', '/api/auth/crashout/start?next=%23%2Ftournaments');
});

test('an unlicensed account can create a CØIN table, practice, or view the tournament license', async ({ page }) => {
  await mockHomeApis(page);
  await page.route('**/api/auth/me',route=>route.fulfill({json:{...accountFixture(),hostAccess:false}}));
  await page.goto('/');
  await page.getByRole('button', { name: 'Create a table' }).click();
  const setup = page.getByRole('dialog', { name: 'Choose your table.' });
  await expect(setup.getByRole('button', { name: /Create table · 50 CØIN/i })).toBeEnabled();
  await expect(setup.getByRole('button', { name: /Open tournament registration/i })).toHaveCount(0);
  await setup.getByRole('button', { name: 'Close panel' }).click();
  await page.getByRole('button', { name: 'Tournaments' }).click();
  await expect(page.getByRole('link', { name: /Buy Tournament License/ })).toHaveAttribute('href','https://crashout.games/exchange/poker');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Join table' }).click();
  await expect(page.getByText('QA Host · NEW123')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.route('**/api/practice',route=>route.request().method()==='POST'
    ? route.fulfill({status:503,json:{error:'Practice fixture reached'}})
    : route.fallback());
  await page.getByRole('link',{name:/Play bots/}).click();
  await expect(page.getByText('Practice fixture reached')).toBeVisible();
});


test('PØker artwork is wired into entry and lobby and historical approved assets are still served', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHome(page);
  const room = () => page.locator('.cinemaFrame img').evaluate(async image => { await image.decode(); return image.currentSrc; });
  expect(await room()).toMatch(/\/cinematics\/.*\.webp$/);
  await expect(page.getByRole('link',{name:/Play bots/})).toBeVisible();
  await page.getByRole('button', { name: 'Join table' }).click();
  await expect(page.getByText('QA Host · NEW123')).toBeVisible();

  const entryUnexpected = await mockEntryGateApis(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('link',{name:/Log in through CrashØut NetwØrk/i})).toBeVisible();
  expect(await room()).toMatch(/\/cinematics\/.*-m\.webp$/);
  expect(entryUnexpected).toEqual([]);

  const assetPaths = [
    '/assets/black-glass/environments/club-room.webp',
    '/assets/black-glass/tables/gunmetal-landscape.webp',
    '/assets/black-glass/tables/gunmetal-portrait.webp',
    '/assets/remaster/entry-gate/CRASHOUT_APPROVED_ENTRY_GATE_REFERENCE.PNG',
    '/assets/remaster/entry-gate/CRASHOUT_DESKTOP_BG.PNG',
    '/assets/remaster/entry-gate/CRASHOUT_INFO_BAR_2.PNG',
    '/assets/remaster/entry-gate/CRASHOUT_INPUT_FIELD.PNG',
    '/assets/remaster/entry-gate/CRASHOUT_LANDSCAPE_BG.PNG',
    '/assets/remaster/entry-gate/CRASHOUT_LOGO.PNG',
    '/assets/remaster/entry-gate/CRASHOUT_MASTER_FULL_SCREEN_PANEL.PNG',
    '/assets/remaster/entry-gate/CRASHOUT_MOBILE_BG.PNG',
    '/assets/remaster/entry-gate/CRASHOUT_PRIMARY_ACTION.PNG',
    '/assets/remaster/entry-gate/UTILITY_INFO_BADGE.PNG',
    '/assets/remaster/homescreen/CRASHOUT_CREATE_GAME_PANEL.PNG',
    '/assets/remaster/homescreen/CRASHOUT_DESKTOP_BG.PNG',
    '/assets/remaster/homescreen/CRASHOUT_INPUT_FIELD.PNG',
    '/assets/remaster/homescreen/CRASHOUT_JOIN_GAME_PANEL.PNG',
    '/assets/remaster/homescreen/CRASHOUT_LANDSCAPE_BG.PNG',
    '/assets/remaster/homescreen/CRASHOUT_MOBILE_BG.PNG',
    '/assets/remaster/homescreen/CRASHOUT_PLAYER_IDENTITY.PNG'
  ];
  const results = await page.evaluate(async paths => Promise.all(paths.map(async path => {
    const response = await fetch(path, { cache: 'no-store' });
    return { path, status: response.status, type: response.headers.get('content-type') };
  })), assetPaths);
  expect(results.filter(item => item.status !== 200 || !item.type?.startsWith('image/')).map(item => item.path)).toEqual([]);
});
