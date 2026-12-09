import type { RawItem, SourceMode } from '../domain/types.ts';

export interface SourceAdapter {
  id: string;
  /** Name shown on the page. */
  title: string;
  /** `saved` sources only replay stored data and never count as a live check. */
  mode: SourceMode;
  /** Throws when the source cannot be checked. */
  fetch(): Promise<RawItem[]>;
}
