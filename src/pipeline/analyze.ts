import {
  AiNotConfiguredError,
  InvalidAiResponseError,
  QuotaExceededError,
  type AiMaterial,
  type AiProvider,
  type AiRequest,
  type AiTopic,
} from '../ai/types.ts';
import { parseAiResponse } from '../ai/validate.ts';
import { transaction, type Database } from '../db/database.ts';
import { assignTopic, listExcludedByReason, listQueued } from '../db/items.ts';
import { getTopic, listRecentTopics, reserveTopicId, saveCard } from '../db/topics.ts';
import type { AiStatus, Item } from '../domain/types.ts';
import { buildCard } from './cards.ts';

const BATCH_SIZE = 12;
const OFFICIAL_IN_REQUEST = 10;
const TOPICS_IN_REQUEST = 40;
const TITLES_PER_TOPIC = 3;

export interface AnalysisResult {
  status: AiStatus;
  note: string | null;
}

function toMaterial(item: Item, ref: number): AiMaterial {
  const { url, platform, author, publishedAt, title, text } = item;
  return { ref, url, platform, author, publishedAt, title, text };
}

function buildRequest(db: Database, batch: Item[]): AiRequest {
  const official = listExcludedByReason(db, 'official', OFFICIAL_IN_REQUEST);
  return {
    items: batch.map((item, i) => toMaterial(item, i + 1)),
    official: official.map((item, i) => toMaterial(item, batch.length + i + 1)),
    topics: listRecentTopics(db, TOPICS_IN_REQUEST).map(({ topic_id, title_ru, summary_ru, sides, links }) => ({
      topic_id,
      title_ru,
      summary_ru,
      side_positions: sides.map((side) => side.position),
      source_titles: [...new Set(links.map((link) => link.title))].slice(0, TITLES_PER_TOPIC),
    })),
  };
}

/** An empty summary of a known topic means "unchanged": the current one is put back before validation. */
function keepKnownSummaries(db: Database, raw: unknown): unknown {
  const topics = (raw as { topics?: unknown } | null)?.topics;
  if (!Array.isArray(topics)) return raw;
  return {
    topics: topics.map((entry: unknown) => {
      const topic = entry as { topic_id?: unknown; summary_ru?: unknown } | null;
      const summary = topic?.summary_ru ?? '';
      if (typeof topic?.topic_id !== 'number' || typeof summary !== 'string' || summary.trim()) return entry;
      const known = getTopic(db, topic.topic_id);
      return known ? { ...topic, summary_ru: known.card.summary_ru } : entry;
    }),
  };
}

function failureStatus(error: unknown): AiStatus {
  if (error instanceof QuotaExceededError) return 'quota_exhausted';
  return error instanceof AiNotConfiguredError ? 'not_configured' : 'failed';
}

/** Attaches the batch to existing or new cards and stores them in the issue of the date. */
function applyTopics(db: Database, date: string, batch: Item[], request: AiRequest, topics: AiTopic[]): void {
  const urlByRef = new Map([...request.items, ...request.official].map((m) => [m.ref, m.url]));
  const facts = {
    officialUrls: new Set(request.official.map((m) => m.url)),
    authorByUrl: new Map(batch.map((item) => [item.url, item.author])),
  };
  const unused = new Map(batch.map((item, i) => [i + 1, item]));

  transaction(db, () => {
    for (const topic of topics) {
      const items = topic.item_refs.flatMap((ref) => {
        const item = unused.get(ref);
        unused.delete(ref);
        return item ?? [];
      });
      if (!items.length) continue;

      const known = topic.topic_id === null ? null : getTopic(db, topic.topic_id);
      const topicId = known?.card.topic_id ?? reserveTopicId(db, date);
      const card = buildCard({
        topicId,
        previous: known?.card ?? null,
        createdOn: known?.createdOn ?? date,
        date,
        topic,
        items,
        urlByRef,
        facts,
      });
      saveCard(db, date, card);
      for (const item of items) assignTopic(db, item.key, topicId);
    }
  });
}

/**
 * One request per batch. A batch with a broken answer stays queued and the next ones still go,
 * any other AI failure stops the run. Saved cards are never lost.
 */
export async function analyzeQueue(db: Database, ai: AiProvider, date: string): Promise<AnalysisResult> {
  const queued = listQueued(db);
  if (!queued.length) return { status: 'not_needed', note: null };

  let brokenAnswer: string | null = null;
  for (let start = 0; start < queued.length; start += BATCH_SIZE) {
    const batch = queued.slice(start, start + BATCH_SIZE);
    const request = buildRequest(db, batch);
    let topics: AiTopic[];
    try {
      topics = parseAiResponse(keepKnownSummaries(db, await ai.analyze(request))).topics;
    } catch (error) {
      if (error instanceof InvalidAiResponseError) {
        brokenAnswer = error.message;
        continue;
      }
      return { status: failureStatus(error), note: error instanceof Error ? error.message : String(error) };
    }
    applyTopics(db, date, batch, request, topics);
  }

  if (brokenAnswer) return { status: 'failed', note: brokenAnswer };
  const left = listQueued(db).length;
  return { status: 'ok', note: left ? `Materials left without a summary: ${left}` : null };
}
