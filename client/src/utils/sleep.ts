const TICK_INTERVAL_MS = 1000;
const TICK_JITTER_BUFFER_MS = 100;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class PollTimeoutError extends Error {
  constructor(timeout: number) {
    super(`Condition not met after ${timeout} ticks`);
    this.name = 'PollTimeoutError';
  }
}

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

/** Resolves after `ms` milliseconds. */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Resolves after `n` game ticks have elapsed.
 * Adds a 100ms jitter buffer so queries land after the tick has committed,
 * not just before it.
 */
export function waitTicks(n: number): Promise<void> {
  return sleep(n * TICK_INTERVAL_MS + TICK_JITTER_BUFFER_MS);
}

// ---------------------------------------------------------------------------
// Polling
// ---------------------------------------------------------------------------

/**
 * Repeatedly calls `fn` until `until(result)` returns true or `timeout` ticks
 * have elapsed. Throws `PollTimeoutError` if the condition is never met.
 *
 * The predicate is checked before the first wait — if `until` is already true
 * on the first call, the result is returned immediately with no delay.
 *
 * @param fn      Async function that produces the value to test
 * @param until   Predicate — return true to stop polling and resolve
 * @param every   Ticks between polls
 * @param timeout Maximum ticks to wait in total
 * @param onPoll  Optional callback invoked each time the predicate is false
 */
export async function pollUntil<T>(options: {
  fn: () => Promise<T>;
  until: (result: T) => boolean;
  every: number;
  timeout: number;
  onPoll?: (result: T) => void;
}): Promise<T> {
  const { fn, until, every, timeout, onPoll } = options;
  let elapsed = 0;

  while (elapsed < timeout) {
    const result = await fn();
    if (until(result)) return result;
    if (onPoll !== undefined) onPoll(result);
    await waitTicks(every);
    elapsed += every;
  }

  throw new PollTimeoutError(timeout);
}
