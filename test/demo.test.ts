import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getIssue, listIssueDates } from '../src/db/issues.ts';
import { demoDigestOptions, seedDemo } from '../src/demo.ts';
import { runDigest } from '../src/pipeline/run.ts';
import { config, memoryDb } from './helpers.ts';

test('the demo tells three days: a rich issue, a quiet one, an outage with an exhausted quota', async () => {
  const db = memoryDb();
  await seedDemo(db, config);
  const [third, second, first] = listIssueDates(db).map((date) => getIssue(db, date)!);

  assert.equal(first!.aiStatus, 'ok');
  assert.equal(first!.queued.length, 0);
  assert.ok(first!.cards.length >= 10);
  assert.ok(first!.cards.some((card) => card.sides.length === 2));
  assert.ok(first!.cards.some((card) => card.title_only));
  assert.ok(first!.cards.some((card) => card.platforms.includes('web') && card.platforms.includes('youtube')));
  const reasons = new Set(first!.excluded.map((item) => item.reason));
  assert.deepEqual([...reasons].sort(), ['official', 'repost', 'unrelated']);
  // Only invented examples may point at example addresses, and all of them are marked.
  for (const card of first!.cards) {
    assert.equal(card.synthetic, card.links.some((link) => link.url.startsWith('https://example.com/')));
  }

  assert.equal(second!.verdict, 'no_new_publications');
  assert.equal(second!.cards.length, 0);

  assert.equal(third!.aiStatus, 'quota_exhausted');
  assert.ok(third!.queued.length > 0);
  assert.deepEqual(
    third!.checks.filter((check) => check.status === 'failed').map((check) => check.sourceId),
    ['demo-youtube'],
  );
  assert.ok(third!.cards.some((card) => card.is_update && card.what_is_new));
  assert.ok(third!.cards.some((card) => card.sides.length === 2));
});

test('the next demo run finishes the queue', async () => {
  const db = memoryDb();
  await seedDemo(db, config);
  const issue = await runDigest({ ...demoDigestOptions(db, config), now: new Date(2026, 11, 10, 9) });

  assert.equal(issue.aiStatus, 'ok');
  assert.equal(issue.queued.length, 0);
});
