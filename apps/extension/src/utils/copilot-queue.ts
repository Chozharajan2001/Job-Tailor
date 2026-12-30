/**
 * Copilot queue state machine (#14) - pure transitions, storage and
 * chrome.tabs live in the background worker. Sequential by design:
 * one job at a time, failure of one job never blocks the rest, and
 * cancel-all is always available. "stopped" is the success terminal
 * state for the copilot: the tab sits at the review step for the
 * human to submit.
 */
export type QueueItemStatus =
  | "queued"
  | "opening"
  | "filling"
  | "attaching"
  | "advancing"
  | "stopped"
  | "failed"
  | "cancelled";

export interface QueueItem {
  id: string;
  url: string;
  jobId?: string;
  tabId?: number;
  status: QueueItemStatus;
  error?: string;
}

const TRANSITIONS: Record<QueueItemStatus, QueueItemStatus[]> = {
  queued: ["opening", "cancelled"],
  opening: ["filling", "failed", "cancelled"],
  filling: ["attaching", "advancing", "failed", "cancelled"],
  attaching: ["advancing", "failed", "cancelled"],
  advancing: ["stopped", "failed", "cancelled"],
  stopped: [],
  failed: [],
  cancelled: [],
};

export function canTransition(
  from: QueueItemStatus,
  to: QueueItemStatus,
): boolean {
  return TRANSITIONS[from].includes(to);
}

export function transition(
  item: QueueItem,
  to: QueueItemStatus,
  patch: Partial<QueueItem> = {},
): QueueItem {
  if (!canTransition(item.status, to)) {
    throw new Error(`Invalid queue transition ${item.status} -> ${to}`);
  }
  return { ...item, ...patch, status: to };
}

export function nextQueuedItem(items: QueueItem[]): QueueItem | null {
  return items.find((i) => i.status === "queued") ?? null;
}

export function isTerminal(status: QueueItemStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

export function makeQueueItem(url: string, id: string): QueueItem {
  return { id, url, status: "queued" };
}
