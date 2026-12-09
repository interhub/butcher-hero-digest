import { join } from 'node:path';
import { createAiProvider } from './ai/provider.ts';
import { loadConfig, type Config } from './config.ts';
import { openDatabase, type Database } from './db/database.ts';
import type { ExcludedItem, Issue } from './domain/types.ts';
import { runDigest, type DigestOptions } from './pipeline/run.ts';
import { createLiveSources, lookbackDays } from './sources/live.ts';

const DEFAULT_DATA_DIR = join(import.meta.dirname, '..', 'data');

/** The live digest: real sources and the AI provider chosen by the environment. */
export function liveDigestOptions(db: Database, config: Config, env: NodeJS.ProcessEnv = process.env): DigestOptions {
  return { db, config, sources: createLiveSources({ config, env }), ai: createAiProvider({ db, env }) };
}

function countByReason(excluded: ExcludedItem[]): string {
  const counts = new Map<string, number>();
  for (const { reason } of excluded) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  return [...counts].map(([reason, total]) => `${reason} ${total}`).join(', ') || 'none';
}

function report(issue: Issue, db: Database): void {
  const kept = db.prepare('SELECT data FROM items WHERE first_seen = ?').all(issue.date);
  const keptBySource = new Map<string, number>();
  for (const row of kept) {
    const { sourceId } = JSON.parse(String(row.data)) as { sourceId: string };
    keptBySource.set(sourceId, (keptBySource.get(sourceId) ?? 0) + 1);
  }
  for (const check of issue.checks) {
    const excluded = issue.excluded.filter((item) => item.sourceId === check.sourceId);
    const error = check.error ? ` (${check.error})` : '';
    console.log(
      `${check.sourceId}: ${check.status}${error}, found ${check.found}, ` +
        `new in this issue ${keptBySource.get(check.sourceId) ?? 0}, excluded: ${countByReason(excluded)}`,
    );
  }
  console.log(`Issue ${issue.date}: ${issue.cards.length} cards, ${issue.queued.length} queued, AI ${issue.aiStatus}`);
  if (issue.aiNote) console.log(issue.aiNote);
}

/** One live run, regardless of DEMO. */
export async function collectOnce(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const db = openDatabase(join(env.DATA_DIR || DEFAULT_DATA_DIR, 'digest.db'));
  console.log(`Collecting publications of the last ${lookbackDays(env)} days...`);
  report(await runDigest(liveDigestOptions(db, loadConfig(), env)), db);
  db.close();
}
