import type { Database } from '../db/database.ts';
import type { Fetch } from '../sources/http.ts';
import { createGeminiProvider, DEFAULT_GEMINI_MODEL } from './gemini.ts';
import type { ProviderOptions } from './http.ts';
import { limitedFetch, readCallLimit } from './limit.ts';
import {
  createOpenAiProvider,
  createOpenRouterProvider,
  DEFAULT_OPENAI_MODEL,
  DEFAULT_OPENROUTER_MODEL,
} from './openaiCompatible.ts';
import { AiNotConfiguredError, type AiProvider } from './types.ts';

/** In the order of preference when AI_PROVIDER is not set. */
const PROVIDERS = {
  openai: {
    key: 'OPENAI_API_KEY',
    model: 'OPENAI_MODEL',
    defaultModel: DEFAULT_OPENAI_MODEL,
    create: createOpenAiProvider,
  },
  gemini: {
    key: 'GEMINI_API_KEY',
    model: 'GEMINI_MODEL',
    defaultModel: DEFAULT_GEMINI_MODEL,
    create: createGeminiProvider,
  },
  openrouter: {
    key: 'OPENROUTER_API_KEY',
    model: 'OPENROUTER_MODEL',
    defaultModel: DEFAULT_OPENROUTER_MODEL,
    create: createOpenRouterProvider,
  },
} satisfies Record<string, { create: (options: ProviderOptions) => AiProvider; [field: string]: unknown }>;

type ProviderName = keyof typeof PROVIDERS;

const isProviderName = (name: string): name is ProviderName => Object.hasOwn(PROVIDERS, name);

/** Keeps materials queued and tells the reader why there are no summaries. */
function unavailable(reason: string): AiProvider {
  return {
    name: 'none',
    analyze: async () => {
      throw new AiNotConfiguredError(reason);
    },
  };
}

export interface ProviderEnvOptions {
  /** Holds the request counter of AI_CALL_LIMIT. */
  db: Database;
  env?: NodeJS.ProcessEnv;
  fetch?: Fetch;
}

export function createAiProvider({ db, env = process.env, fetch }: ProviderEnvOptions): AiProvider {
  const limit = readCallLimit(env);
  const wanted = env.AI_PROVIDER?.trim().toLowerCase();
  if (wanted && !isProviderName(wanted)) {
    return unavailable(`ИИ не настроен: неизвестное значение AI_PROVIDER «${wanted}»`);
  }
  const names = Object.keys(PROVIDERS) as ProviderName[];
  const name = wanted && isProviderName(wanted) ? wanted : names.find((entry) => env[PROVIDERS[entry].key]);
  if (!name) return unavailable('ИИ не настроен: задайте OPENAI_API_KEY, GEMINI_API_KEY или OPENROUTER_API_KEY');

  const provider = PROVIDERS[name];
  const apiKey = env[provider.key];
  if (!apiKey) return unavailable(`ИИ не настроен: задайте ${provider.key}`);
  return provider.create({
    apiKey,
    model: env[provider.model] || provider.defaultModel,
    ...(limit > 0 ? { fetch: limitedFetch(db, limit, fetch) } : fetch ? { fetch } : {}),
  });
}
