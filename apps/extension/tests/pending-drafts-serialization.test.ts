import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  addPendingDraft,
  pendingDraftCount,
  pickDraftForTab,
  type PendingDraftsRecord,
} from "../src/utils/pending-drafts.js";
import type { ApplicationDraft } from "../src/types.js";

// AUD-32 (audit 2026-12-31): concurrent DETECTED / DISMISS message
// handlers in the background worker must not lost-update the
// persisted pending drafts. The fake chrome.storage delays every
// get/set (and tabs.query) so unlocked load-modify-save handlers
// would interleave and overwrite each other; the withDraftsLock
// chain in background/index.ts must serialize them instead. The
// real worker module is imported against this chrome stub.

/* eslint-disable no-unused-vars -- parameter names are type-only here */
type Listener = (
  msg: { type: string; draft?: ApplicationDraft; tabId?: number },
  sender: { id: string; tab?: { id: number } },
  sendResponse: (r: unknown) => void,
) => boolean;
/* eslint-enable no-unused-vars */

const fake = vi.hoisted(() => {
  const store: Record<string, unknown> = {};
  let listener: Listener | null = null;
  const delay = (ms: number): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, ms));
  const clone = (value: unknown): unknown =>
    value === undefined
      ? undefined
      : (JSON.parse(JSON.stringify(value)) as unknown);
  const chromeFake = {
    runtime: {
      id: "test-extension-id",
      onInstalled: {
        addListener: (_fn: unknown) => {
          void _fn;
        },
      },
      onMessage: {
        addListener: (fn: Listener) => {
          listener = fn;
        },
      },
    },
    storage: {
      local: {
        get: async (keys: string[]) => {
          await delay(2);
          const out: Record<string, unknown> = {};
          for (const key of keys) {
            if (key in store) out[key] = clone(store[key]);
          }
          return out;
        },
        set: async (values: Record<string, unknown>) => {
          await delay(2);
          for (const [key, value] of Object.entries(values)) {
            store[key] = clone(value);
          }
        },
        remove: async (key: string) => {
          await delay(1);
          delete store[key];
        },
      },
      sync: {
        get: async (_keys: string[]) => {
          void _keys;
          await delay(1);
          return {};
        },
      },
    },
    tabs: {
      query: async () => {
        await delay(1);
        return [{ id: 11 }, { id: 22 }, { id: 33 }];
      },
    },
    action: {
      setBadgeText: async (_input: { text: string }) => {
        void _input;
        await delay(1);
      },
    },
  };
  (globalThis as Record<string, unknown>).chrome = chromeFake;
  return {
    store,
    getListener: (): Listener => {
      if (!listener)
        throw new Error("background onMessage listener not registered");
      return listener;
    },
  };
});

import "../src/background/index.js";

function draft(sourceUrl: string, detectedAt: string): ApplicationDraft {
  return {
    platform: "greenhouse",
    sourceUrl,
    companyName: "Acme",
    jobTitle: "Engineer",
    jdRawText: "Build things.",
    detectedAt,
  };
}

const a = draft(
  "https://boards.greenhouse.io/acme/jobs/1",
  "2026-12-30T10:00:00.000Z",
);
const b = draft("https://jobs.lever.co/acme/2", "2026-12-30T10:05:00.000Z");
const c = draft("https://jobs.ashbyhq.com/acme/3", "2026-12-30T10:10:00.000Z");

function storedRecord(): PendingDraftsRecord {
  const record = fake.store.pendingDrafts;
  return (record ?? {}) as PendingDraftsRecord;
}

function sendDetected(d: ApplicationDraft, tabId: number): void {
  fake.getListener()(
    { type: "DETECTED", draft: d },
    { id: "test-extension-id", tab: { id: tabId } },
    () => undefined,
  );
}

function sendDismiss(tabId: number): void {
  fake.getListener()(
    { type: "DISMISS", tabId },
    { id: "test-extension-id", tab: { id: tabId } },
    () => undefined,
  );
}

beforeEach(() => {
  for (const key of Object.keys(fake.store)) delete fake.store[key];
});

describe("pending-draft storage serialization (AUD-32)", () => {
  it("concurrent DETECTED handlers from three tabs lose no draft", async () => {
    sendDetected(a, 11);
    sendDetected(b, 22);
    sendDetected(c, 33);
    await vi.waitFor(
      () => {
        expect(pendingDraftCount(storedRecord())).toBe(3);
      },
      { timeout: 5000, interval: 5 },
    );
    expect(pickDraftForTab(storedRecord(), 11)?.draft).toEqual(a);
    expect(pickDraftForTab(storedRecord(), 22)?.draft).toEqual(b);
    expect(pickDraftForTab(storedRecord(), 33)?.draft).toEqual(c);
  });

  it("concurrent DISMISS handlers remove exactly their own drafts", async () => {
    let record: PendingDraftsRecord = {};
    record = addPendingDraft(record, a, 11);
    record = addPendingDraft(record, b, 22);
    record = addPendingDraft(record, c, 33);
    fake.store.pendingDrafts = record;

    sendDismiss(11);
    sendDismiss(22);
    await vi.waitFor(
      () => {
        expect(pendingDraftCount(storedRecord())).toBe(1);
      },
      { timeout: 5000, interval: 5 },
    );
    expect(pickDraftForTab(storedRecord(), 33)?.draft).toEqual(c);
    expect(pickDraftForTab(storedRecord(), 11)).toBeUndefined();
  });

  it("a concurrent DETECTED and DISMISS neither lose nor resurrect drafts", async () => {
    fake.store.pendingDrafts = addPendingDraft({}, a, 11);

    sendDetected(b, 22);
    sendDismiss(11);
    await vi.waitFor(
      () => {
        const current = storedRecord();
        expect(pendingDraftCount(current)).toBe(1);
        expect(pickDraftForTab(current, 22)?.draft).toEqual(b);
      },
      { timeout: 5000, interval: 5 },
    );
    expect(Object.keys(storedRecord())).toEqual(["22"]);
  });
});
