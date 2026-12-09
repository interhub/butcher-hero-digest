import type { ClaimLabel, MaterialKind, Platform } from '../domain/types.ts';

export interface AiMaterial {
  /** Number the model uses to point at the material. */
  ref: number;
  url: string;
  platform: Platform;
  author: string;
  publishedAt: string;
  title: string;
  text: string;
}

export interface AiRequest {
  /** New materials to summarize. */
  items: AiMaterial[];
  /** Studio posts: may confirm a claim, are never summarized. */
  official: AiMaterial[];
  /** Known topics as they are now. `source_titles`: original headlines, so that new replies of a thread find their topic. */
  topics: { topic_id: number; title_ru: string; summary_ru: string; side_positions: string[]; source_titles: string[] }[];
}

export interface AiTopic {
  /** Known topic these materials continue, null for a new one. */
  topic_id: number | null;
  title_ru: string;
  summary_ru: string;
  kind: MaterialKind;
  item_refs: number[];
  claims: { label: ClaimLabel; text: string; refs: number[] }[];
  sides: { position: string; arguments: string[]; refs: number[] }[];
  what_is_new: string | null;
  author_added: string | null;
}

export interface AiResponse {
  topics: AiTopic[];
}

export interface AiProvider {
  name: string;
  /** Returns the parsed JSON of the model; the caller validates it. Throws QuotaExceededError on HTTP 429. */
  analyze(request: AiRequest): Promise<unknown>;
}

export class AiNotConfiguredError extends Error {
  override name = 'AiNotConfiguredError';
}

export class QuotaExceededError extends Error {
  override name = 'QuotaExceededError';
}

export class InvalidAiResponseError extends Error {
  override name = 'InvalidAiResponseError';
}
