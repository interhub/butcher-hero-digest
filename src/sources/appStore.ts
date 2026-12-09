import type { RawItem } from '../domain/types.ts';
import { getJson, type HttpOptions } from './http.ts';
import { countWords, isRecent, truncate } from './text.ts';
import type { SourceAdapter } from './types.ts';

const TEXT_LIMIT = 1500;
/** Shorter reviews are ratings with a word or two. */
const MIN_REVIEW_WORDS = 12;

export interface AppStoreOptions extends HttpOptions {
  appId: string;
  countries: string[];
  maxPerCountry: number;
  since: Date;
}

interface Label {
  label: string;
}

interface Review {
  id: Label;
  title: Label;
  content: Label;
  updated: Label;
  author: { name: Label };
  'im:rating': Label;
}

export function parseReviews(data: unknown, appId: string, country: string): RawItem[] {
  const feed = (data as { feed?: { entry?: unknown } }).feed;
  if (!feed) throw new Error('App Store reviews: unexpected response');
  // A single review comes as an object, none as a missing field.
  const entries = [feed.entry ?? []].flat() as Review[];
  return entries
    .filter((review) => review['im:rating'] !== undefined)
    .map((review) => ({
      url: `https://apps.apple.com/${country}/app/id${appId}?see-all=reviews&reviewId=${review.id.label}`,
      platform: 'web' as const,
      title: review.title.label,
      text: `App Store review, rating ${review['im:rating'].label} of 5. ${truncate(review.content.label, TEXT_LIMIT)}`,
      author: review.author.name.label,
      publishedAt: new Date(review.updated.label).toISOString(),
    }));
}

/** Newest player reviews: the main place for bug reports and complaints. */
export function createAppStoreAdapter(options: AppStoreOptions): SourceAdapter {
  const { appId, countries, maxPerCountry, since } = options;
  return {
    id: 'appstore',
    title: 'Отзывы App Store',
    mode: 'live',
    async fetch() {
      const feeds = await Promise.all(
        countries.map(async (country) => {
          const url = `https://itunes.apple.com/${country}/rss/customerreviews/id=${appId}/sortBy=mostRecent/json`;
          return parseReviews(await getJson(url, options), appId, country)
            .filter((item) => isRecent(item.publishedAt, since) && countWords(item.text) >= MIN_REVIEW_WORDS)
            .slice(0, maxPerCountry);
        }),
      );
      return feeds.flat();
    },
  };
}
