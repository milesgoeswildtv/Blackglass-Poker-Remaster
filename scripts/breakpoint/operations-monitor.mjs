import { appendFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';

const [host, output] = process.argv.slice(2);
const secret = process.env.FOLDED_OPERATIONS_SECRET;
if (!host || !output || !secret) throw Error('Usage: pass the Worker origin and JSONL path, and set FOLDED_OPERATIONS_SECRET.');
const origin = new URL(host);
if (origin.protocol !== 'https:' || origin.username || origin.password) throw Error('Supply a trusted HTTPS origin.');
const seconds = Number(process.env.FOLDED_MONITOR_SECONDS ?? 60);
if (!Number.isSafeInteger(seconds) || seconds < 0) throw Error('Set a nonnegative polling interval. Zero runs once.');

function record(sample) {
  appendFileSync(output, JSON.stringify({ checkedAt: new Date().toISOString(), ...sample }) + '\n', { mode: 0o600 });
}

async function inspect() {
  let cursor, ledger;
  const games = [], cursors = new Set();
  do {
    const endpoint = new URL('/api/access/admin/games/operations', origin);
    if (cursor) endpoint.searchParams.set('after', cursor);
    const response = await fetch(endpoint, {
      headers: { authorization: `Bearer ${secret}` }, redirect: 'error', signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw Error(`Operations endpoint returned HTTP ${response.status}.`);
    const page = await response.json();
    ledger ??= page.ledger;
    games.push(...page.games);
    cursor = page.cursor;
    if (cursors.has(cursor)) throw Error('Operations endpoint repeated a page.');
    cursors.add(cursor);
  } while (cursor);
  if (!ledger) throw Error('Ledger reconciliation snapshot is missing.');
  const alerts = [];
  if (ledger.unreconciled_events || ledger.negative_wallets) alerts.push({ reason: 'ledger-discrepancy' });
  if (ledger.overdue_lobbies) alerts.push({ reason: 'expired-funding-lobbies' });
  for (const game of games) {
    const { kind, code } = game;
    if (game.unavailable) alerts.push({ kind, code, reason: 'state-unavailable' });
    if (game.recovery === 'review') alerts.push({ kind, code, reason: 'recovery-review' });
    if (['holding', 'resuming'].includes(game.recovery) &&
        (!game.recoveryNextAt || Date.now() - game.recoveryNextAt > 120_000))
      alerts.push({ kind, code, reason: 'recovery-overdue' });
    if (game.finance && (!game.finance.nextAt || Date.now() - game.finance.nextAt > 120_000))
      alerts.push({ kind, code, reason: 'financial-review', action: game.finance.action });
    if (['running', 'starting', 'lobby'].includes(game.status) && game.inactiveMs > 30 * 60_000)
      alerts.push({ kind, code, reason: 'inactive-game' });
    if (game.registration?.depth >= 24) alerts.push({ kind, code, reason: 'registration-queue', depth: game.registration.depth });
  }
  return { ledger, games, alerts };
}

do {
  let sample;
  try { sample = await inspect(); }
  catch (error) { sample = { alerts: [{ reason: 'monitor-unavailable', message: error.message }] }; }
  record(sample);
  if (sample.alerts.length) console.error(JSON.stringify(sample.alerts));
  if (!seconds) process.exitCode = sample.alerts.length ? 1 : 0;
  else await setTimeout(seconds * 1000);
} while (seconds);
