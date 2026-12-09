import { mergeClaims, resolveRefs, type RefFacts } from '../ai/claims.ts';
import type { AiTopic } from '../ai/types.ts';
import type { Card, CardLink, Item, Side } from '../domain/types.ts';

export interface CardInput {
  topicId: number;
  /** Card as it was before this run, null for a new topic. */
  previous: Card | null;
  createdOn: string;
  date: string;
  topic: AiTopic;
  items: Item[];
  /** Every URL the model was shown, by its number. */
  urlByRef: Map<number, string>;
  facts: RefFacts;
}

function toLink(item: Item, date: string): CardLink {
  const { url, title, platform, author, publishedAt } = item;
  return { url, title, platform, author, published_at: publishedAt, added_on: date };
}

function mergeSides(known: Side[], incoming: Side[]): Side[] {
  const merged = new Map(known.map((side) => [side.position.toLowerCase(), side]));
  for (const side of incoming) {
    const previous = merged.get(side.position.toLowerCase());
    merged.set(side.position.toLowerCase(), {
      position: side.position,
      arguments: [...new Set([...(previous?.arguments ?? []), ...side.arguments])],
      refs: [...new Set([...(previous?.refs ?? []), ...side.refs])],
    });
  }
  return [...merged.values()];
}

export function buildCard({ topicId, previous, createdOn, date, topic, items, urlByRef, facts }: CardInput): Card {
  const links = [...(previous?.links ?? []), ...items.map((item) => toLink(item, date))];
  const authorByUrl = new Map([...facts.authorByUrl, ...links.map((link) => [link.url, link.author] as const)]);
  const allFacts: RefFacts = { officialUrls: facts.officialUrls, authorByUrl };

  const claims = topic.claims
    .map((claim) => ({ ...claim, refs: resolveRefs(claim.refs, urlByRef) }))
    // A claim nobody can verify is not shown.
    .filter((claim) => claim.refs.length > 0);
  const sides = topic.sides
    .map((side) => ({ ...side, refs: resolveRefs(side.refs, urlByRef) }))
    .filter((side) => side.refs.length > 0);
  // A title alone says nothing that could change a written summary.
  const titlesOnly = items.every((item) => !item.text.trim());
  const updatedToday = previous?.links.some((link) => link.added_on === date) ?? false;
  const whatIsNew = topic.what_is_new ?? (updatedToday ? (previous?.what_is_new ?? null) : null);
  const isUpdate = createdOn < date;

  return {
    topic_id: topicId,
    title_ru: previous?.title_ru ?? topic.title_ru,
    summary_ru: previous && titlesOnly ? previous.summary_ru : topic.summary_ru,
    kind: previous?.kind ?? topic.kind,
    platforms: [...new Set(links.map((link) => link.platform))],
    authors: [...new Set(links.map((link) => link.author).filter(Boolean))],
    published_at: links.map((link) => link.published_at).sort().at(-1) ?? '',
    links,
    claims: mergeClaims(previous?.claims ?? [], claims, allFacts),
    sides: mergeSides(previous?.sides ?? [], sides),
    what_is_new: isUpdate ? whatIsNew : null,
    author_added: topic.author_added ?? previous?.author_added ?? null,
    is_update: isUpdate,
    title_only: (previous?.title_only ?? true) && titlesOnly,
    synthetic: (previous?.synthetic ?? false) || items.some((item) => item.synthetic === true),
  };
}
