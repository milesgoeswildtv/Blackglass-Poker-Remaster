import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { reviewAccount, reviewGames, reviewState, code, token } from './poker-review-fixtures.mjs';

const output = process.env.POKER_EVIDENCE_DIR || 'artifacts/poker-appearance';
const desktop = { width: 1440, height: 900 };
const portrait = { width: 390, height: 844 };
const smallPhone = { width: 360, height: 640 };
const skins = ['Default', 'Neon', 'Satanic', 'Baddie', 'Royalty', 'Junkie'];

async function installFixture(page, { skin = 'default', mode = 'hand', signedIn = true } = {}) {
  const calls = [];
  await page.addInitScript(({ skin, now, mode }) => {
    const key = 'poker.appearance.v1';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ skin, deck:'plain', motion:'system' }));
    Date.now = () => now;
    class ReviewSocket {
      static OPEN = 1;
      constructor() {
        window.reviewConnections = (window.reviewConnections || 0) + 1;
        window.reviewSocket = this;
        this.readyState = 0;
        if (mode !== 'reconnecting') setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 0);
      }
      send() {}
      close() { this.readyState = 3; }
    }
    window.WebSocket = ReviewSocket;
  }, { skin: skin.toLowerCase(), now: 1796682900000, mode });
  const state = reviewState(mode, 1796682900000);
  await page.route('https://telegram.org/js/**', route => route.fulfill({ body: '' }));
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    calls.push(path);
    if (path === '/api/auth/me') return route.fulfill(signedIn ? { json: reviewAccount } : { status: 401, json: {} });
    if (path === '/api/hosted-games') return route.fulfill({ json: { games: reviewGames } });
    if (path === '/api/shop/catalog') return route.fulfill({ json: { configured: false, products: [] } });
    if (path.endsWith('/recover')) return route.fulfill({ status: 404, json: { error: 'No seat exists.' } });
    if (path.startsWith(`/api/tables/${code}`)) return route.fulfill({ json: state });
    return route.fulfill({ status: 404, json: { error: 'Review fixture has no response for this route.' } });
  });
  return calls;
}

async function screenshot(page, name, fullPage = false) {
  await mkdir(output, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${output}/${name}.png`, animations: 'disabled', fullPage });
}

async function openHand(page) {
  await page.goto(`/#/table/${code}?token=${token}`);
  await expect(page.locator('.ftp3Stage')).toBeVisible();
}

async function assertActiveHand(page) {
  await expect(page.locator('[data-bg-seat]')).toHaveCount(8);
  await expect(page.locator('.ftp3Board .pokerCardFace')).toHaveCount(5);
  await expect(page.locator('.ftp3HeroCards .pokerCardFace')).toHaveCount(2);
  for (const card of await page.locator('.ftp3HeroCards .pokerCardFace').all()) {
    await expect(card).toBeInViewport({ ratio: 1 });
    const { width, height } = await card.boundingBox();
    expect(width).toBeGreaterThanOrEqual(29);
    expect(height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.locator('.ftp3HeroCards').evaluate(el => Number(getComputedStyle(el.closest('.ftp3Hero')).zIndex) > Number(getComputedStyle(document.querySelector('.ftp3Stage')).zIndex))).toBe(true);
  await expect(page.locator('.ftp3SeatCards .pokerCardFace')).toHaveCount(0);
  await expect(page.getByRole('button', { name:'Call 440' })).toBeEnabled();
  await expect(page.getByRole('button', { name:'Raise to 600' })).toBeEnabled();
  await expect(page.locator('.ftp3SidePots b')).toHaveText(['2,280', '1,310']);
  await expect(page.locator('.ftp3Seat.allin')).toHaveCount(1);
  await expect(page.locator('.ftp3Seat.folded')).toHaveCount(1);
  await expect(page.locator('.ftp3Pos')).toHaveCount(3);
  expect(await page.locator('.ftp3HeaderBrand span').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const defects = await page.evaluate(() => {
    const result = [];
    const groups = [
      ['seat', '[data-bg-seat]'], ['board', '.ftp3Board'], ['hero cards', '.ftp3HeroCards'], ['pot', '.ftp3Pot'],
      ['side pots', '.ftp3SidePots'], ['dock', '.ftp3ActionDock'], ['action', '.ftp3ActionRow button'],
      ['bet', '.ftp3Bet'], ['opponent backs', '.ftp3SeatCards:has(.card)']
    ];
    const boxes = groups.flatMap(([label, selector]) => [...document.querySelectorAll(selector)].map((el, index) => ({
      label, index, rect: el.getBoundingClientRect()
    })));
    const size = document.documentElement;
    if (size.scrollWidth > innerWidth || size.scrollHeight > innerHeight) result.push('Page scrolls');
    for (const { label, index, rect } of boxes) {
      if (rect.width < 1 || rect.height < 1 || rect.left < -1 || rect.right > innerWidth + 1 || rect.top < -1 || rect.bottom > innerHeight + 1) {
        result.push(`${label} ${index} out of viewport at ${Math.round(rect.x)},${Math.round(rect.y)} size ${Math.round(rect.width)}x${Math.round(rect.height)}`);
      }
    }
    const protectedBoxes = boxes.filter(({ label }) => ['seat','board','hero cards','pot','side pots','bet','opponent backs'].includes(label));
    for (const [index, a] of protectedBoxes.entries()) {
      for (const b of protectedBoxes.slice(index + 1)) {
        const width = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
        const height = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
        if (width > 2 && height > 2) result.push(`${a.label} ${a.index} overlaps ${b.label} ${b.index} by ${Math.round(width)}x${Math.round(height)}`);
      }
    }
    return result;
  });
  expect(defects).toEqual([]);
}

for (const skin of skins) {
  for (const [label, viewport] of [['desktop', desktop], ['portrait', portrait], ['small-phone', smallPhone]]) {
    test(`${skin} ${label} displays the same playable eight-seat hand`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await installFixture(page, { skin });
      if (label === 'small-phone') {
        await page.addInitScript(() => {
          document.addEventListener('DOMContentLoaded', () => {
            document.documentElement.style.setProperty('--p-safe-top', '12px');
            document.documentElement.style.setProperty('--p-safe-bottom', '14px');
          });
        });
      }
      await openHand(page);
      await screenshot(page, `table-${skin.toLowerCase()}-${label}`);
      await assertActiveHand(page);
    });
  }
  test(`${skin} follows the player to the lobby`, async ({ page }) => {
    await page.setViewportSize(desktop);
    await installFixture(page, { skin });
    await page.goto('/');
    await expect(page.getByRole('heading', {name:'Pull up a chair.'})).toBeVisible();
    await expect(page.getByText('Nova', {exact:true})).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-poker-skin', skin.toLowerCase());
    await screenshot(page, `lobby-${skin.toLowerCase()}`, true);
  });
}

test('appearance is local and keeps the hand, seats, wager and socket', async ({ browser }) => {
  const first = await browser.newPage({ viewport: portrait });
  const second = await browser.newPage({ viewport: portrait });
  await installFixture(first);
  await installFixture(second);
  await openHand(first);
  await openHand(second);
  const seats = await first.locator('[data-bg-seat]').evaluateAll(nodes => nodes.map(el => el.dataset.bgSeat));
  await first.getByRole('spinbutton', { name: 'Bet size' }).fill('875');
  await first.getByRole('button', { name:'Appearance' }).click();
  const dialog = first.getByRole('dialog', {name:'Appearance'});
  await expect(dialog.getByText('Your appearance settings only change your view.')).toBeVisible();
  await dialog.getByRole('button', {name:/Baddie/}).click();
  await dialog.getByRole('button', {name:'Cancel'}).click();
  await expect(first.locator('html')).toHaveAttribute('data-poker-skin','default');
  await first.getByRole('button', { name:'Appearance' }).click();
  await dialog.getByRole('button', {name:/Neon/}).click();
  await dialog.getByLabel('Card faces').selectOption('graphic');
  await dialog.getByLabel('Motion').selectOption('reduced');
  await screenshot(first,'appearance-dialog');
  await dialog.getByRole('button', {name:'Apply'}).click();
  await expect(first.locator('html')).toHaveAttribute('data-poker-skin','neon');
  await expect(first.getByRole('spinbutton', {name:'Bet size'})).toHaveValue('875');
  await expect(first.getByRole('img', {name:'Ace of spades'})).toHaveCount(1);
  await expect(first.getByRole('button', {name:'Raise to 875'})).toBeEnabled();
  expect(await first.locator('[data-bg-seat]').evaluateAll(nodes => nodes.map(el => el.dataset.bgSeat))).toEqual(seats);
  expect(await first.evaluate(() => reviewConnections)).toBe(1);
  await expect(second.locator('html')).toHaveAttribute('data-poker-skin','default');
  await first.reload();
  await expect(first.locator('html')).toHaveAttribute('data-poker-deck','graphic');
  await expect(first.locator('html')).toHaveAttribute('data-poker-motion','reduced');
  await first.close();
  await second.close();
});

test('public homepage, room entry, profile and policy have coherent appearance', async ({ browser }) => {
  const publicPage = await browser.newPage({ viewport: desktop });
  await installFixture(publicPage,{signedIn:false});
  await publicPage.goto('/');
  await expect(publicPage.getByRole('link',{name:'Log in through CrashØut NetwØrk'})).toBeVisible();
  await screenshot(publicPage,'homepage-desktop',true);
  await publicPage.setViewportSize(portrait);
  await screenshot(publicPage,'homepage-portrait',true);
  await publicPage.close();
  const room = await browser.newPage({ viewport: portrait });
  await installFixture(room,{skin:'neon',mode:'room'});
  await room.goto(`/#/table/${code}`);
  await expect(room.getByRole('heading',{name:'Your seat is waiting.'})).toBeVisible();
  await expect(room.getByRole('button',{name:'Take a Seat'})).toBeEnabled();
  await screenshot(room,'room-entry-neon');
  await room.goto('/');
  await room.getByRole('button',{name:'Open player profile'}).click();
  await expect(room.getByRole('dialog',{name:'Player profile'})).toBeVisible();
  await expect(room.getByText('Neon skin')).toBeVisible();
  await screenshot(room,'profile-neon');
  await room.goto('/privacy.html');
  await expect(room.locator('html')).toHaveAttribute('data-poker-skin','neon');
  await screenshot(room,'privacy-neon');
  await room.close();
});

for (const mode of ['showdown','reconnecting']) {
  test(`${mode} renders its real snapshot without losing seats`, async ({ page }) => {
    await page.setViewportSize(portrait);
    await installFixture(page,{skin:'royalty',mode});
    await openHand(page);
    await expect(page.locator('[data-bg-seat]')).toHaveCount(8);
    if (mode==='showdown') {
      await expect(page.locator('.ftp3Win')).toHaveCount(3);
      await expect(page.locator('.ftp3SidePots b')).toHaveText(['2,280','1,310']);
    } else await expect(page.getByText('Reconnecting',{exact:true})).toBeVisible();
    await screenshot(page,mode);
  });
}
