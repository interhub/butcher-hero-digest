import { collectOnce } from './live.ts';

const command = process.argv[2];
if (command === 'collect') {
  await collectOnce();
} else {
  console.error(`Unknown command "${command ?? ''}". Available: collect`);
  process.exitCode = 1;
}
