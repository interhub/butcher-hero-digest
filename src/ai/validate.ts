import { CLAIM_LABELS, MATERIAL_KINDS } from '../domain/types.ts';
import { InvalidAiResponseError, type AiResponse, type AiTopic } from './types.ts';

function fail(path: string, expected: string): never {
  throw new InvalidAiResponseError(`AI response: ${path} must be ${expected}`);
}

function object(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(path, 'an object');
  return value as Record<string, unknown>;
}

function list<T>(value: unknown, path: string, parse: (entry: unknown, path: string) => T): T[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) fail(path, 'an array');
  return value.map((entry, i) => parse(entry, `${path}[${i}]`));
}

function text(value: unknown, path: string): string {
  if (typeof value !== 'string' || !value.trim()) fail(path, 'a non-empty string');
  return value.trim();
}

function optionalText(value: unknown, path: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  return text(value, path);
}

function integer(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) fail(path, 'an integer');
  return value;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
  const found = allowed.find((entry) => entry === value);
  return found ?? fail(path, `one of ${allowed.join(', ')}`);
}

function topic(value: unknown, path: string): AiTopic {
  const data = object(value, path);
  return {
    topic_id: data.topic_id === undefined || data.topic_id === null ? null : integer(data.topic_id, `${path}.topic_id`),
    title_ru: text(data.title_ru, `${path}.title_ru`),
    summary_ru: text(data.summary_ru, `${path}.summary_ru`),
    kind: oneOf(data.kind, MATERIAL_KINDS, `${path}.kind`),
    item_refs: list(data.item_refs, `${path}.item_refs`, integer),
    claims: list(data.claims, `${path}.claims`, (entry, at) => {
      const claim = object(entry, at);
      return {
        label: oneOf(claim.label, CLAIM_LABELS, `${at}.label`),
        text: text(claim.text, `${at}.text`),
        refs: list(claim.refs, `${at}.refs`, integer),
      };
    }),
    sides: list(data.sides, `${path}.sides`, (entry, at) => {
      const side = object(entry, at);
      return {
        position: text(side.position, `${at}.position`),
        arguments: list(side.arguments, `${at}.arguments`, text),
        refs: list(side.refs, `${at}.refs`, integer),
      };
    }),
    what_is_new: optionalText(data.what_is_new, `${path}.what_is_new`),
    author_added: optionalText(data.author_added, `${path}.author_added`),
  };
}

export function parseAiResponse(raw: unknown): AiResponse {
  const data = object(raw, 'root');
  if (!Array.isArray(data.topics)) fail('topics', 'an array');
  return { topics: list(data.topics, 'topics', topic) };
}
