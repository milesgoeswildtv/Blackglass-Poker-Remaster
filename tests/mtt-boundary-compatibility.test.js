import test from 'node:test';
import assert from 'node:assert/strict';
import { boundaryFingerprint, validateBoundaryHeader } from '../worker/mtt-protocol.js';

test('an existing tournament recognizes a retried boundary saved with obsolete cosmetics', () => {
  const report = {
    reportGeneration: 1,
    boundarySequence: 4,
    handNumber: 4,
    nextBigBlindPlayerId: 'p1',
    players: [{ id: 'p1', chips: 3000 }, { id: 'p2', chips: 2000 }]
  };
  const saved = JSON.parse(boundaryFingerprint(report));
  for (const player of saved.players) player.cosmetic = 'retired-pack';
  const table = {
    reportGeneration: 1,
    lastBoundarySequence: 4,
    lastBoundaryFingerprint: JSON.stringify(saved)
  };
  assert.equal(validateBoundaryHeader(table, report).kind, 'duplicate');

  report.players[0].chips += 100;
  report.players[1].chips -= 100;
  assert.throws(() => validateBoundaryHeader(table, report), /Conflicting duplicate/);
});
