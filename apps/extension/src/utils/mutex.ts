/**
 * Promise-chain mutex (AUD-32, audit 2026-12-31): serializes async
 * load-modify-save transactions inside the MV3 background worker.
 * Without it, two handlers awaiting chrome.storage can interleave
 * (load A, load B, save A, save B) and silently lose one update.
 *
 * `createMutex` returns a callable lock: each call chains its
 * callback after every previously enqueued callback, preserves the
 * callback's return value, and propagates its error to that caller
 * only - the internal tail swallows the outcome so a throwing
 * transaction never jams the chain for the next one.
 *
 * NOT reentrant: a callback must never call the same lock again
 * (it would wait on itself). Callers therefore hold the lock only
 * around a single load-modify-save and always release it before
 * any network or tab operation, so long-running flows (e.g. the
 * copilot queue runner) that make many sequential updates, with
 * awaits in between, can never deadlock against other handlers.
 */
export type Mutex = <T>(fn: () => Promise<T> | T) => Promise<T>;

export function createMutex(): Mutex {
  let tail: Promise<void> = Promise.resolve();
  return function runExclusive<T>(fn: () => Promise<T> | T): Promise<T> {
    const result: Promise<T> = tail.then(fn, fn);
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
}
