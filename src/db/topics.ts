import type { Card } from '../domain/types.ts';
import type { Database } from './database.ts';

export interface Topic {
  card: Card;
  createdOn: string;
}

export function getTopic(db: Database, id: number): Topic | null {
  const row = db.prepare('SELECT card, created_on FROM topics WHERE id = ?').get(id);
  return row ? { card: JSON.parse(String(row.card)) as Card, createdOn: String(row.created_on) } : null;
}

/** Most recently updated topics, offered to the model for merging. */
export function listRecentTopics(db: Database, limit: number): Card[] {
  const rows = db.prepare('SELECT card FROM topics ORDER BY updated_on DESC, id DESC LIMIT ?').all(limit);
  return rows.map((row) => JSON.parse(String(row.card)) as Card);
}

export function reserveTopicId(db: Database, date: string): number {
  const result = db.prepare("INSERT INTO topics (card, created_on, updated_on) VALUES ('{}', ?, ?)").run(date, date);
  return Number(result.lastInsertRowid);
}

/** Saves the topic and its snapshot in the issue of the date; earlier issues keep theirs. */
export function saveCard(db: Database, date: string, card: Card): void {
  const json = JSON.stringify(card);
  db.prepare('UPDATE topics SET card = ?, updated_on = ? WHERE id = ?').run(json, date, card.topic_id);
  db.prepare(
    `INSERT INTO issue_cards (issue_date, topic_id, card) VALUES (?, ?, ?)
     ON CONFLICT (issue_date, topic_id) DO UPDATE SET card = excluded.card`,
  ).run(date, card.topic_id, json);
}
