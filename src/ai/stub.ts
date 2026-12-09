import { readFileSync } from 'node:fs';
import { canonicalUrl } from '../dedupe/canonicalUrl.ts';
import type { ClaimLabel, MaterialKind } from '../domain/types.ts';
import type { AiProvider, AiRequest, AiTopic } from './types.ts';

/** A prepared summary that points at materials by URL instead of by number. */
export interface FixtureSummary {
  title_ru: string;
  summary_ru: string;
  kind: MaterialKind;
  urls: string[];
  claims?: { label: ClaimLabel; text: string; urls: string[] }[];
  sides?: { position: string; arguments: string[]; urls: string[] }[];
  what_is_new?: string;
  author_added?: string;
}

export function loadFixtureSummaries(path: string): FixtureSummary[] {
  return JSON.parse(readFileSync(path, 'utf8')) as FixtureSummary[];
}

function answer(request: AiRequest, summaries: FixtureSummary[]): AiTopic[] {
  const refByKey = new Map([...request.items, ...request.official].map((m) => [canonicalUrl(m.url), m.ref]));
  const itemRefs = new Set(request.items.map((item) => item.ref));
  const toRefs = (urls: string[]): number[] => urls.flatMap((url) => refByKey.get(canonicalUrl(url)) ?? []);
  const topics = new Map<string, AiTopic>();

  for (const summary of summaries) {
    const refs = toRefs(summary.urls).filter((ref) => itemRefs.has(ref));
    if (!refs.length) continue;
    // Summaries sharing a title describe one topic.
    const previous = topics.get(summary.title_ru);
    const claims = (summary.claims ?? []).map(({ label, text, urls }) => ({ label, text, refs: toRefs(urls) }));
    const sides = (summary.sides ?? []).map((side) => ({
      position: side.position,
      arguments: side.arguments,
      refs: toRefs(side.urls),
    }));
    topics.set(summary.title_ru, {
      topic_id: request.topics.find((topic) => topic.title_ru === summary.title_ru)?.topic_id ?? null,
      title_ru: summary.title_ru,
      summary_ru: summary.summary_ru,
      kind: summary.kind,
      item_refs: [...(previous?.item_refs ?? []), ...refs],
      claims: [...(previous?.claims ?? []), ...claims],
      sides: [...(previous?.sides ?? []), ...sides],
      what_is_new: summary.what_is_new ?? previous?.what_is_new ?? null,
      author_added: summary.author_added ?? previous?.author_added ?? null,
    });
  }
  return [...topics.values()];
}

/** Offline provider for the demo and tests. Materials without a prepared summary stay queued. */
export function createStubAiProvider(summaries: FixtureSummary[]): AiProvider {
  return {
    name: 'stub',
    analyze: async (request) => ({ topics: answer(request, summaries) }),
  };
}
