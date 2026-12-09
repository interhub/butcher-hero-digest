import { loadConfig } from './config.ts';
import { openDatabase } from './db/database.ts';
import { listIssueDates } from './db/issues.ts';
import { demoDigestOptions, seedDemo } from './demo.ts';
import { liveDigestOptions } from './live.ts';
import { runDigest } from './pipeline/run.ts';
import { createScheduler } from './scheduler.ts';
import { createApp } from './web/app.ts';
import { createRunGate } from './web/runGate.ts';
import { readSettings } from './web/settings.ts';

const settings = readSettings();
const config = loadConfig();
const db = openDatabase(settings.dbPath);

if (settings.demo && !listIssueDates(db).length) await seedDemo(db, config);

const gate = createRunGate(() =>
  runDigest(settings.demo ? demoDigestOptions(db, config) : liveDigestOptions(db, config)),
);

const server = createApp({ db, gate, ...settings });
server.listen(settings.port, settings.host, () => {
  const mode = settings.demo ? 'demo' : 'live';
  console.log(`Digest (${mode}) is on http://localhost:${settings.port}`);
});

// The demo only replays saved data, so it has nothing to collect on a schedule.
if (!settings.demo) {
  createScheduler({
    hour: settings.digestHour,
    hasIssue: (date) => listIssueDates(db).includes(date),
    run: () => gate.tryStart() ?? Promise.resolve(),
  }).start();
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    db.close();
    process.exit(0);
  });
}
