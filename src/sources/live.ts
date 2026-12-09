import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_CONFIG_DIR, type Config } from '../config.ts';
import { createAppStoreAdapter } from './appStore.ts';
import { createFixtureAdapter } from './fixture.ts';
import type { Fetch } from './http.ts';
import { createFeedAdapter, parseBingNews, parseGoogleNews, parseSiteFeed } from './news.ts';
import { createRedditAdapter, createRequestQueue, type SubredditConfig } from './reddit.ts';
import type { SourceAdapter } from './types.ts';
import { createYoutubeAdapter, type YoutubeConfig } from './youtube.ts';

const DEFAULT_LOOKBACK_DAYS = 30;

export interface SourcesConfig {
  reddit: { pauseMs: number; subreddits: SubredditConfig[] };
  youtube: YoutubeConfig;
  news: {
    maxItems: number;
    googleNews: string[];
    bingNews: string[];
    sites: { id: string; title: string; url: string }[];
  };
  appStore: { appId: string; countries: string[]; maxPerCountry: number };
}

export function loadSourcesConfig(dir: string = DEFAULT_CONFIG_DIR): SourcesConfig {
  return JSON.parse(readFileSync(join(dir, 'sources.json'), 'utf8')) as SourcesConfig;
}

export function lookbackDays(env: NodeJS.ProcessEnv): number {
  const days = Number(env.LOOKBACK_DAYS);
  return days > 0 ? days : DEFAULT_LOOKBACK_DAYS;
}

export interface LiveOptions {
  config: Config;
  env?: NodeJS.ProcessEnv;
  now?: Date;
  fetch?: Fetch;
  sources?: SourcesConfig;
}

/** Every source of a live run. X has no keyless search, so it only replays saved posts. */
export function createLiveSources({
  config,
  env = process.env,
  now,
  fetch,
  sources = loadSourcesConfig(),
}: LiveOptions): SourceAdapter[] {
  const since = new Date((now ?? new Date()).getTime() - lookbackDays(env) * 86_400_000);
  const http = { since, ...(fetch ? { fetch } : {}) };
  const queue = createRequestQueue(sources.reddit.pauseMs);
  const officialAccounts = config.official.accounts.reddit ?? [];
  const { news } = sources;
  const feed = { ...http, maxItems: news.maxItems };

  return [
    ...sources.reddit.subreddits.map((subreddit) =>
      createRedditAdapter({ ...http, subreddit, officialAccounts, queue }),
    ),
    createYoutubeAdapter({ ...http, config: sources.youtube, names: config.game.names, ...(now ? { now } : {}) }),
    createFeedAdapter(parseGoogleNews, { ...feed, id: 'google-news', title: 'Google News', urls: news.googleNews }),
    createFeedAdapter(parseBingNews, { ...feed, id: 'bing-news', title: 'Bing News', urls: news.bingNews }),
    ...news.sites.map((site) =>
      createFeedAdapter(parseSiteFeed, { ...feed, id: site.id, title: site.title, urls: [site.url] }),
    ),
    createAppStoreAdapter({ ...http, ...sources.appStore }),
    createFixtureAdapter({ id: 'x', title: 'X (только сохранённые посты)', file: 'x/posts.json' }),
  ];
}
