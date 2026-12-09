import type { Database } from './database.ts';

export function getCounter(db: Database, name: string): number {
  return Number(db.prepare('SELECT value FROM counters WHERE name = ?').get(name)?.value ?? 0);
}

export function incrementCounter(db: Database, name: string): void {
  db.prepare(
    `INSERT INTO counters (name, value) VALUES (?, 1)
     ON CONFLICT (name) DO UPDATE SET value = value + 1`,
  ).run(name);
}
