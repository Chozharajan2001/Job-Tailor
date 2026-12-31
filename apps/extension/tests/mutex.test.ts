import { describe, it, expect } from "vitest";
import { createMutex } from "../src/utils/mutex.js";

// AUD-32 (audit 2026-12-31): the chain helper behind the drafts and
// queue locks must serialize load-modify-save transactions so
// concurrent MV3 handlers cannot lost-update each other, and a
// throwing transaction must not jam the chain for the next caller.

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("createMutex (AUD-32)", () => {
  it("preserves return values for sync and async callbacks", async () => {
    const withLock = createMutex();
    await expect(withLock(() => 42)).resolves.toBe(42);
    await expect(
      withLock(async () => {
        await delay(1);
        return "x";
      }),
    ).resolves.toBe("x");
    await expect(withLock(async () => null)).resolves.toBeNull();
  });

  it("serializes concurrent load-modify-save increments without lost updates", async () => {
    const withLock = createMutex();
    const store = { value: 0 };
    const increment = (): Promise<number> =>
      withLock(async () => {
        const current = store.value;
        await delay(2); // await between load and save: the race window
        store.value = current + 1;
        return store.value;
      });
    const results = await Promise.all(
      Array.from({ length: 25 }, () => increment()),
    );
    expect(store.value).toBe(25);
    expect([...results].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 25 }, (_, i) => i + 1),
    );
  });

  it("runs queued transactions in FIFO order, never overlapping", async () => {
    const withLock = createMutex();
    let active = 0;
    let maxActive = 0;
    const finished: number[] = [];
    const task = (n: number, ms: number): Promise<number> =>
      withLock(async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await delay(ms);
        active -= 1;
        finished.push(n);
        return n;
      });
    const results = await Promise.all([task(1, 10), task(2, 0), task(3, 5)]);
    expect(results).toEqual([1, 2, 3]);
    expect(finished).toEqual([1, 2, 3]);
    expect(maxActive).toBe(1);
  });

  it("propagates errors to the throwing caller only and does not jam the chain", async () => {
    const withLock = createMutex();
    const failing = withLock(async () => {
      await delay(1);
      throw new Error("boom");
    });
    const syncFailing = withLock(() => {
      throw new Error("sync boom");
    });
    const after = withLock(async () => {
      await delay(1);
      return "recovered";
    });
    await expect(failing).rejects.toThrow("boom");
    await expect(syncFailing).rejects.toThrow("sync boom");
    await expect(after).resolves.toBe("recovered");
    await expect(withLock(() => 7)).resolves.toBe(7);
  });

  it("a throwing push transaction saves nothing and the next push still lands", async () => {
    // Mirrors the queue/draft pattern: load a snapshot, await, mutate
    // the snapshot, save. A throw before the save must leave the
    // stored value untouched and must not block later transactions.
    const withLock = createMutex();
    const store: { items: string[] } = { items: [] };
    const pushItem = (item: string, fail: boolean): Promise<string[]> =>
      withLock(async () => {
        const items = [...store.items];
        await delay(2);
        if (fail) throw new Error("save aborted");
        items.push(item);
        await delay(1);
        store.items = items;
        return items;
      });
    const settled = await Promise.allSettled([
      pushItem("a", false),
      pushItem("b", true),
      pushItem("c", false),
    ]);
    expect(settled.map((s) => s.status)).toEqual([
      "fulfilled",
      "rejected",
      "fulfilled",
    ]);
    expect(store.items).toEqual(["a", "c"]);
  });

  it("separate mutex instances do not block each other", async () => {
    const first = createMutex();
    const second = createMutex();
    const order: string[] = [];
    const slow = first(async () => {
      await delay(10);
      order.push("first");
      return "first";
    });
    const fast = second(async () => {
      order.push("second");
      return "second";
    });
    await expect(Promise.all([slow, fast])).resolves.toEqual([
      "first",
      "second",
    ]);
    expect(order).toEqual(["second", "first"]);
  });
});
