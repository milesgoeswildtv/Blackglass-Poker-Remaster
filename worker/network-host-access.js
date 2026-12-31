const functionsUrl = 'https://qcmfnkuyinhfdxnuvneb.supabase.co/functions/v1/';

export async function pokerNetworkAccount(env, userId, includeCoin = false) {
  const adapterKey = String(env.CRASHOUT_POKER_ADAPTER_KEY || '');
  if (adapterKey.length < 32) throw new Error('Network host access is not configured.');
  const response = await fetch(env.CRASHOUT_POKER_HOST_ACCESS_URL || functionsUrl + 'poker-host-access', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-crashout-adapter-key': adapterKey },
    body: JSON.stringify({ user_id: userId, ...(includeCoin ? { include_coin: true } : {}) }),
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error('Network host access is unavailable.');
  const result = await response.json();
  if (typeof result.host_access !== 'boolean') throw new Error('Invalid Network host access response.');
  return result;
}

export async function pokerHostAccess(env, userId) {
  return (await pokerNetworkAccount(env, userId)).host_access;
}
