import type { RawItem } from '../domain/types.ts';
import { getJson, HttpError, type HttpOptions } from './http.ts';
import { countWords, decodeEntities, isRecent, truncate } from './text.ts';
import { PartialSourceError, type SourceAdapter } from './types.ts';

const API = 'https://arctic-shift.photon-reddit.com/api';
const PAGE = 100;
const TEXT_LIMIT = 3000;
/** Shorter comments rarely carry an argument. */
const MIN_COMMENT_WORDS = 12;
/** The busiest subreddit gets about two pages of comments a day. */
const COMMENT_PAGES = 4;
/** Arctic Shift answers 422 or 429 when asked too often. */
const RETRY_STATUSES = [422, 429, 502, 503];
const RETRY_PAUSES_MS = [5000, 20_000, 60_000];

export interface SubredditConfig {
  name: string;
  maxPosts: number;
  maxComments: number;
  /** Comments older than this are skipped even inside the lookback window. */
  commentDays?: number;
}

export interface RedditOptions extends HttpOptions {
  subreddit: SubredditConfig;
  since: Date;
  /** Studio accounts: their posts do not use up the limits, the pipeline excludes them. */
  officialAccounts: string[];
  /** Shared by all subreddits so that requests go one at a time with a pause. */
  queue: RequestQueue;
}

export type RequestQueue = <T>(work: () => Promise<T>) => Promise<T>;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export function createRequestQueue(pauseMs: number): RequestQueue {
  let last: Promise<unknown> = Promise.resolve();
  return (work) => {
    const result = last.then(work);
    last = result.catch(() => undefined).then(() => sleep(pauseMs));
    return result;
  };
}

interface Post {
  id: string;
  title: string;
  selftext?: string;
  author: string;
  created_utc: number;
  url?: string;
  removed_by_category?: string | null;
}

interface Comment {
  id: string;
  link_id: string;
  body: string;
  author: string;
  created_utc: number;
}

async function api<T>(path: string, options: RedditOptions): Promise<T[]> {
  const data = await options.queue(async () => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await getJson(`${API}/${path}`, options);
      } catch (error) {
        const pause = RETRY_PAUSES_MS[attempt];
        const busy = error instanceof HttpError && RETRY_STATUSES.includes(error.status);
        if (!busy || pause === undefined) throw error;
        await sleep(pause);
      }
    }
  });
  const list = (data as { data?: unknown }).data;
  if (!Array.isArray(list)) throw new Error('Arctic Shift: unexpected response');
  return list as T[];
}

const isRemoved = (text: string): boolean => text === '[deleted]' || text === '[removed]';
const toIso = (seconds: number): string => new Date(seconds * 1000).toISOString();
const clean = (value: string): string => truncate(decodeEntities(value).trim(), TEXT_LIMIT);

function threadUrl(subreddit: string, postId: string): string {
  return `https://www.reddit.com/r/${subreddit}/comments/${postId}/`;
}

function toPost(post: Post, subreddit: string): RawItem {
  const text = post.selftext && !isRemoved(post.selftext) ? clean(post.selftext) : '';
  const external = post.url && !/(reddit\.com|redd\.it)\//.test(post.url) ? post.url : undefined;
  return {
    url: threadUrl(subreddit, post.id),
    platform: 'reddit',
    title: decodeEntities(post.title),
    text,
    author: post.author,
    publishedAt: toIso(post.created_utc),
    ...(external?.startsWith('http') ? { linkedUrl: external } : {}),
  };
}

/** Newest substantive comments: pages back until the cap, the lookback window or the page limit. */
async function newestComments(options: RedditOptions): Promise<{ picked: Comment[]; failure: Error | null }> {
  const { name, maxComments, commentDays } = options.subreddit;
  const floor = commentDays ? Date.now() - commentDays * 86_400_000 : 0;
  const since = new Date(Math.max(options.since.getTime(), floor));
  const official = new Set(options.officialAccounts.map((account) => account.toLowerCase()));
  const found: Comment[] = [];
  let failure: Error | null = null;
  let before = '';
  for (let page = 0; page < COMMENT_PAGES && found.length < maxComments; page += 1) {
    let batch: Comment[];
    try {
      // The date filter of the API often times out, so only older pages use it and the window is checked here.
      batch = await api<Comment>(`comments/search?subreddit=${name}&limit=${PAGE}&sort=desc${before}`, options);
    } catch (error) {
      if (!page) throw error;
      failure = error as Error;
      break;
    }
    found.push(
      ...batch.filter(
        (comment) =>
          comment.author !== 'AutoModerator' &&
          !official.has(comment.author.toLowerCase()) &&
          !isRemoved(comment.body) &&
          countWords(comment.body) >= MIN_COMMENT_WORDS &&
          isRecent(toIso(comment.created_utc), since),
      ),
    );
    const oldest = batch.at(-1);
    if (batch.length < PAGE || !oldest || !isRecent(toIso(oldest.created_utc), since)) break;
    before = `&before=${oldest.created_utc}`;
  }
  const picked = found.sort((a, b) => b.created_utc - a.created_utc).slice(0, maxComments);
  return { picked, failure };
}

async function fetchComments(
  posts: Post[],
  options: RedditOptions,
): Promise<{ items: RawItem[]; failure: Error | null }> {
  const { name } = options.subreddit;
  const { picked, failure } = await newestComments(options);

  const titles = new Map(posts.map((post) => [`t3_${post.id}`, post.title]));
  // Threads older than the posts page: ask for their titles.
  const missing = [...new Set(picked.map((comment) => comment.link_id))].filter((id) => !titles.has(id));
  if (missing.length) {
    for (const post of await api<Post>(`posts/ids?ids=${missing.join(',')}`, options)) {
      titles.set(`t3_${post.id}`, post.title);
    }
  }

  const items = picked.map((comment) => ({
    url: `${threadUrl(name, comment.link_id.replace('t3_', ''))}_/${comment.id}/`,
    platform: 'reddit' as const,
    title: decodeEntities(titles.get(comment.link_id) ?? 'Reddit thread'),
    text: clean(comment.body),
    author: comment.author,
    publishedAt: toIso(comment.created_utc),
  }));
  return { items, failure };
}

/** New posts of one subreddit and fresh comments, including ones in old threads. */
export function createRedditAdapter(options: RedditOptions): SourceAdapter {
  const { name, maxPosts, maxComments } = options.subreddit;
  return {
    id: `reddit-${name.toLowerCase()}`,
    title: `Reddit r/${name}`,
    mode: 'live',
    async fetch() {
      const posts = await api<Post>(`posts/search?subreddit=${name}&limit=${PAGE}&sort=desc`, options);
      const official = new Set(options.officialAccounts.map((account) => account.toLowerCase()));
      const alive = posts.filter(
        (post) =>
          !post.removed_by_category &&
          !isRemoved(post.selftext ?? '') &&
          isRecent(toIso(post.created_utc), options.since),
      );
      const studio = alive.filter((post) => official.has(post.author.toLowerCase()));
      const players = alive.filter((post) => !official.has(post.author.toLowerCase())).slice(0, maxPosts);
      const items = [...studio, ...players].map((post) => toPost(post, name));
      if (!maxComments) return items;
      const comments = await fetchComments(posts, options);
      const all = [...items, ...comments.items];
      if (comments.failure) {
        throw new PartialSourceError(`Older Reddit comments were not loaded: ${comments.failure.message}`, all);
      }
      return all;
    },
  };
}
