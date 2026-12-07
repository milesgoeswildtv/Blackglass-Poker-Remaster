import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
const evidenceDir='artifacts/browser-qa-gameplay',baselinePath='artifacts/gameplay-baseline/geometry.json',CODE='QA010A',HERO='p0';
const players=Array.from({length:9},(_,i)=>({id:`p${i}`,token:i===0?'qa-token':`token-${i}`,name:i===0?'Miles QA':`Opponent ${i}`,chips:i===3?0:12500-i*650,bet:[0,400,800,1200,0,600,0,900,300][i],cards:i===0?['As','Kd']:['',''],host:i===0,timeBankMs:i===0?30000:0,turn:i===2,folded:i===1,eliminated:false,sittingOut:i===4,cosmetic:'default',avatarUrl:''}));
function activeState(overrides={}){return {code:CODE,started:true,paused:false,street:'river',handNumber:42,dealerIndex:1,smallBlind:50,bigBlind:100,players,board:['Ah','7d','Tc','2s','9h'],pot:6200,livePots:[{amount:4800},{amount:1400}],toCall:900,currentBet:1200,raiseTo:2100,canRaise:true,canAllIn:true,turnDeadline:Date.now()+25000,handStrength:'TOP PAIR',blindMinutes:10,blindLevel:0,blindStructure:[[50,100],[75,150]],levelStartedAt:Date.now()-30000,chat:[],handHistory:[],lastResult:null,...overrides}}
function pregameState(){return activeState({started:false,paused:false,street:'waiting',handNumber:0,board:[],pot:0,livePots:[],toCall:0,currentBet:0,raiseTo:0,canRaise:false,canAllIn:false,turnDeadline:null,handStrength:'',levelStartedAt:null})}
function showdownState({confirmed=false,shown=false,rabbit=false}={}){const ps=players.map(p=>({...p,turn:false,cards:p.id===HERO?['As','Kd']:p.id==='p2'?['Qh','Qs']:['','']}));return activeState({players:ps,street:'showdown',pot:0,livePots:[],lastResult:{settledPot:6200,awards:[{playerId:'p2',amount:6200}],mucked:shown?[]:[{playerId:HERO,confirmed}],revealed:shown?[{playerId:HERO,reason:'voluntary'}]:[],uncontested:true,board:['Ah','7d','Tc'],rabbitBoard:rabbit?['Ah','7d','Tc','2s','9h']:[]}})}
function tournamentView(){return {session:{playerId:HERO,token:'qa-token',tableNumber:1,seat:1,host:false,provisioned:true,eliminated:false},tournament:{status:'running',fieldRemaining:18,players:players.map((p,i)=>({id:p.id,name:p.name,stack:p.chips,eliminated:false,tableNumber:1,seat:i+1})),tables:[{tableNumber:1,playerIds:players.map(p=>p.id)}]}}}
async function installBoundaryMocks(page,{state=activeState(),spectator=false,tournament=false}={}){await page.addInitScript(()=>{class FakeWebSocket{static OPEN=1;static CLOSED=3;constructor(){window.qaCurrentSocket=this;this.readyState=0;setTimeout(()=>{this.readyState=1;this.onopen?.({})},0)}send(){}close(code=1000){this.readyState=3;this.onclose?.({code})}addEventListener(){}removeEventListener(){}}window.WebSocket=FakeWebSocket});await page.route('https://telegram.org/js/telegram-web-app.js?*',r=>r.fulfill({status:200,contentType:'application/javascript',body:''}));await page.route('**/api/**',async route=>{const req=route.request(),u=new URL(req.url()),path=u.pathname;const json=body=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});if(path==='/api/auth/me')return json({canonicalAccountId:'qa',identity:{provider:'discord',displayName:'Miles QA'},account:{equipped:'default',inventory:['default']},ownerTools:false,ownerToolsConfigured:true,testBotToolsEnabled:false});if(path==='/api/access/invite/claim')return json({ok:true});if(tournament&&path===`/api/tournaments/${CODE}/session`)return json(tournamentView());if(tournament&&path===`/api/tournaments/${CODE}`)return json(tournamentView().tournament);if(path===`/api/${tournament?'tournaments':'tables'}/${CODE}${tournament?'/table':''}`&&req.method()==='GET'){const served=spectator?{...state,players:state.players.map(({token,cards,...player})=>({...player,cards:['','']})),viewer:{type:'spectator',name:'Rail QA'}}:state;return json(served)}if(path.endsWith('/action')&&req.method()==='POST')return json(state);if(path.endsWith('/throwable')&&req.method()==='POST')return json({event:{id:'qa-throw',throwableId:'poop',senderId:HERO,targetId:'p2'}});if(path.endsWith('/chat'))return json({ok:true});return route.fulfill({status:501,contentType:'application/json',body:JSON.stringify({error:`Unexpected QA request ${req.method()} ${path}`})})})}
async function openTable(page,opts={}){await installBoundaryMocks(page,opts);const hash=opts.tournament?`#/tournament/${CODE}?token=qa-token`:`#/table/${CODE}?token=qa-token`;await page.goto('/'+hash);await expect(page.locator('.ftp3Stage')).toBeVisible();await page.evaluate(()=>document.fonts.ready)}
async function shot(page,name){await fs.mkdir(evidenceDir,{recursive:true});await page.screenshot({path:`${evidenceDir}/${name}.png`,animations:'disabled',fullPage:false})}
async function geometry(page){return page.evaluate(()=>{const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}};const units=[...document.querySelectorAll('.ftp3SeatUnit')].map(el=>({seat:el.dataset.seat,unit:rect(el),plaque:rect(el.querySelector('.ftp3SeatPlaque')),seatX:el.style.getPropertyValue('--seat-x'),seatY:el.style.getPropertyValue('--seat-y'),betX:el.style.getPropertyValue('--bet-x'),betY:el.style.getPropertyValue('--bet-y'),bet:el.querySelector('.ftp3Bet')?rect(el.querySelector('.ftp3Bet')):null}));const q=s=>{const e=document.querySelector(s);return e?rect(e):null};return {layout:'black-glass',viewport:{width:innerWidth,height:innerHeight},stage:q('.ftp3Stage'),units,hero:q('.ftp3Hero'),heroPlaque:q('.ftp3HeroPlaque'),board:q('.ftp3Board'),pot:q('.ftp3Pot'),sidepots:q('.ftp3SidePots'),actionDock:q('.ftp3ActionDock')}})}
function compareGeometry(actual,expected){expect(actual.units.map(x=>[x.seat,x.seatX,x.seatY,x.betX,x.betY])).toEqual(expected.units.map(x=>[x.seat,x.seatX,x.seatY,x.betX,x.betY]));for(const k of ['stage','hero','heroPlaque','board','pot','sidepots','actionDock'])for(const p of ['x','y','width','height'])expect(Math.abs(actual[k][p]-expected[k][p]),`${k}.${p}`).toBeLessThanOrEqual(1);for(let i=0;i<actual.units.length;i++)for(const box of ['unit','plaque'])for(const p of ['x','y','width','height'])expect(Math.abs(actual.units[i][box][p]-expected.units[i][box][p]),`seat${i}.${box}.${p}`).toBeLessThanOrEqual(1)}
async function assertCriticalTypeFloor(page,label){const failures=await page.evaluate(({label})=>{const selectors=['.ftp3HeaderBrand span','.ftp3TopCommands button','.ftp3SeatCopy b','.ftp3SeatCopy strong','.ftp3Board .card span','.ftp3Pos','.ftp3Clock','.ftp3Away','.ftp3Bet','.ftp3Street','.ftp3Pot small','.ftp3Pot strong','.ftp3SidePots small','.ftp3SidePots b','.ftp3HeroPlaque small','.ftp3HeroPlaque b','.ftp3HeroPlaque em','.ftp3ExtraTime','.ftp3UtilityBar button','.ftp3ActionRow button','.ftp3ActionRow button small','.ftp3RaiseRow>span','.ftp3RaiseRow button','.ftp3PreActions>small','.ftp3PreActions button','.ftp3ShowdownChoice small','.ftp3ShowdownChoice b','.ftp3ShowdownChoice button','.ftp3Rabbit small','.ftp3Rabbit button','.ftp3StateNotice','.ftp3Watching','.ftp3SittingOut','.spectatorRibbon','.mttFieldBar'];const bad=[];for(const selector of selectors)for(const el of document.querySelectorAll(selector)){const s=getComputedStyle(el),r=el.getBoundingClientRect();if(s.display==='none'||s.visibility==='hidden'||r.width===0||r.height===0)continue;const size=parseFloat(s.fontSize);if(size<11)bad.push({label,selector,text:(el.textContent||'').trim().slice(0,80),fontSize:size})}return bad},{label});expect(failures,JSON.stringify(failures,null,2)).toEqual([])}
test.beforeEach(async()=>{await fs.mkdir(evidenceDir,{recursive:true})});
async function assertTicketReadability(page){const failures=await page.evaluate(()=>{const rect=el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};const overlap=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top))>0;const out=[];for(const plaque of document.querySelectorAll('.ftp3SeatPlaque')){const stack=plaque.querySelector('.ftp3SeatCopy strong');if(!stack)continue;const sr=rect(stack),pr=rect(plaque);if(sr.left<pr.left||sr.right>pr.right||sr.top<pr.top||sr.bottom>pr.bottom)out.push({kind:'stack-containment',stack:stack.textContent?.trim(),stackBox:sr,plaqueBox:pr});for(const selector of ['.ftp3Pos','.ftp3Clock','.ftp3Away','.ftp3Win']){const el=plaque.querySelector(selector);if(!el)continue;const s=getComputedStyle(el),r=el.getBoundingClientRect();if(s.display==='none'||s.visibility==='hidden'||r.width===0||r.height===0)continue;const er=rect(el);if(overlap(sr,er))out.push({kind:'stack-overlap',selector,stack:stack.textContent?.trim(),stackBox:sr,otherBox:er})}}return out});expect(failures,JSON.stringify(failures,null,2)).toEqual([]);const d=page.locator('.ftp3SeatPlaque').filter({has:page.locator('.ftp3Pos',{hasText:'D'})});await expect(d.locator('.ftp3SeatCopy strong')).toHaveText('11,850');const dBoxes=await d.evaluate(el=>{const a=el.querySelector('.ftp3SeatCopy strong').getBoundingClientRect(),b=el.querySelector('.ftp3Pos').getBoundingClientRect();return {stack:{left:a.left,right:a.right,top:a.top,bottom:a.bottom},marker:{left:b.left,right:b.right,top:b.top,bottom:b.bottom}}});expect(Math.max(0,Math.min(dBoxes.stack.right,dBoxes.marker.right)-Math.max(dBoxes.stack.left,dBoxes.marker.left))*Math.max(0,Math.min(dBoxes.stack.bottom,dBoxes.marker.bottom)-Math.max(dBoxes.stack.top,dBoxes.marker.top))).toBe(0)}
test('active 9-seat table preserves source-owned values and BLACK GLASS geometry',async({page})=>{await page.setViewportSize({width:1440,height:900});await openTable(page);await expect(page.locator('.ftp3SeatUnit')).toHaveCount(8);await expect(page.locator('[data-throw-player]')).toHaveCount(9);await expect(page.locator('.ftp3Board .card')).toHaveCount(5);await expect(page.locator('.ftp3SidePots')).toContainText('MAIN');await expect(page.locator('.ftp3SidePots')).toContainText('SIDE 1');await expect(page.locator('.ftp3Bet')).toHaveCount(6);await expect(page.locator('.ftp3Clock')).toBeVisible();await expect(page.locator('.ftp3Seat.folded')).toHaveCount(1);await expect(page.locator('.ftp3Seat.allin')).toHaveCount(1);await expect(page.locator('.ftp3Away')).toHaveText('AWAY');for(const label of ['D','SB','BB'])await expect(page.locator('.ftp3Pos',{hasText:label})).toHaveCount(1);await expect(page.locator('.ftp3HeroCards .card')).toHaveCount(2);await assertTicketReadability(page);await expect(page.getByRole('button',{name:/Chat/})).toBeVisible();await expect(page.getByRole('button',{name:'Hand Log'})).toBeVisible();const g=await geometry(page);await fs.writeFile(`${evidenceDir}/geometry.json`,JSON.stringify(g,null,2));try{const baseline=JSON.parse(await fs.readFile(baselinePath,'utf8'));if(baseline.layout===g.layout)compareGeometry(g,baseline)}catch(e){if(e?.code!=='ENOENT')throw e}await shot(page,'gameplay-active-9-seat-1440x900')});
test('hero legal-action dock preserves Fold Call Raise All In raise sizing and time bank',async({page})=>{const ps=players.map(p=>({...p,turn:p.id===HERO}));await page.setViewportSize({width:1440,height:900});await openTable(page,{state:activeState({players:ps})});for(const label of ['Fold','Call','Raise','All In'])await expect(page.getByRole('button',{name:new RegExp(`^${label}`,'i')})).toBeVisible();await expect(page.locator('.ftp3RaiseRow input[type=range]')).toBeVisible();for(const label of ['25%','50%','75%','Max'])await expect(page.getByRole('button',{name:label,exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'+15s',exact:true})).toBeVisible();await shot(page,'gameplay-hero-actions')});
test('hero Check state remains exact',async({page})=>{const ps=players.map(p=>({...p,turn:p.id===HERO,sittingOut:false}));await page.setViewportSize({width:1440,height:900});await openTable(page,{state:activeState({players:ps,toCall:0})});await expect(page.getByRole('button',{name:'Check',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:/^Call/i})).toHaveCount(0);await shot(page,'gameplay-hero-check')});
test('hero sitting-out state remains exact',async({page})=>{const ps=players.map(p=>({...p,turn:false,sittingOut:p.id===HERO}));await page.setViewportSize({width:1440,height:900});await openTable(page,{state:activeState({players:ps})});await expect(page.getByText('SITTING OUT • BLINDS STILL POST • YOU AUTO-FOLD',{exact:true})).toBeVisible();for(const label of ['Fold','Call','Check','Raise','All In'])await expect(page.getByRole('button',{name:new RegExp('^'+label,'i')})).toHaveCount(0);await shot(page,'gameplay-hero-sitting-out')});
test('rabbit revealed state remains exact',async({page})=>{await page.setViewportSize({width:1440,height:900});await openTable(page,{state:showdownState({shown:true,rabbit:true})});await expect(page.getByText('RABBIT RAN • HYPOTHETICAL ONLY',{exact:true})).toBeVisible();await shot(page,'gameplay-rabbit-revealed')});
test('gameplay-critical typography is at least 11px at desktop compact and short-height',async({browser})=>{for(const viewport of [{width:1440,height:900,name:'desktop'},{width:390,height:844,name:'compact'},{width:1100,height:600,name:'short'}]){const page=await browser.newPage({viewport:{width:viewport.width,height:viewport.height}});const ps=players.map(p=>({...p,turn:p.id===HERO,sittingOut:p.id==='p4'}));await openTable(page,{state:activeState({players:ps})});await assertCriticalTypeFloor(page,viewport.name+'-actions');await page.close()}});
test('pre-action state remains source-owned',async({page})=>{await page.setViewportSize({width:1440,height:900});await openTable(page);await expect(page.getByText('PRE-ACTION')).toBeVisible();for(const label of ['Check / Fold','Check','Call Any'])await expect(page.getByRole('button',{name:label,exact:true})).toBeVisible();await page.getByRole('button',{name:'Check / Fold',exact:true}).click();await expect(page.getByRole('button',{name:'Check / Fold',exact:true})).toHaveClass(/active/);await shot(page,'gameplay-pre-action')});
test('showdown choice remains exact',async({page})=>{await page.setViewportSize({width:1440,height:900});await openTable(page,{state:showdownState()});await expect(page.getByRole('button',{name:'Show Hand'})).toBeVisible();await expect(page.getByRole('button',{name:'Muck'})).toBeVisible();await shot(page,'gameplay-showdown-choice')});
test('confirmed muck state remains exact',async({page})=>{await openTable(page,{state:showdownState({confirmed:true})});await expect(page.getByText('HAND MUCKED',{exact:true})).toBeVisible()});
test('voluntary shown state remains exact',async({page})=>{await openTable(page,{state:showdownState({shown:true})});await expect(page.getByText('HAND SHOWN',{exact:true})).toBeVisible()});
test('rabbit available remains exact',async({page})=>{await openTable(page,{state:showdownState({shown:true})});await expect(page.getByRole('button',{name:/Rabbit Hunt/})).toBeVisible();await shot(page,'gameplay-rabbit-available')});
test('390px max-density keeps protected targets measurable',async({page})=>{await page.setViewportSize({width:390,height:844});await openTable(page);await expect(page.locator('[data-throw-player]')).toHaveCount(9);for(const el of await page.locator('[data-throw-player]').all())expect(await el.boundingBox()).toBeTruthy();await shot(page,'gameplay-390x844')});
test('portrait selects separate undistorted table art with a visible near seat',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await openTable(page);
  const table=page.locator('.ftp3TableShell');
  await expect.poll(()=>table.evaluate(image=>image.currentSrc)).toMatch(/gunmetal-portrait\.webp$/);
  await expect(page.locator('.ftp3Rail,.ftp3FeltSurface,.ftp3CenterMark')).toHaveCount(0);
  const proof=await page.evaluate(()=>{
    const image=document.querySelector('.ftp3TableShell'),rect=image.getBoundingClientRect();
    const hero=document.querySelector('.ftp3HeroPlaque').getBoundingClientRect();
    return {left:rect.left,right:rect.right,width:innerWidth, hero:hero.bottom, dock:document.querySelector('.ftp3ActionDock').getBoundingClientRect().top,
      background:getComputedStyle(document.querySelector('.gameplayV3Page')).backgroundImage,fit:getComputedStyle(image).objectFit};
  });
  expect(proof.left).toBeGreaterThanOrEqual(0);
  expect(proof.right).toBeLessThanOrEqual(proof.width);
  expect(proof.fit).toBe('contain');
  expect(proof.hero).toBeLessThanOrEqual(proof.dock);
  expect(proof.background).toContain('club-room.webp');
  await shot(page,'gameplay-portrait-near-rail-390x844');
});
test('staging uses the same independently layered room and table',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await openTable(page,{state:pregameState()});
  await expect(page.locator('.pregameRoom')).toBeVisible();
  await expect(page.locator('.ftp3TableShell')).toBeVisible();
  await expect(page.getByRole('button',{name:'Start Game',exact:true})).toBeVisible();
  await expect(page.locator('.pregameTablePage')).toHaveCSS('background-image',/club-room\.webp/);
  await shot(page,'staging-black-glass-390x844');
});
test('independent short-height keeps active controls measurable',async({page})=>{await page.setViewportSize({width:1100,height:600});await openTable(page);await expect(page.locator('.ftp3ActionDock')).toBeVisible();await expect(page.locator('.ftp3Board')).toBeVisible();await shot(page,'gameplay-short-1100x600')});
test('spectator remains read-only on shared table',async({page})=>{await openTable(page,{spectator:true});await expect(page.getByText(/WATCHING AS RAIL QA/)).toBeVisible();await expect(page.getByText(/Watching table • read only/)).toBeVisible();await expect(page.locator('.ftp3SeatUnit')).toHaveCount(9);await expect(page.locator('.ftp3HeroCards')).toHaveCount(0);await expect(page.getByRole('button',{name:'Back to lobby'})).toBeVisible();await expect(page.getByRole('button',{name:/Chat/})).toBeVisible();await expect(page.getByRole('button',{name:'Hand Log'})).toBeVisible();for(const name of [/^Fold/i,'Sit Out','Sit In','Pause','Resume','End Game'])await expect(page.getByRole('button',{name})).toHaveCount(0);await expect(page.locator('.throwableTarget')).toHaveCount(0);await shot(page,'gameplay-spectator')});
test('shared tournament table preserves live table geometry',async({page})=>{await page.setViewportSize({width:1440,height:900});await openTable(page,{tournament:true});await expect(page.locator('.mttFieldBar')).toBeVisible();await expect(page.locator('.ftp3SeatUnit')).toHaveCount(8);await expect(page.locator('.ftp3ActionDock')).toBeVisible();await shot(page,'gameplay-tournament-shared-table')});
test('throw targets and focus remain interactive above decoration',async({page})=>{await openTable(page);const target=page.locator('[data-throw-player="p2"]');await target.focus();await expect(target).toBeFocused();const hit=await target.evaluate(el=>{const r=el.getBoundingClientRect(),top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {w:r.width,h:r.height,hit:top===el||el.contains(top)}});expect(hit.w).toBeGreaterThan(0);expect(hit.h).toBeGreaterThan(0);expect(hit.hit).toBeTruthy();await target.click();await expect(page.getByRole('dialog',{name:/Throw at Opponent 2/})).toBeVisible();await shot(page,'gameplay-throw-target-focus')});

test('drawers open independently and immersion keeps the active hand', async ({ page }) => {
  const seated = players.map(player => ({ ...player, turn: player.id === HERO }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTable(page, { state: activeState({ players: seated }) });
  const room = page.getByRole('complementary', { name: 'Club Room' });
  const session = page.getByRole('complementary', { name: 'Table & Hand Log' });
  const chat = page.getByRole('complementary', { name: 'Table Chat' });
  await page.getByRole('button', { name: 'Room', exact: true }).click();
  await expect(room).toBeVisible();
  await shot(page, 'gameplay-room-expanded');
  await page.getByRole('button', { name: 'Hand Log' }).click();
  await expect(session).toBeVisible();
  await expect(room).toBeVisible();
  await shot(page, 'gameplay-room-and-session-expanded');
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await expect(chat).toBeVisible();
  await expect(session).toBeVisible();
  await expect(room).toBeVisible();
  await chat.getByRole('textbox', { name: 'Table message' }).fill('draft stays at the table');
  await chat.press('Escape');
  await expect(chat).toBeHidden();
  await expect(room).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chat', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await expect(chat.getByRole('textbox')).toHaveValue('draft stays at the table');
  await shot(page, 'gameplay-all-panels-expanded');
  await page.getByRole('button', { name: 'Return to immersion' }).click();
  await expect(room).toBeHidden();
  await expect(session).toBeHidden();
  await expect(chat).toBeHidden();
  await expect(page.getByRole('button', { name: /^Raise/ })).toBeEnabled();
  await expect(page.locator('.ftp3Board .card')).toHaveCount(5);
});

test('numeric bet entry clamps at server-projected bounds and locks in-flight decisions', async ({ page }) => {
  const seated = players.map(player => ({ ...player, turn: player.id === HERO }));
  const state = activeState({ players: seated });
  await openTable(page, { state });
  const bet = page.getByRole('spinbutton', { name: 'Bet size' });
  await bet.fill('40000');
  await bet.blur();
  await expect(bet).toHaveValue('12500');
  await bet.fill('3750');
  const requests = [];
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  await page.route('**/api/tables/*/action', async route => {
    const body = route.request().postDataJSON();
    if (body.type !== 'raise') return route.fallback();
    requests.push(body);
    await hold;
    await route.fulfill({ json: state });
  });
  const raise = page.getByRole('button', { name: /^Raise/ });
  await raise.click();
  await expect(raise).toBeDisabled();
  await expect(page.getByRole('button', { name: /^Call/ })).toBeDisabled();
  expect(requests.map(({ type, amount }) => [type, amount])).toEqual([['raise',3750]]);
  release();
  await expect(raise).toBeEnabled();
});

test('only viewer-visible cards appear and every committed amount stays exact', async ({ page }) => {
  await openTable(page);
  await expect(page.getByRole('img', { name: 'Ace of spades' })).toHaveCount(1);
  await expect(page.locator('.ftp3SeatCards .bgCardFace')).toHaveCount(0);
  await expect(page.locator('.ftp3Pot strong')).toHaveText('6,200');
  await expect(page.locator('.ftp3SidePots b')).toHaveText(['4,800','1,400']);
  await expect(page.locator('.ftp3SeatUnit .ftp3Bet b')).toHaveText(['400','800','1,200','600','900','300']);
});

for (const [label, width, height] of [
  ['ultrawide', 2560, 1080], ['tablet', 820, 1180], ['mobile-landscape', 844, 390],
  ['mobile-portrait', 390, 844]
]) {
  test(`essential actions and cards fit ${label}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openTable(page, { state: activeState({ players: players.map(p => ({ ...p, turn: p.id === HERO })) }) });
    for (const locator of ['.ftp3Board', '.ftp3Pot', '.ftp3HeroPlaque', '.ftp3ActionDock']) {
      await expect(page.locator(locator)).toBeInViewport({ ratio: 1 });
    }
    await expect(page.getByRole('button', { name: /^Call/ })).toBeEnabled();
    await shot(page,`black-glass-${label}`);
  });
}

test('one seated host sees available places in staging', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTable(page, { state: pregameState() });
  const hostOnly = { ...pregameState(), players: [{ ...players[0], cards: [], bet: 0 }] };
  await pushState(page, hostOnly);
  await expect(page.locator('.bgEmptySeat')).toHaveCount(8);
  await expect(page.getByRole('button', { name: 'Start Game' })).toBeInViewport();
  await shot(page, 'black-glass-staging-one-seat');
});

async function pushState(page, state) {
  await page.evaluate(snapshot => {
    window.qaCurrentSocket.onmessage({ data: JSON.stringify({ type: 'state', state: snapshot }) });
  }, state);
}

test('live snapshots render each street, all-in and split awards', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const board = ['Ah','7d','Tc','2s','9h'];
  const playersInHand = players.map(player => ({ ...player, bet: 0 }));
  await openTable(page, { state: pregameState() });
  for (const [street, count] of [['preflop',0],['flop',3],['turn',4],['river',5]]) {
    await pushState(page, activeState({ street, board: board.slice(0,count), players: playersInHand }));
    await expect(page.locator('.ftp3Stage')).toHaveAttribute('data-street', street);
    await expect(page.locator('.ftp3Board .card')).toHaveCount(count);
    if (street === 'preflop') await expect(page.locator('.bgFlyingPiece--card').first()).toBeAttached();
    await expect(page.locator('.bgFlyingPiece')).toHaveCount(0);
    await shot(page, `black-glass-${street}`);
  }
  await expect(page.locator('.ftp3Seat.allin')).toHaveCount(1);
  await shot(page,'black-glass-all-in');
  await pushState(page, {
    ...showdownState(),
    board,
    lastResult: {
      settledPot: 6200,
      pots: [{ amount: 4800, winnerIds: ['p2','p3'] }, { amount: 1400, winnerIds: ['p2'] }],
      awards: [{ playerId: 'p2', amount: 3800 }, { playerId: 'p3', amount: 2400 }],
      returns: [{ playerId: 'p5', amount: 100 }]
    }
  });
  await expect(page.locator('.ftp3Seat.winner')).toHaveCount(2);
  await expect(page.locator('.ftp3Seat.winner .ftp3Win')).toHaveText(['+3,800','+2,400']);
  await expect(page.locator('.ftp3SidePots b')).toHaveText(['4,800','1,400']);
  await expect(page.locator('.bgFlyingPiece--chip').first()).toBeAttached();
  await expect(page.locator('.bgFlyingPiece')).toHaveCount(0);
  await shot(page,'black-glass-showdown-split-side-pots');
});

test('table reconnect indicator recovers without losing the hand', async ({ page }) => {
  await openTable(page);
  await page.evaluate(() => window.qaCurrentSocket.close(1011));
  await expect(page.getByRole('status').filter({hasText:'Reconnecting'})).toBeVisible();
  await shot(page,'black-glass-reconnecting');
  await expect(page.getByRole('status').filter({hasText:'Reconnecting'})).toBeHidden();
  await expect(page.locator('.ftp3Pot strong')).toHaveText('6,200');
  await expect(page.locator('.ftp3Board .card')).toHaveCount(5);
});

test('portrait touch drawers leave the active decision reachable', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const seated = players.map(player => ({ ...player, turn: player.id === HERO }));
    await openTable(page, { state: activeState({ players: seated }) });
    await page.getByRole('button', { name: 'Hand Log' }).tap();
    await page.getByRole('button', { name: 'Chat', exact: true }).tap();
    await expect(page.getByRole('complementary', { name: 'Table & Hand Log' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Table Chat' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Call/ })).toBeEnabled();
    const actionHit = await page.getByRole('button', { name: /^Call/ }).evaluate(button => {
      const box = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    });
    expect(actionHit).toBeTruthy();
    await shot(page, 'black-glass-portrait-drawers');
    await page.getByRole('button', { name: 'Return to immersion' }).tap();
    await expect(page.getByRole('complementary', { name: 'Table Chat' })).toBeHidden();
    await expect(page.locator('.ftp3Board .card')).toHaveCount(5);
  } finally {
    await page.close();
  }
});
