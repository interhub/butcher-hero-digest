import { issueDate } from './domain/date.ts';

const TICK_MS = 60_000;

export interface SchedulerOptions {
  /** Local hour of the daily run, 0-23. */
  hour: number;
  run: () => Promise<unknown>;
  hasIssue: (date: string) => boolean;
  clock?: () => Date;
  onError?: (error: unknown) => void;
}

export interface Scheduler {
  /** Runs at once when today has no issue, then watches the clock. */
  start(): void;
  /** Runs the digest when the hour of the day has come and it was not run yet. */
  tick(): void;
  stop(): void;
}

export function createScheduler({
  hour,
  run,
  hasIssue,
  clock = () => new Date(),
  onError = console.error,
}: SchedulerOptions): Scheduler {
  /** Date whose scheduled run is already done. */
  let handled: string | null = null;
  let timer: NodeJS.Timeout | null = null;

  const safeRun = (): void => {
    run().catch(onError);
  };

  const tick = (): void => {
    const now = clock();
    const today = issueDate(now);
    if (now.getHours() < hour || handled === today) return;
    handled = today;
    safeRun();
  };

  return {
    start() {
      const now = clock();
      if (now.getHours() >= hour) handled = issueDate(now);
      if (!hasIssue(issueDate(now))) safeRun();
      timer = setInterval(tick, TICK_MS);
      timer.unref();
    },
    tick,
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
