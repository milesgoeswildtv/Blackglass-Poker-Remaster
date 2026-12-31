import assert from 'node:assert/strict';
import test from 'node:test';
import { authenticatedIdentity, handleAuthApi } from '../worker/auth.js';
import { handleCrashoutIdentityApi } from '../worker/crashout-identity.js';
import { networkSubject, simulateProvider } from './network-provider.js';

const origin = 'https://blackglass-poker-remaster.afterdarklabs.workers.dev';
const request = (path, init) => new Request(origin + path, init);

test('the hosted Worker closes all old account entry routes even with their credentials', async () => {
  const env = { LOCAL_AUTH_FIXTURES: 'true', AUTH_SECRET: 'fixture', DISCORD_CLIENT_ID: 'fixture', DISCORD_CLIENT_SECRET: 'fixture', TELEGRAM_BOT_TOKEN: 'fixture' };
  for (const [method, path] of [
    ['GET', '/api/auth/discord'], ['GET', '/api/auth/callback'], ['POST', '/api/auth/telegram'],
    ['GET', '/api/auth/link/discord'], ['GET', '/api/auth/telegram/config'], ['GET', '/api/auth/crashout/status'],
  ]) assert.equal((await handleAuthApi(request(path, { method }), env)).status, 404);
});

test('a verified Network player opens a Pokeя session and returns to their private invite', async (t) => {
  const synced = [];
  const env = {
    AUTH_SECRET: 'fixture-poker-session-secret',
    CRASHOUT_OIDC_CLIENT_ID: 'poker-fixture',
    CRASHOUT_OIDC_CLIENT_SECRET: 'credential-fixture',
    ACCOUNTS: {
      idFromName: (name) => name,
      get: (id) => ({ fetch: async (input, init) => {
        if (String(input).endsWith('/resolve')) return Response.json({ id });
        synced.push({ id, ...JSON.parse(init.body) });
        return Response.json({ account: { id } });
      } }),
    },
  };
  const start = await handleCrashoutIdentityApi(request('/api/auth/crashout/start?next=%23%2Ftournament%2Fabc123'), env);
  assert.equal(start.status, 302);
  const authorize = new URL(start.headers.get('location'));
  const callback = await simulateProvider(t, authorize, start.headers.get('set-cookie').split(';')[0]);
  const forged = await handleCrashoutIdentityApi(callback('bad-nonce'), env);
  assert.equal(forged.headers.get('location'), '/?network=failed');
  assert.equal(synced.length, 0);
  const complete = await handleCrashoutIdentityApi(callback('valid'), env);
  assert.equal(complete.headers.get('location'), '/#/tournament/ABC123');
  const session = complete.headers.getSetCookie().find((value) => value.startsWith('ftp_account='));
  assert.match(session, /HttpOnly; Secure; SameSite=Lax/);
  const player = await authenticatedIdentity(request('/api/auth/me', { headers: { cookie: session.split(';')[0] } }), env);
  assert.equal(player.id, 'network:' + networkSubject);
  assert.equal(player.provider, 'network');
  assert.equal(synced[0].id, player.id);
});

test('the official and legacy hosts each start OAuth with their exact callback', async () => {
  const env = { AUTH_SECRET: 'fixture', ACCOUNTS: {}, CRASHOUT_OIDC_CLIENT_ID: 'fixture',
    CRASHOUT_OIDC_CLIENT_SECRET: 'fixture' };
  for (const host of [origin, 'https://foldedpoker.com']) {
    const result = await handleCrashoutIdentityApi(new Request(host + '/api/auth/crashout/start'), env);
    assert.equal(result.status, 302);
    assert.equal(new URL(result.headers.get('location')).searchParams.get('redirect_uri'),
      host + '/api/auth/crashout/callback');
  }
  const result = await handleCrashoutIdentityApi(new Request('https://foldedpoker.com.example/api/auth/crashout/start'), env);
  assert.equal(result.status, 503);
});

test('isolated OAuth uses its configured issuer and callback', async () => {
  const stage = 'https://folded-poker-staging.afterdarklabs.workers.dev';
  const issuer = 'https://example-staging.supabase.co/auth/v1';
  const env = { AUTH_SECRET:'fixture', ACCOUNTS:{}, CRASHOUT_OIDC_CLIENT_ID:'fixture',
    CRASHOUT_OIDC_CLIENT_SECRET:'fixture', CRASHOUT_OIDC_ISSUER:issuer,
    CRASHOUT_OIDC_REDIRECT_URI:stage+'/api/auth/crashout/callback' };
  const req=new Request(stage+'/api/auth/crashout/start');
  const response=await handleCrashoutIdentityApi(req,env);
  const target=new URL(response.headers.get('location'));
  assert.equal(target.origin+target.pathname,issuer+'/oauth/authorize');
  assert.equal(target.searchParams.get('redirect_uri'),env.CRASHOUT_OIDC_REDIRECT_URI);
  const invalid=await handleCrashoutIdentityApi(req,{...env,CRASHOUT_OIDC_ISSUER:'http://example.test'});
  assert.equal(invalid.status,503);
});
