import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStubAiProvider, type FixtureSummary } from '../src/ai/stub.ts';
import { getIssue, listIssueDates } from '../src/db/issues.ts';
import type { RawItem } from '../src/domain/types.ts';
import { createFixtureAdapter } from '../src/sources/fixture.ts';
import {
  brokenSource,
  DAY_ONE,
  DAY_TWO,
  digest,
  independentReview,
  memoryDb,
  officialPost,
  repost,
  reviewSummary,
  source,
} from './helpers.ts';

test('source failure keeps old data and blocks the "no new publications" verdict', async () => {
  const db = memoryDb();
  const first = await digest(db, [source([independentReview])]);

  const issue = await digest(db, [source([independentReview]), brokenSource('reddit')], DAY_TWO);

  assert.equal(issue.verdict, 'incomplete');
  assert.equal(issue.checks.find((check) => check.sourceId === 'reddit')?.status, 'failed');
  assert.deepEqual(getIssue(db, first.date)?.cards, first.cards);
  assert.deepEqual(listIssueDates(db), ['2026-12-10', '2026-12-09']);
});

test('saved-only sources alone never prove that there is nothing new', async () => {
  const issue = await digest(memoryDb(), [{ ...source([]), mode: 'saved' }]);

  assert.equal(issue.checks[0]?.status, 'saved_only');
  assert.equal(issue.verdict, 'incomplete');
});

test('repost without new material is excluded', async () => {
  const issue = await digest(memoryDb(), [source([officialPost, repost])]);

  assert.equal(issue.cards.length + issue.queued.length, 0);
  assert.equal(issue.excluded.find((item) => item.url === repost.url)?.reason, 'repost');
});

test('same-named game is excluded', async () => {
  const other: RawItem = {
    url: 'https://news.example/the-boys',
    platform: 'web',
    title: "'The Boys' Billy Butcher: hero or villain?",
    text: 'A look at the TV show.',
    author: 'critic',
    publishedAt: '2026-12-09T07:00:00Z',
  };

  const issue = await digest(memoryDb(), [source([other])]);

  assert.equal(issue.queued.length, 0);
  assert.equal(issue.excluded[0]?.reason, 'unrelated');
});

test('new message in an old thread updates the same card without touching the earlier issue', async () => {
  const url = 'https://www.reddit.com/r/ButcherHero_HooknChew/comments/ccc333/tower/';
  const opening: RawItem = {
    url,
    platform: 'reddit',
    title: 'Tower difficulty',
    text: 'The tower is too hard.',
    author: 'first_player',
    publishedAt: '2026-12-09T07:00:00Z',
  };
  const reply: RawItem = { ...opening, url: `${url}reply1/`, text: 'Change the build.', author: 'second_player' };
  const topic = { title_ru: 'Спор о Башне', kind: 'discussion' as const };
  const summaries: FixtureSummary[] = [
    { ...topic, summary_ru: 'Башня сложная.', urls: [opening.url] },
    { ...topic, summary_ru: 'Спорят о сборках.', urls: [reply.url], what_is_new: 'Предложили сменить сборку.' },
  ];
  const ai = createStubAiProvider(summaries);
  const db = memoryDb();

  const first = await digest(db, [source([opening])], DAY_ONE, ai);
  const second = await digest(db, [source([reply])], DAY_TWO, ai);

  assert.equal(second.cards[0]?.topic_id, first.cards[0]?.topic_id);
  assert.equal(second.cards[0]?.links.length, 2);
  assert.equal(second.cards[0]?.is_update, true);
  assert.equal(second.cards[0]?.what_is_new, 'Предложили сменить сборку.');
  assert.equal(getIssue(db, first.date)?.cards[0]?.links.length, 1);
});

test('card with only a title is flagged', async () => {
  const bare = { ...independentReview, text: '' };

  const issue = await digest(memoryDb(), [source([bare])], DAY_ONE, createStubAiProvider([reviewSummary]));

  assert.equal(issue.cards[0]?.title_only, true);
});

test('fixture adapter reads stored items', async () => {
  const adapter = createFixtureAdapter({ id: 'demo', title: 'Demo', file: 'demo/items.json' });

  const items = await adapter.fetch();

  assert.equal(adapter.mode, 'saved');
  assert.ok(items.length > 0);
});
