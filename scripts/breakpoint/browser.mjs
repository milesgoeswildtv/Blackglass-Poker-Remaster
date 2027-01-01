import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, devices, expect } from '@playwright/test';

function coinLabel(balance) {
  return balance.toLocaleString('en-US') + ' CØIN';
}

export async function browserSmoke(worker, [host, guest], output, tournament = false) {
  const browser = await chromium.launch({
    executablePath: process.env.POKER_CHROMIUM_EXECUTABLE || undefined,
  });
  try {
    async function signedInPage(account, settings) {
      const context = await browser.newContext({ reducedMotion: 'reduce', locale: 'en-US', ...settings });
      await context.route('**/*', route => {
        return new URL(route.request().url()).origin === worker.origin ? route.continue() : route.abort();
      });
      const separator = account.cookie.indexOf('=');
      await context.addCookies([{
        url: worker.origin, name: account.cookie.slice(0, separator), value: account.cookie.slice(separator + 1),
        httpOnly: true,
      }]);
      await context.addInitScript(() => sessionStorage.setItem('poker.cinema.intro-seen', '1'));
      const page = await context.newPage();
      await page.goto(worker.origin, { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('link', { name: 'Play bots' })).toBeVisible();
      return page;
    }

    const desktop = await signedInPage(host, { viewport: { width: 1440, height: 900 } });
    const mobile = await signedInPage(guest, devices['iPhone 13']);
    await desktop.getByRole('button', { name: 'Create a table', exact: true }).click();
    const create = desktop.getByRole('dialog', { name: 'Choose your table.' });
    await expect(create.getByText(coinLabel(host.balance), { exact: true })).toBeVisible();
    await create.getByRole('button', { name: /Create table · 50 CØIN/ }).click();
    await expect(desktop).toHaveURL(/#\/table\/[A-Z0-9]{6}$/);
    const code = new URL(desktop.url()).hash.split('/').at(-1);
    const staging = desktop.getByRole('region', { name: 'PØker staging room' });
    await expect(staging.getByText(/You need 4 players to start/)).toBeVisible();
    await desktop.screenshot({ path: join(output, 'desktop-funded-room.png') });

    await mobile.getByRole('button', { name: 'Join table', exact: true }).click();
    const joinTable = mobile.getByRole('dialog', { name: 'Find an open seat.' });
    await joinTable.getByLabel('Invitation code or link').fill(code);
    await joinTable.getByRole('button', { name: 'Find table' }).click();
    await expect(joinTable.getByRole('button', { name: 'Join for 50 CØIN' })).toBeVisible();
    await joinTable.getByRole('button', { name: 'Back to active tables' }).click();
    const entry = joinTable.getByRole('listitem').filter({ hasText: code });
    await entry.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(joinTable.getByText(coinLabel(guest.balance - 50), { exact: true })).toBeVisible();
    const dialogBounds = await joinTable.boundingBox();
    const viewport = mobile.viewportSize();
    assert.ok(dialogBounds.x >= -1 && dialogBounds.x + dialogBounds.width <= viewport.width + 1);
    await mobile.screenshot({ path: join(output, 'mobile-entry.png') });
    await joinTable.getByRole('button', { name: 'Join for 50 CØIN' }).click();
    await expect(mobile).toHaveURL(new RegExp('#/table/' + code + '$'));
    await mobile.reload({ waitUntil: 'domcontentloaded' });
    await mobile.getByRole('button', { name: 'Leave and refund buy-in' }).click();
    await desktop.getByRole('button', { name: 'Cancel and refund table' }).click();
    await expect(desktop.getByText('Buy-ins refunded', { exact: true })).toBeVisible();

    let tournamentCode;
    if(tournament){
      await desktop.goto(worker.origin+'/#/tournaments',{waitUntil:'domcontentloaded'});
      await desktop.getByRole('button',{name:'Host tournament'}).click();
      const setup=desktop.getByRole('dialog');
      await setup.getByLabel('Tournament mode').selectOption('coin');
      await setup.getByLabel('Exact buy-in').fill('1000');
      await setup.getByLabel('Maximum participants').fill('10');
      await setup.getByRole('button',{name:'Add paid position'}).click();
      await setup.getByRole('button',{name:'Add paid position'}).click();
      for(const [index,share] of [50,30,20].entries())await setup.getByLabel(`Place ${index+1} (%)`).fill(String(share));
      await expect(setup.getByText('Projected pool 10,000 CØIN at 10 seats')).toBeVisible();
      await desktop.screenshot({path:join(output,'desktop-prize-editor.png')});
      await setup.getByRole('button',{name:/Open tournament registration/}).click();
      await expect(desktop).toHaveURL(/#\/tournament\/[A-Z0-9]{6}$/);
      tournamentCode=new URL(desktop.url()).hash.split('/').at(-1);
      await mobile.goto(worker.origin+'/#/tournament/'+tournamentCode,{waitUntil:'domcontentloaded'});
      await mobile.getByRole('button',{name:'Join for 1,000 CØIN'}).click();
      await expect(mobile.getByText(/Prize pool 2,000 CØIN/)).toBeVisible();
      await mobile.screenshot({path:join(output,'mobile-funded-tournament.png')});
      await mobile.getByRole('button',{name:'Withdraw and refund buy-in'}).click();
      await expect(mobile.getByRole('button',{name:'Join for 1,000 CØIN'})).toBeVisible();
      desktop.once('dialog', dialog=>dialog.accept());
      await desktop.getByRole('button',{name:'Cancel and refund buy-ins'}).click();
      await expect(desktop.getByText('Buy-ins refunded to CrashØut NetwØrk.')).toBeVisible();
    }
    await mobile.goto(worker.origin, { waitUntil: 'domcontentloaded' });
    await mobile.getByRole('button', { name: 'Tournaments', exact: true }).click();
    const link = mobile.getByRole('link', { name: 'Buy Tournament License' });
    await expect(link).toBeVisible();
    const checkout = new URL(await link.getAttribute('href'));
    assert.match(checkout.hostname, /crashout/i);
    assert.match(checkout.href, /exchange/i);
    return { code, viewports: ['1440×900 Chromium', '390×664 iPhone Chromium emulation'],
      wallet: true, directory: true, invitation: true, roomReload: true, refund: true, exchangeLink: true, tournamentCode };
  } finally {
    await browser.close();
  }
}
