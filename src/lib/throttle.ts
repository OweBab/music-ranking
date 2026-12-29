export function createThrottledQueue(minIntervalMs: number) {
  let lastRun = 0;
  let chain: Promise<void> = Promise.resolve();

  return async function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = chain.then(async () => {
      const now = Date.now();
      const wait = Math.max(0, minIntervalMs - (now - lastRun));
      if (wait > 0) {
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
      lastRun = Date.now();
      return task();
    });
    chain = run.then(() => undefined, () => undefined);
    return run;
  };
}
