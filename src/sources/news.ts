import type { RawItem } from '../domain/types.ts';
import { getText, type HttpOptions } from './http.ts';
import { isRecent, stripHtml, truncate } from './text.ts';
import type { SourceAdapter } from './types.ts';
import { blocks, field } from './xml.ts';

const TEXT_LIMIT = 3000;

export interface FeedOptions extends HttpOptions {
  id: string;
  title: string;
  urls: string[];
  since: Date;
  maxItems: number;
}

function toIso(date: string): string {
  const time = Date.parse(date);
  return Number.isNaN(time) ? '' : new Date(time).toISOString();
}

/** Google News gives only a headline and a redirect link: the article itself is never read. */
export function parseGoogleNews(xml: string): RawItem[] {
  return blocks(xml, 'item').map((item) => {
    const source = field(item, 'source');
    const headline = field(item, 'title');
    return {
      url: field(item, 'link'),
      platform: 'web' as const,
      title: source && headline.endsWith(` - ${source}`) ? headline.slice(0, -source.length - 3) : headline,
      text: '',
      author: source,
      publishedAt: toIso(field(item, 'pubDate')),
    };
  });
}

export function parseBingNews(xml: string): RawItem[] {
  return blocks(xml, 'item').map((item) => {
    const link = field(item, 'link');
    const url = URL.canParse(link) ? (new URL(link).searchParams.get('url') ?? link) : link;
    return {
      url,
      platform: 'web' as const,
      title: field(item, 'title'),
      text: stripHtml(field(item, 'description')),
      author: field(item, 'News:Source') || (URL.canParse(url) ? new URL(url).hostname : ''),
      publishedAt: toIso(field(item, 'pubDate')),
    };
  });
}

/** A WordPress feed of a site: carries the article text. */
export function parseSiteFeed(xml: string): RawItem[] {
  return blocks(xml, 'item').map((item) => {
    const url = field(item, 'link');
    const body = field(item, 'content:encoded') || field(item, 'description');
    return {
      url,
      platform: 'web' as const,
      title: stripHtml(field(item, 'title')),
      text: truncate(stripHtml(body), TEXT_LIMIT),
      author: URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, '') : field(item, 'dc:creator'),
      publishedAt: toIso(field(item, 'pubDate')),
    };
  });
}

/** One source made of one or several feeds; it fails when any of them cannot be read. */
export function createFeedAdapter(parse: (xml: string) => RawItem[], options: FeedOptions): SourceAdapter {
  const { id, title, urls, since, maxItems } = options;
  return {
    id,
    title,
    mode: 'live',
    async fetch() {
      const feeds = await Promise.all(
        urls.map(async (url) => {
          const xml = await getText(url, options);
          if (!/<(rss|feed)[\s>]/.test(xml)) throw new Error(`${new URL(url).host} did not return a feed`);
          return parse(xml);
        }),
      );
      return feeds
        .flat()
        .filter((item) => URL.canParse(item.url) && isRecent(item.publishedAt, since))
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
        .slice(0, maxItems);
    },
  };
}
