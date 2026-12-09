import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AiProvider } from '../src/ai/types.ts';
import { digest, independentReview, memoryDb, officialPost, source } from './helpers.ts';

function answering(claims: { label: string; text: string; refs: number[] }[]): AiProvider {
  const topic = { title_ru: 'Тема', summary_ru: 'Пересказ.', kind: 'review', item_refs: [1, 99], claims };
  return { name: 'fixed', analyze: async () => ({ topics: [topic] }) };
}

const secondAuthor = { ...independentReview, url: 'https://blog.example/butcher-hero-guide', author: 'Another blogger' };

test('unconfirmed fact is downgraded to "author says"', async () => {
  const ai = answering([{ label: 'fact', text: 'Башня стала сложнее.', refs: [1] }]);

  const issue = await digest(memoryDb(), [source([independentReview])], undefined, ai);

  assert.equal(issue.cards[0]?.claims[0]?.label, 'author_says');
});

test('fact confirmed by two publications or by a studio post stays a fact', async () => {
  // Refs 1 and 2 are third-party materials, ref 3 is the studio post.
  const ai = answering([
    { label: 'fact', text: 'Подтверждено двумя авторами.', refs: [1, 2] },
    { label: 'fact', text: 'Подтверждено студией.', refs: [1, 3] },
  ]);

  const issue = await digest(memoryDb(), [source([independentReview, secondAuthor, officialPost])], undefined, ai);

  assert.deepEqual(
    issue.cards[0]?.claims.map((claim) => claim.label),
    ['fact', 'fact'],
  );
});

test('players agreeing with each other do not make a fact', async () => {
  const first = { ...independentReview, url: 'https://www.reddit.com/r/x/comments/a1/', platform: 'reddit' as const };
  const second = { ...first, url: 'https://www.reddit.com/r/x/comments/a2/', author: 'another_player' };
  const ai = answering([{ label: 'fact', text: 'Монстров ждут часами.', refs: [1, 2] }]);

  const issue = await digest(memoryDb(), [source([first, second])], undefined, ai);

  assert.equal(issue.cards[0]?.claims[0]?.label, 'author_says');
});

test('invented refs are dropped together with claims that have no real ref', async () => {
  const ai = answering([
    { label: 'opinion', text: 'Настоящая ссылка и выдуманная.', refs: [1, 42] },
    { label: 'bug', text: 'Только выдуманные ссылки.', refs: [7] },
  ]);

  const issue = await digest(memoryDb(), [source([independentReview])], undefined, ai);

  assert.equal(issue.cards[0]?.links.length, 1);
  assert.deepEqual(
    issue.cards[0]?.claims.map((claim) => claim.refs),
    [[independentReview.url]],
  );
});

test('response that breaks the schema leaves materials queued', async () => {
  const ai: AiProvider = { name: 'broken', analyze: async () => ({ topics: [{ title_ru: 'Без полей' }] }) };

  const issue = await digest(memoryDb(), [source([independentReview])], undefined, ai);

  assert.equal(issue.aiStatus, 'failed');
  assert.equal(issue.queued.length, 1);
  assert.equal(issue.cards.length, 0);
});
