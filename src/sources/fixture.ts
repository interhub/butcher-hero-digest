import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { RawItem, SourceMode } from '../domain/types.ts';
import type { SourceAdapter } from './types.ts';

export const FIXTURES_DIR = join(import.meta.dirname, '..', '..', 'fixtures');

export interface FixtureOptions {
  id: string;
  title: string;
  file: string;
  mode?: SourceMode;
}

/** Reads a JSON array of raw items. A relative file name is resolved inside fixtures/. */
export function createFixtureAdapter({ id, title, file, mode = 'saved' }: FixtureOptions): SourceAdapter {
  const path = isAbsolute(file) ? file : join(FIXTURES_DIR, file);
  return {
    id,
    title,
    mode,
    async fetch() {
      const data: unknown = JSON.parse(await readFile(path, 'utf8'));
      if (!Array.isArray(data)) throw new Error(`Fixture ${file} must contain a JSON array`);
      return data as RawItem[];
    },
  };
}
