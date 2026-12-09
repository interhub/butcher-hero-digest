import type { Config } from '../config.ts';
import { transaction, type Database } from '../db/database.ts';
import { recordSourceCheck } from '../db/issues.ts';
import { insertExcluded, insertItem, isKnownKey, listExcludedByReason } from '../db/items.ts';
import { canonicalUrl } from '../dedupe/canonicalUrl.ts';
import type { ExclusionReason, Item, RawItem, SourceCheck } from '../domain/types.ts';
import { officialChannelReason, repostReason } from '../filters/official.ts';
import { irrelevanceReason } from '../filters/relevance.ts';
import { PartialSourceError, type SourceAdapter } from '../sources/types.ts';

/** How many studio posts reposts are compared with. */
const OFFICIAL_CORPUS = 200;

interface Fetched {
  check: SourceCheck;
  items: Omit<Item, 'firstSeen'>[];
}

/** A failing source is reported in its check and never stops the others. */
async function fetchSource(source: SourceAdapter, now: Date): Promise<Fetched> {
  const base = { sourceId: source.id, title: source.title, mode: source.mode, checkedAt: now.toISOString() };
  const identify = (raw: RawItem[]): Fetched['items'] =>
    raw.map((item) => ({ ...item, key: canonicalUrl(item.url), sourceId: source.id }));
  try {
    const items = identify(await source.fetch());
    const status = source.mode === 'live' ? 'ok' : 'saved_only';
    return { check: { ...base, status, found: items.length, error: null }, items };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const items = identify(error instanceof PartialSourceError ? error.items : []);
    return { check: { ...base, status: 'failed', found: items.length, error: message }, items };
  }
}

function exclude(db: Database, item: Item, reason: ExclusionReason, detail: string): void {
  insertExcluded(db, { ...item, reason, detail });
}

/** Fetches every source, filters, removes known materials and stores the rest. */
export async function collect(
  db: Database,
  sources: SourceAdapter[],
  config: Config,
  date: string,
  now: Date,
): Promise<void> {
  const fetched = await Promise.all(sources.map((source) => fetchSource(source, now)));
  // The fullest copy of a material wins when several sources return it.
  const items: Item[] = fetched
    .flatMap((result) => result.items)
    .sort((a, b) => b.text.length - a.text.length)
    .map((item) => ({ ...item, firstSeen: date }));

  transaction(db, () => {
    for (const result of fetched) recordSourceCheck(db, date, result.check);

    // Studio posts go first: reposts are detected by comparing with them.
    const thirdParty = items.filter((item) => {
      const official = officialChannelReason(item, config.official);
      if (official && !isKnownKey(db, item.key)) exclude(db, item, 'official', official);
      return !official;
    });

    const studioPosts = listExcludedByReason(db, 'official', OFFICIAL_CORPUS);
    for (const item of thirdParty) {
      if (isKnownKey(db, item.key)) continue;
      const unrelated = irrelevanceReason(item, config.game);
      const repost = unrelated ? null : repostReason(item, studioPosts, config.official);
      if (unrelated) exclude(db, item, 'unrelated', unrelated);
      else if (repost) exclude(db, item, 'repost', repost);
      else insertItem(db, item);
    }
  });
}
