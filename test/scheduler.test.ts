import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createScheduler } from '../src/scheduler.ts';

function setup(start: Date, issues: string[] = []) {
  const state = { now: start, runs: 0 };
  const scheduler = createScheduler({
    hour: 9,
    clock: () => state.now,
    hasIssue: (date) => issues.includes(date),
    run: async () => {
      state.runs += 1;
    },
  });
  const at = (day: number, hour: number): number => {
    state.now = new Date(2026, 11, day, hour);
    scheduler.tick();
    return state.runs;
  };
  return { state, scheduler, at };
}

test('runs on start without an issue for today and then once a day at the hour', (t) => {
  const { state, scheduler, at } = setup(new Date(2026, 11, 9, 7));
  t.after(() => scheduler.stop());

  scheduler.start();
  assert.equal(state.runs, 1);

  assert.equal(at(9, 8), 1);
  assert.equal(at(9, 9), 2);
  assert.equal(at(9, 15), 2);
  assert.equal(at(10, 8), 2);
  assert.equal(at(10, 9), 3);
});

test('does not run on start when today already has an issue', (t) => {
  const { state, scheduler, at } = setup(new Date(2026, 11, 9, 12), ['2026-12-09']);
  t.after(() => scheduler.stop());

  scheduler.start();

  assert.equal(state.runs, 0);
  assert.equal(at(9, 13), 0);
  assert.equal(at(10, 9), 1);
});
