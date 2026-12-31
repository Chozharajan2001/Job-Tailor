import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  advanceWithRefill,
  handleCopilotMessage,
  reconcileInterruptedQueueItems,
  waitForTabComplete,
  type AdvanceWithRefillDeps,
} from "../src/background/copilot.js";
import type { QueueItem } from "../src/utils/copilot-queue.js";
import type { ApplicationDraft } from "../src/types.js";

// AUD-17 (audit 2026-12-31): queue lifecycle hardening - poll-first
// tab-load wait (no missed fast loads, clear error on a closed
// tab), restart reconciliation of stranded working items, and
// refill-before-advance per step in the queue runner. Fake chrome
// following copilot-queue-serialization.test.ts.

const postDraft = vi.fn(async (draft: ApplicationDraft) => {
  void draft;
  return { ok: true, jobId: "job-1" };
});

const INTERRUPTED_ERROR =
  "Interrupted (extension restarted) \u2014 re-queue to retry";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

let store: Record<string, unknown>;
// eslint-disable-next-line no-unused-vars -- tuple type, params are positional
let tabGet: (...args: [number]) => Promise<{ id: number; status?: string }>;
// eslint-disable-next-line no-unused-vars -- tuple type, params are positional
let tabListener: ((...args: [number, { status?: string }]) => void) | null;
let sentMessages: Array<Record<string, unknown>>;
let nextResponses: Array<Record<string, unknown>>;

function stubChrome(): void {
  store = {};
  tabGet = async (tabId: number) => ({ id: tabId, status: "complete" });
  tabListener = null;
  sentMessages = [];
  nextResponses = [];
  const fetchMock = vi.fn(async (input: unknown) => {
    const url = String(input);
    let data: unknown = {};
    if (url.includes("/extension/autofill-profile")) {
      data = { fullName: "Ada Lovelace" };
    } else if (url.includes("/extension/tailored-resume")) {
      data = { filename: "resume.pdf", contentBase64: "AA==" };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, data }),
    };
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("chrome", {
    storage: {
      sync: {
        get: vi.fn(async () => ({
          copilotEnabled: true,
          apiKey: "test-key",
          apiBase: "https://api.example.com",
        })),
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
      create: vi.fn(async () => ({ id: 9 })),
      get: vi.fn((tabId: number) => tabGet(tabId)),
      sendMessage: vi.fn(
        async (_tabId: number, message: Record<string, unknown>) => {
          sentMessages.push(message);
          const type = String(message.type);
          if (type === "COPILOT_NEXT") {
            return nextResponses.shift() ?? { ok: true, advanced: false };
          }
          if (type === "COPILOT_CAPTURE") {
            return { ok: true, draft: null };
          }
          if (type === "COPILOT_FILL") {
            return {
              ok: true,
              filled: [],
              skipped: [],
              openQuestions: [],
              unfilledLearnable: [],
            };
          }
          if (type === "COPILOT_ATTACH") {
            return { ok: true, attached: true };
          }
          return { ok: true };
        },
      ),
      onUpdated: {
        addListener: vi.fn(
          // eslint-disable-next-line no-unused-vars -- tuple type, params are positional
          (listener: (...args: [number, { status?: string }]) => void) => {
            tabListener = listener;
          },
        ),
        removeListener: vi.fn(
          // eslint-disable-next-line no-unused-vars -- tuple type, params are positional
          (listener: (...args: [number, { status?: string }]) => void) => {
            if (tabListener === listener) tabListener = null;
          },
        ),
      },
    },
  });
}

function storedItems(): QueueItem[] {
  const items = store.copilotQueue;
  return Array.isArray(items) ? (items as QueueItem[]) : [];
}

function byId(items: QueueItem[], id: string): QueueItem {
  const found = items.find((i) => i.id === id);
  if (!found) throw new Error(`missing queue item ${id}`);
  return found;
}

beforeEach(() => {
  postDraft.mockClear();
  vi.unstubAllGlobals();
  stubChrome();
});

// --- waitForTabComplete: poll-first, closed-tab, fallback -----------

describe("waitForTabComplete (AUD-17 poll-first)", () => {
  it("resolves immediately when the tab already finished loading", async () => {
    tabGet = async (tabId: number) => ({ id: tabId, status: "complete" });
    const outcome = await Promise.race([
      waitForTabComplete(9, 30_000).then(() => "done"),
      delay(300).then(() => "pending"),
    ]);
    expect(outcome).toBe("done");
  });

  it("falls back to the onUpdated listener while still loading", async () => {
    tabGet = async (tabId: number) => ({ id: tabId, status: "loading" });
    const pending = waitForTabComplete(9, 5_000);
    await vi.waitFor(() => expect(tabListener).not.toBeNull());
    const listener = tabListener;
    if (!listener) throw new Error("listener was not registered");
    listener(9, { status: "loading" });
    listener(8, { status: "complete" });
    listener(9, { status: "complete" });
    await expect(pending).resolves.toBeUndefined();
  });

  it("rejects with a clear error when the tab is closed on the first poll", async () => {
    tabGet = async () => {
      throw new Error("No tab with id: 9.");
    };
    await expect(waitForTabComplete(9, 5_000)).rejects.toThrow(
      /closed before it finished loading: No tab with id: 9/,
    );
  });

  it("rejects when the tab closes between the poll and the listener re-check", async () => {
    let calls = 0;
    tabGet = async (tabId: number) => {
      calls += 1;
      if (calls === 1) return { id: tabId, status: "loading" };
      throw new Error("No tab with id: 9.");
    };
    await expect(waitForTabComplete(9, 5_000)).rejects.toThrow(
      /closed before it finished loading/,
    );
  });

  it("still times out when the tab never completes", async () => {
    tabGet = async (tabId: number) => ({ id: tabId, status: "loading" });
    await expect(waitForTabComplete(9, 30)).rejects.toThrow(/Timed out/);
  });
});

// --- Restart reconciliation -------------------------------------------

function seededQueue(): QueueItem[] {
  return [
    { id: "stuck-open", url: "https://example.com/1", status: "opening" },
    { id: "stuck-fill", url: "https://example.com/2", status: "filling" },
    { id: "stuck-attach", url: "https://example.com/3", status: "attaching" },
    { id: "stuck-advance", url: "https://example.com/4", status: "advancing" },
    { id: "still-queued", url: "https://example.com/5", status: "queued" },
    { id: "already-stopped", url: "https://example.com/6", status: "stopped" },
    {
      id: "already-failed",
      url: "https://example.com/7",
      status: "failed",
      error: "boom",
    },
    {
      id: "already-cancelled",
      url: "https://example.com/8",
      status: "cancelled",
    },
  ];
}

describe("reconcileInterruptedQueueItems (AUD-17)", () => {
  it("fails stuck working items with the interrupted error, leaves the rest untouched", async () => {
    const seeded = seededQueue();
    store.copilotQueue = clone(seeded);

    const result = await reconcileInterruptedQueueItems();

    for (const id of [
      "stuck-open",
      "stuck-fill",
      "stuck-attach",
      "stuck-advance",
    ]) {
      const item = byId(result, id);
      expect(item.status).toBe("failed");
      expect(item.error).toBe(INTERRUPTED_ERROR);
    }
    expect(byId(result, "still-queued")).toEqual(byId(seeded, "still-queued"));
    expect(byId(result, "already-stopped")).toEqual(
      byId(seeded, "already-stopped"),
    );
    expect(byId(result, "already-failed")).toEqual(
      byId(seeded, "already-failed"),
    );
    expect(byId(result, "already-cancelled")).toEqual(
      byId(seeded, "already-cancelled"),
    );
    expect(storedItems()).toEqual(result);
  });

  it("is a no-op when nothing is stranded", async () => {
    store.copilotQueue = clone([
      { id: "q1", url: "https://example.com/1", status: "queued" },
      { id: "s1", url: "https://example.com/2", status: "stopped" },
    ]);
    const result = await reconcileInterruptedQueueItems();
    expect(result.map((i) => i.status)).toEqual(["queued", "stopped"]);
  });

  it("does not lost-update against a concurrent QUEUE_ADD (queue mutex)", async () => {
    store.copilotQueue = clone([
      {
        id: "stuck-advance",
        url: "https://example.com/4",
        status: "advancing",
      },
      { id: "still-queued", url: "https://example.com/5", status: "queued" },
    ]);
    const [, added] = await Promise.all([
      reconcileInterruptedQueueItems(),
      handleCopilotMessage(
        { type: "QUEUE_ADD", url: "https://example.com/job/new" },
        postDraft,
      ),
    ]);
    expect(added.ok).toBe(true);
    const stored = storedItems();
    expect(stored).toHaveLength(3);
    expect(byId(stored, "stuck-advance").status).toBe("failed");
    expect(byId(stored, "stuck-advance").error).toBe(INTERRUPTED_ERROR);
    expect(byId(stored, "still-queued").status).toBe("queued");
    expect(
      stored.some(
        (i) => i.url === "https://example.com/job/new" && i.status === "queued",
      ),
    ).toBe(true);
  });

  it("QUEUE_START reconciles stranded items before picking up queued work", async () => {
    store.copilotQueue = clone([
      { id: "stuck-open", url: "https://example.com/1", status: "opening" },
      {
        id: "stuck-advance",
        url: "https://example.com/4",
        status: "advancing",
      },
      {
        id: "already-stopped",
        url: "https://example.com/6",
        status: "stopped",
      },
    ]);
    const res = await handleCopilotMessage({ type: "QUEUE_START" }, postDraft);
    expect(res.ok).toBe(true);
    await vi.waitFor(
      () => {
        expect(byId(storedItems(), "stuck-open").status).toBe("failed");
        expect(byId(storedItems(), "stuck-advance").status).toBe("failed");
      },
      { timeout: 3_000, interval: 10 },
    );
    expect(byId(storedItems(), "stuck-open").error).toBe(INTERRUPTED_ERROR);
    expect(byId(storedItems(), "stuck-advance").error).toBe(INTERRUPTED_ERROR);
    expect(byId(storedItems(), "already-stopped").status).toBe("stopped");
  });
});

// --- advanceWithRefill: FILL before NEXT per step ---------------------

interface AdvanceHarness {
  deps: AdvanceWithRefillDeps;
  sentTypes: string[];
  fillProfiles: unknown[];
  auditSteps: unknown[];
  delays: number[];
  enabledChecks: number;
}

function makeAdvanceDeps(
  nextQueue: Array<Record<string, unknown>>,
  opts: {
    cancelSequence?: boolean[];
    fillOk?: boolean;
  } = {},
): AdvanceHarness {
  const harness: AdvanceHarness = {
    deps: {},
    sentTypes: [],
    fillProfiles: [],
    auditSteps: [],
    delays: [],
    enabledChecks: 0,
  };
  let cancelIndex = 0;
  harness.deps = {
    sendToTabFn: vi.fn(
      async (_tabId: number, message: Record<string, unknown>) => {
        const type = String(message.type);
        harness.sentTypes.push(type);
        if (type === "COPILOT_FILL") {
          harness.fillProfiles.push(message.profile);
          return opts.fillOk === false
            ? { ok: false, error: "Fill failed on this page." }
            : {
                ok: true,
                filled: [],
                skipped: [],
                openQuestions: [],
                unfilledLearnable: [],
              };
        }
        if (type === "COPILOT_NEXT") {
          return nextQueue.shift() ?? { advanced: false };
        }
        return { ok: true };
      },
    ),
    isCancelled: vi.fn(async (): Promise<boolean> => {
      if (!opts.cancelSequence) return false;
      const value = opts.cancelSequence[cancelIndex] ?? false;
      cancelIndex += 1;
      return value;
    }),
    assertEnabled: vi.fn(async (): Promise<void> => {
      harness.enabledChecks += 1;
    }),
    auditFn: vi.fn(
      async (
        _event: string,
        extra?: { jobId?: string; details?: Record<string, unknown> },
      ): Promise<void> => {
        harness.auditSteps.push(extra?.details?.step);
      },
    ),
    delayFn: vi.fn(async (ms: number): Promise<void> => {
      harness.delays.push(ms);
    }),
  };
  return harness;
}

describe("advanceWithRefill (AUD-17)", () => {
  const profile = { fullName: "Ada Lovelace" };

  it("sends FILL before every NEXT and breaks on hasSubmit (Batch A semantics)", async () => {
    const harness = makeAdvanceDeps([
      { advanced: true, hasSubmit: false },
      { advanced: true, hasSubmit: true },
    ]);
    const cancelled = await advanceWithRefill(
      7,
      "job-1",
      profile,
      harness.deps,
    );
    expect(cancelled).toBe(false);
    expect(harness.sentTypes).toEqual([
      "COPILOT_FILL",
      "COPILOT_NEXT",
      "COPILOT_FILL",
      "COPILOT_NEXT",
    ]);
    expect(harness.fillProfiles).toEqual([profile, profile]);
    expect(harness.enabledChecks).toBe(2);
    expect(harness.auditSteps).toEqual([1, 2]);
    expect(harness.delays).toEqual([1400]);
  });

  it("breaks on stoppedBeforeSubmit after the first NEXT", async () => {
    const harness = makeAdvanceDeps([
      { advanced: true, stoppedBeforeSubmit: true },
    ]);
    const cancelled = await advanceWithRefill(
      7,
      "job-1",
      profile,
      harness.deps,
    );
    expect(cancelled).toBe(false);
    expect(harness.sentTypes).toEqual(["COPILOT_FILL", "COPILOT_NEXT"]);
    expect(harness.delays).toEqual([]);
  });

  it("stops when the page has no Next button", async () => {
    const harness = makeAdvanceDeps([{ advanced: false }]);
    const cancelled = await advanceWithRefill(
      7,
      undefined,
      profile,
      harness.deps,
    );
    expect(cancelled).toBe(false);
    expect(harness.sentTypes).toEqual(["COPILOT_FILL", "COPILOT_NEXT"]);
  });

  it("returns cancelled before refilling the next step", async () => {
    const harness = makeAdvanceDeps([{ advanced: true }], {
      cancelSequence: [false, true],
    });
    const cancelled = await advanceWithRefill(
      7,
      "job-1",
      profile,
      harness.deps,
    );
    expect(cancelled).toBe(true);
    expect(harness.sentTypes).toEqual(["COPILOT_FILL", "COPILOT_NEXT"]);
    expect(harness.delays).toEqual([1400]);
  });

  it("throws when a refill fails and never sends NEXT for that step", async () => {
    const harness = makeAdvanceDeps([{ advanced: true }], { fillOk: false });
    await expect(
      advanceWithRefill(7, "job-1", profile, harness.deps),
    ).rejects.toThrow("Fill failed on this page.");
    expect(harness.sentTypes).toEqual(["COPILOT_FILL"]);
  });

  it("caps the number of steps when every step advances without a submit control", async () => {
    const harness = makeAdvanceDeps([
      { advanced: true },
      { advanced: true },
      { advanced: true },
    ]);
    const cancelled = await advanceWithRefill(7, "job-1", profile, {
      ...harness.deps,
      maxSteps: 3,
    });
    expect(cancelled).toBe(false);
    expect(harness.sentTypes).toEqual([
      "COPILOT_FILL",
      "COPILOT_NEXT",
      "COPILOT_FILL",
      "COPILOT_NEXT",
      "COPILOT_FILL",
      "COPILOT_NEXT",
    ]);
  });
});

// --- End-to-end QUEUE_START wiring -------------------------------------

describe("queue runner wiring (AUD-17)", () => {
  it("fills, attaches exactly once, refills before NEXT, and stops at the submit step", async () => {
    store.copilotQueue = clone([
      {
        id: "q1",
        url: "https://example.com/job/1",
        jobId: "job-9",
        status: "queued",
      },
    ]);
    nextResponses = [{ advanced: true, hasSubmit: true }];
    const res = await handleCopilotMessage({ type: "QUEUE_START" }, postDraft);
    expect(res.ok).toBe(true);
    await vi.waitFor(
      () => {
        expect(storedItems()[0]?.status).toBe("stopped");
      },
      { timeout: 5_000, interval: 20 },
    );
    const types = sentMessages.map((m) => String(m.type));
    expect(types).toEqual([
      "COPILOT_CAPTURE",
      "COPILOT_FILL",
      "COPILOT_ATTACH",
      "COPILOT_FILL",
      "COPILOT_NEXT",
    ]);
    expect(types.filter((t) => t === "COPILOT_ATTACH")).toHaveLength(1);
    const fillProfiles = sentMessages
      .filter((m) => m.type === "COPILOT_FILL")
      .map((m) => m.profile);
    expect(fillProfiles).toHaveLength(2);
    expect(fillProfiles[0]).toEqual(fillProfiles[1]);
  }, 15_000);
});
