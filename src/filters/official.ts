import type { OfficialConfig } from '../config.ts';
import { parseUrl } from '../dedupe/canonicalUrl.ts';
import type { RawItem } from '../domain/types.ts';
import { matchesUrlPrefix, normalizeText, words } from './text.ts';

const SHINGLE = 3;

function normalizeAccount(account: string): string {
  return account.toLowerCase().replace(/^(@|\/?u\/)/, '');
}

export function isOfficialUrl(rawUrl: string, official: OfficialConfig): boolean {
  const host = parseUrl(rawUrl).hostname;
  const byDomain = official.domains.some((domain) => host === domain || host.endsWith(`.${domain}`));
  return byDomain || matchesUrlPrefix(rawUrl, official.urlPrefixes);
}

/** Returns which official channel published the item, or null for third-party authors. */
export function officialChannelReason(item: RawItem, official: OfficialConfig): string | null {
  const accounts = (official.accounts[item.platform] ?? []).map(normalizeAccount);
  const author = [item.author, item.authorId ?? ''].find((name) => accounts.includes(normalizeAccount(name)));
  if (author) return `official account: ${author}`;
  return isOfficialUrl(item.url, official) ? 'official domain or channel' : null;
}

function shingles(list: string[]): string[] {
  return list.slice(0, Math.max(0, list.length - SHINGLE + 1)).map((_, i) => list.slice(i, i + SHINGLE).join(' '));
}

/** Share and count of words not found in any official text. */
function compareWithOfficial(text: string, officialTexts: string[]): { copiedShare: number; ownWords: number } {
  const known = new Set(officialTexts.flatMap((value) => shingles(words(value))));
  const own = words(text);
  const copied = new Array<boolean>(own.length).fill(false);
  shingles(own).forEach((shingle, i) => {
    if (known.has(shingle)) copied.fill(true, i, i + SHINGLE);
  });
  const ownWords = copied.filter((isCopied) => !isCopied).length;
  return { copiedShare: own.length ? 1 - ownWords / own.length : 0, ownWords };
}

/** Returns why the item only repeats the studio, or null when the author added material. */
export function repostReason(item: RawItem, officialItems: RawItem[], official: OfficialConfig): string | null {
  const { minOwnWords, maxCopiedShare } = official.repost;
  const linksToStudio = item.linkedUrl !== undefined && isOfficialUrl(item.linkedUrl, official);
  const { copiedShare, ownWords } = compareWithOfficial(
    item.text,
    officialItems.map((entry) => `${entry.title}\n${entry.text}`),
  );

  if (linksToStudio && ownWords < minOwnWords) return 'link to an official post without own material';
  if (!item.text.trim()) {
    const title = normalizeText(item.title);
    const sameTitle = officialItems.some((entry) => normalizeText(entry.title) === title);
    return title && sameTitle ? 'same title as an official post' : null;
  }
  const isCopy = copiedShare >= maxCopiedShare || (copiedShare >= 0.5 && ownWords < minOwnWords);
  return isCopy ? `repeats official text (${Math.round(copiedShare * 100)}% copied)` : null;
}
