import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Platform } from './domain/types.ts';

export interface GameConfig {
  names: string[];
  identifiers: string[];
  trustedUrlPrefixes: string[];
  contextTerms: string[];
  excludePhrases: string[];
  /** Other games of the studio: a material headlined by one of them is not about ours. */
  otherGames: string[];
}

export interface OfficialConfig {
  domains: string[];
  urlPrefixes: string[];
  accounts: Partial<Record<Platform, string[]>>;
  repost: { minOwnWords: number; maxCopiedShare: number };
}

export interface Config {
  game: GameConfig;
  official: OfficialConfig;
}

export const DEFAULT_CONFIG_DIR = join(import.meta.dirname, '..', 'config');

export function loadConfig(dir: string = DEFAULT_CONFIG_DIR): Config {
  const read = (name: string): unknown => JSON.parse(readFileSync(join(dir, name), 'utf8'));
  return { game: read('game.json') as GameConfig, official: read('official.json') as OfficialConfig };
}
