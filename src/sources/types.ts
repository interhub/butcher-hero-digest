import type { RawItem, SourceMode } from '../domain/types.ts';

/** Only part of a source could be checked: what was found is kept, the check counts as failed. */
export class PartialSourceError extends Error {
  override name = 'PartialSourceError';
  readonly items: RawItem[];

  constructor(message: string, items: RawItem[]) {
    super(message);
    this.items = items;
  }
}

export interface SourceAdapter {
  id: string;
  /** Name shown on the page. */
  title: string;
  /** `saved` sources only replay stored data and never count as a live check. */
  mode: SourceMode;
  /** Throws when the source cannot be checked, PartialSourceError when it found something anyway. */
  fetch(): Promise<RawItem[]>;
}
