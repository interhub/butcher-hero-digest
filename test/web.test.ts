import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { createStubAiProvider, type FixtureSummary } from '../src/ai/stub.ts';
import { createAiProvider } from '../src/ai/provider.ts';
import { QuotaExceededError, type AiProvider } from '../src/ai/types.ts';
import type { Database } from '../src/db/database.ts';
import { getIssue, getLatestIssue, listIssueDates } from '../src/db/issues.ts';
import { seedDemo } from '../src/demo.ts';
import type { Card, Issue, RawItem } from '../src/domain/types.ts';
import { createApp, type AppOptions } from '../src/web/app.ts';
import { brief, rankCards } from '../src/web/brief.ts';
import { card } from '../src/web/card.ts';
import { escapeHtml, externalLink } from '../src/web/html.ts';
import { issuePage, type PageContext } from '../src/web/page.ts';
import { createRunGate, type RunGate } from '../src/web/runGate.ts';
import {
  brokenSource,
  config,
  DAY_TWO,
  digest,
  independentReview,
  memoryDb,
  officialPost,
  source,
} from './helpers.ts';

const context: PageContext = { assets: '/art', navigation: true, canRun: true, needsToken: false, demo: false };

const hostile: RawItem = {
  ...independentReview,
  url: 'https://www.youtube.com/watch?v=hostile0001',
  title: 'Butcher Hero review <script>alert("title")</script>',
  author: '"><img src=x onerror=alert(1)>',
  synthetic: true,
};

const hostileSummary: FixtureSummary = {
  title_ru: 'Спор о Башне <b>жирный</b>',
  summary_ru: 'Выжимка с <script>alert("summary")</script>',
  kind: 'discussion',
  urls: [hostile.url],
  claims: [
    { label: 'opinion', text: 'Башня слишком сложная.', urls: [hostile.url] },
    { label: 'bug', text: 'Сундук не открывается.', urls: [hostile.url] },
  ],
  sides: [{ position: 'Слишком сложно', arguments: ['Враги растут быстрее сборки'], urls: [hostile.url] }],
  what_is_new: 'Появился ответ с цифрами.',
};

const noQuota: AiProvider = {
  name: 'empty-quota',
  analyze: async () => {
    throw new QuotaExceededError('HTTP 429');
  },
};

function latestPage(db: Database, view: PageContext = context): string {
  const issue = getLatestIssue(db);
  assert.ok(issue);
  return issuePage(view, issue, listIssueDates(db).length);
}

test('external text is escaped and only web links become anchors', async () => {
  const db = memoryDb();
  await digest(db, [source([officialPost, hostile])], undefined, createStubAiProvider([hostileSummary]));

  const page = latestPage(db);

  assert.doesNotMatch(page, /<script>|<img src=x|<b>жирный/);
  assert.match(page, /&lt;script&gt;alert\(&quot;summary&quot;\)/);
  assert.match(page, /&quot;&gt;&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(externalLink('javascript:alert(1)', 'x').value, /href|<a/);
  assert.match(externalLink('https://example.com/a?b=1&c="', 'x').value, /href="https:\/\/example\.com\/a\?b=1&amp;c=%22"/);
});

test('a card shows badges, sides, news and the filtered studio post', async () => {
  const db = memoryDb();
  await digest(db, [source([officialPost, hostile])], undefined, createStubAiProvider([hostileSummary]));

  const page = latestPage(db);

  for (const text of ['>мнение<', '>баг<', 'условный пример', 'О чём спорят', 'Отсеяно: 1', 'Канал студии']) {
    assert.ok(page.includes(text), text);
  }
  assert.ok(page.includes('проверено вживую'));
  assert.ok(!page.includes('Новых публикаций нет'));
  assert.ok(!page.includes('Что нового:'));

  const followUp = { ...hostile, url: 'https://www.youtube.com/watch?v=hostile0002' };
  const ai = createStubAiProvider([{ ...hostileSummary, urls: [followUp.url] }]);
  await digest(db, [source([followUp])], DAY_TWO, ai);
  assert.ok(latestPage(db).includes('Что нового:'));
});

test('exhausted quota is visible and queued materials stay as links', async () => {
  const db = memoryDb();
  await digest(db, [source([independentReview])], undefined, noQuota);

  const page = latestPage(db);

  assert.ok(page.includes('квота ИИ исчерпана'));
  assert.ok(page.includes('Ждут выжимки: 1'));
  assert.ok(page.includes(`href="${independentReview.url}"`));
  assert.ok(page.includes('/art/failure.webp'));
});

test('"no new publications" appears only when every live source was checked', async () => {
  const db = memoryDb();
  await digest(db, [source([independentReview])]);
  await digest(db, [source([independentReview])], DAY_TWO);

  const quiet = latestPage(db);
  assert.ok(quiet.includes('Новых публикаций нет'));
  assert.ok(quiet.includes('/art/empty.webp'));

  await digest(db, [source([independentReview]), brokenSource('reddit')], DAY_TWO);
  const partial = latestPage(db);
  assert.ok(!partial.includes('Новых публикаций нет'));
  assert.ok(partial.includes('не проверено'));
  assert.ok(partial.includes('HTTP 403'));
});

test('the demo never claims a live check and shows the played outage and quota', async () => {
  const db = memoryDb();
  await seedDemo(db, config);
  const view = { ...context, demo: true };

  const pages = listIssueDates(db).map((date, i, dates) => issuePage(view, getIssue(db, date)!, dates.length - i));

  for (const page of pages) {
    assert.ok(page.includes('сохранённые данные'));
    assert.ok(!page.includes('проверено вживую') && !page.includes('живые источники'));
  }
  const latest = latestPage(db, view);
  assert.ok(latest.includes('квота ИИ исчерпана'));
  assert.ok(latest.includes('не проверено'));
  assert.ok(latest.includes('разыгран'));
});

test('without an AI key the page says that AI is not configured', async () => {
  const db = memoryDb();
  await digest(db, [source([independentReview])], undefined, createAiProvider({ db, env: {} }));

  const page = latestPage(db);

  assert.ok(page.includes('<h2>ИИ не настроен</h2>'));
  assert.ok(!page.includes('ИИ не ответил'));
  assert.ok(page.includes('Ждут выжимки: 1'));
});

async function serve(t: TestContext, options: Partial<AppOptions> = {}): Promise<string> {
  const db = options.db ?? memoryDb();
  const gate: RunGate = options.gate ?? createRunGate(async () => {});
  const server = createApp({ db, gate, allowManualRun: true, runToken: null, demo: true, ...options });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const post = (url: string, body?: Record<string, string>, headers?: Record<string, string>): Promise<Response> =>
  fetch(`${url}/run`, { method: 'POST', redirect: 'manual', headers, body: body && new URLSearchParams(body) });

test('routes answer with the expected statuses', async (t) => {
  const db = memoryDb();
  await digest(db, [source([independentReview])]);
  const url = await serve(t, { db });
  const status = async (path: string): Promise<number> => (await fetch(`${url}${path}`)).status;

  assert.equal(await status('/'), 200);
  assert.equal(await status('/issue/2026-12-09'), 200);
  assert.equal(await status('/archive'), 200);
  assert.equal(await status('/health'), 200);
  assert.equal(await status('/art/mascots.webp'), 200);
  assert.equal(await status('/art/..%2Fstyle.css'), 404);
  assert.equal(await status('/issue/2001-01-01'), 404);
  assert.equal(await status('/run'), 405);
});

test('a second manual run is rejected while the first one is working', async (t) => {
  let finish = (): void => {};
  let runs = 0;
  const gate = createRunGate(() => {
    runs += 1;
    return new Promise<void>((resolve) => (finish = resolve));
  });
  const url = await serve(t, { gate });

  const first = post(url);
  while (runs === 0) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal((await post(url)).status, 409);
  finish();

  assert.equal((await first).status, 303);
  assert.equal(runs, 1);
});

test('strangers cannot start a run', async (t) => {
  let runs = 0;
  const gate = createRunGate(async () => {
    runs += 1;
  });

  const closed = await serve(t, { gate, allowManualRun: false });
  assert.equal((await post(closed)).status, 403);
  assert.ok(!(await (await fetch(`${closed}/`)).text()).includes('Проверить сейчас'));

  const guarded = await serve(t, { gate, runToken: 'test-run-token' });
  assert.ok((await (await fetch(`${guarded}/`)).text()).includes('type="password"'));
  assert.equal((await post(guarded)).status, 403);
  assert.equal((await post(guarded, { token: 'wrong' })).status, 403);
  assert.equal((await post(guarded, { token: 'test-run-token' }, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal(runs, 0);

  assert.equal((await post(guarded, { token: 'test-run-token' })).status, 303);
  assert.equal(runs, 1);
});

function sampleCard(id: number, over: Partial<Card> = {}): Card {
  const url = `https://example.org/post/${id}`;
  return {
    topic_id: id,
    title_ru: `Тема ${id}`,
    summary_ru: 'Игроки обсуждают башню.',
    kind: 'discussion',
    platforms: ['reddit'],
    authors: ['player'],
    published_at: '2026-12-09T10:00:00Z',
    links: [{ url, title: `Пост ${id}`, platform: 'reddit', author: 'player', published_at: '', added_on: '2026-12-09' }],
    claims: [],
    sides: [],
    what_is_new: null,
    author_added: null,
    is_update: false,
    title_only: false,
    synthetic: false,
    ...over,
  };
}

const issueOf = (cards: Card[]): Issue => ({
  date: '2026-12-09',
  updatedAt: '2026-12-09T09:00:00Z',
  aiStatus: 'ok',
  aiNote: null,
  verdict: 'has_publications',
  cards,
  queued: [],
  excluded: [],
  checks: [],
});

const cardIds = (page: string): number[] => [...page.matchAll(/id="card-(\d+)"/g)].map((match) => Number(match[1]));

test('a summary is cut to its first sentence of at most 25 words', () => {
  assert.equal(brief('Вышла версия 2.1.3 с новыми крюками. Игроки недовольны.'), 'Вышла версия 2.1.3 с новыми крюками.');
  assert.equal(brief('Автор пишет: «баг всё ещё работает» уже 2,5 недели'), 'Автор пишет: «баг всё ещё работает» уже 2,5 недели');

  const words = Array.from({ length: 30 }, (_, i) => `слово${i + 1}`);
  const cut = brief(`${words.slice(0, 25).join(' ')}, ${words.slice(25).join(' ')}.`);
  assert.equal(cut, `${words.slice(0, 25).join(' ')}…`);
});

test('bugs, confirmed facts and widely covered topics come first', () => {
  const url = 'https://example.org/post/1';
  const plain = sampleCard(1);
  const wide = sampleCard(2, { links: [...sampleCard(2).links, ...sampleCard(3).links] });
  const bug = sampleCard(4, { claims: [{ label: 'bug', text: 'Сундук не открывается.', refs: [url] }] });
  const confirmed = sampleCard(5, {
    claims: [
      { label: 'fact', text: 'Патч вышел.', refs: [url] },
      { label: 'bug', text: 'Герой застревает.', refs: [url] },
    ],
  });
  const cards = [plain, wide, bug, confirmed];

  assert.deepEqual(rankCards(cards).map((entry) => entry.topic_id), [5, 4, 2, 1]);
  assert.deepEqual(cards.map((entry) => entry.topic_id), [1, 2, 4, 5]);
});

test('the default view holds seven cards, the rest waits behind "ещё N"', () => {
  const issue = issueOf(Array.from({ length: 9 }, (_, i) => sampleCard(i + 1)));

  const main = issuePage(context, issue, 1);
  const full = issuePage(context, issue, 1, true);
  const file = issuePage({ ...context, navigation: false }, issue, 1);

  assert.equal(cardIds(main).length, 7);
  assert.ok(main.includes('href="?all=1#rest">ещё 2</a>'));
  assert.equal(cardIds(full).length, 9);
  assert.ok(!full.includes('ещё 2'));
  assert.equal(cardIds(file).length, 9);
  assert.match(file, /<details class="fold rest"><summary>ещё 2<\/summary>/);

  const lines = [...main.matchAll(/href="#card-(\d+)"/g)].map((match) => Number(match[1]));
  assert.equal(lines.length, 5);
  assert.ok(lines.every((id) => cardIds(main).includes(id)));
});

test('a closed card shows the title, one sentence, badges and one link', () => {
  const url = 'https://example.org/post/1';
  const data = sampleCard(1, {
    summary_ru: 'Игроки спорят о донате. Второе предложение спрятано.',
    claims: [{ label: 'opinion', text: 'Донат навязывают.', refs: [url] }],
    sides: [{ position: 'Платить не нужно', arguments: ['Первый довод', 'Второй довод', 'Третий довод'], refs: [url] }],
    title_only: true,
  });

  const markup = card(data, '2026-12-09').value;
  const closed = markup.replace(/<details[\s\S]*<\/details>/, '');

  for (const text of ['Тема 1', 'Игроки спорят о донате.', 'Обсуждение · Reddit', '>мнение<', 'только заголовок']) {
    assert.ok(closed.includes(text), text);
  }
  assert.equal(closed.match(/<a /g)?.length, 1);
  for (const text of ['Второе предложение', 'Донат навязывают', 'Платить не нужно', 'Источники']) {
    assert.ok(!closed.includes(text) && markup.includes(text), text);
  }
  assert.ok(markup.includes('Второй довод'));
  assert.ok(!markup.includes('Третий довод'));
});

test('the full view of an issue keeps every link to an original', async (t) => {
  const db = memoryDb();
  await seedDemo(db, config);
  const url = await serve(t, { db });
  const read = async (path: string): Promise<string> => (await fetch(`${url}${path}`)).text();
  const { cards } = getIssue(db, '2026-12-07')!;

  const main = await read('/issue/2026-12-07');
  const full = await read('/issue/2026-12-07?all=1');

  assert.ok(cards.length > 7);
  assert.equal(cardIds(main).length, 7);
  assert.equal(cardIds(full).length, cards.length);
  for (const link of cards.flatMap((entry) => entry.links)) {
    assert.ok(full.includes(`href="${escapeHtml(new URL(link.url).href)}"`), link.url);
  }
});
