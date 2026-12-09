/** What the default view of an issue keeps: which cards come first and how long their texts are. */
import type { Card, ClaimLabel } from '../domain/types.ts';

/** Cards on the default view, the rest waits behind "ещё N". */
export const MAIN_CARDS = 7;
/** Lines of "Главное за день". */
export const HIGHLIGHTS = 5;

const SENTENCE_END = /(?<=[.!?…])\s+(?=[«"(]?[\p{Lu}\p{N}])/u;

/** First sentence of the text, cut to `maxWords` words with an ellipsis. */
export function brief(text: string, maxWords = 25): string {
  const [sentence = ''] = text.replace(/\s+/g, ' ').trim().split(SENTENCE_END);
  const words = sentence.split(' ');
  if (words.length <= maxWords) return sentence;
  return `${words.slice(0, maxWords).join(' ').replace(/[\s,;:.–-]+$/u, '')}…`;
}

/** Bugs and confirmed facts first, then topics with more publications, then newer ones. */
export function rankCards(cards: Card[]): Card[] {
  const has = (card: Card, label: ClaimLabel): boolean => card.claims.some((claim) => claim.label === label);
  const weight = (card: Card): number =>
    Number(has(card, 'bug') || card.kind === 'bug_report') + Number(has(card, 'fact'));
  return cards.toSorted(
    (a, b) => weight(b) - weight(a) || b.links.length - a.links.length || b.published_at.localeCompare(a.published_at),
  );
}
