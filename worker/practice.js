import { accountRequest } from './account-links.js';
import { authenticatedIdentity } from './auth.js';

const routes = new Map([['', 'state'], ['/action', 'action'], ['/ws', 'websocket']]);

export async function handlePracticeApi(req, env) {
  const url = new URL(req.url);
  const path = url.pathname;
  if (path !== '/api/practice' && !path.startsWith('/api/practice/')) return null;
  const json = (data, status) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
  const identity = await authenticatedIdentity(req, env);
  if (!identity) return json({ error: 'Sign in through CrashØut NetwØrk to play.' }, 401);
  const route = path.slice('/api/practice'.length);
  const start = route === '' && req.method === 'POST';
  const method = route === '/action' ? 'POST' : 'GET';
  if (!start && (!routes.has(route) || req.method !== method)) return json({ error: 'Not found.' }, 404);
  if (!env.TABLES) return json({ error: 'Practice is temporarily unavailable.' }, 503);
  const stub = env.TABLES.get(env.TABLES.idFromName(`practice:${identity.id}`));
  if (start) {
    const profile = await accountRequest(env, identity, '/profile').catch(() => null);
    if (!profile) return json({ error: 'Your PØker account is temporarily unavailable.' }, 503);
    return stub.fetch(new Request('https://table/practice-session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: identity.displayName, avatarUrl: identity.avatarUrl, cosmetic: profile.account?.equipped
      })
    }));
  }
  if (route === '/action') {
    const body = await req.json().catch(() => null);
    if (!body) return json({ error: 'Invalid action.' }, 400);
    if (['addbot', 'kick', 'start'].includes(body.type)) return json({ error: 'Practice seats are managed automatically.' }, 403);
    if (body.type === 'profile') {
      body.displayName = identity.displayName;
      body.avatarUrl = identity.avatarUrl;
    }
    if (body.type === 'cosmetic') {
      const profile = await accountRequest(env, identity, '/profile').catch(() => null);
      const equipped = profile?.account?.equipped || 'default';
      if (body.cosmetic !== equipped) return json({ error: 'Equip this cosmetic in your account first.' }, 403);
    }
    return stub.fetch(new Request('https://table/action', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
    }));
  }
  return stub.fetch(new Request(`https://table/${routes.get(route)}${url.search}`, { headers: req.headers }));
}
