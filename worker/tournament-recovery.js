import { pauseTournamentClock, resumeTournamentClock } from './tournament-clock.js';
import { shiftScheduledBreak } from './tournament-breaks.js';
import { resumePhaseDeadline, resumeTurnDeadline } from './lifecycle.js';
import { coinTerms } from './coin-tables.js';

export const TOURNAMENT_WATCHDOG_MS = 45_000;
export const RECOVERY_BACKOFF_MS = [5_000, 15_000];
export const RECOVERY_MAX_ATTEMPTS = 3;
const active = new Set(['starting', 'running', 'paused', 'break-pending', 'break']);

export function recoveryView(data) {
  const incident = data.recovery;
  return incident ? {
    id: incident.id, status: incident.status, attempts: incident.attempts,
    detectedAt: incident.detectedAt, nextAt: incident.nextAt ?? null,
  } : null;
}

export function recoveryDeadline(data) {
  return data.recovery?.nextAt ?? (active.has(data.status) ? data.watchdogAt : null) ?? null;
}

export async function beginTournamentRecovery(game, source, now = Date.now(), freezeAt = now) {
  const data = game.data;
  if (!active.has(data.status) || !data.startedAt) return false;
  data.recovery = {
    id: crypto.randomUUID(), status: 'holding', source, attempts: 0,
    detectedAt: now, freezeAt, previousStatus: data.status, clockWasPaused: !!data.clock.paused,
    nextAt: now + 50, failures: [],
  };
  data.status = 'recovering';
  pauseTournamentClock(data.clock, freezeAt);
  await game.save();
  game.scheduleCoordinatorAlarm(now);
  console.warn('tournament_recovery_started', { code: data.code, incident: data.recovery.id, source });
  return true;
}

export async function probeRecoveryTables(game, operation, incident) {
  const data = game.data;
  const tables = data.tables.filter(table => table.provisioned && table.status !== 'closed');
  if (!tables.length) return [{ kind: 'missing', table: null }];
  const checks = await Promise.all(tables.map(async table => {
    try {
      const stub = game.env.TABLES.get(game.env.TABLES.idFromName(table.tableKey));
      const response = await stub.fetch(new Request('https://table/mtt/recovery', {
        method: 'POST', signal: AbortSignal.timeout(3000),
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          operation, code: data.code, number: table.tableNumber, id: incident?.id,
          minHand: table.lastBoundarySequence ?? 0, freezeAt: incident?.freezeAt,
          previousStatus: incident?.previousStatus,
          snapshot: operation === 'release' && incident?.previousStatus === 'starting' ? game.tableSnapshot(table.tableNumber) : undefined,
        }),
      }));
      if (response.ok) return null;
      return { table: table.tableNumber, kind: response.status === 404 ? 'missing' : response.status === 422 ? 'invalid' : 'unavailable' };
    } catch {
      return { table: table.tableNumber, kind: 'unavailable' };
    }
  }));
  return checks.filter(Boolean);
}

export async function advanceTournamentRecovery(game, now = Date.now()) {
  const data = game.data, incident = data.recovery;
  if (!incident || data.status !== 'recovering' || !['holding', 'resuming'].includes(incident.status)) return;
  // A deploy or restart between hold and release repeats both operations safely.
  if (incident.status === 'holding') {
    incident.attempts++;
    incident.nextAt = now + 5_000;
    await game.save();
    incident.failures = await probeRecoveryTables(game, 'hold', incident);
    if (data.coin && incident.source === 'ledger-unavailable') {
      try { await coinTerms(game.env); }
      catch { incident.failures.push({ kind:'ledger-unavailable', table:null }); }
    }
    if (!incident.failures.length) {
      incident.status = 'resuming';
      await game.save();
    }
  }
  if (incident.status === 'resuming') {
    incident.failures = await probeRecoveryTables(game, 'release', incident);
    if (!incident.failures.length) {
      const resumeAt = Date.now();
      if (!incident.clockWasPaused) resumeTournamentClock(data.clock, resumeAt);
      shiftScheduledBreak(data.breakSchedule, Math.max(0, resumeAt - incident.freezeAt));
      if (data.scheduledBreak?.endsAt) data.scheduledBreak.endsAt += Math.max(0, resumeAt - incident.freezeAt);
      data.status = incident.previousStatus === 'starting' ? 'running' : incident.previousStatus;
      if (incident.previousStatus === 'starting') data.tables.forEach(table => { if (table.status !== 'closed') table.status = 'running'; });
      data.transition = null;
      data.watchdogAt = resumeAt + TOURNAMENT_WATCHDOG_MS;
      incident.status = 'resumed';
      incident.nextAt = null;
      incident.resolvedAt = resumeAt;
      await game.save();
      game.scheduleCoordinatorAlarm(resumeAt);
      return;
    }
    // Some children might have received release before a peer failed. Fence
    // them again. The coordinator refuses seat actions throughout this phase.
    await probeRecoveryTables(game, 'hold', incident);
  }
  incident.status = incident.attempts >= RECOVERY_MAX_ATTEMPTS ? 'review' : 'holding';
  incident.nextAt = incident.status === 'review' ? null : now + RECOVERY_BACKOFF_MS[incident.attempts - 1];
  await game.save();
  game.scheduleCoordinatorAlarm();
  if (incident.status === 'review') console.error('tournament_recovery_review', {
    code: data.code, incident: incident.id, attempts: incident.attempts, failures: incident.failures,
  });
}

export function canApproveRecoveryCancel(data, id, decision) {
  return data.status === 'recovering' && data.recovery?.id === id &&
    data.recovery.status === 'review' && data.recovery.attempts >= RECOVERY_MAX_ATTEMPTS &&
    typeof decision === 'string' && decision.trim().length >= 12 && decision.trim().length <= 500;
}

export function holdChildRecovery(data, id, freezeAt) {
  if (data.mttRecovery?.held && data.mttRecovery.id === id) return;
  const alreadyHeld = data.mttRecovery?.held ? data.mttRecovery : null;
  data.mttRecovery = alreadyHeld ? { ...alreadyHeld, id } : {
    id, held: true, wasPaused: !!data.paused, message: data.message,
    turnMs: data.turnDeadline == null ? null : Math.max(0, data.turnDeadline - freezeAt),
    phaseMs: data.phaseDeadline == null ? null : Math.max(0, data.phaseDeadline - freezeAt),
    reminderMs: data.turnReminderAt == null ? null : Math.max(0, data.turnReminderAt - freezeAt),
  };
  data.paused = true;
  data.turnDeadline = null;
  data.phaseDeadline = null;
  data.turnReminderAt = null;
}

export function releaseChildRecovery(data, id, now) {
  const hold = data.mttRecovery;
  if (hold?.id !== id) return false;
  if (!hold.held) return true;
  hold.held = false;
  data.paused = hold.wasPaused;
  data.message = hold.message;
  if (!data.paused) {
    data.turnDeadline = resumeTurnDeadline(hold.turnMs, now);
    data.phaseDeadline = resumePhaseDeadline(hold.phaseMs, now);
    data.turnReminderAt = hold.reminderMs == null ? null : now + hold.reminderMs;
  }
  return true;
}
