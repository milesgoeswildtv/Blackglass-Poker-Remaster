import { COIN_TIERS } from '../shared/coin-tiers.js';

const openingBlinds = { d: 1, a: 2, o: 10 };
const defaultLevels = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64];
export function fundedTableConfig(tier, buyIn, env) {
  if (!isCoinTier(tier) || !Number.isSafeInteger(buyIn) || buyIn < 1) throw new Error('Invalid CØIN table terms.');
  const unit = Math.min(openingBlinds[tier], Math.max(1, Math.floor(buyIn / 40)));
  const minutes = Number(env.CRASHOUT_COIN_BLIND_MINUTES ?? 10);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) throw new Error('CØIN blind timing is unavailable.');
  const levels = env.CRASHOUT_COIN_BLIND_LEVELS?.split(',').map(Number) ?? defaultLevels;
  if (levels.length < 2 || levels.length > 30 || levels[0] !== 1 ||
      levels.some((level, index) => !Number.isSafeInteger(level) || level * unit * 2 > 100_000_000 ||
        index > 0 && level <= levels[index - 1])) throw new Error('CØIN blind progression is unavailable.');
  return { startingChips: buyIn, blindMinutes: minutes, blindStructure: levels.map(level => [unit * level, unit * level * 2]) };
}
const productionGateway = 'https://qcmfnkuyinhfdxnuvneb.supabase.co/functions/v1/network-game-events';

export function isCoinTier(tier) {
  return Object.hasOwn(COIN_TIERS, tier);
}

async function callGateway(env, body) {
  const key = env.CRASHOUT_POKER_ADAPTER_KEY;
  if (!key || key.length < 32) throw new Error('CØIN tables are unavailable.');
  let response, result;
  try {
    response = await fetch(env.CRASHOUT_COIN_GATEWAY || productionGateway, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-crashout-destination': 'poker',
        'x-crashout-adapter-key': key,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    result = await response.json();
  } catch {
    throw Object.assign(new Error('The NetwØrk CØIN service is temporarily unavailable. Try again.'), { retryable: true });
  }
  if (body.version === 1 && [400, 403, 409, 422].includes(response.status)) {
    console.warn('NetwØrk match event rejected', { type: body.type, status: response.status });
    return null;
  }
  if (!response.ok) {
    throw Object.assign(new Error(result.error || 'CØIN tables are temporarily unavailable.'), {
      retryable: response.status === 429 || response.status >= 500,
      status: response.status,
    });
  }
  return result;
}

export function coinTerms(env) {
  return callGateway(env, { operation: 'coin-terms' });
}

export function tournamentOperations(env) {
  return callGateway(env, { operation: 'tournament-operations' });
}

// The command identity stays stable across Worker restarts and ambiguous network timeouts.
export async function commandId(fields) {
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

export function tournamentCoinCommand(env, match, intent) {
  const { action, request, fields } = intent;
  return callGateway(env, { operation: 'coin-tournament', command: { match, action, request, ...fields } });
}

export function coinPlacements(players) {
  const ordered = [...players].sort((a, b) => a.finishPlace - b.finishPlace);
  if (ordered.some((player, index) => player.testBot || !player.coinIdentity || player.finishPlace !== index + 1)) {
    throw new Error('The table has no complete verified finish order.');
  }
  return ordered.map(player => player.coinIdentity);
}

export async function reportMatchResult(env, data) {
  if (env.CRASHOUT_POKER_PROGRESS !== '1' || data.endedByHost || data.practice || data.playChipCreation || data.tournamentCode ||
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
