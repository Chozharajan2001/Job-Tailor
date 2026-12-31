import type { ApplicationDraft } from "../types.js";
import { isValidApiBase, normalizeApiBase } from "../utils/api-base.js";
import { createMutex } from "../utils/mutex.js";
import {
  makeQueueItem,
  nextQueuedItem,
  transition,
  type QueueItem,
} from "../utils/copilot-queue.js";

/**
 * Background copilot handlers (#14): the ONLY code paths that call
 * the JobTailor copilot endpoints. The API key never leaves this
 * worker (content scripts and the side panel message us instead).
 * The queue runner opens posting tabs sequentially, captures, fills,
 * attaches, advances to the review step, and STOPS — the tab stays
 * open for the human to submit.
 */
export interface CopilotResponse {
  ok: boolean;
  error?: string;
  data?: unknown;
  items?: QueueItem[];
  jobId?: string;
  alreadyTracked?: boolean;
}

export interface CopilotMessage {
  type: string;
  question?: string;
  jobId?: string;
  company?: string;
  answer?: string;
  scope?: string;
  scopeId?: string;
  url?: string;
  draft?: ApplicationDraft;
  event?: string;
  platform?: string;
  details?: Record<string, unknown>;
}

type PostDraftFn = (draft: ApplicationDraft) => Promise<{
  ok: boolean;
  error?: string;
  alreadyTracked?: boolean;
  jobId?: string;
}>;

async function loadApiSettings(): Promise<
  { apiKey: string; apiBase: string } | { error: string }
> {
  const local = await chrome.storage.local.get(["apiKey", "apiBase"]);
  const synced =
    !local.apiKey || !local.apiBase
      ? await chrome.storage.sync.get(["apiKey", "apiBase"])
      : {};
  const apiKey = local.apiKey ?? synced.apiKey;
  const apiBaseRaw = local.apiBase ?? synced.apiBase;
  if (!apiKey || !apiBaseRaw) {
    return {
      error:
        "Open the extension Settings page and enter your JobTailor API key and server URL first.",
    };
  }
  const apiBase = String(apiBaseRaw);
  if (!isValidApiBase(apiBase)) {
    return {
      error:
        "Server URL must be https, or http only on localhost for development.",
    };
  }
  return { apiKey: String(apiKey), apiBase: normalizeApiBase(apiBase) };
}

async function apiJson(
  method: "GET" | "POST",
  path: string,
  body?: unknown,
): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  const settings = await loadApiSettings();
  if ("error" in settings) return { ok: false, error: settings.error };
  try {
    const res = await fetch(`${settings.apiBase}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        "x-api-key": settings.apiKey,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = (await res.json().catch(() => null)) as {
      success?: boolean;
      data?: unknown;
      error?: { message?: string };
    } | null;
    if (!res.ok) {
      return {
        ok: false,
        error: payload?.error?.message ?? `Server responded HTTP ${res.status}`,
      };
    }
    return { ok: true, data: payload?.data };
  } catch (err) {
    return { ok: false, error: `Could not reach the server: ${String(err)}` };
  }
}

async function copilotEnabled(): Promise<boolean> {
  const data = await chrome.storage.sync.get(["copilotEnabled"]);
  return data.copilotEnabled !== false;
}

const COPILOT_DISABLED_ERROR =
  "Copilot autofill is disabled in extension Settings.";

/** AUD-13 (audit 2026-12-31): throw when the user turned the copilot
 * off (checked at queue start, before filling, and per advance). */
async function assertCopilotEnabled(): Promise<void> {
  if (!(await copilotEnabled())) throw new Error(COPILOT_DISABLED_ERROR);
}

async function audit(
  event: string,
  extra: {
    jobId?: string;
    platform?: string;
    details?: Record<string, unknown>;
  } = {},
): Promise<void> {
  await apiJson("POST", "/extension/audit", {
    event,
    jobId: extra.jobId,
    platform: extra.platform,
    details: extra.details ?? {},
  });
}

// --- Queue persistence -------------------------------------------------------

const QUEUE_KEY = "copilotQueue";

/**
 * AUD-32 (audit 2026-12-31): serializes every queue load-modify-save
 * (updateQueueItem, QUEUE_ADD, QUEUE_CANCEL). The lock is held only
 * for one load-modify-save and released before any tab/network
 * await in processQueueItem, so the long-running queue runner and
 * concurrent bookkeeping handlers can neither lost-update nor
 * deadlock. Not reentrant: never call it (or updateQueueItem) from
 * inside a locked callback. Plain loadQueue reads (QUEUE_GET,
 * QUEUE_START response, runQueue's next-item scan) stay unlocked -
 * a storage get is an atomic snapshot, not a mutation.
 */
const withQueueLock = createMutex();

async function loadQueue(): Promise<QueueItem[]> {
  const data = await chrome.storage.local.get([QUEUE_KEY]);
  const items = data[QUEUE_KEY];
  return Array.isArray(items) ? (items as QueueItem[]) : [];
}

async function saveQueue(items: QueueItem[]): Promise<void> {
  await chrome.storage.local.set({ [QUEUE_KEY]: items });
}

let queueRunning = false;
let queueCancelRequested = false;
let cachedProfile: unknown = null;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForTabComplete(tabId: number, timeoutMs = 30_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      reject(new Error("Timed out waiting for the posting page to load."));
    }, timeoutMs);
    const listener = (
      updatedTabId: number,
      info: { status?: string },
    ): void => {
      if (updatedTabId === tabId && info.status === "complete") {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function sendToTab(
  tabId: number,
  message: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const response = (await chrome.tabs.sendMessage(tabId, message)) as
    | Record<string, unknown>
    | undefined;
  if (!response) throw new Error("No response from the page content script.");
  return response;
}

async function updateQueueItem(
  id: string,
  update: (item: QueueItem) => QueueItem,
): Promise<QueueItem | null> {
  // One short locked transaction per update. processQueueItem calls
  // this sequentially with tab/network awaits in between, each call
  // acquiring and releasing the lock on its own.
  return withQueueLock(async () => {
    const items = await loadQueue();
    const index = items.findIndex((i) => i.id === id);
    if (index < 0) return null;
    items[index] = update(items[index]);
    await saveQueue(items);
    return items[index];
  });
}

async function processQueueItem(
  item: QueueItem,
  postDraft: PostDraftFn,
): Promise<void> {
  const id = item.id;
  const checkCancelled = async (): Promise<boolean> => {
    if (queueCancelRequested) {
      await updateQueueItem(id, (cur) =>
        cur.status === "queued" || cur.status === "opening"
          ? transition(cur, "cancelled")
          : cur,
      );
      return true;
    }
    return false;
  };

  if (await checkCancelled()) return;
  await assertCopilotEnabled();
  await updateQueueItem(id, (cur) => transition(cur, "opening"));
  await audit("queue_started", { details: { url: item.url } });

  const tab = await chrome.tabs.create({ url: item.url, active: false });
  const tabId = tab.id;
  if (tabId === undefined)
    throw new Error("Could not open a tab for this job.");
  await updateQueueItem(id, (cur) => ({ ...cur, tabId }));
  await waitForTabComplete(tabId);
  if (await checkCancelled()) return;
  await updateQueueItem(id, (cur) => transition(cur, "filling"));
  await delay(600);

  // Capture -> saved job (gives us the jobId for resume attach).
  let jobId = item.jobId;
  try {
    const capture = await sendToTab(tabId, { type: "COPILOT_CAPTURE" });
    const draft = capture.draft as ApplicationDraft | null;
    if (draft) {
      const saved = await postDraft({ ...draft, intent: "saved" });
      if (saved.ok && saved.jobId) {
        jobId = saved.jobId;
        await updateQueueItem(id, (cur) => ({ ...cur, jobId }));
        await audit("capture_saved", { jobId, platform: draft.platform });
      }
    }
  } catch {
    // Capture is best-effort in the queue; fill/attach still proceed.
  }
  if (await checkCancelled()) return;

  if (!cachedProfile) {
    const profileRes = await apiJson("GET", "/extension/autofill-profile");
    if (!profileRes.ok) {
      throw new Error(
        profileRes.error ?? "Could not load your autofill profile.",
      );
    }
    cachedProfile = profileRes.data;
  }
  await assertCopilotEnabled();
  await audit("fill_started", { jobId });
  const fillRes = await sendToTab(tabId, {
    type: "COPILOT_FILL",
    profile: cachedProfile,
  });
  if (!fillRes.ok) throw new Error(String(fillRes.error ?? "Fill failed."));
  await audit("fill_completed", { jobId });

  await assertCopilotEnabled();
  await updateQueueItem(id, (cur) => transition(cur, "attaching"));
  if (jobId) {
    const pdf = await apiJson("POST", "/extension/tailored-resume", { jobId });
    if (pdf.ok) {
      const data = pdf.data as { filename?: string; contentBase64?: string };
      if (data.filename && data.contentBase64) {
        const attached = await sendToTab(tabId, {
          type: "COPILOT_ATTACH",
          filename: data.filename,
          contentBase64: data.contentBase64,
        });
        if (attached.attached) {
          await audit("resume_attached", {
            jobId,
            details: { filename: data.filename },
          });
        }
      }
    }
  }

  await updateQueueItem(id, (cur) => transition(cur, "advancing"));
  for (let step = 0; step < 6; step += 1) {
    if (await checkCancelled()) return;
    await assertCopilotEnabled();
    const next = await sendToTab(tabId, { type: "COPILOT_NEXT" });
    if (next.advanced) {
      await audit("next_click", { jobId, details: { step: step + 1 } });
      // AUD-01: a submit control visible on the new step means this is
      // the final/review step — stop here for the human, do not keep
      // clicking Next into it.
      if (next.hasSubmit || next.stoppedBeforeSubmit) break;
      await delay(1400);
      continue;
    }
    break;
  }

  await updateQueueItem(id, (cur) => transition(cur, "stopped"));
  await audit("stopped_before_submit", { jobId });
  await audit("queue_job_done", { jobId });
}

async function runQueue(postDraft: PostDraftFn): Promise<void> {
  if (queueRunning) return;
  queueRunning = true;
  queueCancelRequested = false;
  try {
    for (;;) {
      const items = await loadQueue();
      const next = nextQueuedItem(items);
      if (!next) break;
      try {
        await processQueueItem(next, postDraft);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await updateQueueItem(next.id, (cur) =>
          cur.status === "opening" ||
          cur.status === "filling" ||
          cur.status === "attaching" ||
          cur.status === "advancing"
            ? transition(cur, "failed", { error: message })
            : { ...cur, status: "failed", error: message },
        );
        await audit("queue_job_failed", {
          details: { url: next.url, error: message },
        });
      }
      if (queueCancelRequested) break;
    }
  } finally {
    queueRunning = false;
  }
}

// --- Message entry point --------------------------------------------------------

// AUD-13: message types that perform autofill automation. Manual
// capture-save and queue bookkeeping stay available while disabled.
const COPILOT_GATED_TYPES = new Set([
  "COPILOT_GET_PROFILE",
  "COPILOT_ANSWER",
  "COPILOT_TAILORED_PDF",
  "COPILOT_LEARN",
  "QUEUE_START",
]);

export async function handleCopilotMessage(
  msg: CopilotMessage,
  postDraft: PostDraftFn,
): Promise<CopilotResponse> {
  if (COPILOT_GATED_TYPES.has(msg.type) && !(await copilotEnabled())) {
    return { ok: false, error: COPILOT_DISABLED_ERROR };
  }
  switch (msg.type) {
    case "COPILOT_GET_PROFILE": {
      if (!(await copilotEnabled())) {
        return {
          ok: false,
          error: "Copilot autofill is disabled in extension Settings.",
        };
      }
      const res = await apiJson("GET", "/extension/autofill-profile");
      return { ok: res.ok, error: res.error, data: res.data };
    }
    case "COPILOT_ANSWER": {
      const res = await apiJson("POST", "/extension/ai-answer", {
        question: msg.question ?? "",
        jobId: msg.jobId,
        company: msg.company,
      });
      return { ok: res.ok, error: res.error, data: res.data };
    }
    case "COPILOT_TAILORED_PDF": {
      const res = await apiJson("POST", "/extension/tailored-resume", {
        jobId: msg.jobId ?? "",
      });
      return { ok: res.ok, error: res.error, data: res.data };
    }
    case "COPILOT_LEARN": {
      const res = await apiJson("POST", "/extension/answers", {
        question: msg.question ?? "",
        answer: msg.answer ?? "",
        scope: msg.scope ?? "global",
        scopeId: msg.scopeId,
        source: "correction",
      });
      if (res.ok) await audit("answer_learned", { jobId: msg.jobId });
      return { ok: res.ok, error: res.error, data: res.data };
    }
    case "COPILOT_AUDIT": {
      if (msg.event) {
        await audit(msg.event, {
          jobId: msg.jobId,
          platform: msg.platform,
          details: msg.details ?? {},
        });
      }
      return { ok: true };
    }
    case "CAPTURE_SAVE": {
      if (!msg.draft)
        return { ok: false, error: "No captured posting to save." };
      const result = await postDraft({ ...msg.draft, intent: "saved" });
      return {
        ok: result.ok,
        error: result.error,
        alreadyTracked: result.alreadyTracked,
        jobId: result.jobId,
      };
    }
    case "QUEUE_ADD": {
      const url = msg.url?.trim() ?? "";
      if (!/^https?:\/\//i.test(url)) {
        return { ok: false, error: "Enter a valid posting URL." };
      }
      const items = await withQueueLock(async () => {
        const current = await loadQueue();
        current.push(
          makeQueueItem(
            url,
            `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          ),
        );
        await saveQueue(current);
        return current;
      });
      return { ok: true, items };
    }
    case "QUEUE_GET": {
      return { ok: true, items: await loadQueue() };
    }
    case "QUEUE_START": {
      // runQueue never holds the lock across processing: it only
      // takes it per updateQueueItem call, so this unlocked snapshot
      // read (and concurrent QUEUE_ADD/CANCEL) still proceed.
      void runQueue(postDraft);
      return { ok: true, items: await loadQueue() };
    }
    case "QUEUE_CANCEL": {
      queueCancelRequested = true;
      const updated = await withQueueLock(async () => {
        const items = await loadQueue();
        const nextItems = items.map((item) =>
          item.status === "queued" ? transition(item, "cancelled") : item,
        );
        await saveQueue(nextItems);
        return nextItems;
      });
      return { ok: true, items: updated };
    }
    default:
      return { ok: false, error: `Unknown copilot message ${msg.type}` };
  }
}
