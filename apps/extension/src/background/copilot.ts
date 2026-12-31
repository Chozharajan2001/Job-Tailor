import type { ApplicationDraft } from "../types.js";
import { isValidApiBase, normalizeApiBase } from "../utils/api-base.js";
import { createMutex } from "../utils/mutex.js";
import {
  makeQueueItem,
  nextQueuedItem,
  transition,
  type QueueItem,
  type QueueItemStatus,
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

/** AUD-17: visible failure for items stranded mid-flight when the
 * MV3 worker restarts (in-memory queueRunning is lost, persisted
 * items in opening/filling/attaching/advancing would otherwise be
 * stuck forever: nextQueuedItem only picks "queued"). Reconciliation
 * marks them failed instead of silently auto-requeueing, so there
 * are no surprise retry loops; the user re-queues explicitly. */
export const QUEUE_ITEM_INTERRUPTED_ERROR =
  "Interrupted (extension restarted) \u2014 re-queue to retry";

const INTERRUPTED_STATUSES: readonly QueueItemStatus[] = [
  "opening",
  "filling",
  "attaching",
  "advancing",
];

/**
 * Runs inside the queue mutex (AUD-32): one load-modify-save
 * transaction, so a concurrent QUEUE_ADD / QUEUE_CANCEL cannot be
 * lost-updated against reconciliation. Only call at a fresh
 * runQueue start, never while this worker is already processing
 * an item (that item legitimately sits in a working status).
 */
export async function reconcileInterruptedQueueItems(): Promise<QueueItem[]> {
  return withQueueLock(async () => {
    const items = await loadQueue();
    let changed = false;
    const reconciled = items.map((item) => {
      if (INTERRUPTED_STATUSES.includes(item.status)) {
        changed = true;
        return transition(item, "failed", {
          error: QUEUE_ITEM_INTERRUPTED_ERROR,
        });
      }
      return item;
    });
    if (changed) await saveQueue(reconciled);
    return reconciled;
  });
}

let queueRunning = false;
let queueCancelRequested = false;
let cachedProfile: unknown = null;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * AUD-17: poll-first tab-load wait. The tab is created BEFORE this
 * is called, so a fast load can complete before the onUpdated
 * listener is ever attached and a listener-only wait would hang
 * until the 30s timeout (false failure). Poll chrome.tabs.get
 * first / right after attaching the listener (which stays as the
 * fallback for the normal loading case); a tabs.get throw means
 * the tab was closed mid-load and rejects with a clear error.
 */
export async function waitForTabComplete(
  tabId: number,
  timeoutMs = 30_000,
): Promise<void> {
  const closedError = (err: unknown): Error =>
    new Error(
      "Posting tab was closed before it finished loading: " +
        (err instanceof Error ? err.message : String(err)),
    );
  const pollComplete = async (): Promise<boolean> => {
    const tab = await chrome.tabs.get(tabId);
    return tab.status === "complete";
  };
  if (typeof chrome.tabs.get === "function") {
    try {
      if (await pollComplete()) return;
    } catch (err) {
      throw closedError(err);
    }
  }
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (): void => {
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
    };
    const listener = (
      updatedTabId: number,
      info: { status?: string },
    ): void => {
      if (updatedTabId === tabId && info.status === "complete" && !settled) {
        finish();
        resolve();
      }
    };
    timer = setTimeout(() => {
      if (settled) return;
      finish();
      reject(new Error("Timed out waiting for the posting page to load."));
    }, timeoutMs);
    chrome.tabs.onUpdated.addListener(listener);
    if (typeof chrome.tabs.get === "function") {
      void (async (): Promise<void> => {
        try {
          if ((await pollComplete()) && !settled) {
            finish();
            resolve();
          }
        } catch (err) {
          if (!settled) {
            finish();
            reject(closedError(err));
          }
        }
      })();
    }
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

/**
 * AUD-17: advance loop with refill per step. Before each
 * COPILOT_NEXT, re-send COPILOT_FILL with the cached profile: the
 * content handler fills only empty fields by default, so fields
 * appearing on later steps get populated without overwriting
 * earlier entries. The FILL response shape
 * ({ ok, filled, skipped, openQuestions, unfilledLearnable })
 * carries no hasSubmit flag, so the Batch A (AUD-01) break stays
 * driven by the NEXT response: after advancing, a submit control
 * on the new step (hasSubmit / stoppedBeforeSubmit) means stop
 * for the human. Returns true when cancellation was requested
 * (the caller then returns without marking the item stopped).
 */
export interface AdvanceWithRefillDeps {
  sendToTabFn?: (
    tabId: number,
    message: Record<string, unknown>,
  ) => Promise<Record<string, unknown>>;
  isCancelled?: () => Promise<boolean>;
  assertEnabled?: () => Promise<void>;
  auditFn?: (
    event: string,
    extra?: { jobId?: string; details?: Record<string, unknown> },
  ) => Promise<void>;
  delayFn?: (ms: number) => Promise<void>;
  maxSteps?: number;
}

export async function advanceWithRefill(
  tabId: number,
  jobId: string | undefined,
  profile: unknown,
  deps: AdvanceWithRefillDeps = {},
): Promise<boolean> {
  const send = deps.sendToTabFn ?? sendToTab;
  const isCancelled = deps.isCancelled ?? (async (): Promise<boolean> => false);
  const assertEnabled = deps.assertEnabled ?? assertCopilotEnabled;
  const doAudit = deps.auditFn ?? audit;
  const wait = deps.delayFn ?? delay;
  const maxSteps = deps.maxSteps ?? 6;
  for (let step = 0; step < maxSteps; step += 1) {
    if (await isCancelled()) return true;
    await assertEnabled();
    const fill = await send(tabId, { type: "COPILOT_FILL", profile });
    if (!fill.ok) throw new Error(String(fill.error ?? "Fill failed."));
    const next = await send(tabId, { type: "COPILOT_NEXT" });
    if (next.advanced) {
      await doAudit("next_click", { jobId, details: { step: step + 1 } });
      // AUD-01: a submit control visible on the new step means this
      // is the final/review step - stop here for the human, do not
      // keep clicking Next into it.
      if (next.hasSubmit || next.stoppedBeforeSubmit) break;
      await wait(1400);
      continue;
    }
    break;
  }
  return false;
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
  // AUD-17: attach stays single-shot here, after the first fill and
  // before the advance loop. File inputs usually live on the first
  // step, and re-attaching per step could re-attach the same file
  // for no benefit; the per-step refill in advanceWithRefill is
  // text fields only.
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
  const cancelled = await advanceWithRefill(tabId, jobId, cachedProfile, {
    isCancelled: checkCancelled,
  });
  if (cancelled) return;

  await updateQueueItem(id, (cur) => transition(cur, "stopped"));
  await audit("stopped_before_submit", { jobId });
  await audit("queue_job_done", { jobId });
}

async function runQueue(postDraft: PostDraftFn): Promise<void> {
  if (queueRunning) return;
  queueRunning = true;
  queueCancelRequested = false;
  try {
    // AUD-17: a fresh start means any persisted item still in a
    // working status was stranded by a previous worker lifetime;
    // fail it visibly (inside the queue mutex) instead of leaving
    // it stuck where nextQueuedItem would never pick it again.
    await reconcileInterruptedQueueItems();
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
