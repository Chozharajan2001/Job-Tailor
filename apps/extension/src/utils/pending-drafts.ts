/**
 * Per-tab pending-draft store (#11 hardening).
 *
 * Pure record operations behind the background worker's
 * chrome.storage.local plumbing: drafts are keyed by tab so two
 * simultaneous applications never overwrite each other (the previous
 * single `pendingDraft` slot did exactly that), badge counts come
 * from the record size, and the pre-hardening single draft migrates
 * in under a "legacy" key instead of being stranded or duplicated.
 *
 * Ordering uses draft.detectedAt (ISO string set by the extractor):
 * lexicographic order on ISO timestamps is chronological order.
 */
import type { ApplicationDraft } from "../types.js";

export interface PendingDraftEntry {
  draft: ApplicationDraft;
  /** Originating tab, or null for legacy-migrated drafts. */
  tabId: number | null;
}

export type PendingDraftsRecord = Record<string, PendingDraftEntry>;

const LEGACY_KEY = "legacy";

function keyFor(tabId: number | null | undefined): string {
  return typeof tabId === "number" ? String(tabId) : LEGACY_KEY;
}

export function addPendingDraft(
  record: PendingDraftsRecord,
  draft: ApplicationDraft,
  tabId: number | null,
): PendingDraftsRecord {
  return { ...record, [keyFor(tabId)]: { draft, tabId } };
}

/** Key of the entry with the latest detectedAt, if any. */
export function mostRecentKey(record: PendingDraftsRecord): string | undefined {
  let bestKey: string | undefined;
  let bestAt = "";
  for (const [key, entry] of Object.entries(record)) {
    if (entry.draft.detectedAt > bestAt) {
      bestAt = entry.draft.detectedAt;
      bestKey = key;
    }
  }
  return bestKey;
}

/**
 * Remove one draft. AUD-16 (audit 2026-12-31): with a concrete tabId
 * only that tab's exact entry is removed (never another tab's draft
 * via most-recent fallback). With no tabId (legacy popup compat) the
 * legacy entry goes first, else the most recent.
 */
export function removePendingDraft(
  record: PendingDraftsRecord,
  tabId?: number | null,
): PendingDraftsRecord {
  const next = { ...record };
  if (tabId != null) {
    delete next[keyFor(tabId)];
    return next;
  }
  const key = next[LEGACY_KEY] ? LEGACY_KEY : mostRecentKey(next);
  if (key) delete next[key];
  return next;
}

/**
 * The draft for a tab (AUD-16): exact tab entry, else the legacy
 * entry (tabId null). Never another tab's draft. With no tabId at
 * all (caller could not determine one), fall back to most recent
 * for legacy popup compat.
 */
export function pickDraftForTab(
  record: PendingDraftsRecord,
  tabId?: number | null,
): PendingDraftEntry | undefined {
  if (tabId != null) {
    return record[keyFor(tabId)] ?? record[LEGACY_KEY];
  }
  const key = mostRecentKey(record);
  return key ? record[key] : undefined;
}

/**
 * Fold the pre-hardening single `pendingDraft` into the record once.
 * Skipped when a legacy entry already exists or the same draft (same
 * source URL + detection time) is already tracked under a tab key.
 */
export function mergeLegacyPendingDraft(
  record: PendingDraftsRecord,
  legacy: ApplicationDraft | undefined | null,
): PendingDraftsRecord {
  if (!legacy || record[LEGACY_KEY]) return record;
  const alreadyTracked = Object.values(record).some(
    (e) =>
      e.draft.detectedAt === legacy.detectedAt &&
      e.draft.sourceUrl === legacy.sourceUrl,
  );
  if (alreadyTracked) return record;
  return { ...record, [LEGACY_KEY]: { draft: legacy, tabId: null } };
}

/**
 * Drop entries whose tab is no longer open. The legacy entry has no
 * tab to check against and always survives pruning (it clears only
 * via user confirm/dismiss).
 */
export function prunePendingDrafts(
  record: PendingDraftsRecord,
  openTabIds: ReadonlySet<number>,
): PendingDraftsRecord {
  const next: PendingDraftsRecord = {};
  for (const [key, entry] of Object.entries(record)) {
    if (entry.tabId === null || openTabIds.has(entry.tabId)) {
      next[key] = entry;
    }
  }
  return next;
}

export function pendingDraftCount(record: PendingDraftsRecord): number {
  return Object.keys(record).length;
}

export function badgeTextForCount(count: number): string {
  if (count <= 0) return "";
  return count > 9 ? "9+" : String(count);
}
