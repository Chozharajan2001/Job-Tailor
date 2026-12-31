import type { ApplicationDraft } from "../types.js";
import { handleCopilotMessage } from "./copilot.js";
import { isValidApiBase, normalizeApiBase } from "../utils/api-base.js";
import { createMutex } from "../utils/mutex.js";
import {
  addPendingDraft,
  badgeTextForCount,
  mergeLegacyPendingDraft,
  pendingDraftCount,
  pickDraftForTab,
  prunePendingDrafts,
  removePendingDraft,
  type PendingDraftsRecord,
} from "../utils/pending-drafts.js";

/**
 * MV3 service worker: the only place that talks to the JobTailor server.
 * Content scripts never hold the API key and never hit the network —
 * that separation keeps the key out of every ATS origin's reach.
 *
 * M11: the raw `jtk_…` key lives in chrome.storage.local (device-only,
 * never synced to the Google account). apiBase is read from local first
 * with a sync fallback so existing installs migrate without re-entry.
 */

interface PostResult {
  ok: boolean;
  error?: string;
  alreadyTracked?: boolean;
  jobId?: string;
}

/**
 * AUD-32 (audit 2026-12-31): serializes every pending-draft
 * load-modify-save. Without it, concurrent DETECTED / confirm /
 * dismiss handlers interleave their chrome.storage awaits and a
 * later save overwrites an earlier handler's draft. The lock is
 * held only inside updateDrafts / the pick in confirmPending -
 * never across postDraft, tabs.query, or the badge update - and
 * is not reentrant, so transactions must not nest.
 */
const withDraftsLock = createMutex();

chrome.runtime.onInstalled.addListener(() => {
  console.log("JobTailor Auto-Track installed");
});

chrome.runtime.onMessage.addListener(
  (
    msg: { type: string; draft?: ApplicationDraft; tabId?: number },
    sender,
    sendResponse: (r: PostResult) => void,
  ) => {
    // AUD-14 defence-in-depth: ignore messages from any other
    // extension/context than our own (MV3 isolation already blocks
    // web pages without externally_connectable).
    if (sender.id && sender.id !== chrome.runtime.id) return false;
    if (msg?.type === "DETECTED" && msg.draft) {
      void handleDetected(msg.draft, sender.tab?.id ?? null);
      return false;
    }
    if (msg?.type === "USER_CONFIRMED_ADD") {
      void confirmPending(msg.tabId, msg.draft).then(sendResponse);
      return true; // async response
    }
    if (
      typeof msg?.type === "string" &&
      (msg.type.startsWith("COPILOT_") ||
        msg.type.startsWith("QUEUE_") ||
        msg.type === "CAPTURE_SAVE")
    ) {
      void handleCopilotMessage(
        msg as unknown as Parameters<typeof handleCopilotMessage>[0],
        postDraft,
      ).then((r) => sendResponse(r));
      return true; // async response
    }
    if (msg?.type === "DISMISS") {
      void dismissPending(msg.tabId);
      sendResponse({ ok: true });
      return false;
    }
    return false;
  },
);

async function handleDetected(
  draft: ApplicationDraft,
  tabId: number | null,
): Promise<void> {
  // Per-tab queue (#11 hardening): drafts no longer overwrite each
  // other across tabs, and the badge shows the real pending count.
  // AUD-32: snapshot open tabs before taking the lock, then run
  // one short locked load-modify-save transaction.
  const openTabIds = await openTabIdsOrNull();
  const record = await updateDrafts((current) => {
    const added = addPendingDraft(current, draft, tabId);
    return openTabIds ? prunePendingDrafts(added, openTabIds) : added;
  });
  await refreshBadge(record);

  // "Always add" is opt-in per platform in Options; default is ask-first.
  const { alwaysAddPlatforms } = await chrome.storage.sync.get([
    "alwaysAddPlatforms",
  ]);
  const always =
    (alwaysAddPlatforms as Record<string, boolean> | undefined)?.[
      draft.platform
    ] === true;

  if (always) {
    const result = await postDraft(draft);
    if (result.ok) {
      // Fresh transaction on the current record: `record` is stale
      // after the postDraft network await and must not be re-saved.
      const next = await updateDrafts((current) =>
        removePendingDraft(current, tabId),
      );
      await refreshBadge(next);
    }
  }
}

async function confirmPending(
  tabId: number | undefined,
  fallbackDraft: ApplicationDraft | undefined,
): Promise<PostResult> {
  // Short locked read for a coherent pick; postDraft below runs
  // outside the lock so a slow network cannot block other updates.
  const entry = await withDraftsLock(async () =>
    pickDraftForTab(await loadDrafts(), tabId),
  );
  const draft = entry?.draft ?? fallbackDraft;
  if (!draft) {
    return { ok: false, error: "No pending application found to add." };
  }
  const result = await postDraft(draft);
  if (result.ok) {
    // Re-load inside a fresh transaction instead of re-saving the
    // record read before the postDraft network await.
    const next = await updateDrafts((current) =>
      removePendingDraft(current, entry?.tabId),
    );
    await refreshBadge(next);
  }
  return result;
}

async function dismissPending(tabId: number | undefined): Promise<void> {
  const next = await updateDrafts((current) =>
    removePendingDraft(current, tabId),
  );
  await refreshBadge(next);
}

/**
 * One serialized load-modify-save transaction. Public handlers go
 * through here (or the short locked pick in confirmPending) so
 * concurrent messages can never lost-update each other. A mutator
 * that throws skips the save and propagates to its caller only.
 */
async function updateDrafts(
  mutator: (record: PendingDraftsRecord) => PendingDraftsRecord,
): Promise<PendingDraftsRecord> {
  return withDraftsLock(async () => {
    const record = await loadDrafts();
    return saveDrafts(mutator(record));
  });
}

// loadDrafts/saveDrafts are lock primitives: call them only inside
// withDraftsLock/updateDrafts, never from a nested locked callback
// (the mutex is not reentrant and would deadlock on itself).
async function loadDrafts(): Promise<PendingDraftsRecord> {
  const stored = await chrome.storage.local.get([
    "pendingDrafts",
    "pendingDraft",
  ]);
  return mergeLegacyPendingDraft(
    (stored.pendingDrafts ?? {}) as PendingDraftsRecord,
    stored.pendingDraft as ApplicationDraft | undefined,
  );
}

async function saveDrafts(
  record: PendingDraftsRecord,
): Promise<PendingDraftsRecord> {
  await chrome.storage.local.set({ pendingDrafts: record });
  // Legacy single-slot key is consumed by the migration in loadDrafts.
  await chrome.storage.local.remove("pendingDraft");
  return record;
}

/**
 * Open tab ids for pruning, snapshot before the drafts lock is
 * taken (AUD-32). Uses tabs.query ids only (no "tabs" permission:
 * tab ids are exposed without it; url/title are not read). Any
 * failure to list tabs returns null so the caller skips pruning
 * rather than losing drafts.
 */
async function openTabIdsOrNull(): Promise<Set<number> | null> {
  try {
    const tabs = await chrome.tabs.query({});
    return new Set(
      tabs
        .map((tab) => tab.id)
        .filter((id): id is number => typeof id === "number"),
    );
  } catch {
    return null;
  }
}

async function refreshBadge(record: PendingDraftsRecord): Promise<void> {
  await chrome.action.setBadgeText({
    text: badgeTextForCount(pendingDraftCount(record)),
  });
}

async function postDraft(draft: ApplicationDraft): Promise<PostResult> {
  // M11: key from local (fallback sync for pre-migration installs);
  // base from local first, sync fallback. Sync copies are best-effort
  // leftovers — local wins whenever both exist.
  const local = await chrome.storage.local.get(["apiKey", "apiBase"]);
  const synced =
    !local.apiKey || !local.apiBase
      ? await chrome.storage.sync.get(["apiKey", "apiBase"])
      : {};
  const apiKey = local.apiKey ?? synced.apiKey;
  const apiBaseRaw = local.apiBase ?? synced.apiBase;
  if (!apiKey || !apiBaseRaw) {
    return {
      ok: false,
      error:
        "Open the extension Settings page and enter your JobTailor API key and server URL first.",
    };
  }
  const apiBase = String(apiBaseRaw);
  if (!isValidApiBase(apiBase)) {
    return {
      ok: false,
      error:
        "Server URL must be https, or http only on localhost for development.",
    };
  }
  try {
    const res = await fetch(
      `${normalizeApiBase(apiBase)}/applications/from-extension`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": String(apiKey),
        },
        body: JSON.stringify(draft),
      },
    );
    const body = (await res.json().catch(() => null)) as {
      success?: boolean;
      error?: { message?: string };
      data?: { applicationCreated?: boolean; jobId?: string };
    } | null;
    if (!res.ok) {
      return {
        ok: false,
        error: body?.error?.message ?? `Server responded HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      alreadyTracked: body?.data?.applicationCreated === false,
      jobId: body?.data?.jobId,
    };
  } catch (err) {
    return { ok: false, error: `Could not reach the server: ${String(err)}` };
  }
}
