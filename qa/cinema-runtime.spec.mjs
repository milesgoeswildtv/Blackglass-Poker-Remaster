import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { code, token, reviewAccount, reviewGames, reviewState } from './poker-review-fixtures.mjs';

const output = 'artifacts/poker-cinema';
const signIn = /Log in through CrashØut NetwØrk/;
const hero = page => page.locator('.cinemaFrame:not([data-outgoing]) > img');

async function useReview(page, signedIn = true) {
  const requests = [];
  await page.addInitScript(() => { Math.random = () => .5; });
  await page.route('https://telegram.org/js/**', route => route.fulfill({ body: '' }));
  await page.route('**/api/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    requests.push(path);
    if (path === '/api/auth/me') return route.fulfill(signedIn ? { json: reviewAccount } : { status: 401, json: {} });
    if (path === '/api/hosted-games') return route.fulfill({ json: { games: reviewGames } });
    if (path === '/api/poker-nights') return route.fulfill({ json: { nights: [] } });
    if (path.endsWith('/recover')) return route.fulfill({ status: 404, json: { error: 'No seat exists.' } });
    if (path === `/api/tables/${code}`) return route.fulfill({ json: reviewState(new URL(request.url()).searchParams.get('token') ? 'hand' : 'room') });
    if (path === `/api/tables/${code}/join`) return route.fulfill({ json: { token } });
    return route.fulfill({ status: 404, json: { error: 'Review fixture does not include this action.' } });
  });
  return requests;
}

async function shot(page, name) {
  await mkdir(output, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  if (await hero(page).count()) await hero(page).evaluate(img => img.decode());
  await page.screenshot({ path: `${output}/${name}.png`, animations: 'disabled' });
}

test('the opening animates the same live wordmark and can be skipped once per visit', async ({ page }) => {
  await useReview(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const skip = page.getByRole('button', { name: 'Skip intro' });
  const mark = page.getByRole('link', { name: 'PØker home' });
  await expect(skip).toBeVisible();
  const element = await mark.elementHandle();
  expect(await element.evaluate(el => el.getAnimations().length)).toBe(1);
  await skip.click();
  await expect(skip).toHaveCount(0);
  expect(await element.evaluate(el => el === document.querySelector('.cinemaLogo'))).toBe(true);
  await expect(mark).toBeFocused();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused();
  await page.reload();
  await expect(skip).toHaveCount(0);
  await expect(hero(page)).toBeVisible();
});

test('active scenes preload two images, suspend hidden tabs and avoid replay', async ({ page }) => {
  const media = new Set();
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/cinematics/') && path.endsWith('.webp')) media.add(path);
  });
  await useReview(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install();
  await page.addInitScript(() => {
    sessionStorage.setItem('poker.cinema.intro-seen', '1');
    window.cinemaHidden = false;
    Object.defineProperty(document, 'hidden', { get: () => window.cinemaHidden });
  });
  await page.goto('/');
  const stage = page.locator('.cinemaStage');
  await expect(stage).toHaveAttribute('data-scene', 'club-main');
  await expect.poll(() => media.size).toBe(2);
  await page.evaluate(() => { window.cinemaHidden = true; document.dispatchEvent(new Event('visibilitychange')); });
  await expect(stage).toHaveAttribute('data-still', 'true');
  await page.clock.fastForward(25000);
  await expect(stage).toHaveAttribute('data-scene', 'club-main');
  await page.evaluate(() => { window.cinemaHidden = false; document.dispatchEvent(new Event('visibilitychange')); });
  await expect(stage).not.toHaveAttribute('data-still', 'true');
  await page.clock.fastForward(20000);
  await expect(stage).not.toHaveAttribute('data-scene', 'club-main');
  await expect.poll(() => media.size).toBe(3);
  await page.clock.fastForward(2000);
  await expect(page.locator('.cinemaFrame')).toHaveCount(1);
});

test('missing scene assets fall back and keep navigation usable', async ({ page }) => {
  await useReview(page, false);
  await page.route('**/cinematics/**/*.webp', route => route.fulfill({ status: 404, body: '' }));
  await page.goto('/');
  await expect(page.locator('.cinemaStage')).toHaveAttribute('data-scene', 'room-fallback');
  await expect(hero(page)).toHaveAttribute('src', '/assets/black-glass/environments/club-room.webp');
  await expect(page.getByRole('link', { name: signIn })).toBeVisible();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
});

test('directory uses real fields, an invite keeps the auth route, and entry releases the background', async ({ page }) => {
  const requests = await useReview(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Play bots' })).toBeVisible();
  expect(requests).not.toContain('/api/hosted-games');
  await page.getByRole('button', { name: 'Browse tables' }).click();
  const dialog = page.getByRole('dialog', { name: 'Browse tables' });
  await expect(dialog.getByRole('link').first()).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Find a game' }).fill('no fixture matches this');
  await expect(dialog.getByRole('status')).toContainText('No games match your filters');
  await dialog.getByRole('textbox', { name: 'Find a game' }).fill('');
  await dialog.getByRole('combobox', { name: 'Sort by' }).selectOption('seats');
  await dialog.getByRole('checkbox', { name: 'Show details' }).check();
  await expect(dialog.getByText(`Public listing · ${code}`)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Join table' }).click();
  await page.getByRole('textbox', { name: /table code or invite/ }).fill(`https://example.test/#/table/${code}?token=old-code`);
  await page.getByRole('button', { name: 'Open invitation' }).click();
  await expect(page).toHaveURL(new RegExp(`#/table/${code}$`));
  await expect(page.getByRole('button', { name: 'Take a Seat' })).toBeVisible();
  await expect(page.locator('.cinemaStage')).toHaveCount(0);
  await page.getByRole('button', { name: 'Take a Seat' }).click();
  await expect(page.locator('.ftp3Stage')).toBeVisible();
  await expect(page.locator('[data-bg-seat]')).toHaveCount(8);
  await expect(page.locator('.cinemaStage')).toHaveCount(0);
});

test('quality and audio changes persist, and returning home never replays a route entry', async ({ page }) => {
  await useReview(page);
  await page.goto(`/#/table/${code}`);
  await expect(page.getByRole('button', { name: 'Take a Seat' })).toBeVisible();
  await page.getByRole('button', { name: /Lobby/ }).click();
  await expect(page.getByRole('button', { name: 'Skip intro' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('combobox', { name: 'Cinematic quality' }).selectOption('economy');
  await expect(hero(page)).toHaveAttribute('src', /-m\.webp$/);
  await page.getByRole('switch', { name: /Background motion/ }).uncheck();
  await page.getByRole('button', { name: 'Audio', exact: true }).click();
  await expect(page.getByRole('slider', { name: 'Room ambience volume' })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Lounge music volume' })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Card sounds' })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Chip sounds' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Lounge music' }).check();
  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('combobox', { name: 'Cinematic quality' })).toHaveValue('economy');
  await expect(page.getByRole('switch', { name: /Background motion/ })).not.toBeChecked();
  await page.getByRole('button', { name: 'Audio', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Lounge music' })).toBeChecked();
});

for (const [label, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844], ['small-phone', 320, 640], ['landscape', 844, 390]]) {
  test(`review capture and essential actions fit ${label}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await useReview(page, false);
    await page.goto('/');
    await expect(page.locator('.cinemaStage')).toHaveAttribute('data-scene', 'club-main');
    await expect(page.getByRole('link', { name: signIn })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Appearance' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('link', { name: 'PØker home' })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await shot(page, `home-${label}`);
    if (label === 'small-phone' || label === 'landscape') return;

    await useReview(page);
    await page.evaluate(() => sessionStorage.removeItem('poker.cinema.last-scene'));
    await page.reload();
    await expect(page.getByRole('link', { name: 'Play bots' })).toBeInViewport({ ratio: 1 });
    await shot(page, `lobby-${label}`);
    await page.getByRole('button', { name: 'Browse tables' }).click();
    await expect(page.getByRole('link', { name: new RegExp(reviewGames[0].host) })).toBeVisible();
    await shot(page, `browse-${label}`);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('combobox', { name: 'Cinematic quality' })).toBeVisible();
    await shot(page, `settings-${label}`);
    await page.goto(`/#/table/${code}`);
    await expect(page.getByRole('button', { name: 'Take a Seat' })).toBeVisible();
    await shot(page, `entry-${label}`);
  });
}
