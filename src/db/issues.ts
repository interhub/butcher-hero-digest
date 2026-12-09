import type { AiStatus, Card, Issue, SourceCheck } from '../domain/types.ts';
import { decideVerdict } from '../domain/verdict.ts';
import { transaction, type Database } from './database.ts';
import { countItemsFirstSeen, listExcluded, listIssueQueue, listQueued } from './items.ts';

/** Saves the issue and the queue as it is now, so that a past issue keeps showing it. */
export function saveIssue(db: Database, date: string, updatedAt: string, aiStatus: AiStatus, aiNote: string | null): void {
  transaction(db, () => {
    db.prepare(
      `INSERT INTO issues (date, updated_at, ai_status, ai_note) VALUES (?, ?, ?, ?)
       ON CONFLICT (date) DO UPDATE SET updated_at = excluded.updated_at, ai_status = excluded.ai_status,
         ai_note = excluded.ai_note`,
    ).run(date, updatedAt, aiStatus, aiNote);
    db.prepare('DELETE FROM issue_queue WHERE issue_date = ?').run(date);
    db.prepare('INSERT INTO issue_queue (issue_date, key) SELECT ?, key FROM items WHERE topic_id IS NULL').run(date);
  });
}

export function recordSourceCheck(db: Database, date: string, check: SourceCheck): void {
  db.prepare('INSERT INTO source_checks (issue_date, source_id, data) VALUES (?, ?, ?)').run(
    date,
    check.sourceId,
    JSON.stringify(check),
  );
}

/** Latest check of every source for the date. */
export function listSourceChecks(db: Database, date: string): SourceCheck[] {
  const rows = db
    .prepare(
      `SELECT data FROM source_checks WHERE id IN
         (SELECT MAX(id) FROM source_checks WHERE issue_date = ? GROUP BY source_id)
       ORDER BY source_id`,
    )
    .all(date);
  return rows.map((row) => JSON.parse(String(row.data)) as SourceCheck);
}

/** Newest first. */
export function listIssueDates(db: Database): string[] {
  return db.prepare('SELECT date FROM issues ORDER BY date DESC').all().map((row) => String(row.date));
}

function listIssueCards(db: Database, date: string): Card[] {
  const rows = db.prepare('SELECT card FROM issue_cards WHERE issue_date = ?').all(date);
  const cards = rows.map((row) => JSON.parse(String(row.card)) as Card);
  return cards.sort((a, b) => b.published_at.localeCompare(a.published_at));
}

export function getIssue(db: Database, date: string): Issue | null {
  const row = db.prepare('SELECT * FROM issues WHERE date = ?').get(date);
  if (!row) return null;
  const isLatest = listIssueDates(db)[0] === date;
  const queued = isLatest ? listQueued(db) : listIssueQueue(db, date);
  const cards = listIssueCards(db, date);
  const checks = listSourceChecks(db, date);
  const hasPublications = cards.length > 0 || queued.length > 0 || countItemsFirstSeen(db, date) > 0;
  return {
    date,
    updatedAt: String(row.updated_at),
    aiStatus: String(row.ai_status) as AiStatus,
    aiNote: row.ai_note === null ? null : String(row.ai_note),
    verdict: decideVerdict(hasPublications, checks),
    cards,
    queued,
    excluded: listExcluded(db, date),
    checks,
  };
}

export function getLatestIssue(db: Database): Issue | null {
  const [latest] = listIssueDates(db);
  return latest ? getIssue(db, latest) : null;
}
