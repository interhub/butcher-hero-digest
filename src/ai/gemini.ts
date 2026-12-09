import { parseModelJson, postJson, type ProviderOptions } from './http.ts';
import { SYSTEM_PROMPT, userMessage } from './prompt.ts';
import type { AiProvider } from './types.ts';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const API = 'https://generativelanguage.googleapis.com/v1beta/models';

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
}

export function createGeminiProvider({ apiKey, model, fetch }: ProviderOptions): AiProvider {
  return {
    name: 'gemini',
    async analyze(request) {
      const body = {
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: userMessage(request) }] }],
        generationConfig: { responseMimeType: 'application/json' },
      };
      const url = `${API}/${encodeURIComponent(model)}:generateContent`;
      const data = (await postJson(url, { 'x-goog-api-key': apiKey }, body, fetch)) as GeminiResponse;
      const parts = data.candidates?.[0]?.content?.parts ?? [];
      return parseModelJson(parts.filter((part) => !part.thought).map((part) => part.text ?? '').join(''));
    },
  };
}
