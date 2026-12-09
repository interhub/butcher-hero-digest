import type { Claim, ClaimLabel } from '../domain/types.ts';

export interface RefFacts {
  officialUrls: Set<string>;
  /** Author of every third-party URL a claim may point at. */
  authorByUrl: Map<string, string>;
}

/** Maps model numbers to URLs; invented numbers are dropped. */
export function resolveRefs(refs: number[], urlByRef: Map<number, string>): string[] {
  return [...new Set(refs.flatMap((ref) => urlByRef.get(ref) ?? []))];
}

/** Messages and reviews written by players show what people say, not what is confirmed. */
const PLAYER_MESSAGE = /^https?:\/\/([a-z0-9-]+\.)*(reddit\.com|redd\.it|x\.com|twitter\.com|apps\.apple\.com)\//i;

/** A fact needs a studio post or two independent publications, otherwise it is only what an author says. */
export function checkedLabel(label: ClaimLabel, refs: string[], facts: RefFacts): ClaimLabel {
  if (label !== 'fact') return label;
  if (refs.some((url) => facts.officialUrls.has(url))) return 'fact';
  const publications = refs.filter((url) => !PLAYER_MESSAGE.test(url));
  const authors = new Set(publications.map((url) => facts.authorByUrl.get(url)?.toLowerCase()).filter(Boolean));
  return authors.size >= 2 ? 'fact' : 'author_says';
}

/** Adds new claims to known ones; a repeated claim gathers references from both. */
export function mergeClaims(known: Claim[], incoming: Claim[], facts: RefFacts): Claim[] {
  const merged = new Map(known.map((claim) => [claim.text.toLowerCase(), claim]));
  for (const claim of incoming) {
    const previous = merged.get(claim.text.toLowerCase());
    const refs = [...new Set([...(previous?.refs ?? []), ...claim.refs])];
    const label = previous?.label === 'fact' ? 'fact' : checkedLabel(claim.label, refs, facts);
    merged.set(claim.text.toLowerCase(), { label, text: claim.text, refs });
  }
  return [...merged.values()];
}
