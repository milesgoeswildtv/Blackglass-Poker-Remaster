import { test, expect } from '@playwright/test';
import { reviewAccount } from './poker-review-fixtures.mjs';

for (const viewport of [{width:1440,height:900},{width:390,height:664}]) {
  test(`licensed hosts can review a custom CØIN split at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => sessionStorage.setItem('poker.cinema.intro-seen','1'));
    await page.route('https://telegram.org/js/**', route=>route.fulfill({body:''}));
    let created;
    await page.route('**/api/**', route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==='/api/auth/me')return route.fulfill({json:{...reviewAccount,hostAccess:true}});
      if(path==='/api/coin-wallet')return route.fulfill({json:{balance:15000}});
      if(path==='/api/hosted-games')return route.fulfill({json:{games:[]}});
      if(path==='/api/tournaments'){
        created=route.request().postDataJSON();
        return route.fulfill({status:201,json:{code:'EVNT01',token:'seat-token'}});
      }
      return route.fulfill({status:404,json:{}});
    });
    await page.goto('/');
    await page.getByRole('button',{name:'Tournaments',exact:true}).click();
    const dialog=page.getByRole('dialog');
    await dialog.getByRole('button',{name:'Host tournament'}).click();
    const mode=dialog.getByLabel('Tournament mode');
    await expect(dialog.getByRole('region',{name:'Prize distribution'})).toHaveCount(0);
    await mode.selectOption('coin');
    await dialog.getByLabel('Exact buy-in').fill('1000');
    await dialog.getByLabel('Maximum participants').fill('10');
    await dialog.getByRole('button',{name:'Add paid position'}).click();
    await dialog.getByRole('button',{name:'Add paid position'}).click();
    const submit=dialog.getByRole('button',{name:/Open tournament registration/});
    await expect(submit).toBeDisabled();
    await dialog.getByLabel('Place 1 (%)').fill('50');
    await dialog.getByLabel('Place 2 (%)').fill('30');
    await dialog.getByLabel('Place 3 (%)').fill('20');
    await expect(dialog.getByText('Allocated 100% · 0% unallocated')).toBeVisible();
    await expect(dialog.getByText('Projected pool 10,000 CØIN at 10 seats')).toBeVisible();
    await expect(dialog.getByText('5,000 CØIN · +4,000 CØIN net')).toBeVisible();
    await expect(dialog.getByText(/1,000 starting chips · 20\/50 blinds/)).toBeVisible();
    expect(await dialog.evaluate(element=>element.scrollWidth-element.clientWidth)).toBeLessThanOrEqual(1);
    await submit.click();
    await expect(page).toHaveURL(/#\/tournament\/EVNT01$/);
    expect(created).toMatchObject({mode:'coin',buyIn:1000,maxPlayers:10,shares:[5000,3000,2000],requestId:expect.any(String)});
  });

  test(`recovery and confirmed refunds update the existing tournament screen at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => sessionStorage.setItem('poker.cinema.intro-seen','1'));
    await page.route('https://telegram.org/js/**', route=>route.fulfill({body:''}));
    const session={playerId:'seat',provisioned:true,tableNumber:1,seat:1};
    const finance={status:'committed',pool:200,buyIn:100,awards:[]};
    let tournament={status:'recovering',finance,recovery:{status:'holding'},players:[]};
    await page.route('**/api/**',route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==='/api/auth/me')return route.fulfill({json:reviewAccount});
      if(path==='/api/coin-wallet')return route.fulfill({json:{balance:1000}});
      if(path==='/api/tournaments/EVNT02/session')return route.fulfill({json:{tournament,session}});
      return route.fulfill({status:404,json:{}});
    });
    await page.goto('/#/tournament/EVNT02?token=test-seat-token');
    await expect(page.getByRole('heading',{name:'Gameplay suspended.'})).toBeVisible();
    tournament={...tournament,recovery:{status:'review'}};
    await expect(page.getByText('The tournament is awaiting an operator review.')).toBeVisible();
    tournament={...tournament,status:'cancelling'};
    await expect(page.getByRole('heading',{name:'Cancellation in progress.'})).toBeVisible();
    tournament={...tournament,status:'ended',cancelled:true,finance:{...finance,status:'refunded',pool:0}};
    await expect(page.getByText('Buy-ins refunded to CrashØut NetwØrk.')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(viewport.width);
  });
}
