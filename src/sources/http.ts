export type Fetch = typeof fetch;

export const USER_AGENT = 'butcher-hero-digest/1.0';
const TIMEOUT_MS = 20_000;

export interface HttpOptions {
  fetch?: Fetch;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

export class HttpError extends Error {
  override name = 'HttpError';
  readonly status: number;

  constructor(status: number, url: string) {
    super(`HTTP ${status} from ${new URL(url).host}`);
    this.status = status;
  }
}

export async function getText(url: string, options: HttpOptions = {}): Promise<string> {
  const { fetch: request = fetch, timeoutMs = TIMEOUT_MS, headers = {} } = options;
  const response = await request(url, {
    headers: { 'User-Agent': USER_AGENT, ...headers },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new HttpError(response.status, url);
  return response.text();
}

export async function getJson(url: string, options: HttpOptions = {}): Promise<unknown> {
  return JSON.parse(await getText(url, options)) as unknown;
}
