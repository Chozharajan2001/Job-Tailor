import type { ApplicationDraft } from "../types.js";
import {
  badgeTextForCount,
  mergeLegacyPendingDraft,
  pendingDraftCount,
  pickDraftForTab,
  prunePendingDrafts,
  type PendingDraftsRecord,
} from "../utils/pending-drafts.js";

/**
 * Popup: shows the detected application and the user's decision buttons.
 * Every string from the page is rendered via textContent — never innerHTML —
 * so hostile job-page content cannot mark up this popup.
 */

const root = document.getElementById("root");

void render();

async function render(): Promise<void> {
  if (!root) return;
  const draftAndTab = await loadPopupDraft();
  const { draft, activeTabId } = draftAndTab;

  if (!draft) {
    root.textContent = "No application detected on this tab yet.";
    return;
  }

  root.replaceChildren(
    el("div", "title", draft.jobTitle),
    el("div", "company", `${draft.companyName} · ${draft.platform}`),
    el("div", "url", draft.sourceUrl),
    el("div", "row", ""),
  );

  const addBtn = buttonEl("add", "Add to JobTailor");
  const skipBtn = buttonEl("skip", "Skip");
  const result = el("div", "", "");
  result.id = "result";

  addBtn.addEventListener("click", () => void doAdd());
  skipBtn.addEventListener("click", () => {
    void chrome.runtime
      .sendMessage({ type: "DISMISS", tabId: activeTabId })
      .then(() => render());
  });

  root.append(addBtn, skipBtn, result);

  async function doAdd(): Promise<void> {
    addBtn.disabled = true;
    skipBtn.disabled = true;
    result.textContent = "Adding…";
    const response = (await chrome.runtime.sendMessage({
      type: "USER_CONFIRMED_ADD",
      tabId: activeTabId,
      draft,
    })) as PostResult | undefined;
    if (response?.ok) {
      result.className = "ok";
      result.textContent = response.alreadyTracked
        ? "Already tracked — nothing duplicated."
        : "Added to your tracker ✓";
      addBtn.style.display = "none";
      skipBtn.style.display = "none";
    } else {
      result.className = "err";
      result.textContent = response?.error ?? "Unknown error";
      addBtn.disabled = false;
      skipBtn.disabled = false;
    }
  }
}

/**
 * Resolve this popup's draft: the active tab's pending entry first,
 * most recent overall as fallback (legacy single-slot drafts migrate
 * in via mergeLegacyPendingDraft). Closed-tab entries are pruned and
 * the badge refreshed so counts never strand drafts from dead tabs.
 */
async function loadPopupDraft(): Promise<{
  draft: ApplicationDraft | undefined;
  activeTabId: number | undefined;
}> {
  const activeTabId = await chrome.tabs
    .query({ active: true, currentWindow: true })
    .then((tabs) => tabs[0]?.id)
    .catch(() => undefined);

  const stored = await chrome.storage.local.get([
    "pendingDrafts",
    "pendingDraft",
  ]);
  let record = mergeLegacyPendingDraft(
    (stored.pendingDrafts ?? {}) as PendingDraftsRecord,
    stored.pendingDraft as ApplicationDraft | undefined,
  );

  try {
    const tabs = await chrome.tabs.query({});
    const openIds = new Set(
      tabs
        .map((tab) => tab.id)
        .filter((id): id is number => typeof id === "number"),
    );
    record = prunePendingDrafts(record, openIds);
  } catch {
    // Pruning is best-effort; composition below still works unpruned.
  }

  await chrome.storage.local.set({ pendingDrafts: record });
  await chrome.storage.local.remove("pendingDraft");
  void chrome.action.setBadgeText({
    text: badgeTextForCount(pendingDraftCount(record)),
  });

  return { draft: pickDraftForTab(record, activeTabId)?.draft, activeTabId };
}

interface PostResult {
  ok: boolean;
  error?: string;
  alreadyTracked?: boolean;
}

function el(tag: string, className: string, text: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function buttonEl(id: string, text: string): HTMLButtonElement {
  const node = document.createElement("button");
  node.id = id;
  node.textContent = text;
  return node;
}
