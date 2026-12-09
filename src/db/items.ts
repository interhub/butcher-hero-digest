import type { ExcludedItem, ExclusionReason, Item } from '../domain/types.ts';
import type { Database } from './database.ts';

type Row = Record<string, unknown>;

const toItem = (row: Row): Item => JSON.parse(String(row.data)) as Item;
const toExcluded = (row: Row): ExcludedItem => JSON.parse(String(row.data)) as ExcludedItem;

export function isKnownKey(db: Database, key: string): boolean {
  const query = 'SELECT 1 FROM items WHERE key = ? UNION ALL SELECT 1 FROM excluded WHERE key = ?';
  return db.prepare(query).get(key, key) !== undefined;
}

export function insertItem(db: Database, item: Item): void {
  db.prepare('INSERT OR IGNORE INTO items (key, data, first_seen, published_at) VALUES (?, ?, ?, ?)').run(
    item.key,
    JSON.stringify(item),
    item.firstSeen,
    item.publishedAt,
  );
}

export function insertExcluded(db: Database, item: ExcludedItem): void {
  db.prepare('INSERT OR IGNORE INTO excluded (key, data, reason, first_seen, published_at) VALUES (?, ?, ?, ?, ?)').run(
    item.key,
    JSON.stringify(item),
    item.reason,
    item.firstSeen,
    item.publishedAt,
  );
}

/** Items without a summary yet, oldest first. */
export function listQueued(db: Database): Item[] {
  return db.prepare('SELECT data FROM items WHERE topic_id IS NULL ORDER BY published_at, key').all().map(toItem);
}

/** What waited for a summary in a past issue, and what first seen that day still waits. */
export function listIssueQueue(db: Database, date: string): Item[] {
  const query = `SELECT data FROM items
    WHERE key IN (SELECT key FROM issue_queue WHERE issue_date = ?) OR (topic_id IS NULL AND first_seen = ?)
    ORDER BY published_at, key`;
  return db.prepare(query).all(date, date).map(toItem);
}

export function countItemsFirstSeen(db: Database, date: string): number {
  return Number(db.prepare('SELECT COUNT(*) AS total FROM items WHERE first_seen = ?').get(date)?.total ?? 0);
}

export function assignTopic(db: Database, key: string, topicId: number): void {
  db.prepare('UPDATE items SET topic_id = ? WHERE key = ?').run(topicId, key);
}

export function listExcluded(db: Database, date: string): ExcludedItem[] {
  return db.prepare('SELECT data FROM excluded WHERE first_seen = ? ORDER BY published_at DESC').all(date).map(toExcluded);
}

export function listExcludedByReason(db: Database, reason: ExclusionReason, limit: number): ExcludedItem[] {
  const query = 'SELECT data FROM excluded WHERE reason = ? ORDER BY published_at DESC LIMIT ?';
  return db.prepare(query).all(reason, limit).map(toExcluded);
}
