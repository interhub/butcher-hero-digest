import { join } from 'node:path';
import { readCallLimit } from '../ai/limit.ts';

export interface Settings {
  demo: boolean;
  host: string;
  port: number;
  digestHour: number;
  allowManualRun: boolean;
  runToken: string | null;
  dbPath: string;
}

const DEFAULT_DATA_DIR = join(import.meta.dirname, '..', '..', 'data');

function integer(name: string, value: string | undefined, fallback: number, max: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > max) {
    throw new Error(`${name} must be an integer from 0 to ${max}, got "${value}"`);
  }
  return parsed;
}

/** Server settings from the environment; empty variables count as unset. */
export function readSettings(env: NodeJS.ProcessEnv = process.env, argv: string[] = process.argv): Settings {
  const demo = argv.includes('--demo') || env.DEMO === '1';
  // The provider is created only at the first run, a wrong limit must stop the server at start.
  readCallLimit(env);
  return {
    demo,
    host: env.HOST || '127.0.0.1',
    port: integer('PORT', env.PORT, 8080, 65535),
    digestHour: integer('DIGEST_HOUR', env.DIGEST_HOUR, 9, 23),
    allowManualRun: env.ALLOW_MANUAL_RUN !== '0',
    runToken: env.RUN_TOKEN || null,
    dbPath: join(env.DATA_DIR || DEFAULT_DATA_DIR, demo ? 'demo.db' : 'digest.db'),
  };
}
