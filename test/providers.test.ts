import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createGeminiProvider } from '../src/ai/gemini.ts';
import { createOpenAiProvider, createOpenRouterProvider } from '../src/ai/openaiCompatible.ts';
import { createAiProvider } from '../src/ai/provider.ts';
import { InvalidAiResponseError, QuotaExceededError, type AiRequest } from '../src/ai/types.ts';
import { openDatabase } from '../src/db/database.ts';
import { readSettings } from '../src/web/settings.ts';
import { digest, independentReview, memoryDb, source } from './helpers.ts';

const request: AiRequest = {
  items: [
    {
      ref: 1,
      url: independentReview.url,
      platform: 'youtube',
      author: 'Game Hydro',
      publishedAt: independentReview.publishedAt,
      title: independentReview.title,
      text: '',
    },
  ],
  official: [],
  topics: [],
};

const answer = {
  topics: [{ topic_id: null, title_ru: 'Тема', summary_ru: 'Кратко.', kind: 'video', item_refs: [1] }],
};

interface Call {
  url: string;
  headers: Record<string, string>;
  body: string;
}

function fakeFetch(status: number, body: unknown): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    fetch: async (url, init) => {
      calls.push({ url: String(url), headers: init?.headers as Record<string, string>, body: String(init?.body) });
      return new Response(JSON.stringify(body), { status });
    },
  };
}

const chatReply = (content: string) => ({ choices: [{ message: { content } }] });
const geminiReply = (text: string) => ({ candidates: [{ content: { parts: [{ text }] } }] });

const providers = [
  { name: 'openai', create: createOpenAiProvider, reply: chatReply },
  { name: 'openrouter', create: createOpenRouterProvider, reply: chatReply },
  { name: 'gemini', create: createGeminiProvider, reply: geminiReply },
];

for (const { name, create, reply } of providers) {
  const provider = (fetch: typeof globalThis.fetch) => create({ apiKey: 'test-key', model: 'test-model', fetch });

  test(`${name}: returns the JSON of the model and marks materials without text`, async () => {
    const fake = fakeFetch(200, reply(`\`\`\`json\n${JSON.stringify(answer)}\n\`\`\``));
    assert.deepEqual(await provider(fake.fetch).analyze(request), answer);
    assert.equal(fake.calls.length, 1);
    assert.match(fake.calls[0]!.body, /title_only/);
    assert.doesNotMatch(fake.calls[0]!.url, /test-key/);
  });

  test(`${name}: HTTP 429 means the quota is exhausted`, async () => {
    const fake = fakeFetch(429, { error: {} });
    await assert.rejects(provider(fake.fetch).analyze(request), QuotaExceededError);
  });

  test(`${name}: broken JSON is an invalid response`, async () => {
    const fake = fakeFetch(200, reply('{"topics": ['));
    await assert.rejects(provider(fake.fetch).analyze(request), InvalidAiResponseError);
  });
}

test('the provider is chosen by AI_PROVIDER, otherwise by the key that is set', () => {
  const db = memoryDb();
  assert.equal(createAiProvider({ db, env: { OPENAI_API_KEY: 'a', GEMINI_API_KEY: 'b' } }).name, 'openai');
  assert.equal(createAiProvider({ db, env: { GEMINI_API_KEY: 'b' } }).name, 'gemini');
  assert.equal(createAiProvider({ db, env: { AI_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'c' } }).name, 'openrouter');
  assert.equal(createAiProvider({ db, env: { AI_PROVIDER: 'gemini', OPENAI_API_KEY: 'a' } }).name, 'none');
});

test('without a key materials wait in the queue and the issue says AI is not configured', async () => {
  const db = memoryDb();
  const issue = await digest(db, [source([independentReview])], undefined, createAiProvider({ db, env: {} }));
  assert.equal(issue.queued.length, 1);
  assert.equal(issue.aiStatus, 'not_configured');
  assert.match(issue.aiNote ?? '', /ИИ не настроен/);
});

test('a typo in AI_CALL_LIMIT is a startup error, not a removed limit', () => {
  const db = memoryDb();
  for (const value of ['3O', '-1', '2.5']) {
    assert.throws(() => createAiProvider({ db, env: { AI_CALL_LIMIT: value } }), /AI_CALL_LIMIT/);
    assert.throws(() => readSettings({ AI_CALL_LIMIT: value }, []), /AI_CALL_LIMIT/);
  }
  assert.doesNotThrow(() => readSettings({ AI_CALL_LIMIT: '0' }, []));
});

test('AI_CALL_LIMIT is counted in the database across restarts and stops requests', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'digest-'));
  const env = { OPENAI_API_KEY: 'test-key', AI_CALL_LIMIT: '2' };
  const failing = fakeFetch(500, {});
  try {
    const first = openDatabase(join(dir, 'digest.db'));
    const attempt = createAiProvider({ db: first, env, fetch: failing.fetch });
    await assert.rejects(attempt.analyze(request), /HTTP 500/);
    await assert.rejects(attempt.analyze(request), /HTTP 500/);
    first.close();

    const reopened = openDatabase(join(dir, 'digest.db'));
    const ai = createAiProvider({ db: reopened, env, fetch: failing.fetch });
    await assert.rejects(ai.analyze(request), QuotaExceededError);
    const issue = await digest(reopened, [source([independentReview])], undefined, ai);
    assert.equal(issue.aiStatus, 'quota_exhausted');
    assert.match(issue.aiNote ?? '', /Квота ИИ исчерпана/);
    assert.equal(issue.queued.length, 1);
    assert.equal(failing.calls.length, 2);
    reopened.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
