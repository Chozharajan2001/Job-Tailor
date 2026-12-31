import { describe, it, expect } from "vitest";
import {
  addPendingDraft,
  badgeTextForCount,
  mergeLegacyPendingDraft,
  pendingDraftCount,
  pickDraftForTab,
  prunePendingDrafts,
  removePendingDraft,
  type PendingDraftsRecord,
} from "../src/utils/pending-drafts.js";
import type { ApplicationDraft } from "../src/types.js";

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

describe("per-tab pending drafts (#11 hardening)", () => {
  it("keys drafts by tab so simultaneous detections never overwrite", () => {
    let record: PendingDraftsRecord = {};
    record = addPendingDraft(record, a, 11);
    record = addPendingDraft(record, b, 22);
    expect(pendingDraftCount(record)).toBe(2);
    expect(pickDraftForTab(record, 11)?.draft).toEqual(a);
    expect(pickDraftForTab(record, 22)?.draft).toEqual(b);
  });

  it("never falls back to another tab's draft for unknown tabs (AUD-16)", () => {
    let record: PendingDraftsRecord = {};
    record = addPendingDraft(record, a, 11);
    record = addPendingDraft(record, b, 22);
    expect(pickDraftForTab(record, 99)).toBeUndefined();
    // No tabId at all keeps the legacy most-recent compat path.
    expect(pickDraftForTab(record)?.draft).toEqual(b);
    // The legacy entry is the only fallback for a concrete tab.
    const withLegacy = mergeLegacyPendingDraft(record, c);
    expect(pickDraftForTab(withLegacy, 99)?.draft).toEqual(c);
  });

  it("removing with an unknown concrete tabId deletes nothing (AUD-16)", () => {
    let record: PendingDraftsRecord = {};
    record = addPendingDraft(record, a, 11);
    record = addPendingDraft(record, b, 22);
    const next = removePendingDraft(record, 99);
    expect(pendingDraftCount(next)).toBe(2);
    expect(pickDraftForTab(next, 11)?.draft).toEqual(a);
    expect(pickDraftForTab(next, 22)?.draft).toEqual(b);
  });

  it("removing one tab's draft leaves the others intact", () => {
    let record: PendingDraftsRecord = {};
    record = addPendingDraft(record, a, 11);
    record = addPendingDraft(record, b, 22);
    record = removePendingDraft(record, 11);
    expect(pendingDraftCount(record)).toBe(1);
    expect(pickDraftForTab(record, 22)?.draft).toEqual(b);
  });

  it("removing with no tab drops the most recent (legacy popup compat)", () => {
    let record: PendingDraftsRecord = {};
    record = addPendingDraft(record, a, 11);
    record = addPendingDraft(record, b, 22);
    record = removePendingDraft(record);
    expect(pendingDraftCount(record)).toBe(1);
    expect(pickDraftForTab(record, 11)?.draft).toEqual(a);
  });

  it("migrates the legacy single draft exactly once", () => {
    const migrated = mergeLegacyPendingDraft({}, a);
    expect(pendingDraftCount(migrated)).toBe(1);
    expect(pickDraftForTab(migrated, 42)?.draft).toEqual(a);
    // Second merge is a no-op (legacy key already present).
    expect(mergeLegacyPendingDraft(migrated, b)).toBe(migrated);
  });

  it("does not duplicate a legacy draft already tracked under a tab", () => {
    const record = addPendingDraft({}, a, 11);
    const merged = mergeLegacyPendingDraft(record, a);
    expect(pendingDraftCount(merged)).toBe(1);
  });

  it("prunes closed-tab drafts but always keeps the legacy entry", () => {
    let record: PendingDraftsRecord = {};
    record = addPendingDraft(record, a, 11);
    record = addPendingDraft(record, b, 22);
    record = mergeLegacyPendingDraft(record, c);
    const pruned = prunePendingDrafts(record, new Set([11]));
    expect(pendingDraftCount(pruned)).toBe(2); // tab 11 + legacy
    expect(pickDraftForTab(pruned, 11)?.draft).toEqual(a);
    expect(pickDraftForTab(pruned, 22)?.draft).toEqual(c); // fallback: legacy is newest
  });

  it("badge text reflects the real count, capped at 9+", () => {
    expect(badgeTextForCount(0)).toBe("");
    expect(badgeTextForCount(1)).toBe("1");
    expect(badgeTextForCount(3)).toBe("3");
    expect(badgeTextForCount(12)).toBe("9+");
  });
});
