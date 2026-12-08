import test from'node:test';
import assert from'node:assert/strict';
import router,{hardenResponse}from'../worker/router.js';
import{APP_VERSION}from'../worker/health.js';

test('normal worker responses receive baseline browser security headers',async()=>{const r=hardenResponse(new Response('ok',{status:200,headers:{'content-type':'text/plain','x-custom':'kept'}}));assert.equal(await r.text(),'ok');assert.equal(r.status,200);assert.equal(r.headers.get('x-custom'),'kept');assert.equal(r.headers.get('x-content-type-options'),'nosniff');assert.equal(r.headers.get('x-frame-options'),'DENY');assert.equal(r.headers.get('referrer-policy'),'no-referrer');assert.equal(r.headers.get('permissions-policy'),'camera=(), microphone=(), geolocation=(), payment=()')});

test('websocket upgrade responses are never reconstructed by response hardening',()=>{const upgrade={status:101,webSocket:{accepted:true},headers:new Headers()};assert.equal(hardenResponse(upgrade),upgrade)});

test('deployed router health uses the authoritative release version and security headers',async()=>{const r=await router.fetch(new Request('https://fulltilt.test/api/health'),{},{}),j=await r.json();assert.equal(r.status,200);assert.equal(j.version,APP_VERSION);assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(r.headers.get('x-content-type-options'),'nosniff');assert.equal(r.headers.get('x-frame-options'),'DENY')});

test('worker router retires Poker host-key preparation before touching the key registry',async()=>{
 const env={ACCESS_REGISTRY:{idFromName(){assert.fail('Retired Poker route must not call the registry')}}};
 const response=await router.fetch(new Request('https://fulltilt.test/api/access/key/prepare',{
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({key:'intentionally-malformed'})
 }),env,{});
 assert.equal(response.status,404);
 assert.match(response.headers.get('content-type'),/^application\/json/);
 assert.deepEqual(await response.json(),{error:'Not found.'});
 assert.equal(response.headers.get('cache-control'),'no-store');
 assert.equal(response.headers.get('x-content-type-options'),'nosniff');
});

test('the authenticated SHYST bridge remains available to redeem SHYST admin keys',async()=>{
 const paths=[];
 const env={
  SHYST_ADMIN_BRIDGE_SECRET:'fixture',
  ACCESS_REGISTRY:{idFromName:name=>name,get:()=>({async fetch(request){
   const path=new URL(request.url).pathname;
   paths.push(path);
   return Response.json(path==='/prepare'?{type:'shyst-admin',ticket:'ticket'}:{type:'shyst-admin',keyId:'record'});
  }})}
 };
 const response=await router.fetch(new Request('https://fulltilt.test/api/access/shyst-admin/redeem',{
  method:'POST',headers:{authorization:'Bearer fixture','content-type':'application/json'},
  body:JSON.stringify({key:'SHYST-FIXTURE-0001',accountId:'shyst-account'})
 }),env,{});
 assert.equal(response.status,200);
 assert.deepEqual(paths,['/prepare','/redeem']);
 assert.equal((await response.json()).keyId,'record');
});

test('retired storefront routes return JSON 404 instead of reaching assets or checkout', async () => {
  const env = { ASSETS: { fetch: () => assert.fail('API route hit the SPA fallback') } };
  const routes = [
    ['GET', '/api/shop/catalog'],
    ['GET', '/api/shop/stars/catalog'],
    ['POST', '/api/shop/checkout'],
    ['POST', '/api/shop/webhook'],
    ['POST', '/api/shop/refund'],
    ['POST', '/api/shop/stars/invoice'],
    ['POST', '/api/telegram/webhook'],
    ['POST', '/api/account/equip']
  ];
  for (const [method, path] of routes) {
    const response = await router.fetch(new Request('https://poker.test' + path, { method }), env, {});
    assert.equal(response.status, 404, path);
    assert.deepEqual(await response.json(), { error: 'Not found.' }, path);
  }
});
