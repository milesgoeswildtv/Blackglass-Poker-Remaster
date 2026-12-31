import test from'node:test';
import assert from'node:assert/strict';
import{AccessRegistry}from'../worker/access-registry.js';
import router from '../worker/router.js';
import { PokerTable } from '../worker/app.js';
import { GameRegistry } from '../worker/game-registry.js';
import{PlayerAccount}from'../worker/player-account.js';
import{accountRequest}from'../worker/account-links.js';
import{gatePokerRequest}from'../worker/auth.js';
import{finalizeHostedGame,handleAccessApi}from'../worker/access.js';

const enc=new TextEncoder();
class MemoryStorage{constructor(){this.map=new Map()}async get(k){return this.map.get(k)}async put(k,v){this.map.set(k,v)}async delete(k){this.map.delete(k)}async setAlarm(){}async list({prefix}){return new Map([...this.map].filter(([key])=>key.startsWith(prefix)))}}
function state(){return{storage:new MemoryStorage()}}
class AccountNamespace{
 constructor(){this.rows=new Map()}
 idFromName(name){return String(name)}
 get(id){id=String(id);if(!this.rows.has(id)){const st=state(),env={ACCOUNTS:this};this.rows.set(id,{st,account:new PlayerAccount(st,env)})}const row=this.rows.get(id);return{fetch:(input,init)=>row.account.fetch(input instanceof Request?input:new Request(input,init))}}
}
async function signedSession(identity,secret){let s='';for(const b of enc.encode(JSON.stringify(identity)))s+=String.fromCharCode(b);const body=btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']),bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(body)));let raw='';for(const b of bytes)raw+=String.fromCharCode(b);const sig=btoa(raw).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');return body+'.'+sig}
async function cookie(identity,secret){return'ftp_account='+await signedSession({...identity,exp:Date.now()+60000},secret)}
function post(url,body){return new Request(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})}
const host={id:'host-account',provider:'discord',providerId:'host-account',username:'host',displayName:'Host'};
const guest={id:'guest-account',provider:'network',providerId:'guest-account',username:'guest',displayName:'Guest'};

test('host keys bind to the first account and cannot be shared to another account',async()=>{
 const registry=new AccessRegistry(state(),{}),generated=await registry.fetch(post('https://access.internal/admin/generate',{type:'permanent',count:1})),g=await generated.json(),key=g.keys[0].key;
 let prepared=await registry.fetch(post('https://access.internal/prepare',{key,fingerprint:'fp-a'})),p=await prepared.json();assert.equal(prepared.status,200);
 let redeemed=await registry.fetch(post('https://access.internal/redeem',{ticket:p.ticket,accountId:'account-a'})),r=await redeemed.json();assert.equal(redeemed.status,200);assert.equal(r.type,'permanent');assert.equal(r.alreadyBound,false);
 prepared=await registry.fetch(post('https://access.internal/prepare',{key,fingerprint:'fp-a'}));p=await prepared.json();redeemed=await registry.fetch(post('https://access.internal/redeem',{ticket:p.ticket,accountId:'account-a'}));r=await redeemed.json();assert.equal(redeemed.status,200);assert.equal(r.alreadyBound,true);
 prepared=await registry.fetch(post('https://access.internal/prepare',{key,fingerprint:'fp-b'}));p=await prepared.json();redeemed=await registry.fetch(post('https://access.internal/redeem',{ticket:p.ticket,accountId:'account-b'}));r=await redeemed.json();assert.equal(redeemed.status,409);assert.match(r.error,/linked to another/i);
});

test('one-time host key creates exactly one game credit and grant is idempotent',async()=>{
 const ns=new AccountNamespace(),env={ACCOUNTS:ns};await accountRequest(env,host,'/sync');
 await accountRequest(env,host,'/access/host-grant',{keyId:'key-one',type:'one-time'});
 await accountRequest(env,host,'/access/host-grant',{keyId:'key-one',type:'one-time'});
 let profile=await accountRequest(env,host,'/profile');assert.equal(profile.account.access.hostCredits,1);assert.equal(profile.account.access.canHost,true);
 const reserved=await accountRequest(env,host,'/access/host-reserve');assert.ok(reserved.reservationId);profile=await accountRequest(env,host,'/profile');assert.equal(profile.account.access.hostCredits,0);assert.equal(profile.account.access.canHost,false);
 await accountRequest(env,host,'/access/host-release',{reservationId:reserved.reservationId});profile=await accountRequest(env,host,'/profile');assert.equal(profile.account.access.hostCredits,1);
 const used=await accountRequest(env,host,'/access/host-reserve');await accountRequest(env,host,'/access/host-finalize',{reservationId:used.reservationId});profile=await accountRequest(env,host,'/profile');assert.equal(profile.account.access.hostCredits,0);await assert.rejects(()=>accountRequest(env,host,'/access/host-reserve'),/Host access required/i);
});

test('permanent host access never consumes a creation credit',async()=>{
 const ns=new AccountNamespace(),env={ACCOUNTS:ns};await accountRequest(env,host,'/sync');await accountRequest(env,host,'/access/host-grant',{keyId:'key-perm',type:'permanent'});
 for(let i=0;i<4;i++){const reserved=await accountRequest(env,host,'/access/host-reserve');assert.equal(reserved.permanent,true);assert.equal(reserved.reservationId,null)}
 const profile=await accountRequest(env,host,'/profile');assert.equal(profile.account.access.permanentHost,true);assert.equal(profile.account.access.canHost,true);assert.equal(profile.account.access.hostCredits,0);
});

test('invite grants are account-bound and do not grant hosting',async()=>{
 const ns=new AccountNamespace(),env={ACCOUNTS:ns};await accountRequest(env,guest,'/sync');await accountRequest(env,guest,'/access/invite-grant',{kind:'table',code:'ABC123',source:'code'});
 const allowed=await accountRequest(env,guest,'/access/invite-check',{kind:'table',code:'ABC123'}),denied=await accountRequest(env,guest,'/access/invite-check',{kind:'table',code:'ZZZ999'}),profile=await accountRequest(env,guest,'/profile');
 assert.equal(allowed.allowed,true);assert.equal(denied.allowed,false);assert.equal(profile.account.access.canHost,false);assert.equal(profile.account.access.latestInvite.code,'ABC123');
});

test('Network players do not need a host pass for standard tables or tournament registration',async()=>{
 const ns=new AccountNamespace(),secret='access-gate-secret',env={ACCOUNTS:ns,AUTH_SECRET:secret,CRASHOUT_POKER_ADAPTER_KEY:'a'.repeat(32)};
 await accountRequest(env,guest,'/sync');
 const c=await cookie(guest,secret),originalFetch=globalThis.fetch;
 globalThis.fetch=async()=>Response.json({host_access:false});
 try{
  const gated=await gatePokerRequest(new Request('https://crashout.test/api/tournaments',{method:'POST',headers:{cookie:c},body:'{}'}),env);
  assert.equal(gated.response.status,403);
  const table=await gatePokerRequest(new Request('https://crashout.test/api/tables',{method:'POST',headers:{cookie:c},body:'{}'}),env);
  assert.equal(table.response,null);
  for(const path of ['/api/tables/ABC123','/api/tournaments/ABC123']){
   const joined=await gatePokerRequest(new Request('https://crashout.test'+path+'/join',{method:'POST',headers:{cookie:c},body:'{}'}),env);
   assert.equal(joined.response,null);
   assert.equal((await joined.request.json()).accountId,guest.id);
  }
 }finally{globalThis.fetch=originalFetch}
});

test('authenticated game entry carries the player avatar into the table payload',async()=>{
 const ns=new AccountNamespace(),secret='avatar-gate-secret',identity={...guest,avatarUrl:'https://cdn.example.test/guest.png'},env={ACCOUNTS:ns,AUTH_SECRET:secret};
 await accountRequest(env,identity,'/sync');await accountRequest(env,identity,'/access/invite-grant',{kind:'table',code:'AVA123',source:'code'});const ck=await cookie(identity,secret);
 const gated=await gatePokerRequest(new Request('https://crashout.test/api/tables/AVA123/join',{method:'POST',headers:{cookie:ck,'content-type':'application/json'},body:'{}'}),env);
 assert.equal(gated.response,null);const body=await gated.request.json();assert.equal(body.name,'Guest');assert.equal(body.accountId,'guest-account');assert.equal(body.avatarUrl,'https://cdn.example.test/guest.png');
});

test('the Network entitlement gates tournaments and both game types can be listed',async()=>{
 const ns=new AccountNamespace(),secret='host-finalize-secret',records=[];
 const env={ACCOUNTS:ns,AUTH_SECRET:secret,CRASHOUT_POKER_ADAPTER_KEY:'a'.repeat(32),
  GAME_REGISTRY:{idFromName:name=>name,get:()=>({fetch:async request=>{
   records.push(await request.json());return Response.json({ok:true});
  }})}};
 await accountRequest(env,guest,'/sync');
 const ck=await cookie(guest,secret),originalFetch=globalThis.fetch;
 let entitled=true;
 globalThis.fetch=async(url,options)=>{
  assert.match(String(url),/poker-host-access$/);
  assert.equal(JSON.parse(options.body).user_id,guest.providerId);
  return Response.json({host_access:entitled});
 };
 try{
  for(const [resource,kind] of [['tables','table'],['tournaments','tournament']]){
   const gated=await gatePokerRequest(new Request('https://crashout.test/api/'+resource,
    {method:'POST',headers:{cookie:ck},body:JSON.stringify({hostName:'Untrusted name'})}),env);
   assert.equal(gated.response,null);
   assert.equal(gated.hostKind,kind);
   const {hostName,accountId}=await gated.request.json();
   assert.equal(hostName,guest.displayName);
   assert.equal(accountId,guest.id);
   await finalizeHostedGame(env,gated,Response.json({code:'NEW123',token:'seat-token'}));
  }
  assert.deepEqual(records.map(({kind,listed})=>[kind,listed]),[['table',true],['tournament',true]]);
  entitled=false;
  const denied=await gatePokerRequest(new Request('https://crashout.test/api/tournaments',
   {method:'POST',headers:{cookie:ck},body:'{}'}),env);
  assert.equal(denied.response.status,403);
 }finally{globalThis.fetch=originalFetch}
});

test('simultaneous redemption cannot bind one host key to two accounts',async()=>{
 const registry=new AccessRegistry(state(),{}),generated=await registry.fetch(post('https://access.internal/admin/generate',{type:'one-time',count:1})),g=await generated.json(),key=g.keys[0].key;
 const a=await (await registry.fetch(post('https://access.internal/prepare',{key,fingerprint:'race-a'}))).json(),b=await (await registry.fetch(post('https://access.internal/prepare',{key,fingerprint:'race-b'}))).json();
 const results=await Promise.all([registry.fetch(post('https://access.internal/redeem',{ticket:a.ticket,accountId:'race-account-a'})),registry.fetch(post('https://access.internal/redeem',{ticket:b.ticket,accountId:'race-account-b'}))]);
 assert.deepEqual(results.map(r=>r.status).sort((x,y)=>x-y),[200,409]);
});

test('simultaneous create reservations cannot spend one host credit twice',async()=>{
 const ns=new AccountNamespace(),env={ACCOUNTS:ns};await accountRequest(env,host,'/sync');await accountRequest(env,host,'/access/host-grant',{keyId:'single-race-credit',type:'one-time'});
 const results=await Promise.allSettled([accountRequest(env,host,'/access/host-reserve'),accountRequest(env,host,'/access/host-reserve')]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected').length,1);const profile=await accountRequest(env,host,'/profile');assert.equal(profile.account.access.hostCredits,0);
});


test('retired invite and host-key endpoints stay closed on the hosted site',async()=>{
 for(const path of ['/api/access/key/prepare','/api/access/key/redeem','/api/access/invite/validate','/api/access/invite/claim']){
  assert.equal((await handleAccessApi(post('https://crashout.test'+path,{}),{LOCAL_AUTH_FIXTURES:'true'})).status,404);
 }
});

test('the authenticated lobby immediately lists funded creation and quotes only the signed-in wallet', async t => {
 const secret='coin-lobby-fixture', accounts=new AccountNamespace(), tables=new Map();
 const env={ACCOUNTS:accounts,AUTH_SECRET:secret,CRASHOUT_POKER_ADAPTER_KEY:'fixture-key-for-local-coin-lobby-tests'};
 const gameRegistry=new GameRegistry(state(),env);
 env.GAME_REGISTRY={idFromName:name=>name,get:()=>gameRegistry};
 env.TABLES={idFromName:name=>name,get:code=>{
  if(!tables.has(code))tables.set(code,new PokerTable({...state(),getWebSockets:()=>[]},env));
  return tables.get(code);
 }};
 const opponent={...guest,id:'network:opponent',providerId:'opponent',displayName:'Opponent'};
 const owner={...guest,id:'network:creator',providerId:'creator',displayName:'Creator'};
 await Promise.all([accountRequest(env,owner,'/sync'),accountRequest(env,opponent,'/sync')]);
 const commands=[];
 let fundedAdmission=true;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  const input=JSON.parse(options.body);
  if(String(url).endsWith('poker-host-access')){
   assert.equal(input.user_id,'opponent');
   assert.equal(input.include_coin,true);
   return Response.json({host_access:false,coin_balance:800});
  }
  if(input.operation==='coin-terms')return Response.json({available:fundedAdmission});
  commands.push(input.command);
  return Response.json({buy_in:250,min_players:4,deadline:new Date(Date.now()+1800000).toISOString()});
 });
 const ownerCookie=await cookie(owner,secret);
 const opponentCookie=await cookie(opponent,secret);
 function call(path,session,body){
  return router.fetch(new Request('https://crashout.test'+path,{method:body?'POST':'GET',
   headers:{cookie:session,'content-type':'application/json'},body:body&&JSON.stringify(body)}),env,{});
 }
 const body={coinTier:'a',coinQuote:250,requestId:crypto.randomUUID(),listed:false,coinIdentity:'fake'};
 const created=await call('/api/tables',ownerCookie,body);
 assert.equal(created.status,200);
 const room=await created.json();
 assert.equal(commands.find(command=>command.action==='reserve').player,owner.id);
 assert.deepEqual(await (await call('/api/tables',ownerCookie,body)).json(),room);
 assert.equal(commands.filter(command=>command.action==='reserve').length,1);
 const {games}=await (await call('/api/hosted-games?kind=table',opponentCookie)).json();
 assert.deepEqual(games,[{kind:'table',code:room.code,host:'Creator',seated:1,capacity:8,
  status:'seating',own:false,tier:'a',buyIn:250,startingChips:250,fundedPot:250}]);
 const {table,balance}=await (await call(`/api/tables/${room.code}/entry?user_id=creator`,opponentCookie)).json();
 assert.deepEqual(table,games[0]);
 assert.equal(balance,800);
 assert.equal((await call('/api/tables/BAD000/entry',opponentCookie)).status,404);
 assert.equal((await call(`/api/tables/${room.code}/entry`,'')).status,401);
 assert.equal((await call(`/api/tables/${room.code}/join`,opponentCookie,{coinQuote:250})).status,200);
 const returned=await (await call(`/api/tables/${room.code}/entry`,opponentCookie)).json();
 assert.equal(returned.table.own,true);
 assert.equal(returned.table.seated,2);
 const limited={mode:'play-chip',requestId:crypto.randomUUID(),startingChips:7777};
 assert.equal((await call('/api/tables',ownerCookie,limited)).status,409);
 fundedAdmission=false;
 const processed=commands.length;
 const playChipRoom=await (await call('/api/tables',ownerCookie,limited)).json();
 assert.ok(playChipRoom.code);
 assert.deepEqual(await (await call('/api/tables',ownerCookie,limited)).json(),playChipRoom);
 const lobbyState=await (await call(`/api/tables/${playChipRoom.code}`,ownerCookie)).json();
 assert.equal(lobbyState.startingChips,2500);
 assert.equal(lobbyState.coinTable,undefined);
 assert.equal(commands.length,processed);
 assert.ok(tables.get(playChipRoom.code).data.playChipCreation);
});
