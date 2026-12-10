import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { reviewAccount, reviewGames, reviewState, code, token } from './poker-review-fixtures.mjs';

const output = process.env.POKER_EVIDENCE_DIR || 'artifacts/poker-appearance';
const desktop = { width: 1440, height: 900 };
const portrait = { width: 390, height: 844 };
const smallPhone = { width: 360, height: 640 };
const skins = ['Default', 'Neon', 'Satanic', 'Baddie', 'Royalty', 'Junkie'];

async function expectCoralBrand(scope) {
  const glyphs = scope.locator('.pokerBrandGlyph');
  expect(await glyphs.count()).toBeGreaterThan(0);
  for (const glyph of await glyphs.all()) {
    await expect(glyph).toHaveText('Ø');
    await expect(glyph).toHaveCSS('color', 'rgb(255, 133, 105)');
  }
}

async function installFixture(page, { skin = 'default', mode = 'hand', signedIn = true, deck = 'plain', cardSample = false } = {}) {
  const calls = [];
  await page.addInitScript(({ skin, now, mode, deck }) => {
    const key = 'poker.appearance.v1';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ skin, deck, motion:'system' }));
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
  }, { skin: skin.toLowerCase(), now: 1796682900000, mode, deck });
  const state = reviewState(mode, 1796682900000);
  let pastHand;
  if (cardSample) {
    state.board = ['Ts', 'Qd', '4c', '7h', '2s'];
    pastHand = {
      handNumber: 41, replayAvailable: true, board: state.board,
      revealed: [{ playerId: 'review-0', cards: ['As', 'Kd'] }],
      replay: {
        smallBlind: 20, bigBlind: 40, dealerIndex: 2,
        steps: [{ board: state.board, street: 'showdown', players: [{ id: 'review-0', seatIndex: 0, name: 'Protocol', chips: 2460 }] }]
      }
    };
    state.handHistory = [pastHand];
  }
  await page.route('https://telegram.org/js/**', route => route.fulfill({ body: '' }));
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    calls.push(path);
    if (path === '/api/auth/me') return route.fulfill(signedIn ? { json: reviewAccount } : { status: 401, json: {} });
    if (path === '/api/hosted-games') return route.fulfill({ json: { games: reviewGames } });
    if (path === '/api/poker-nights') return route.fulfill({ json: { nights: [] } });
    if (path.endsWith('/recover')) return route.fulfill({ status: 404, json: { error: 'No seat exists.' } });
    if (pastHand && path === `/api/tables/${code}/action` && route.request().postDataJSON()?.type === 'replay') {
      return route.fulfill({ json: { hand: pastHand } });
    }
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
      await expectCoralBrand(page.locator('.pokerWordmark'));
      const railLights = page.locator('.coralRailLights');
      if (skin === 'Default') {
        await expect(railLights).toBeVisible();
        await expect(page.locator('.pokerTableRail')).toHaveCSS('background-image', /poker-coral\/rail\.webp/);
        await expect(page.locator('.pokerTableFelt')).toHaveCSS('background-image', /poker-coral\/felt\.webp/);
        expect(await page.locator('.gameplayV3Page').evaluate(page => getComputedStyle(page, '::before').backgroundImage))
          .toContain('/assets/poker-coral/table-room.webp');
      } else {
        await expect(railLights).toHaveCount(0);
      }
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
    const logo = page.getByRole('link', { name: 'PØker home' });
    await expect(logo).toHaveText('PØker');
    const baseColor = await logo.locator('.pokerWordmark').evaluate(mark => getComputedStyle(mark).color);
    expect(baseColor).not.toBe('rgb(255, 133, 105)');
    await expectCoralBrand(page);
    await expect(page.getByRole('region', { name: 'Upcoming PØker Nights' })).toBeVisible();
    const roomSign = page.locator('.coralRoomSign img');
    if (skin === 'Default') {
      const signWidth = await roomSign.evaluate(async image => { await image.decode(); return image.naturalWidth; });
      expect(signWidth).toBeGreaterThanOrEqual(480);
      await expect(page.getByRole('heading', { name: 'Eight seats at the table.' })).toBeVisible();
    } else {
      await expect(roomSign).toHaveCount(0);
    }
    await screenshot(page, `lobby-${skin.toLowerCase()}`, true);
  });
}

test('Default lobby lighting respects device and player motion preferences', async ({ page }) => {
  await page.setViewportSize(portrait);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await installFixture(page);
  await page.goto('/');
  const light = page.locator('.coralSignLight');
  const resin = page.locator('.coralResinGlint');
  await expect(light).toHaveCSS('animation-name', 'coral-sign-spill');
  await expect(resin).toHaveCSS('animation-name', 'coral-resin-glint');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(light).toHaveCSS('animation-name', 'none');
  await expect(resin).toHaveCSS('animation-name', 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Appearance' }).click();
  const dialog = page.getByRole('dialog', { name: 'Appearance' });
  await dialog.getByLabel('Motion').selectOption('reduced');
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(light).toHaveCSS('animation-name', 'none');
  await expect(resin).toHaveCSS('animation-name', 'none');
  await openHand(page);
  await expect(page.locator('.coralRailNear')).toHaveCSS('animation-name', 'none');
});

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
  const signIn = publicPage.getByRole('link',{name:'Log in through CrashØut NetwØrk'});
  await expect(signIn).toBeVisible();
  await expect(signIn.locator('.pokerBrandGlyph')).toHaveCount(0);
  await expectCoralBrand(publicPage);
  const appearance = publicPage.getByRole('button', { name: 'Appearance', exact: true });
  const headerAppearance = publicPage.getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Appearance', exact: true });
  await expect(appearance).toHaveCount(1);
  await expect(publicPage.getByRole('button', { name: /^Preview .+ skin$/ })).toHaveCount(6);
  await headerAppearance.click();
  const preferences = publicPage.getByRole('dialog', { name: 'Appearance' });
  await expect(preferences).toBeVisible();
  await preferences.getByRole('button', { name: 'Cancel' }).click();
  await screenshot(publicPage,'homepage-desktop',true);
  await publicPage.setViewportSize(portrait);
  await expect(appearance).toHaveCount(1);
  await expect(headerAppearance).toBeVisible();
  await screenshot(publicPage,'homepage-portrait',true);
  await publicPage.goto(`/#/table/${code}`);
  await expect(publicPage.getByRole('heading',{name:'Sign in to take a seat'})).toBeVisible();
  await expectCoralBrand(publicPage.locator('.pokerWordmark'));
  await publicPage.close();
  const room = await browser.newPage({ viewport: portrait });
  await installFixture(room,{skin:'neon',mode:'room'});
  await room.goto(`/#/table/${code}`);
  await expect(room.getByRole('heading',{name:'Your seat is waiting.'})).toBeVisible();
  await expect(room.getByRole('button',{name:'Take a Seat'})).toBeEnabled();
  await expectCoralBrand(room.locator('.pokerWordmark'));
  await screenshot(room,'room-entry-neon');
  await room.goto('/');
  await room.getByRole('button',{name:'Open player profile'}).click();
  await expect(room.getByRole('dialog',{name:'Player profile'})).toBeVisible();
  await expect(room.getByText('Neon skin')).toBeVisible();
  await expectCoralBrand(room.getByRole('dialog',{name:'Player profile'}));
  await screenshot(room,'profile-neon');
  await room.goto('/privacy.html');
  await expect(room.locator('html')).toHaveAttribute('data-poker-skin','neon');
  await expectCoralBrand(room);
  await screenshot(room,'privacy-neon');
  for (const route of ['/terms.html', '/contact.html', '/owner-tools.html']) {
    await room.goto(route);
    await expectCoralBrand(room);
  }
  const favicon = await room.request.get('/poker-mark.svg');
  expect(await favicon.text()).toContain('stroke="#ff8569"');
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

async function assertSeparatedCardPrint(cards) {
  await expect(cards.first()).toBeVisible();
  const defects = await cards.evaluateAll(nodes => nodes.flatMap(card => {
    const rank = card.querySelector('.pokerCardRank');
    const suit = card.querySelector('.pokerCardSuit');
    const label = card.getAttribute('aria-label');
    if (!rank || !suit) return [label + ': missing vector print'];
    const rankBox = rank.getBoundingClientRect();
    const suitBox = suit.getBoundingClientRect();
    const rankStroke = Number(getComputedStyle(rank).strokeWidth.replace('px', '')) * Math.abs(rank.getScreenCTM().d);
    const face = card.getBoundingClientRect();
    if (rankBox.bottom + rankStroke / 2 >= suitBox.top || rankBox.top - rankStroke / 2 <= face.top || suitBox.bottom >= face.bottom) {
      return [label + ': rank and pip overlap or clip'];
    }
    return [];
  }));
  expect(defects).toEqual([]);
}

for (const deck of ['plain', 'graphic']) {
  test(`${deck} vector ranks and suits stay separated at live card sizes`, async ({ page }) => {
    await page.setViewportSize(smallPhone);
    await installFixture(page, { mode: 'showdown', deck, cardSample: true });
    await openHand(page);
    const board = page.locator('.ftp3Board .pokerCardFace');
    const hero = page.locator('.ftp3HeroCards .pokerCardFace');
    const revealed = page.locator('.ftp3SeatCards .pokerCardFace');
    await expect(board).toHaveCount(5);
    await expect(hero).toHaveCount(2);
    await expect(revealed).toHaveCount(4);
    const spades = page.locator('.ftp3Board').getByRole('img', { name: '10 of spades' });
    const diamonds = page.locator('.ftp3Board').getByRole('img', { name: 'Queen of diamonds' });
    await expect(spades.locator('.pokerCardSuit')).toHaveCSS('fill', 'rgb(21, 37, 48)');
    await expect(diamonds.locator('.pokerCardSuit')).toHaveCSS('fill', 'rgb(163, 25, 53)');
    await assertSeparatedCardPrint(board);
    await assertSeparatedCardPrint(hero);
    await assertSeparatedCardPrint(revealed);
    const badgeOverlap = await page.locator('.winner').evaluateAll(seats => seats.some(seat => {
      const badge = seat.querySelector('.ftp3Win')?.getBoundingClientRect();
      return badge && [...seat.querySelectorAll('.pokerCardFace')].some(card => {
        const face = card.getBoundingClientRect();
        return badge.left < face.right && badge.right > face.left && badge.top < face.bottom && badge.bottom > face.top;
      });
    }));
    expect(badgeOverlap).toBe(false);
    const engraving = hero.first().locator('.pokerCardEngraving');
    if (deck === 'graphic') await expect(engraving).toBeVisible();
    else await expect(engraving).toBeHidden();
    await expect(revealed.first().locator('.pokerCardEngraving')).toBeHidden();
    await screenshot(page, `cards-${deck}-portrait`);

    await page.setViewportSize(desktop);
    await assertSeparatedCardPrint(board);
    await assertSeparatedCardPrint(hero);
    await screenshot(page, `cards-${deck}-desktop`);
  });
}

test('hand history and replay reuse the custom face artwork', async ({ page }) => {
  await page.setViewportSize(portrait);
  await installFixture(page, { deck: 'graphic', cardSample: true });
  await openHand(page);
  await page.getByRole('button', { name: 'Hand Log' }).click();
  await assertSeparatedCardPrint(page.locator('.lastHandBoard .pokerCardFace'));
  await page.getByRole('button', { name: /replay hand/i }).click();
  const replay = page.getByRole('dialog', { name: 'Hand #41 replay' });
  await expect(replay).toBeVisible();
  await assertSeparatedCardPrint(replay.locator('.replayBoard .pokerCardFace'));
  await assertSeparatedCardPrint(replay.locator('.replayHole .pokerCardFace'));
  await screenshot(page, 'cards-replay-portrait');
});
