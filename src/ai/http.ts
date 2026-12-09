import type { Fetch } from '../sources/http.ts';
import { InvalidAiResponseError, QuotaExceededError } from './types.ts';

const TIMEOUT_MS = 120_000;
/** 402: OpenRouter has no credits left. */
const QUOTA_STATUSES = [402, 429];

export interface ProviderOptions {
  apiKey: string;
  model: string;
  fetch?: Fetch;
}

export async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  request: Fetch = fetch,
): Promise<unknown> {
  const service = new URL(url).host;
  const response = await request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'butcher-hero-digest/1.0', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (QUOTA_STATUSES.includes(response.status)) {
    throw new QuotaExceededError(`Квота ИИ исчерпана: ${service} ответил HTTP ${response.status}`);
  }
  // The error body is not quoted: it may echo parts of the key.
  if (!response.ok) throw new Error(`Сервис ИИ ${service} ответил HTTP ${response.status}`);
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new InvalidAiResponseError(`Сервис ИИ ${service} вернул не JSON`);
  }
}

/** The JSON object written by the model, with or without a code fence around it. */
export function parseModelJson(content: unknown): unknown {
  if (typeof content !== 'string' || !content.trim()) {
    throw new InvalidAiResponseError('Модель вернула пустой ответ');
  }
  const json = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(json) as unknown;
  } catch {
    throw new InvalidAiResponseError('Модель вернула повреждённый JSON, материалы остаются в очереди');
  }
}
