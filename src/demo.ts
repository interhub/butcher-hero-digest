import { join } from 'node:path';
import { createStubAiProvider, loadFixtureSummaries } from './ai/stub.ts';
import { QuotaExceededError, type AiProvider } from './ai/types.ts';
import type { Config } from './config.ts';
import type { Database } from './db/database.ts';
import type { Platform } from './domain/types.ts';
import { runDigest, type DigestOptions } from './pipeline/run.ts';
import { createFixtureAdapter, FIXTURES_DIR } from './sources/fixture.ts';
import type { SourceAdapter } from './sources/types.ts';

/** Saved publications found by the first and the third day of the demo. */
const FIRST_DAY = ['demo/day1.json'];
const ALL_DAYS = ['demo/day1.json', 'demo/day3.json'];

const SOURCES: { platform: Platform; title: string }[] = [
  { platform: 'reddit', title: 'Reddit (в демо проверка разыграна)' },
  { platform: 'youtube', title: 'YouTube (в демо проверка разыграна)' },
  { platform: 'web', title: 'Сайты и отзывы (в демо проверка разыграна)' },
  { platform: 'x', title: 'X (только сохранённые посты)' },
];

/** One source per platform over saved files; `broken` plays an outage. */
function demoSources(files: string[], broken?: Platform): SourceAdapter[] {
  return SOURCES.map(({ platform, title }) => ({
    id: `demo-${platform}`,
    title,
    // X has no live adapter at all; the others play a live check.
    mode: platform === 'x' ? 'saved' : 'live',
    async fetch() {
      if (platform === broken) throw new Error('HTTP 429 от youtube.com (сбой разыгран для демо)');
      const saved = await Promise.all(files.map((file) => createFixtureAdapter({ id: file, title, file }).fetch()));
      return saved.flat().filter((item) => item.platform === platform);
    },
  }));
}

function demoAi(): AiProvider {
  return createStubAiProvider(loadFixtureSummaries(join(FIXTURES_DIR, 'demo', 'summaries.json')));
}

/** Answers the first `requests` calls, then behaves like an exhausted free tier. */
function quotaAfter(ai: AiProvider, requests: number): AiProvider {
  let left = requests;
  return {
    name: ai.name,
    async analyze(request) {
      if (left <= 0) throw new QuotaExceededError('Квота ИИ исчерпана на сегодня (разыграно для демо)');
      left -= 1;
      return ai.analyze(request);
    },
  };
}

/** A manual run of the demo: every source answers and the AI finishes the queue. No network, no keys. */
export function demoDigestOptions(db: Database, config: Config): DigestOptions {
  return { db, config, sources: demoSources(ALL_DAYS), ai: demoAi() };
}

/**
 * Fills an empty database through the real pipeline with three issues: a rich one, a day without new
 * publications, and a day when YouTube fails and the AI quota ends halfway.
 */
export async function seedDemo(db: Database, config: Config): Promise<void> {
  const issues = [
    { now: new Date(2026, 11, 7, 23, 0), sources: demoSources(FIRST_DAY), ai: demoAi() },
    { now: new Date(2026, 11, 8, 9, 0), sources: demoSources(FIRST_DAY), ai: demoAi() },
    { now: new Date(2026, 11, 9, 23, 0), sources: demoSources(ALL_DAYS, 'youtube'), ai: quotaAfter(demoAi(), 1) },
  ];
  for (const issue of issues) await runDigest({ db, config, ...issue });
}
