export type RateLimiterOptions = {
  maxPerWindow: number;
  windowMs: number;
  minIntervalMs?: number;
};

export function createRateLimiter(options: RateLimiterOptions) {
  const { maxPerWindow, windowMs, minIntervalMs = 250 } = options;
  const timestamps: number[] = [];
  let chain: Promise<void> = Promise.resolve();

  function prune(now: number) {
    while (timestamps.length > 0 && now - timestamps[0] >= windowMs)
      timestamps.shift();
  }

  async function waitForSlot() {
    for (;;) {
      const now = Date.now();
      prune(now);
      const last = timestamps[timestamps.length - 1];
      const sinceLast = last ? now - last : Infinity;
      if (sinceLast < minIntervalMs) {
        await new Promise((r) => setTimeout(r, minIntervalMs - sinceLast));
        continue;
      }
      if (timestamps.length < maxPerWindow) {
        timestamps.push(Date.now());
        return;
      }
      const wait = windowMs - (now - timestamps[0]) + 60;
      await new Promise((r) => setTimeout(r, Math.max(wait, 100)));
    }
  }

  return async function schedule<T>(task: () => Promise<T>): Promise<T> {
    const run = chain.then(async () => {
      const override = (globalThis as { __MR_TEST_MIN_INTERVAL_MS__?: number })
        .__MR_TEST_MIN_INTERVAL_MS__;
      if (typeof override === "number") {
        const last = timestamps[timestamps.length - 1] ?? 0;
        const wait = Math.max(0, override - (Date.now() - last));
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        timestamps.push(Date.now());
        return task();
      }
      await waitForSlot();
      return task();
    });
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}

export function createThrottledQueue(minIntervalMs: number) {
  return createRateLimiter({
    maxPerWindow: 1000,
    windowMs: 1000,
    minIntervalMs,
  });
}
