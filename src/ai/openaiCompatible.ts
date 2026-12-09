import { parseModelJson, postJson, type ProviderOptions } from './http.ts';
import { SYSTEM_PROMPT, userMessage } from './prompt.ts';
import { QuotaExceededError, type AiProvider } from './types.ts';

export const DEFAULT_OPENAI_MODEL = 'gpt-6-luna';
export const DEFAULT_OPENROUTER_MODEL = 'google/gemma-4-31b-it:free';

interface ChatResponse {
  choices?: { message?: { content?: unknown } }[];
  /** OpenRouter may report an upstream failure with HTTP 200. */
  error?: { code?: number; message?: string };
}

/** Chat Completions API, shared by OpenAI and OpenRouter. */
function createChatProvider(
  name: string,
  url: string,
  options: ProviderOptions,
  extra: Record<string, unknown> = {},
): AiProvider {
  const { apiKey, model } = options;
  return {
    name,
    async analyze(request) {
      const body = {
        model,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userMessage(request) },
        ],
        ...extra,
      };
      const headers = { Authorization: `Bearer ${apiKey}` };
      const data = (await postJson(url, headers, body, options.fetch)) as ChatResponse;
      if (data.error?.code === 429) throw new QuotaExceededError('Квота ИИ исчерпана: модель вернула код 429');
      if (data.error) throw new Error(`Сервис ИИ вернул ошибку ${data.error.code ?? ''}`.trim());
      return parseModelJson(data.choices?.[0]?.message?.content);
    },
  };
}

export function createOpenAiProvider(options: ProviderOptions): AiProvider {
  // Reasoning models spend output tokens on thinking; summaries need little of it.
  const extra: Record<string, unknown> = /^(gpt-[56]|o\d)/.test(options.model) ? { reasoning_effort: 'low' } : {};
  return createChatProvider('openai', 'https://api.openai.com/v1/chat/completions', options, extra);
}

export function createOpenRouterProvider(options: ProviderOptions): AiProvider {
  return createChatProvider('openrouter', 'https://openrouter.ai/api/v1/chat/completions', options);
}
