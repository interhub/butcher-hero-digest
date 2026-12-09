import type { AiProvider } from '../ai/types.ts';
import type { Config } from '../config.ts';
import type { Database } from '../db/database.ts';
import { getIssue, saveIssue } from '../db/issues.ts';
import { issueDate } from '../domain/date.ts';
import type { Issue } from '../domain/types.ts';
import type { SourceAdapter } from '../sources/types.ts';
import { analyzeQueue } from './analyze.ts';
import { collect } from './collect.ts';

export interface DigestOptions {
  db: Database;
  sources: SourceAdapter[];
  ai: AiProvider;
  config: Config;
  now?: Date;
}

const running = new WeakMap<Database, Promise<Issue>>();

async function run({ db, sources, ai, config, now = new Date() }: DigestOptions): Promise<Issue> {
  const date = issueDate(now);
  await collect(db, sources, config, date, now);
  const analysis = await analyzeQueue(db, ai, date);
  saveIssue(db, date, now.toISOString(), analysis.status, analysis.note);
  const issue = getIssue(db, date);
  if (!issue) throw new Error(`Issue ${date} was not saved`);
  return issue;
}

/** Collects and updates the issue of the day. A call during a running one joins it. */
export function runDigest(options: DigestOptions): Promise<Issue> {
  const current = running.get(options.db) ?? run(options).finally(() => running.delete(options.db));
  running.set(options.db, current);
  return current;
}
