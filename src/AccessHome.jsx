export const NETWORK_BASE = globalThis.location?.hostname === 'folded-poker-staging.afterdarklabs.workers.dev'
  ? 'https://crashout-network-staging.pages.dev'
  : 'https://crashout.games';
export const NETWORK_HOST_STORE = `${NETWORK_BASE}/exchange/poker`;

export function networkSignIn(next = '') {
  return '/api/auth/crashout/start' + (next ? `?next=${encodeURIComponent(next)}` : '');
}

export function signInNotice(search) {
  const callback = new URLSearchParams(search).get('network');
  return {
    cancelled: 'Sign-in was cancelled.',
    expired: 'The sign-in request expired. Try again.',
    failed: 'CrashØut NetwØrk could not complete sign-in. Try again.'
  }[callback];
}
