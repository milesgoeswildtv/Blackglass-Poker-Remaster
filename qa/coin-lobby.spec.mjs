import { test, expect } from '@playwright/test';
import { code, token, reviewAccount, reviewState } from './poker-review-fixtures.mjs';

const table = { kind:'table', code, host:'Nova', seated:3, capacity:8, status:'seating',
  tier:'a', buyIn:250, startingChips:250, fundedPot:750 };
const terms = { available:true, buy_ins:{d:50,a:250,o:1500}, min_players:4 };
const offer = { amount:500, currency:'usd' };

for (const [width,height] of [[1440,900],[320,640]]) {
  test(`funded creation, invitations, and tournament navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({width,height});
    const requests=[];
    let own=false;
    await page.route('https://telegram.org/js/**', route=>route.fulfill({body:''}));
    await page.route('**/api/**', async route=>{
      const request=route.request();
      const path=new URL(request.url()).pathname;
      if(path==='/api/auth/me')return route.fulfill({json:{...reviewAccount,hostAccess:false,hostOffer:offer}});
      if(path==='/api/hosted-games')return route.fulfill({json:{games:[
        {...table,own}, {...table,code:'FULL01',status:'full',seated:8},
        {...table,code:'LIVE01',status:'in-progress',seated:5},
        {kind:'tournament',code:'EVENT1',host:'Night event',seated:5,capacity:50,status:'seating'}
      ]}});
      if(path.endsWith('/coin-terms'))return route.fulfill({json:terms});
      if(path==='/api/coin-wallet')return route.fulfill({json:{balance:2000}});
      if(path===`/api/tables/${code}/entry`)return route.fulfill({json:{table:{...table,own},balance:2000}});
      if(path.endsWith('/entry'))return route.fulfill({status:404,json:{error:'No table was found for that invitation.'}});
      if(path==='/api/tables'||path.endsWith('/join')){
        requests.push(request.postDataJSON());
        own=true;
        return route.fulfill({json:{code,token}});
      }
      if(path===`/api/tables/${code}`){
        const state=reviewState('hand');
        return route.fulfill({json:{...state,startingChips:250,started:false,street:'waiting',capacity:8,
          coinTable:{tier:'a',buyIn:250,fundedPot:1000,minPlayers:4}}});
      }
      return route.fulfill({status:404,json:{}});
    });

    await page.goto('/');
    const create=page.getByRole('button',{name:'Create a table'});
    await create.click();
    let dialog=page.getByRole('dialog');
    await expect(dialog.getByRole('group',{name:'CØIN tiers'}).getByRole('button')).toHaveCount(3);
    await expect(dialog.getByRole('textbox')).toHaveCount(0);
    await dialog.getByRole('button',{name:/A TIER/}).click();
    await expect(dialog.getByText('1,250 CØIN',{exact:true})).toBeVisible();
    expect(await dialog.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
    await expect(create).toBeFocused();

    await page.getByRole('button',{name:'Join table'}).click();
    dialog=page.getByRole('dialog');
    await expect(dialog.getByText('In progress',{exact:true})).toBeVisible();
    await expect(dialog.getByText('Full',{exact:true})).toBeVisible();
    await dialog.getByRole('textbox',{name:'Invitation code or link'}).fill('BAD000');
    await dialog.getByRole('button',{name:'Find table'}).click();
    await expect(dialog.getByRole('alert')).toContainText('No table was found');
    await dialog.getByRole('textbox',{name:'Invitation code or link'}).fill(code);
    await dialog.getByRole('button',{name:'Find table'}).click();
    await expect(dialog.getByText('750 CØIN',{exact:true})).toBeVisible();
    await expect(dialog.getByText('1,750 CØIN',{exact:true})).toBeVisible();
    expect(requests).toHaveLength(0);
    await dialog.getByRole('button',{name:'Back to active tables'}).click();
    await expect(dialog.getByRole('textbox',{name:'Invitation code or link'})).toBeFocused();
    await dialog.getByRole('button',{name:'Find table'}).click();
    await dialog.getByRole('button',{name:'Join for 250 CØIN'}).click();
    await expect(page.getByRole('button',{name:'View table directory'})).toBeVisible();
    expect(requests).toEqual([{coinQuote:250}]);
    await page.getByRole('button',{name:'View table directory'}).click();
    await expect(page.getByRole('link',{name:/Return/})).toHaveAttribute('href',`#/table/${code}`);
    await page.keyboard.press('Escape');

    await page.getByRole('button',{name:'Tournaments'}).click();
    dialog=page.getByRole('dialog');
    await expect(dialog.getByText('$5 USD',{exact:true})).toBeVisible();
    await expect(dialog.getByRole('link',{name:'View event'})).toHaveAttribute('href','#/tournament/EVENT1');
    await expect(dialog.getByRole('button',{name:'Host tournament'})).toHaveCount(0);
    await page.keyboard.press('Escape');
    await create.click();
    await page.getByRole('button',{name:'Create table · 50 CØIN'}).click();
    await expect(page).toHaveURL(new RegExp(`#/table/${code}$`));
    expect(requests[1]).toMatchObject({coinTier:'d',coinQuote:50,requestId:expect.any(String)});
    expect(Object.keys(requests[1])).toHaveLength(3);
  });
}

test('play-chip table creation stays available while funded admission is off', async ({ page }) => {
  await page.setViewportSize({ width:390,height:844 });
  await page.route('https://telegram.org/js/**', route=>route.fulfill({body:''}));
  let creation;
  await page.route('**/api/**', route => {
    const path=new URL(route.request().url()).pathname;
    if(path==='/api/auth/me')return route.fulfill({json:reviewAccount});
    if(path.endsWith('/coin-terms'))return route.fulfill({json:{...terms,available:false}});
    if(path==='/api/tables'){
      creation=route.request().postDataJSON();
      return route.fulfill({json:{code,token}});
    }
    return route.fulfill({status:404,json:{}});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Create a table'}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByRole('button',{name:'Create table · 50 CØIN'})).toBeDisabled();
  await dialog.getByRole('button',{name:'Create a play-chip table'}).click();
  await expect(page).toHaveURL(new RegExp(`#/table/${code}$`));
  expect(creation).toEqual({mode:'play-chip',requestId:expect.any(String)});
});
