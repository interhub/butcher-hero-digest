/**
 * Renders one issue to a standalone HTML file in examples/.
 * Usage: node scripts/export-issue.ts [YYYY-MM-DD] [--demo]
 * With --demo the issue comes from a freshly seeded in-memory database.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from '../src/config.ts';
import { openDatabase } from '../src/db/database.ts';
import { getIssue, listIssueDates } from '../src/db/issues.ts';
import { seedDemo } from '../src/demo.ts';
import { issuePage } from '../src/web/page.ts';
import { readSettings } from '../src/web/settings.ts';

const EXAMPLES_DIR = join(import.meta.dirname, '..', 'examples');

const settings = readSettings();
const db = openDatabase(settings.demo ? ':memory:' : settings.dbPath);
if (settings.demo) await seedDemo(db, loadConfig());

const dates = listIssueDates(db);
const date = process.argv.slice(2).find((argument) => !argument.startsWith('--')) ?? dates[0];
const issue = date ? getIssue(db, date) : null;

if (issue) {
  const context = {
    assets: '../public/art',
    navigation: false,
    canRun: false,
    needsToken: false,
    demo: settings.demo,
  };
  mkdirSync(EXAMPLES_DIR, { recursive: true });
  const file = join(EXAMPLES_DIR, `issue-${issue.date}.html`);
  writeFileSync(file, issuePage(context, issue, dates.length - dates.indexOf(issue.date)));
  console.log(`Saved ${file}`);
} else {
  console.error(date ? `There is no issue for ${date}` : 'The database has no issues yet');
  process.exitCode = 1;
}
db.close();
