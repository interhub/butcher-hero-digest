import type { GameConfig } from '../config.ts';
import type { RawItem } from '../domain/types.ts';
import { matchesUrlPrefix, normalizeText } from './text.ts';

/** Returns why the item is about something else, or null when it is about our game. */
export function irrelevanceReason(item: RawItem, game: GameConfig): string | null {
  const everything = `${item.url} ${item.linkedUrl ?? ''} ${item.text}`.toLowerCase();
  if (game.identifiers.some((id) => everything.includes(id.toLowerCase()))) return null;
  if (matchesUrlPrefix(item.url, game.trustedUrlPrefixes)) return null;

  const haystack = ` ${normalizeText(`${item.title} ${item.text}`)} `;
  const stop = game.excludePhrases.find((phrase) => haystack.includes(` ${normalizeText(phrase)} `));
  if (stop) return `same-named subject: "${stop}"`;
  if (!game.names.some((name) => haystack.includes(` ${normalizeText(name)}`))) return 'game name not mentioned';

  // Terms match the beginning of a word so that Russian word forms are covered.
  const hasContext = game.contextTerms.some((term) => haystack.includes(` ${normalizeText(term)}`));
  return hasContext ? null : 'game name without game context';
}
