import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';

const evidenceDir = 'artifacts/browser-qa-internal';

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
      stats: {
        handsPlayed: 1284,
        tournamentsPlayed: 42,
        tournamentWins: 6,
        finalTables: 14,
        knockouts: 93,
        biggestPot: 28750
      },
      notifications: { tournamentStart: true, tableMove: true, turnReminder: false },
      links: {
        telegram: {
          username: 'blackglassqa',
          displayName: 'Miles QA'
        }
      },
      access: {
        canHost: true,
        permanentHost: false,
        hostCredits: 3,
        invites: []
      }
    }
  };
}

async function mockApis(page, displayName = 'Miles QA') {
  const observed = [];
  await page.route('https://telegram.org/js/telegram-web-app.js?*', route =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );
  await page.route('**/api/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();
    observed.push({ method, path, body: req.postData() || '' });

    if (path === '/api/auth/me') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(accountFixture(displayName)) });
    }
    if (path === '/api/tables/coin-terms') return route.fulfill({ json: { available: true, buy_ins: { d: 50, a: 250, o: 1500 }, min_players: 4 } });
    if (path === '/api/coin-wallet') return route.fulfill({ json: { balance: 2000 } });
    if (/^\/api\/tables\/[A-Z0-9]{6}\/entry$/.test(path)) return route.fulfill({ json: { table: { status: 'seating' } } });
    if (path === '/api/poker-nights') return route.fulfill({ json: { nights: [] } });
    if(path==='/api/hosted-games'){
      return route.fulfill({json:{games:[{kind:'table',code:'NEW123',host:'QA Host',seated:1,capacity:9,status:'seating'}]}});
    }
    if(path==='/api/tables/NEW123/recover'){
      return route.fulfill({status:404,json:{error:'No prior seat'}});
    }
    if(path==='/api/tables/NEW123'){
      return route.fulfill({json:{code:'NEW123',started:false,players:[{name:'QA Host'}]}});
    }
    if(path==='/api/tables/NEW123/join'){
      return route.fulfill({status:400,json:{error:'QA stop after join wiring check'}});
    }
    if (path === '/api/account/notifications') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ account: accountFixture(displayName).account }) });
    }
    if (path === '/api/tables' || path === '/api/tournaments') {
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'BLACKGLASS QA stop after wiring check' }) });
    }
    if (path === '/api/auth/logout') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    return route.fulfill({ status: 501, contentType: 'application/json', body: JSON.stringify({ error: 'Unexpected BLACKGLASS QA API request' }) });
  });
  return observed;
}

async function openHome(page, { displayName = 'Miles QA', url = '/' } = {}) {
  const observed = await mockApis(page, displayName);
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Pull up a chair.' })).toBeVisible();
  const profile = page.getByRole('button', { name: 'Open player profile' });
  await expect(profile.locator('.homeIdentityAvatar')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const { left, right, avatarLeft, avatarRight } = await profile.evaluate(ticket => {
    const { left, right } = ticket.getBoundingClientRect();
    const avatar = ticket.querySelector('.homeIdentityAvatar').getBoundingClientRect();
    return { left, right, avatarLeft: avatar.left, avatarRight: avatar.right };
  });
  expect(avatarLeft).toBeGreaterThanOrEqual(left);
  expect(avatarRight).toBeLessThanOrEqual(right);
  return observed;
}

async function shot(page, name) {
  await fs.mkdir(evidenceDir, { recursive: true });
  await page.screenshot({ path: `${evidenceDir}/${name}.png`, animations: 'disabled', fullPage: false });
}

test.beforeEach(async () => {
  await fs.mkdir(evidenceDir, { recursive: true });
});

test('hosted room uses the existing seat action without claiming an invite', async ({page})=>{
  const observed=await openHome(page);
  await page.getByRole('button',{name:'Join table'}).click();
  await page.getByRole('button',{name:'Join',exact:true}).click();
  await page.getByRole('button',{name:'Take a Seat',exact:true}).click();
  await expect(page.getByText('QA stop after join wiring check')).toBeVisible();
  expect(observed.some(request=>request.path==='/api/tables/NEW123/join')).toBe(true);
  expect(observed.some(request=>request.path.includes('/api/access/'))).toBe(false);
});

test('licensed hosting reviews a custom free tournament and retains advanced settings', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 820 });
  const observed = await openHome(page);
  await page.getByRole('button', { name: 'Tournaments' }).click();
  const dialog = page.getByRole('dialog', { name: 'Tournament lobby.' });
  await dialog.getByRole('button', { name: 'Host tournament' }).click();
  const stack = dialog.getByRole('slider', { name: 'Starting stack', exact: true });
  await expect(stack).toHaveValue('2500');
  await expect(dialog.getByRole('button', { name: /^10m$/ })).toBeVisible();
  await dialog.getByLabel('Exact starting stack').fill('7777');
  await expect(stack).toHaveValue('7777');
  await dialog.getByLabel('Maximum participants').fill('18');
  await dialog.getByLabel('Custom minutes').fill('12');
  await dialog.getByRole('checkbox', { name: /List this tournament/ }).uncheck();
  await dialog.getByRole('checkbox', { name: 'Big blind ante' }).check();
  const breaks = dialog.getByRole('checkbox', { name: /Scheduled breaks/ });
  await breaks.uncheck();
  await expect(dialog.getByLabel('Every (minutes)')).toHaveCount(0);
  await breaks.check();
  await expect(dialog.getByLabel('Every (minutes)')).toBeVisible();
  await expect(dialog.getByRole('region', { name: 'Review tournament' })).toContainText('7,777 starting chips · 156/389 blinds · 12 min levels · 18 seats');
  await expect(dialog.getByRole('region', { name: 'Prize distribution' })).toHaveCount(0);
  await dialog.getByRole('button', { name: /Open tournament registration/i }).click();
  await expect.poll(() => {
    const request = observed.find(x => x.path === '/api/tournaments' && x.method === 'POST');
    return request && JSON.parse(request.body);
  }).toMatchObject({ mode: 'free', startingChips: 7777, maxPlayers: 18, blindMinutes: 12,
    listed: false, bigBlindAnte: true, breaksEnabled: true });

  await shot(page, 'internal-create-desktop');
});

test('Profile retains Appearance, Network account, notifications and lifetime stats', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await openHome(page, { displayName: 'AshesToAshesAndBackAgain' });
  await page.getByRole('button', { name: /Open player profile/i }).click();

  const drawer = page.locator('.profileDrawer');
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText('Lifetime stats');
  await expect(drawer.getByRole('button', { name: 'Appearance' })).toBeVisible();
  await expect(drawer).not.toContainText('Booster Loadout');
  await expect(drawer).toContainText('CrashØut NetwØrk account');
  await expect(drawer).toContainText('Telegram Notifications');
  await expect(drawer.getByRole('link', { name: 'View tournament host license' })).toHaveAttribute('href', 'https://crashout.games/exchange/poker');
  await expect(drawer).toContainText('AshesToAshesAndBackAgain');

  await shot(page, 'internal-profile-desktop');

});

test('a legacy checkout return opens the lobby without making commerce requests', async ({ page }) => {
  const observed = await openHome(page, { url: '/?shop=success&pack=retired-pack' });
  await expect(page.getByRole('link', { name: /Play bots/i })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Booster Shop/i })).toHaveCount(0);
  expect(observed.every(({ path }) => !path.startsWith('/api/shop/'))).toBe(true);
});

test('Engine Why/Audit local-state navigation and close semantics survive', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 820 });
  await openHome(page);
  await page.getByRole('button', { name: /ENGINE \+ FAIRNESS/i }).click();

  const engine = page.getByRole('dialog', { name: /PØker engine information/i });
  await expect(engine).toBeVisible();
  await expect(engine).toContainText('ENGINE AUDIT');
  await shot(page, 'internal-engine-why');

  await engine.getByRole('button', { name: /ENGINE AUDIT/i }).click();
  await expect(engine).toContainText('BACK TO WHY');
  await shot(page, 'internal-engine-audit');

  await page.keyboard.press('Escape');
  await expect(engine).toBeHidden();
});

for (const [surface, open] of [
  ['create', async page => page.getByRole('button', { name: /CREATE A TABLE/i }).click()],
  ['hosted-games', async page => { await page.getByRole('button',{name:'Join table'}).click(); await expect(page.getByRole('button',{name:'Join',exact:true})).toBeVisible(); }],
  ['profile', async page => page.getByRole('button', { name: /Open player profile/i }).click()],
  ['engine', async page => page.getByRole('button', { name: /ENGINE \+ FAIRNESS/i }).click()]
]) {
  test(`${surface} remains coherent at 390px compact width`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openHome(page);
    const header = page.locator('.cinemaHeader');
    await expect(header.getByRole('button', { name: 'Open CrashØut FM' })).toBeInViewport({ ratio: 1 });
    await expect(header.getByRole('button', { name: 'Appearance' })).toBeInViewport({ ratio: 1 });
    await expect(header.getByRole('button', { name: 'Open player profile' })).toBeInViewport({ ratio: 1 });
    await open(page);
    await shot(page, `internal-${surface}-mobile-390`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
}

test('Create remains usable under independent short-height pressure', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 600 });
  await openHome(page);
  await page.getByRole('button', { name: /CREATE A TABLE/i }).click();
  const dialog = page.getByRole('dialog', { name: /Choose your table/i });
  await expect(dialog).toBeVisible();
  await shot(page, 'internal-create-short-height');
});

test('focus-visible survives on converged internal controls', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await openHome(page);
  await page.getByRole('button',{name:'Join table'}).click();
  const input = page.getByRole('button',{name:'Join',exact:true});
  await page.keyboard.press('Tab');
  await input.focus();
  await expect(input).toBeFocused();
  const focus = await input.evaluate(el => {
    const style = getComputedStyle(el);
    return {
      outlineStyle: style.outlineStyle,
      outlineColor: style.outlineColor,
      outlineWidth: style.outlineWidth,
      outlineOffset: style.outlineOffset
    };
  });
  expect(focus.outlineStyle).not.toBe('none');
  expect(focus.outlineColor).toBe('rgb(255, 173, 138)');
  expect(focus.outlineWidth).toBe('2px');
  expect(focus.outlineOffset).toBe('3px');
  await shot(page, 'internal-focus-visible');
});


async function rect(locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return box;
}

function overlaps(a, b, gap = 0) {
  return !(a.x + a.width + gap <= b.x || b.x + b.width + gap <= a.x || a.y + a.height + gap <= b.y || b.y + b.height + gap <= a.y);
}

test('the hosted directory links remain usable on desktop and portrait',async({page})=>{
  await openHome(page);
  await page.getByRole('button',{name:'Join table'}).click();
  for(const viewport of [{width:1100,height:760},{width:390,height:844}]){
    await page.setViewportSize(viewport);
    const link=page.getByRole('button',{name:'Join',exact:true});
    await expect(link).toBeVisible();
    const box=await rect(link);
    expect(box.width).toBeGreaterThan(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
});

test('Create compact title does not collide with the close control', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await page.getByRole('button', { name: /CREATE A TABLE/i }).click();
  const dialog = page.getByRole('dialog', { name: /Choose your table/i });
  const title = await rect(dialog.getByRole('heading', { name: 'Choose your table.' }));
  const close = await rect(dialog.getByLabel('Close panel'));
  expect(overlaps(title, close, 6)).toBeFalsy();
});

test('Profile long identity stays contained inside the drawer', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await openHome(page, { displayName: 'AshesToAshesAndBackAgain' });
  await page.getByRole('button', { name: /Open player profile/i }).click();
  const drawer = page.locator('.profileDrawer');
  const header = drawer.locator('header');
  const title = drawer.locator('h2');
  const drawerBox = await rect(drawer);
  const headerBox = await rect(header);
  const titleBox = await rect(title);
  expect(titleBox.x).toBeGreaterThanOrEqual(headerBox.x);
  expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(drawerBox.x + drawerBox.width - 16);
  const overflow = await drawer.evaluate(el => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

const testNightId = '426b1baa-c0ba-4fe6-8557-d1262700bd99';

for (const [width, height] of [[1440, 900], [390, 844], [320, 740]]) {
  test(`PØker Night lobby and reserve or release at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockApis(page);
    let going = false;
    const row = () => ({
      id: testNightId, title: 'Friday PØker Night', host: 'Miles QA', startAt: Date.UTC(2027, 0, 8, 20),
      status: 'upcoming', weekly: true, listed: true, seatCount: going ? 8 : 7,
      capacity: 8, waitCount: 0, canRsvp: true, reservation: going ? 'confirmed' : null
    });
    await page.route('**/api/poker-nights**', async route => {
      if (route.request().method() === 'POST') {
        going = route.request().postDataJSON().going;
        return route.fulfill({ json: { night: row() } });
      }
      return route.fulfill({ json: route.request().url().includes(testNightId) ? { night: row() } : { nights: [row()] } });
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Join table' }).click();
    await page.getByText('PØker Nights', { exact: true }).click();
    const calendar = page.getByRole('region', { name: 'Upcoming PØker Nights' });
    await expect(calendar.getByRole('link', { name: 'Friday PØker Night' })).toBeVisible();
    await calendar.getByRole('button', { name: 'Reserve seat' }).click();
    await expect(calendar.getByText('Your seat is confirmed.', { exact: true })).toBeVisible();
    await calendar.getByRole('button', { name: 'Schedule a night' }).click();
    await expect(calendar.getByRole('textbox', { name: 'Game name' })).toBeVisible();
    await expect(calendar.getByText('Repeat weekly at the same UTC time')).toBeVisible();
    await calendar.getByRole('button', { name: 'Cancel' }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await calendar.scrollIntoViewIfNeeded();
    await shot(page, `poker-night-lobby-${width}`);
    await calendar.getByRole('link', { name: 'Friday PØker Night' }).click();
    await expect(page.getByRole('link', { name: 'Back to lobby' })).toBeVisible();
    await page.getByRole('button', { name: 'Release seat' }).click();
    await expect(page.getByText('Your reservation was removed.')).toBeVisible();
  });
}
