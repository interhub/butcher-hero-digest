import { getCounter, incrementCounter } from '../db/counters.ts';
import type { Database } from '../db/database.ts';
import type { Fetch } from '../sources/http.ts';
import { QuotaExceededError } from './types.ts';

const COUNTER = 'ai_requests';

/** AI_CALL_LIMIT of the environment: unset or 0 means no limit, a typo is an error. */
export function readCallLimit(env: NodeJS.ProcessEnv): number {
  const value = env.AI_CALL_LIMIT?.trim();
  if (!value) return 0;
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 0) {
    throw new Error(`AI_CALL_LIMIT must be 0 or a positive integer, got "${value}"`);
  }
  return limit;
}

/** Caps the number of AI requests ever made with this database. Every attempt counts, successful or not. */
export function limitedFetch(db: Database, limit: number, request: Fetch = fetch): Fetch {
  return async (input, init) => {
    if (getCounter(db, COUNTER) >= limit) {
      throw new QuotaExceededError(`Квота ИИ исчерпана: израсходован лимит запросов (${limit})`);
    }
    incrementCounter(db, COUNTER);
    return request(input, init);
  };
}
