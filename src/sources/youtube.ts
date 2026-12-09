import type { RawItem } from '../domain/types.ts';
import { normalizeText } from '../filters/text.ts';
import { getText, type HttpOptions } from './http.ts';
import { countWords, isRecent, truncate } from './text.ts';
import { PartialSourceError, type SourceAdapter } from './types.ts';
import { blocks, field } from './xml.ts';

const TEXT_LIMIT = 2000;
const MIN_DESCRIPTION_WORDS = 8;
const BOILERPLATE_USES = 3;
/** Search pages with a consent wall are skipped by this cookie. */
const HEADERS = { Cookie: 'CONSENT=YES+', 'Accept-Language': 'en-US,en;q=0.9' };

export interface YoutubeConfig {
  queries: { q: string; gl: string }[];
  /** Channels checked even when the search does not show them. */
  channels: string[];
  officialChannels: string[];
  maxChannels: number;
  maxVideos: number;
}

export interface YoutubeOptions extends HttpOptions {
  config: YoutubeConfig;
  /** Names of the game, to skip unrelated videos of a channel. */
  names: string[];
  since: Date;
  now?: Date;
}

export interface SearchVideo {
  id: string;
  title: string;
  author: string;
  channelId: string;
  /** Approximate: the search page only says how long ago. */
  publishedAt: string;
  snippet: string;
}

const UNIT_MS: Record<string, number> = {
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
  w: 7 * 86_400_000,
  mo: 30 * 86_400_000,
  y: 365 * 86_400_000,
};

/** Reads "2w ago", "3 days ago" or "Streamed 1 month ago". */
export function ageToDate(label: string, now: Date): string {
  const match = label.match(/(\d+)\s*(mo|s|m|h|d|w|y)/i);
  if (!match) return '';
  const unit = /month/i.test(label) ? 'mo' : (match[2] ?? '').toLowerCase();
  const span = UNIT_MS[unit];
  return span === undefined ? '' : new Date(now.getTime() - Number(match[1]) * span).toISOString();
}

type Json = Record<string, unknown>;

function* findAll(node: unknown, key: string): Generator<Json> {
  if (typeof node !== 'object' || node === null) return;
  for (const [name, value] of Object.entries(node)) {
    if (name === key) yield value as Json;
    else yield* findAll(value, key);
  }
}

interface Runs {
  simpleText?: string;
  runs?: { text: string; navigationEndpoint?: { browseEndpoint?: { browseId?: string } } }[];
}

const runsText = (value: Runs | undefined): string =>
  value?.simpleText ?? value?.runs?.map((run) => run.text).join('') ?? '';

interface VideoRenderer {
  videoId?: string;
  title?: Runs;
  ownerText?: Runs;
  publishedTimeText?: Runs;
  detailedMetadataSnippets?: { snippetText?: Runs }[];
}

export function parseSearchPage(html: string, now: Date): SearchVideo[] {
  const data = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/)?.[1];
  if (!data) throw new Error('YouTube search page has no ytInitialData');
  return [...findAll(JSON.parse(data) as unknown, 'videoRenderer')].flatMap((node) => {
    const video = node as VideoRenderer;
    if (!video.videoId) return [];
    return {
      id: video.videoId,
      title: runsText(video.title),
      author: runsText(video.ownerText),
      channelId: video.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ?? '',
      publishedAt: ageToDate(runsText(video.publishedTimeText), now),
      snippet: runsText(video.detailedMetadataSnippets?.[0]?.snippetText),
    };
  });
}

/** Descriptions made of links and hashtags say nothing about the video: then only the title is known. */
export function cleanDescription(description: string): string {
  const text = description
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
  const meaningful = countWords(text.replace(/#\S+/g, ' '));
  return meaningful >= MIN_DESCRIPTION_WORDS ? truncate(text, TEXT_LIMIT) : '';
}

function toItem(video: SearchVideo, description: string): RawItem {
  return {
    url: `https://www.youtube.com/watch?v=${video.id}`,
    platform: 'youtube',
    title: video.title,
    text: cleanDescription(description),
    author: video.author,
    ...(video.channelId ? { authorId: video.channelId } : {}),
    publishedAt: video.publishedAt,
  };
}

/** Lines a channel repeats under many videos are greetings and links, not content. */
function withoutBoilerplate(descriptions: string[]): string[] {
  const lines = descriptions.map((text) => text.split('\n').map((line) => line.trim()));
  const uses = new Map<string, number>();
  for (const line of lines.flatMap((own) => [...new Set(own)])) uses.set(line, (uses.get(line) ?? 0) + 1);
  return lines.map((own) =>
    own
      .filter((line) => (uses.get(line) ?? 0) < BOILERPLATE_USES)
      .join('\n')
      .trim(),
  );
}

export function parseChannelFeed(xml: string): { item: RawItem; description: string }[] {
  const entries = blocks(xml, 'entry');
  const raw = entries.map((entry) => field(entry, 'media:description'));
  const own = withoutBoilerplate(raw);
  return entries.map((entry, i) => {
    const description = raw[i] ?? '';
    const video = {
      id: field(entry, 'yt:videoId'),
      title: field(entry, 'title'),
      author: field(entry, 'name'),
      channelId: field(entry, 'yt:channelId'),
      publishedAt: field(entry, 'published'),
      snippet: '',
    };
    return { item: toItem(video, own[i] ?? ''), description };
  });
}

function mentionsGame(text: string, names: string[]): boolean {
  const haystack = ` ${normalizeText(text)} `;
  return names.some((name) => haystack.includes(` ${normalizeText(name)}`));
}

/** Searches for videos, then reads the channel feeds for exact dates and descriptions. */
export function createYoutubeAdapter({ config, names, since, now, ...http }: YoutubeOptions): SourceAdapter {
  const options = { ...http, headers: HEADERS };

  const search = async ({ q, gl }: { q: string; gl: string }): Promise<SearchVideo[]> => {
    const params = new URLSearchParams({ search_query: q, sp: 'CAI=', hl: 'en', gl });
    return parseSearchPage(await getText(`https://www.youtube.com/results?${params}`, options), now ?? new Date());
  };

  const feed = async (channelId: string) =>
    parseChannelFeed(await getText(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, options));

  return {
    id: 'youtube',
    title: 'YouTube',
    mode: 'live',
    async fetch() {
      const searches = await Promise.allSettled(config.queries.map(search));
      const found = searches.flatMap((result) => (result.status === 'fulfilled' ? result.value : []));
      const failure = searches.find((result) => result.status === 'rejected');
      if (failure && !found.length) throw failure.reason as Error;

      const matching = found.filter(
        (video) => isRecent(video.publishedAt, since) && mentionsGame(`${video.title} ${video.snippet}`, names),
      );
      const channels = [...new Set([...config.channels, ...matching.map((video) => video.channelId)])]
        .filter(Boolean)
        .slice(0, config.maxChannels);
      const feeds = await Promise.allSettled([...config.officialChannels, ...channels].map(feed));

      const official: RawItem[] = [];
      const videos = new Map(matching.map((video) => [video.id, toItem(video, video.snippet)]));
      for (const result of feeds) {
        if (result.status === 'rejected') continue;
        for (const { item, description } of result.value) {
          if (!isRecent(item.publishedAt, since)) continue;
          const id = new URL(item.url).searchParams.get('v') ?? item.url;
          if (config.officialChannels.includes(item.authorId ?? '')) official.push(item);
          else if (videos.has(id) || mentionsGame(`${item.title} ${description}`, names)) videos.set(id, item);
        }
      }

      const newest = [...videos.values()]
        .filter((item) => !config.officialChannels.includes(item.authorId ?? ''))
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
        .slice(0, config.maxVideos);
      const [first] = feeds;
      if (first?.status === 'rejected' && feeds.every((result) => result.status === 'rejected')) {
        const { message } = first.reason as Error;
        throw new PartialSourceError(`YouTube channel feeds failed: ${message}`, newest);
      }
      return [...official, ...newest];
    },
  };
}
