import { join } from 'node:path';
import { createStubAiProvider, loadFixtureSummaries } from './ai/stub.ts';
import type { Config } from './config.ts';
import type { Database } from './db/database.ts';
import { runDigest, type DigestOptions } from './pipeline/run.ts';
import { createFixtureAdapter, FIXTURES_DIR } from './sources/fixture.ts';

/** The digest of the demo: saved publications and prepared summaries, no network and no keys. */
export function demoDigestOptions(db: Database, config: Config): DigestOptions {
  return {
    db,
    config,
    sources: [createFixtureAdapter({ id: 'demo', title: 'Демо-данные', file: 'demo/items.json' })],
    ai: createStubAiProvider(loadFixtureSummaries(join(FIXTURES_DIR, 'demo', 'summaries.json'))),
  };
}

/** Fills an empty database through the real pipeline. */
export async function seedDemo(db: Database, config: Config): Promise<void> {
  await runDigest(demoDigestOptions(db, config));
}
