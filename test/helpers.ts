import { createStubAiProvider, type FixtureSummary } from '../src/ai/stub.ts';
import type { AiProvider } from '../src/ai/types.ts';
import { loadConfig } from '../src/config.ts';
import { openDatabase, type Database } from '../src/db/database.ts';
import type { Issue, RawItem } from '../src/domain/types.ts';
import { runDigest } from '../src/pipeline/run.ts';
import type { SourceAdapter } from '../src/sources/types.ts';

export const config = loadConfig();
export const DAY_ONE = new Date(2026, 11, 9, 12);
export const DAY_TWO = new Date(2026, 11, 10, 12);

const PATCH_TEXT =
  'Butcher Hero update is live! The tower was rebalanced, three new hooks were added to the game, ' +
  'daily rewards are doubled for the whole week and the golem boss now drops legendary souls.';

export const officialPost: RawItem = {
  url: 'https://www.reddit.com/r/ButcherHeroOfficial/comments/aaa111/update_is_live/',
  platform: 'reddit',
  title: 'Update is live',
  text: PATCH_TEXT,
  author: 'multicast-games',
  publishedAt: '2026-12-08T10:00:00Z',
};

export const independentReview: RawItem = {
  url: 'https://www.youtube.com/watch?v=review00001',
  platform: 'youtube',
  title: 'Butcher Hero update review: the tower is still unfair',
  text:
    'I played the new update for five hours. The rebalance helps early floors of the tower, but after floor forty ' +
    'the enemies scale faster than any build I tried, and the doubled rewards do not cover the upgrade cost.',
  author: 'Game Hydro',
  publishedAt: '2026-12-09T08:00:00Z',
};

export const repost: RawItem = {
  url: 'https://gamemirror.example/butcher-hero-update',
  platform: 'web',
  title: 'Butcher Hero update',
  text: `News: ${PATCH_TEXT}`,
  author: 'mirror bot',
  publishedAt: '2026-12-08T12:00:00Z',
};

export const reviewSummary: FixtureSummary = {
  title_ru: 'Обзор обновления: Башня всё ещё сложная',
  summary_ru: 'Автор считает, что после 40 этажа враги растут быстрее любой сборки.',
  kind: 'review',
  urls: [independentReview.url],
  claims: [{ label: 'opinion', text: 'Награды не покрывают цену улучшений.', urls: [independentReview.url] }],
};

export function source(items: RawItem[], id = 'feed'): SourceAdapter {
  return { id, title: id, mode: 'live', fetch: async () => items };
}

export function brokenSource(id: string): SourceAdapter {
  return {
    id,
    title: id,
    mode: 'live',
    fetch: async () => {
      throw new Error('HTTP 403');
    },
  };
}

export function digest(
  db: Database,
  sources: SourceAdapter[],
  now: Date = DAY_ONE,
  ai: AiProvider = createStubAiProvider([reviewSummary]),
): Promise<Issue> {
  return runDigest({ db, sources, ai, config, now });
}

export const memoryDb = (): Database => openDatabase(':memory:');
