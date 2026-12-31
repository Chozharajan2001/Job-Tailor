import { describe, it, expect, vi, beforeEach } from "vitest";
import { handleCopilotMessage } from "../src/background/copilot.js";
import type { ApplicationDraft } from "../src/types.js";

// AUD-13 (audit 2026-12-31): the copilot-disabled toggle must gate
// answer/tailored-pdf/learn/queue-start, not just profile fetch.

const postDraft = vi.fn(async (draft: ApplicationDraft) => {
  void draft;
  return { ok: true, jobId: "job-1" };
});

function stubChrome(copilotEnabled: boolean): void {
  vi.stubGlobal("chrome", {
    storage: {
      sync: {
        get: vi.fn(async () => ({ copilotEnabled })),
      },
      local: {
        get: vi.fn(async () => ({})),
        set: vi.fn(async () => undefined),
      },
    },
    tabs: {
      create: vi.fn(async () => ({ id: 7 })),
      sendMessage: vi.fn(async () => ({})),
      onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  });
}

beforeEach(() => {
  postDraft.mockClear();
  vi.unstubAllGlobals();
});

describe("copilot toggle enforcement (AUD-13)", () => {
  it("blocks gated message types when disabled", async () => {
    stubChrome(false);
    for (const msg of [
      { type: "COPILOT_GET_PROFILE" },
      { type: "COPILOT_ANSWER", question: "Why us?" },
      { type: "COPILOT_TAILORED_PDF", jobId: "job-1" },
      { type: "COPILOT_LEARN", question: "q", answer: "a" },
      { type: "QUEUE_START" },
    ]) {
      const res = await handleCopilotMessage(msg, postDraft);
      expect(res.ok).toBe(false);
      expect(res.error).toContain("disabled");
    }
  });

  it("still allows manual capture-save while disabled", async () => {
    stubChrome(false);
    const draft: ApplicationDraft = {
      platform: "greenhouse",
      sourceUrl: "https://boards.greenhouse.io/acme/jobs/1",
      companyName: "Acme",
      jobTitle: "Engineer",
      jdRawText: "Build things.",
      detectedAt: "2026-12-31T00:00:00.000Z",
    };
    const res = await handleCopilotMessage(
      { type: "CAPTURE_SAVE", draft },
      postDraft,
    );
    expect(res.ok).toBe(true);
    expect(postDraft).toHaveBeenCalledTimes(1);
  });
});
