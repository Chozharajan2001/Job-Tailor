import { describe, it, expect } from "vitest";
import {
  canTransition,
  makeQueueItem,
  nextQueuedItem,
  transition,
} from "../src/utils/copilot-queue.js";

describe("copilot queue state machine (#14)", () => {
  it("allows the happy path queued -> opening -> filling -> attaching -> advancing -> stopped", () => {
    let item = makeQueueItem("https://example.com/job/1", "q1");
    for (const to of [
      "opening",
      "filling",
      "attaching",
      "advancing",
      "stopped",
    ] as const) {
      expect(canTransition(item.status, to)).toBe(true);
      item = transition(item, to);
      expect(item.status).toBe(to);
    }
  });

  it("rejects skipping steps and any transition out of terminal states", () => {
    const item = makeQueueItem("https://example.com/job/1", "q1");
    expect(() => transition(item, "stopped")).toThrow(
      /Invalid queue transition/,
    );
    expect(canTransition("stopped", "opening")).toBe(false);
    expect(canTransition("failed", "queued")).toBe(false);
    expect(canTransition("cancelled", "queued")).toBe(false);
  });

  it("allows failure and cancellation from working states", () => {
    expect(canTransition("opening", "failed")).toBe(true);
    expect(canTransition("filling", "cancelled")).toBe(true);
    expect(canTransition("advancing", "failed")).toBe(true);
  });

  it("nextQueuedItem picks the first queued item (sequential processing)", () => {
    const items = [
      {
        ...makeQueueItem("https://a.example/1", "q1"),
        status: "stopped" as const,
      },
      {
        ...makeQueueItem("https://a.example/2", "q2"),
        status: "failed" as const,
      },
      makeQueueItem("https://a.example/3", "q3"),
      makeQueueItem("https://a.example/4", "q4"),
    ];
    expect(nextQueuedItem(items)?.id).toBe("q3");
    expect(nextQueuedItem([])).toBeNull();
  });

  it("transition patches fields (tabId/jobId/error) immutably", () => {
    const item = makeQueueItem("https://a.example/1", "q1");
    const opened = transition(item, "opening", { tabId: 42 });
    expect(opened.tabId).toBe(42);
    expect(item.tabId).toBeUndefined();
    const failed = transition(opened, "failed", { error: "boom" });
    expect(failed.error).toBe("boom");
  });
});
