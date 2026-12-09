import assert from 'node:assert/strict';
import { test } from 'node:test';
import { officialChannelReason } from '../src/filters/official.ts';
import { irrelevanceReason } from '../src/filters/relevance.ts';
import { createLiveSources, loadSourcesConfig } from '../src/sources/live.ts';
import { parseBingNews, parseGoogleNews } from '../src/sources/news.ts';
import { createRedditAdapter, createRequestQueue } from '../src/sources/reddit.ts';
import { ageToDate, createYoutubeAdapter, parseChannelFeed } from '../src/sources/youtube.ts';
import type { RawItem } from '../src/domain/types.ts';
import { config, digest, memoryDb } from './helpers.ts';

const item = (fields: Partial<RawItem>): RawItem => ({
  url: 'https://example.com/post',
  platform: 'web',
  title: '',
  text: '',
  author: 'someone',
  publishedAt: '2026-12-09T10:00:00Z',
  ...fields,
});

test('fan sites with look-alike domains are third party, studio channels are not', () => {
  for (const url of ['https://butcher-hero.com/wiki', 'https://butcherhero.wiki/guide', 'https://butcherhero.ru/']) {
    assert.equal(officialChannelReason(item({ url, author: 'Multicast Games' }), config.official), null);
  }
  for (const url of ['https://vk.com/butcherheroofficial', 'https://t.me/butcherheroofficial/53']) {
    assert.notEqual(officialChannelReason(item({ url }), config.official), null);
  }
});

test('in the official subreddit only the studio account is official', () => {
  const url = 'https://www.reddit.com/r/ButcherHeroOfficial/comments/abc123/';
  assert.equal(officialChannelReason(item({ url, platform: 'reddit', author: 'player' }), config.official), null);
  const studio = item({ url, platform: 'reddit', author: 'multicast-games' });
  assert.notEqual(officialChannelReason(studio, config.official), null);
});

test('the other game of the studio and namesakes are not about our game', () => {
  const devour = item({ title: 'Devour Idle RPG guide', text: 'From the makers of Butcher Hero.' });
  assert.notEqual(irrelevanceReason(devour, config.game), null);
  assert.notEqual(irrelevanceReason(item({ title: 'Granite & Susan Butcher - Hero & Heroine' }), config.game), null);
  const axe = item({ title: 'Best axe in Butcher Hero RPG', text: 'The butcher hook hits harder.' });
  assert.equal(irrelevanceReason(axe, config.game), null);
});

test('news feeds: Google News keeps only the headline, Bing gives the article address', () => {
  const google =
    '<rss><item><title>Butcher Hero codes - VK Play</title><link>https://news.google.com/rss/articles/x</link>' +
    '<pubDate>Mon, 30 Nov 2026 08:00:00 GMT</pubDate><source url="https://vkplay.ru">VK Play</source></item></rss>';
  const [headline] = parseGoogleNews(google);
  assert.deepEqual([headline?.title, headline?.text, headline?.author], ['Butcher Hero codes', '', 'VK Play']);

  const bing =
    '<rss><item><title>Guide</title><link>http://www.bing.com/news/apiclick.aspx?url=https%3a%2f%2fa.example%2fb&amp;c=1' +
    '</link><description>Text &#228;</description><pubDate>Mon, 07 Dec 2026 02:08:00 GMT</pubDate></item></rss>';
  const [article] = parseBingNews(bing);
  assert.deepEqual([article?.url, article?.text], ['https://a.example/b', 'Text ä']);
});

test('YouTube: relative ages and channel greetings', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  assert.equal(ageToDate('2w ago', now), '2026-11-25T12:00:00.000Z');
  assert.equal(ageToDate('Streamed 3 days ago', now), '2026-12-06T12:00:00.000Z');
  assert.equal(ageToDate('1 month ago', now), '2026-11-09T12:00:00.000Z');

  const greeting = 'Hello friends, please subscribe to the channel and like the video';
  const entry = (id: string, line: string) =>
    `<entry><yt:videoId>${id}</yt:videoId><title>Butcher Hero ${id}</title><published>2026-12-08T00:00:00Z</published>` +
    `<media:group><media:description>${greeting}\n${line}</media:description></media:group></entry>`;
  const feed = parseChannelFeed(
    `<feed>${entry('a', 'How to beat the golem boss with two axes and regen armor')}${entry('b', '')}${entry('c', '')}</feed>`,
  );
  assert.equal(feed[0]?.item.text, 'How to beat the golem boss with two axes and regen armor');
  assert.equal(feed[1]?.item.text, '');
});

test('Reddit: posts and fresh comments of old threads become materials', async () => {
  const seconds = Date.parse('2026-12-09T10:00:00Z') / 1000;
  const replies: Record<string, unknown[]> = {
    'posts/search': [{ id: 'new1', title: 'New post', author: 'a', created_utc: seconds, selftext: '' }],
    'comments/search': [
      {
        id: 'c1',
        link_id: 't3_old1',
        author: 'b',
        created_utc: seconds,
        body: 'I still think the respawn timer is far too long for a mobile idle game today.',
      },
    ],
    'posts/ids': [{ id: 'old1', title: 'Old thread' }],
  };
  const adapter = createRedditAdapter({
    subreddit: { name: 'ButcherHero_HooknChew', maxPosts: 5, maxComments: 5 },
    since: new Date('2026-11-09T00:00:00Z'),
    officialAccounts: ['multicast-games'],
    queue: createRequestQueue(0),
    fetch: async (url) => {
      const path = Object.keys(replies).find((key) => String(url).includes(key))!;
      return Response.json({ data: replies[path] });
    },
  });
  const items = await adapter.fetch();
  assert.deepEqual(
    items.map((entry) => [entry.title, entry.url]),
    [
      ['New post', 'https://www.reddit.com/r/ButcherHero_HooknChew/comments/new1/'],
      ['Old thread', 'https://www.reddit.com/r/ButcherHero_HooknChew/comments/old1/_/c1/'],
    ],
  );
});

test('unreachable sources become failed checks and X is only saved data', async () => {
  const sources = createLiveSources({
    config,
    env: {},
    sources: { ...loadSourcesConfig(), reddit: { ...loadSourcesConfig().reddit, pauseMs: 0 } },
    fetch: async () => new Response('', { status: 500 }),
  });
  const issue = await digest(memoryDb(), sources);
  assert.equal(issue.verdict, 'incomplete');
  for (const check of issue.checks) {
    assert.equal(check.status, check.sourceId === 'x' ? 'saved_only' : 'failed', check.sourceId);
  }
});

test('Reddit: the newest comments win over longer stored ones, older pages are read', async () => {
  const seconds = Date.parse('2026-12-09T10:00:00Z') / 1000;
  const words = (count: number) => Array.from({ length: count }, () => 'word').join(' ');
  const comment = (index: number, body: string) => ({
    id: `c${index}`,
    link_id: 't3_old1',
    author: 'player',
    created_utc: seconds - index,
    body,
  });
  // The first page holds a new 40-word comment, longer older ones and noise.
  const first = Array.from({ length: 100 }, (_, i) => comment(i, i === 0 ? words(40) : words(i < 5 ? 200 : 2)));
  let olderFails = false;
  const adapter = createRedditAdapter({
    subreddit: { name: 'ButcherHero_HooknChew', maxPosts: 5, maxComments: 6 },
    since: new Date('2026-11-09T00:00:00Z'),
    officialAccounts: [],
    queue: createRequestQueue(0),
    fetch: async (url) => {
      if (String(url).includes('posts/search')) return Response.json({ data: [] });
      if (String(url).includes('posts/ids')) return Response.json({ data: [{ id: 'old1', title: 'Old thread' }] });
      if (!String(url).includes('before=')) return Response.json({ data: first });
      if (olderFails) return new Response('', { status: 500 });
      return Response.json({ data: [comment(100, words(20)), comment(101, words(20))] });
    },
  });

  const items = await adapter.fetch();
  assert.deepEqual(
    items.map((entry) => entry.url.split('/').at(-2)),
    ['c0', 'c1', 'c2', 'c3', 'c4', 'c100'],
  );

  olderFails = true;
  const issue = await digest(memoryDb(), [adapter]);
  assert.equal(issue.checks[0]?.status, 'failed');
  assert.equal(issue.checks[0]?.found, 5);
});

test('YouTube with every channel feed down is not checked, but videos of the search are kept', async () => {
  const renderer = {
    videoId: 'found000001',
    title: { simpleText: 'Butcher Hero tower guide' },
    publishedTimeText: { simpleText: '1 day ago' },
  };
  const page = `<script>var ytInitialData = ${JSON.stringify({ videoRenderer: renderer })};</script>`;
  const adapter = createYoutubeAdapter({
    config: { ...loadSourcesConfig().youtube, queries: [{ q: 'butcher hero', gl: 'US' }] },
    names: config.game.names,
    since: new Date('2026-11-09T00:00:00Z'),
    now: new Date('2026-12-09T12:00:00Z'),
    fetch: async (url) => (String(url).includes('/results') ? new Response(page) : new Response('', { status: 500 })),
  });

  const issue = await digest(memoryDb(), [adapter]);

  assert.equal(issue.checks[0]?.status, 'failed');
  assert.match(issue.checks[0]?.error ?? '', /channel feeds failed/);
  assert.equal(issue.checks[0]?.found, 1);
  assert.equal(issue.cards.length + issue.queued.length, 1);
});

test('Reddit: comments older than commentDays are skipped inside the lookback window', async () => {
  const day = 86_400;
  const now = Math.floor(Date.now() / 1000);
  const comment = (id: string, ageDays: number) => ({
    id,
    link_id: 't3_t1',
    body: 'word '.repeat(20),
    author: 'player',
    created_utc: now - ageDays * day,
  });
  const adapter = createRedditAdapter({
    subreddit: { name: 'ButcherHero_HooknChew', maxPosts: 5, maxComments: 10, commentDays: 3 },
    since: new Date((now - 30 * day) * 1000),
    officialAccounts: [],
    queue: createRequestQueue(0),
    fetch: async (input) => {
      const url = String(input);
      if (url.includes('comments/search')) return Response.json({ data: [comment('fresh', 1), comment('stale', 5)] });
      if (url.includes('posts/ids')) return Response.json({ data: [{ id: 't1', title: 'Thread' }] });
      return Response.json({ data: [] });
    },
  });

  const items = await adapter.fetch();

  assert.deepEqual(items.map((item) => item.url.split('/').at(-2)), ['fresh']);
});
