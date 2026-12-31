import type { ApplicationDraft } from "../types.js";
import { handleCopilotMessage } from "./copilot.js";
import { isValidApiBase, normalizeApiBase } from "../utils/api-base.js";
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
  let record = await loadDrafts();
  record = addPendingDraft(record, draft, tabId);
  record = await pruneClosedTabs(record);
  record = await saveDrafts(record);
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
      const next = await saveDrafts(removePendingDraft(record, tabId));
      await refreshBadge(next);
    }
  }
}

async function confirmPending(
  tabId: number | undefined,
  fallbackDraft: ApplicationDraft | undefined,
): Promise<PostResult> {
  const record = await loadDrafts();
  const entry = pickDraftForTab(record, tabId);
  const draft = entry?.draft ?? fallbackDraft;
  if (!draft) {
    return { ok: false, error: "No pending application found to add." };
  }
  const result = await postDraft(draft);
  if (result.ok) {
    const next = await saveDrafts(removePendingDraft(record, entry?.tabId));
    await refreshBadge(next);
  }
  return result;
}

async function dismissPending(tabId: number | undefined): Promise<void> {
  const record = await loadDrafts();
  const next = await saveDrafts(removePendingDraft(record, tabId));
  await refreshBadge(next);
}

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
 * Drop drafts whose tab is gone. Uses tabs.query ids only (no "tabs"
 * permission: tab ids are exposed without it; url/title are not read).
 * Any failure to list tabs skips pruning rather than losing drafts.
 */
async function pruneClosedTabs(
  record: PendingDraftsRecord,
): Promise<PendingDraftsRecord> {
  try {
    const tabs = await chrome.tabs.query({});
    const openIds = new Set(
      tabs
        .map((tab) => tab.id)
        .filter((id): id is number => typeof id === "number"),
    );
    return prunePendingDrafts(record, openIds);
  } catch {
    return record;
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
