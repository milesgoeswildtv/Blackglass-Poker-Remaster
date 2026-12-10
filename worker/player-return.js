const DAY_MS = 86_400_000;
const PLAYER = 'return:player:';
const COHORT = 'return:cohort:';

function dayKey(day) {
  return COHORT + new Date(day * DAY_MS).toISOString().slice(0, 10);
}

async function playerKey(accountId) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(accountId)));
  return PLAYER + Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
}

export class PlayerReturn {
  constructor(storage) {
    this.storage = storage;
    this.pending = Promise.resolve();
  }

  async add(accountIds, day) {
    const ids = await Promise.all([...new Set(accountIds)].map(playerKey));
    const writes = {};
    for (const id of ids) {
      const player = await this.storage.get(id);
      if (player && (player.returned || day <= player.firstDay || day > player.firstDay + 14)) continue;
      const firstDay = player?.firstDay ?? day;
      const cohortId = dayKey(firstDay);
      const cohort = writes[cohortId] || await this.storage.get(cohortId) || { first: 0, returned: 0 };
      if (player) cohort.returned++;
      else cohort.first++;
      writes[cohortId] = cohort;
      writes[id] = { firstDay, returned: !!player };
    }
    if (Object.keys(writes).length) await this.storage.put(writes);
  }

  async fetch(req) {
    if (req.method === 'POST') {
      const { accounts, at } = await req.json();
      const day = Math.floor(at / DAY_MS);
      if (!Array.isArray(accounts) || !Number.isInteger(day)) return Response.json({ error: 'Invalid hand.' }, { status: 400 });
      const recording = this.pending.then(() => this.add(accounts.filter(id => typeof id === 'string' && id).slice(0, 9), day));
      this.pending = recording.catch(() => {});
      await recording;
      return Response.json({ ok: true });
    }
    const today = Math.floor(Date.now() / DAY_MS);
    const cohorts = await this.storage.list({ start: dayKey(today - 44), end: dayKey(today + 1) });
    return Response.json({ cohorts: Array.from(cohorts, ([key, counts]) => {
      const date = key.slice(COHORT.length);
      return { date, ...counts, complete: Date.parse(date) / DAY_MS + 14 < today };
    }) }, { headers: { 'cache-control': 'no-store' } });
  }
}

export async function recordPlayerReturn(env, accountIds, at) {
  const stub = env.GAME_REGISTRY.get(env.GAME_REGISTRY.idFromName('poker-player-return'));
  const response = await stub.fetch(new Request('https://games.internal/player-return', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ accounts: accountIds, at })
  }));
  return response.ok;
}
