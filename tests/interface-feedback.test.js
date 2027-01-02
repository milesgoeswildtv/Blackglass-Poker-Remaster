import test from 'node:test';
import assert from 'node:assert/strict';
import { createInterfaceFeedback } from '../src/audio/interface-feedback.js';

function fixture() {
  const played = [];
  let route = '', time = 100, visible = true;
  const feedback = createInterfaceFeedback((cue, options) => played.push({ cue, ...options }), {
    route: () => route, now: () => time, visible: () => visible
  });
  return {
    feedback, played, route: next => { route = next; },
    hide: () => { visible = false; feedback.reset(); },
    resume: () => { visible = true; feedback.reset(); },
    expire: () => { time += 8100; }
  };
}

test('a confirmed entry is consumed once by the matching visible destination', () => {
  const f = fixture();
  f.route('#/join');
  const ticket = f.feedback.capture();
  f.feedback.arriving('#/table/AA0012', ticket);
  assert.equal(f.feedback.arrived('#/table/AA0012'), false);
  assert.deepEqual(f.played, []);
  f.route('#/table/AA0012?token=seat');
  assert.equal(f.feedback.arrived('#/table/AA0012'), true);
  assert.equal(ticket.aborted, true);
  assert.equal(f.feedback.arrived('#/table/AA0012'), false);
  assert.deepEqual(f.played.map(event => event.cue), ['confirm']);
});

test('navigation and suspension discard pending and in-flight audio', () => {
  const f = fixture();
  f.feedback.present('panel');
  const ticket = f.feedback.capture();
  f.feedback.arriving('#/table/AA0012', ticket);
  f.route('#/tournaments');
  f.feedback.present('reject', ticket);
  assert.equal(f.played[0].signal.aborted, true);
  f.route('#/table/AA0012');
  assert.equal(f.feedback.arrived('#/table/AA0012'), false);
  f.feedback.arriving('#/table/BB0012', f.feedback.capture());
  f.hide();
  f.route('#/table/BB0012');
  f.resume();
  assert.equal(f.feedback.arrived('#/table/BB0012'), false);
  f.feedback.suspend(true);
  f.feedback.present('ready');
  f.feedback.suspend(false);
  assert.deepEqual(f.played.map(event => event.cue), ['panel']);
});

test('an entry receipt has a bounded lifetime', () => {
  const f = fixture();
  f.feedback.arriving('#/tournament/AA0012', f.feedback.capture());
  f.expire();
  f.route('#/tournament/AA0012');
  assert.equal(f.feedback.arrived('#/tournament/AA0012'), false);
  assert.deepEqual(f.played, []);
});
