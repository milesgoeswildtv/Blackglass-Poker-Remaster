import assert from 'node:assert/strict';
import test from 'node:test';
import { PokerTable } from '../worker/app.js';

function call(table, path, body) {
  return table.fetch(new Request('http://local.test/' + path, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
}

test('a delayed decision cannot apply after play returns to the same seat', async () => {
  const storage = new Map();
  const table = new PokerTable({ storage: {
    async get(key) { return storage.get(key); },
    async put(key, value) { storage.set(key, structuredClone(value)); },
    async setAlarm() {},
    async deleteAlarm() {},
  }, getWebSockets() { return []; } }, {});
  const host = await (await call(table, 'init', { code: 'LOCAL1', hostName: 'Host' })).json();
  assert.equal((await call(table, 'join', { name: 'Guest' })).status, 200);
  assert.equal((await call(table, 'action', { token: host.token, type: 'start' })).status, 200);

  const first = table.data.players[table.data.turnIndex];
  const delayed = { token: first.token, type: 'fold', turnSerial: table.public(first.token).turnSerial };
  for (let turn = 0; turn < 3 && (turn === 0 || table.data.players[table.data.turnIndex] !== first); turn++) {
    const player = table.data.players[table.data.turnIndex];
    const response = await call(table, 'action', {
      token: player.token, type: table.toCall(player) ? 'call' : 'check', turnSerial: table.public(player.token).turnSerial,
    });
    assert.equal(response.status, 200);
  }
  assert.equal(table.data.players[table.data.turnIndex], first);
  const before = table.public(first.token);
  const response = await call(table, 'action', delayed);
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, 'STALE_TURN');
  assert.deepEqual(table.public(first.token), before);
  const oldTable = await call(table, 'action', { ...delayed, turnSerial: before.turnSerial, turnTable: 'OLD123' });
  assert.equal(oldTable.status, 409);
  assert.deepEqual(table.public(first.token), before);
  const current = await call(table, 'action', { token: first.token, type: 'fold', turnSerial: before.turnSerial });
  assert.equal(current.status, 200);
});
