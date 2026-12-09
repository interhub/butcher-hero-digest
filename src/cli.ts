import { join } from 'node:path';
import { createStubAiProvider, loadFixtureSummaries } from './ai/stub.ts';
import { loadConfig } from './config.ts';
import { openDatabase } from './db/database.ts';
import { collectOnce } from './live.ts';
import { runDigest } from './pipeline/run.ts';
import { createFixtureAdapter, FIXTURES_DIR } from './sources/fixture.ts';

const DATA_DIR = join(import.meta.dirname, '..', 'data');

async function demo(): Promise<void> {
  const db = openDatabase(join(DATA_DIR, 'demo.db'));
  const issue = await runDigest({
    db,
    config: loadConfig(),
    sources: [createFixtureAdapter({ id: 'demo', title: 'Demo data', file: 'demo/items.json' })],
    ai: createStubAiProvider(loadFixtureSummaries(join(FIXTURES_DIR, 'demo', 'summaries.json'))),
  });
  console.log(`Issue ${issue.date}: ${issue.cards.length} cards, ${issue.queued.length} queued, AI ${issue.aiStatus}`);
  for (const card of issue.cards) console.log(`- [${card.kind}] ${card.title_ru}`);
  db.close();
}

const command = process.argv[2];
if (command === 'collect') {
  await collectOnce();
} else if (command === 'demo') {
  await demo();
} else {
  console.error(`Command "${command ?? ''}" is not available yet. Available: collect, demo`);
  process.exitCode = 1;
}
