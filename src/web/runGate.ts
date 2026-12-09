export interface RunGate {
  /** Starts a run, or returns null while another one is in progress. */
  tryStart(): Promise<void> | null;
}

/** Shared by the manual button and the scheduler, so only one digest runs at a time. */
export function createRunGate(run: () => Promise<unknown>): RunGate {
  let busy = false;
  return {
    tryStart() {
      if (busy) return null;
      busy = true;
      return (async () => {
        try {
          await run();
        } finally {
          busy = false;
        }
      })();
    },
  };
}
