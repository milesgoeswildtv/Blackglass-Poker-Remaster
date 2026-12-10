import { openNetworkSession } from './auth.js';
import { handleNetworkOAuth } from './network-oauth.js';

const callbackPath = '/api/auth/crashout/callback';
const productionCallback = 'https://blackglass-poker-remaster.afterdarklabs.workers.dev' + callbackPath;

function pokerReturn(value) {
  if (/^\/?#\/practice$/.test(String(value || ''))) return '/#/practice';
  if (/^\/?#\/night\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(String(value || ''))) return value.startsWith('/') ? value : '/' + value;
  const match = String(value || '').match(/^\/?#\/(table|tournament)\/([A-Z0-9]{6})(?:$|\?)/i);
  return match ? `/#/${match[1].toLowerCase()}/${match[2].toUpperCase()}` : '/';
}

export function handleCrashoutIdentityApi(req, env) {
  return handleNetworkOAuth(req, env, {
    startPath: '/api/auth/crashout/start', callbackPath,
    callbackUri: env.CRASHOUT_OIDC_REDIRECT_URI || productionCallback,
    configured: Boolean(env.AUTH_SECRET && env.ACCOUNTS),
    errorPath: '/', safeReturn: pokerReturn,
    openSession: (claims) => openNetworkSession(env, claims),
  });
}
