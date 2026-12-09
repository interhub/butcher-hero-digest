import { getCounter, incrementCounter } from '../db/counters.ts';
import type { Database } from '../db/database.ts';
import type { Fetch } from '../sources/http.ts';
import { QuotaExceededError } from './types.ts';

const COUNTER = 'ai_requests';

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
