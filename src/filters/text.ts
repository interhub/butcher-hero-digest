import { parseUrl } from '../dedupe/canonicalUrl.ts';

/** Lowercase words separated by single spaces, punctuation and emoji removed. */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function words(text: string): string[] {
  const normalized = normalizeText(text);
  return normalized ? normalized.split(' ') : [];
}

/** Matches a URL against `host/path` prefixes on segment boundaries. */
export function matchesUrlPrefix(rawUrl: string, prefixes: string[]): boolean {
  const url = parseUrl(rawUrl);
  const target = `${url.host}${url.pathname}${url.search}`.toLowerCase();
  return prefixes.some((prefix) => {
    const wanted = prefix.toLowerCase();
    return target === wanted || ['/', '?', '&'].some((boundary) => target.startsWith(wanted + boundary));
  });
}
