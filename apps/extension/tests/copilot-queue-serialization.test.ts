import { describe, it, expect, vi, beforeEach } from "vitest";
import { handleCopilotMessage } from "../src/background/copilot.js";
import type { QueueItem } from "../src/utils/copilot-queue.js";
import type { ApplicationDraft } from "../src/types.js";

// AUD-32 (audit 2026-12-31): concurrent QUEUE_ADD / QUEUE_CANCEL
// handlers must not lost-update the persisted copilot queue. The
// fake chrome.storage.local delays every get/set so unlocked
// load-modify-save transactions would interleave and overwrite
// each other; the withQueueLock chain must serialize them.

const postDraft = vi.fn(async (draft: ApplicationDraft) => {
  void draft;
  return { ok: true, jobId: "job-1" };
});

let store: Record<string, unknown>;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function stubChrome(): void {
  store = {};
  vi.stubGlobal("chrome", {
    storage: {
      sync: {
        get: vi.fn(async () => ({ copilotEnabled: true })),
      },
      local: {
        get: vi.fn(async (keys: string[]) => {
          await delay(2);
          const out: Record<string, unknown> = {};
          for (const key of keys) {
            if (key in store) out[key] = clone(store[key]);
          }
          return out;
        }),
        set: vi.fn(async (values: Record<string, unknown>) => {
          await delay(2);
          for (const [key, value] of Object.entries(values)) {
            store[key] = clone(value);
          }
        }),
        remove: vi.fn(async () => undefined),
      },
    },
    tabs: {
      create: vi.fn(async () => ({ id: 7 })),
      sendMessage: vi.fn(async () => ({})),
      onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  });
}

function storedItems(): QueueItem[] {
  const items = store.copilotQueue;
  return Array.isArray(items) ? (items as QueueItem[]) : [];
}

beforeEach(() => {
  postDraft.mockClear();
  vi.unstubAllGlobals();
  stubChrome();
});

describe("copilot queue storage serialization (AUD-32)", () => {
  it("concurrent QUEUE_ADD calls lose no items", async () => {
    const urls = [
      "https://example.com/job/1",
      "https://example.com/job/2",
      "https://example.com/job/3",
    ];
    const results = await Promise.all(
      urls.map((url) =>
        handleCopilotMessage({ type: "QUEUE_ADD", url }, postDraft),
      ),
    );
    for (const res of results) expect(res.ok).toBe(true);
    const lengths = results
      .map((res) => res.items?.length)
      .sort((a, b) => (a ?? 0) - (b ?? 0));
    expect(lengths).toEqual([1, 2, 3]);

    const stored = storedItems();
    expect(stored).toHaveLength(3);
    expect(stored.map((i) => i.url).sort()).toEqual([...urls].sort());
    expect(stored.every((i) => i.status === "queued")).toBe(true);
  });

  it("concurrent QUEUE_ADD and QUEUE_CANCEL lose no update", async () => {
    const seed = await handleCopilotMessage(
      { type: "QUEUE_ADD", url: "https://example.com/job/seed" },
      postDraft,
    );
    expect(seed.ok).toBe(true);

    const [added, cancelled] = await Promise.all([
      handleCopilotMessage(
        { type: "QUEUE_ADD", url: "https://example.com/job/next" },
        postDraft,
      ),
      handleCopilotMessage({ type: "QUEUE_CANCEL" }, postDraft),
    ]);
    expect(added.ok).toBe(true);
    expect(cancelled.ok).toBe(true);

    const stored = storedItems();
    expect(stored).toHaveLength(2);
    expect(stored.map((i) => i.url).sort()).toEqual([
      "https://example.com/job/next",
      "https://example.com/job/seed",
    ]);
  });

  it("QUEUE_GET and empty QUEUE_START still return the stored items", async () => {
    await handleCopilotMessage(
      { type: "QUEUE_ADD", url: "https://example.com/job/1" },
      postDraft,
    );
    const got = await handleCopilotMessage({ type: "QUEUE_GET" }, postDraft);
    expect(got.ok).toBe(true);
    expect(got.items).toHaveLength(1);
    expect(got.items?.[0]?.url).toBe("https://example.com/job/1");
  });

  it("QUEUE_START on an empty queue returns immediately without deadlock", async () => {
    const res = await handleCopilotMessage({ type: "QUEUE_START" }, postDraft);
    expect(res.ok).toBe(true);
    expect(res.items).toEqual([]);
  });
});
