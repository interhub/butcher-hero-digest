import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStubAiProvider, type FixtureSummary } from '../src/ai/stub.ts';
import { InvalidAiResponseError, type AiProvider, type AiRequest } from '../src/ai/types.ts';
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

/** More materials than one request takes. */
const twoBatches: RawItem[] = Array.from({ length: 13 }, (_, i) => ({
  ...independentReview,
  url: `https://www.youtube.com/watch?v=tower0000${String(i).padStart(2, '0')}`,
  title: `Butcher Hero tower, part ${i + 1}`,
}));

/** Puts every material of a request into one topic and answers with the next of the summaries. */
function oneTopicAi(summaries: string[]): { ai: AiProvider; requests: AiRequest[] } {
  const requests: AiRequest[] = [];
  const ai: AiProvider = {
    name: 'one-topic',
    analyze: async (request) => {
      requests.push(request);
      const topic = {
        topic_id: request.topics[0]?.topic_id ?? null,
        title_ru: 'Башня',
        summary_ru: summaries[requests.length - 1],
        kind: 'review',
        item_refs: request.items.map((item) => item.ref),
        sides: [{ position: 'Башню надо ослабить', arguments: [], refs: [1] }],
        what_is_new: `Добавка ${requests.length}`,
      };
      return { topics: [topic] };
    },
  };
  return { ai, requests };
}

test('the second batch gets the current summary, and an empty answer keeps it', async () => {
  const { ai, requests } = oneTopicAi(['Башня сложная.', '']);

  const issue = await digest(memoryDb(), [source(twoBatches)], DAY_ONE, ai);

  assert.equal(requests.length, 2);
  assert.equal(requests[1]?.topics[0]?.summary_ru, 'Башня сложная.');
  assert.deepEqual(requests[1]?.topics[0]?.side_positions, ['Башню надо ослабить']);
  assert.equal(issue.aiStatus, 'ok');
  assert.equal(issue.cards[0]?.summary_ru, 'Башня сложная.');
  assert.equal(issue.cards[0]?.links.length, 13);
});

test('"what is new" is kept only for a card from an earlier date', async () => {
  const { ai } = oneTopicAi(['Башня сложная.', 'Башня сложная, спорят о сборках.', 'Башню обсуждают дальше.']);
  const later: RawItem = { ...independentReview, publishedAt: '2026-12-10T08:00:00Z' };
  const db = memoryDb();

  const first = await digest(db, [source(twoBatches)], DAY_ONE, ai);
  const second = await digest(db, [source([later])], DAY_TWO, ai);

  assert.equal(first.cards[0]?.what_is_new, null);
  assert.equal(second.cards[0]?.what_is_new, 'Добавка 3');
});

test('card with only a title is flagged', async () => {
  const bare = { ...independentReview, text: '' };

  const issue = await digest(memoryDb(), [source([bare])], DAY_ONE, createStubAiProvider([reviewSummary]));

  assert.equal(issue.cards[0]?.title_only, true);
});

test('fixture adapter reads stored items', async () => {
  const adapter = createFixtureAdapter({ id: 'demo', title: 'Demo', file: 'demo/day1.json' });

  const items = await adapter.fetch();

  assert.equal(adapter.mode, 'saved');
  assert.ok(items.length > 0);
});

test('a long quote of the studio with enough own words is not a repost', async () => {
  const filler = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i}`).join(' ');
  const quote = filler('studio', 600);
  const analysis: RawItem = { ...repost, text: `${quote} ${filler('own', 140)}` };

  const issue = await digest(memoryDb(), [source([{ ...officialPost, text: quote }, analysis])]);

  assert.deepEqual(
    issue.excluded.map((item) => item.reason),
    ['official'],
  );
  assert.equal(issue.queued.length, 1);
});

test('a past issue keeps its queue after the next day summarises it', async () => {
  const db = memoryDb();
  const first = await digest(db, [source([independentReview])], DAY_ONE, createStubAiProvider([]));

  const second = await digest(db, [source([])], DAY_TWO);

  assert.equal(second.cards.length, 1);
  assert.equal(second.queued.length, 0);
  assert.equal(first.queued.length, 1);
  assert.deepEqual(getIssue(db, first.date)?.queued, first.queued);
});

test('a side of a debate without a real reference is not shown', async () => {
  const summary: FixtureSummary = {
    ...reviewSummary,
    sides: [
      { position: 'Башню надо ослабить', arguments: [], urls: [independentReview.url] },
      { position: 'Всё честно', arguments: ['Выдумано'], urls: ['https://example.com/invented'] },
    ],
  };

  const issue = await digest(memoryDb(), [source([independentReview])], DAY_ONE, createStubAiProvider([summary]));

  assert.deepEqual(
    issue.cards[0]?.sides.map((side) => side.position),
    ['Башню надо ослабить'],
  );
});

test('a batch with a broken answer stays queued and the next batches are summarised', async () => {
  const working = oneTopicAi(['', 'Башня сложная.']);
  let calls = 0;
  const ai: AiProvider = {
    name: 'broken-first',
    analyze: async (request) => {
      calls += 1;
      const answer = await working.ai.analyze(request);
      if (calls === 1) throw new InvalidAiResponseError('broken');
      return answer;
    },
  };

  const issue = await digest(memoryDb(), [source(twoBatches)], DAY_ONE, ai);

  assert.equal(issue.aiStatus, 'failed');
  assert.equal(issue.cards[0]?.links.length, 1);
  assert.equal(issue.queued.length, 12);
});

test('materials with only a title do not replace the summary of a card', async () => {
  const { ai } = oneTopicAi(['Башня сложная.', 'Один пост прочитать не удалось.']);
  const bare: RawItem = { ...independentReview, url: 'https://news.example/butcher-hero', text: '' };
  const db = memoryDb();

  await digest(db, [source([independentReview])], DAY_ONE, ai);
  const second = await digest(db, [source([bare])], DAY_TWO, ai);

  assert.equal(second.cards[0]?.summary_ru, 'Башня сложная.');
  assert.equal(second.cards[0]?.links.length, 2);
});
