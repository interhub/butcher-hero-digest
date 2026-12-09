import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QuotaExceededError, type AiProvider } from '../src/ai/types.ts';
import { getIssue } from '../src/db/issues.ts';
import type { RawItem } from '../src/domain/types.ts';
import { DAY_TWO, digest, independentReview, memoryDb, officialPost, source } from './helpers.ts';

const exhausted: AiProvider = {
  name: 'exhausted',
  analyze: async () => {
    throw new QuotaExceededError('Daily AI quota is exhausted (HTTP 429)');
  },
};

test('official post is excluded from the issue and stored with the reason', async () => {
  const issue = await digest(memoryDb(), [source([officialPost])]);

  assert.equal(issue.cards.length, 0);
  assert.equal(issue.queued.length, 0);
  assert.deepEqual(
    issue.excluded.map((item) => [item.url, item.reason]),
    [[officialPost.url, 'official']],
  );
});

test('independent review of the same event is kept', async () => {
  const issue = await digest(memoryDb(), [source([officialPost, independentReview])]);

  assert.equal(issue.cards.length, 1);
  assert.deepEqual(
    issue.cards[0]?.links.map((link) => link.url),
    [independentReview.url],
  );
  assert.equal(issue.excluded.length, 1);
});

test('second run creates no duplicates', async () => {
  const db = memoryDb();
  const first = await digest(db, [source([officialPost, independentReview])]);
  const sameVideo = { ...independentReview, url: 'https://youtu.be/review00001?si=share' };
  const second = await digest(db, [source([officialPost, independentReview]), source([sameVideo], 'search')]);

  assert.deepEqual(second.cards, first.cards);
  assert.equal(second.excluded.length, 1);
  assert.equal(second.queued.length, 0);

  const nextDay = await digest(db, [source([officialPost, independentReview])], DAY_TWO);
  assert.equal(nextDay.cards.length, 0);
  assert.equal(nextDay.verdict, 'no_new_publications');
});

test('AI quota exhaustion keeps previous data and queued items and is visible in the issue', async () => {
  const db = memoryDb();
  const before = await digest(db, [source([independentReview])]);
  const thread: RawItem = {
    url: 'https://www.reddit.com/r/ButcherHero_HooknChew/comments/bbb222/crystal_jar/',
    platform: 'reddit',
    title: 'Crystal jar strategy?',
    text: 'Can someone explain the crystal jar?',
    author: 'player',
    publishedAt: '2026-12-10T08:00:00Z',
  };

  const after = await digest(db, [source([thread])], DAY_TWO, exhausted);

  assert.equal(after.aiStatus, 'quota_exhausted');
  assert.match(after.aiNote ?? '', /quota/);
  assert.equal(after.verdict, 'has_publications');
  assert.deepEqual(
    after.queued.map((item) => item.url),
    [thread.url],
  );

  const retried = await digest(db, [source([])], DAY_TWO, exhausted);
  assert.equal(retried.queued.length, 1);

  assert.deepEqual(getIssue(db, before.date)?.cards, before.cards);
});
