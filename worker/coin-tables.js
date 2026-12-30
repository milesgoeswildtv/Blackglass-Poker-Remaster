const tiers = new Set(['d', 'a', 'o']);
const productionGateway = 'https://qcmfnkuyinhfdxnuvneb.supabase.co/functions/v1/network-game-events';

export function isCoinTier(tier) {
  return tiers.has(tier);
}

async function callGateway(env, body) {
  const key = env.CRASHOUT_POKER_ADAPTER_KEY;
  if (!key || key.length < 32) throw new Error('CØIN tables are unavailable.');
  const response = await fetch(env.CRASHOUT_COIN_GATEWAY || productionGateway, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-crashout-destination': 'poker',
      'x-crashout-adapter-key': key,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  const result = await response.json();
  if (body.version === 1 && [400, 403, 409, 422].includes(response.status)) {
    console.warn('NetwØrk match event rejected', { type: body.type, status: response.status });
    return null;
  }
  if (!response.ok) throw new Error(result.error || 'CØIN tables are temporarily unavailable.');
  return result;
}

export function coinTerms(env) {
  return callGateway(env, { operation: 'coin-terms' });
}

// The command identity stays stable across Worker restarts and ambiguous network timeouts.
async function commandId(fields) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(fields))));
  bytes[6] = (bytes[6] & 15) | 128;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes.slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export async function coinCommand(env, match, action, fields = {}) {
  const request = await commandId([match, action, fields]);
  return callGateway(env, { operation: 'coin-table', command: { match, action, ...fields, request } });
}

export function coinPlacements(players) {
  const ordered = [...players].sort((a, b) => a.finishPlace - b.finishPlace);
  if (ordered.some((player, index) => player.testBot || !player.coinIdentity || player.finishPlace !== index + 1)) {
    throw new Error('The table has no complete verified finish order.');
  }
  return ordered.map(player => player.coinIdentity);
}

export async function reportMatchResult(env, data) {
  if (env.CRASHOUT_POKER_PROGRESS !== '1' || data.endedByHost || data.practice || data.tournamentCode ||
      data.finishedAt - (data.startedAt ?? data.finishedAt) < 90_000 ||
      data.players.length < 2 || data.players.some(player => player.testBot || !player.coinIdentity)) return;
  // A complete engine finish order is required for both free and funded match facts.
  const seats = coinPlacements(data.players);
  if (new Set(seats).size !== data.players.length) return;
  const occurredAt = new Date(data.finishedAt).toISOString();
  const match = data.coinTable?.match ?? `folded-${data.code}-${data.createdAt}`;
  await Promise.all(data.players.flatMap(player => {
    const types = player.finishPlace === 1 ? ['match_completed', 'match_won'] : ['match_completed'];
    return types.map(type => callGateway(env, {
      version: 1,
      source: 'poker',
      id: `${match}:${player.coinIdentity}:${type}`,
      type: 'poker.' + type,
      player: player.coinIdentity,
      match,
      occurred_at: occurredAt,
      metadata: { mode: data.coinTable ? 'coin-table' : 'free-table' },
    }));
  }));
}
