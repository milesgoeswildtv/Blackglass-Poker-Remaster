import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { database } from './database.mjs';
import { suppliedCount, suppliedSeed } from './random.mjs';

const [networkPath, outputPath] = process.argv.slice(2);
assert.ok(networkPath && outputPath, 'Usage: node active-soak.mjs NETWORK_REPO OUTPUT_DIR');
const network = resolve(networkPath), output = resolve(outputPath);
const targetSeconds = suppliedCount(process.env.BREAKPOINT_ACTIVE_SOAK_SECONDS, 86_400, 'Active soak seconds');
const sampleSeconds = suppliedCount(process.env.BREAKPOINT_ACTIVE_SAMPLE_SECONDS, 15, 'Sample interval');
const seed = suppliedSeed();
const db = database();
const startedAt = Date.now();
const startedDuration = performance.now();
const runId = randomUUID();
mkdirSync(output, { recursive: true, mode: 0o700 });
const events = join(output, 'events.jsonl');
const checkpoint = join(output, 'checkpoint.json');
const elapsedSeconds = () => Math.floor((performance.now() - startedDuration) / 1000);
const record = (event, data = {}) => appendFileSync(events,
  JSON.stringify({ event, runId, elapsedSeconds: elapsedSeconds(), at: new Date().toISOString(), ...data }) + '\n',
  { mode: 0o600 });
const totals = { waves: 0, tournaments: 0, casualTables: 0, casualHands: 0, actions: 0,
  tournamentCoin: 0, casualCoin: 0, crossSpendRaces: 0, recoveryChecks: 0, peakSockets: 0 };

function snapshot(closed = false) {
  const result = JSON.parse(db.query(`set statement_timeout='5s';
    with casual as (select network_economy.coin_analytics() as data)
    select jsonb_build_object('tournament',public.network_folded_tournament_reconcile_v1(),
      'casualEscrow',casual.data->'reserved_coin','casualDiscrepancies',casual.data->'table_mismatches',
      'databaseBytes',pg_database_size(current_database()),
      'ledgerBytes',pg_total_relation_size('public.wallet_ledger'),
      'lockWaits',(select count(*) from pg_stat_activity where wait_event_type='Lock')) from casual;`));
  assert.equal(result.tournament.unreconciled_events, 0, JSON.stringify(result));
  assert.equal(result.tournament.negative_wallets, 0, JSON.stringify(result));
  assert.equal(result.casualDiscrepancies, 0, JSON.stringify(result));
  if (closed) {
    assert.equal(result.tournament.open + result.tournament.started, 0, JSON.stringify(result));
    assert.equal(result.tournament.ledger_escrow + result.casualEscrow, 0, JSON.stringify(result));
  }
  return result;
}

async function run(script, path, env = {}) {
  const dir = join(output, runId, path);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const resultFile = join(dir, 'result.json');
  const stdout = openSync(resultFile, 'w', 0o600), stderr = openSync(join(dir, 'errors.log'), 'w', 0o600);
  let child;
  try {
    child = spawn(process.execPath, [fileURLToPath(new URL(script, import.meta.url)), network, dir], {
      env: { ...process.env, BREAKPOINT_SEED: String(seed + totals.waves), ...env },
      stdio: ['ignore', stdout, stderr],
    });
    record('started', { path, pid: child.pid });
    await new Promise((done, reject) => {
      child.once('error', reject);
      child.once('close', (code, signal) => code === 0 ? done() : reject(Error(`${path} exited ${code ?? signal}.`)));
    });
    const result = JSON.parse(readFileSync(resultFile, 'utf8'));
    record('completed', { path, result });
    if (process.env.BREAKPOINT_RETAIN_SOAK_STATE !== '1') {
      rmSync(join(dir, 'durable-objects'), { recursive: true, force: true });
    }
    return result;
  } finally {
    closeSync(stdout);
    closeSync(stderr);
  }
}

function save(status, extra = {}) {
  const value = { runId, startedAt: new Date(startedAt).toISOString(), seed, targetSeconds, elapsedSeconds: elapsedSeconds(),
    status, totals, ...extra };
  const temporary = checkpoint + '.' + runId;
  writeFileSync(temporary, JSON.stringify(value) + '\n', { mode: 0o600 });
  renameSync(temporary, checkpoint);
  return value;
}

let monitorError;
record('start', { targetSeconds, seed });
try {
  record('baseline', snapshot(true));
  save('running');
  let lastSampleAt = Date.now();
  const monitor = setInterval(() => {
    const now = Date.now(), gap = now - lastSampleAt;
    lastSampleAt = now;
    try {
      if (gap > (2 * sampleSeconds + 30) * 1000) throw Error(`Active monitoring stopped for ${Math.round(gap / 1000)} seconds.`);
      record('sample', snapshot());
    }
    catch (error) { monitorError ??= error; record('sample-failed', { error: error.message }); }
  }, sampleSeconds * 1000);
  try {
    while (elapsedSeconds() < targetSeconds) {
      const wave = totals.waves + 1;
      const outage = wave % 8 === 0;
      const activities = [run('./service.mjs', `${wave}-mixed`, {
        BREAKPOINT_SERVICE_TABLES: process.env.BREAKPOINT_SERVICE_TABLES ?? '2',
        BREAKPOINT_SERVICE_MTTS: process.env.BREAKPOINT_SERVICE_MTTS ?? '2',
        BREAKPOINT_TOURNAMENT_MODE: 'mixed', BREAKPOINT_SOAK_SECONDS: '0', BREAKPOINT_BROWSER: '0',
        BREAKPOINT_TEST_TOURNAMENT_LIFECYCLE: '1', BREAKPOINT_ACTIVE_SESSION_CHECK: '1',
        BREAKPOINT_TEST_TOURNAMENT_DB_OUTAGE: outage ? '1' : '0',
      })];
      if (!outage) activities.push(run('./tournament-cross-spend.mjs', `${wave}-cross-spend`));
      if (wave % 4 === 1) activities.push(run('./recovery-service.mjs', `${wave}-recovery`, { BREAKPOINT_RECOVERY_FIXTURE: '1' }));
      const outcomes = await Promise.allSettled(activities);
      const failure = outcomes.find(result => result.status === 'rejected');
      if (failure) throw failure.reason;
      if (monitorError) throw monitorError;
      const mixed = outcomes[0].value;
      totals.waves++;
      totals.tournaments += mixed.completedTournaments;
      totals.casualTables += mixed.settled;
      totals.casualHands += mixed.hands;
      totals.actions += mixed.gameplayActions;
      totals.tournamentCoin += mixed.tournamentFunded;
      totals.casualCoin += mixed.fundedTotal;
      totals.peakSockets = Math.max(totals.peakSockets, mixed.maxSimultaneousSockets);
      for (const { value } of outcomes.slice(1)) {
        totals.crossSpendRaces += value.rounds ?? 0;
        totals.recoveryChecks += value.restored ?? 0;
      }
      const ledger = snapshot(true);
      record('wave-reconciled', { wave, ledger });
      save('running', { ledger });
    }
  } finally { clearInterval(monitor); }
  console.log(JSON.stringify(save('completed', { ledger: snapshot(true) })));
} catch (error) {
  record('failure', { error: error.message });
  save('failed', { error: error.message });
  throw error;
}
