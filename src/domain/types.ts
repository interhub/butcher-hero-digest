export type Platform = 'reddit' | 'youtube' | 'x' | 'web';

export const MATERIAL_KINDS = ['news', 'article', 'review', 'guide', 'video', 'discussion', 'bug_report'] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];

export const CLAIM_LABELS = ['fact', 'opinion', 'bug', 'author_says'] as const;
export type ClaimLabel = (typeof CLAIM_LABELS)[number];

/** A publication as returned by a source adapter. */
export interface RawItem {
  url: string;
  platform: Platform;
  title: string;
  /** Empty when only the title is available. */
  text: string;
  author: string;
  /** Stable account id when the platform has one (YouTube channel id). */
  authorId?: string;
  /** ISO 8601. */
  publishedAt: string;
  /** Target of a link post. */
  linkedUrl?: string;
  /** True for invented demo examples. */
  synthetic?: boolean;
}

export interface Item extends RawItem {
  /** Canonical URL, the identity of a material. */
  key: string;
  sourceId: string;
  /** Date of the issue that first saw the item. */
  firstSeen: string;
}

export type ExclusionReason = 'official' | 'repost' | 'unrelated';

export interface ExcludedItem extends Item {
  reason: ExclusionReason;
  detail: string;
}

export interface CardLink {
  url: string;
  title: string;
  platform: Platform;
  author: string;
  published_at: string;
  /** Date of the issue that attached this link to the card. */
  added_on: string;
}

export interface Claim {
  label: ClaimLabel;
  text: string;
  refs: string[];
}

export interface Side {
  position: string;
  arguments: string[];
  refs: string[];
}

export interface Card {
  topic_id: number;
  title_ru: string;
  summary_ru: string;
  kind: MaterialKind;
  platforms: Platform[];
  authors: string[];
  /** Publish date of the latest material in the card. */
  published_at: string;
  links: CardLink[];
  claims: Claim[];
  sides: Side[];
  what_is_new: string | null;
  /** What a third-party author added to a studio announcement or patch. */
  author_added: string | null;
  /** True when the topic already appeared in an earlier issue. */
  is_update: boolean;
  title_only: boolean;
  synthetic: boolean;
}

export type SourceMode = 'live' | 'saved';
export type CheckStatus = 'ok' | 'failed' | 'saved_only';

export interface SourceCheck {
  sourceId: string;
  title: string;
  mode: SourceMode;
  status: CheckStatus;
  checkedAt: string;
  found: number;
  error: string | null;
}

export type AiStatus = 'ok' | 'not_needed' | 'not_configured' | 'quota_exhausted' | 'failed';

/** `incomplete`: nothing new was seen, but not every live source could be checked. */
export type Verdict = 'has_publications' | 'no_new_publications' | 'incomplete';

export interface Issue {
  date: string;
  updatedAt: string;
  aiStatus: AiStatus;
  aiNote: string | null;
  verdict: Verdict;
  cards: Card[];
  /** Materials waiting for a summary, shown as plain links. */
  queued: Item[];
  excluded: ExcludedItem[];
  /** Latest check of every source for this date. */
  checks: SourceCheck[];
}
