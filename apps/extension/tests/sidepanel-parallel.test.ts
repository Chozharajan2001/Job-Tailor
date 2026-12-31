import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// AUD-53 (audit 2026-12-31): sidepanel fill answers open questions
// in parallel (Promise.all) instead of sequentially, still firing
// one answer_used audit per answered question and dropping failed
// answers from the COPILOT_ANSWER_AND_FILL payload. Concurrency is
// proven by tracking in-flight COPILOT_ANSWER round-trips; the fake
// answers complete in reverse question order on purpose.

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface CapturedAnswer {
  index: number;
  answer: string;
  label: string;
}

let answerInFlight = 0;
let maxAnswerInFlight = 0;
let failQuestion: string | null;
let auditMessages: Array<Record<string, unknown>>;
let answerAndFillAnswers: CapturedAnswer[] | null;

function stubChrome(): void {
  answerInFlight = 0;
  maxAnswerInFlight = 0;
  failQuestion = null;
  auditMessages = [];
  answerAndFillAnswers = null;
  vi.stubGlobal("chrome", {
    tabs: {
      query: vi.fn(async () => [{ id: 5, url: "https://example.com/job/1" }]),
      sendMessage: vi.fn(
        async (_tabId: number, message: Record<string, unknown>) => {
          const type = String(message.type);
          if (type === "COPILOT_FILL") {
            return {
              ok: true,
              filled: [],
              skipped: [],
              openQuestions: [
                { index: 0, label: "Q1" },
                { index: 1, label: "Q2" },
                { index: 2, label: "Q3" },
              ],
            };
          }
          if (type === "COPILOT_ANSWER_AND_FILL") {
            answerAndFillAnswers = message.answers as CapturedAnswer[];
            return { ok: true, filledCount: 3 };
          }
          return { ok: true };
        },
      ),
      onActivated: { addListener: vi.fn() },
    },
    runtime: {
      sendMessage: vi.fn(async (message: Record<string, unknown>) => {
        const type = String(message.type);
        if (type === "QUEUE_GET") return { ok: true, items: [] };
        if (type === "COPILOT_GET_PROFILE") return { ok: true, data: {} };
        if (type === "COPILOT_AUDIT") {
          auditMessages.push(message);
          return { ok: true };
        }
        if (type === "COPILOT_ANSWER") {
          const question = String(message.question);
          answerInFlight += 1;
          maxAnswerInFlight = Math.max(maxAnswerInFlight, answerInFlight);
          try {
            const waitMs = question === "Q1" ? 30 : question === "Q2" ? 20 : 10;
            await delay(waitMs);
            if (question === failQuestion) {
              return { ok: false, error: "no answer" };
            }
            return {
              ok: true,
              data: { answer: `answer-${question}`, source: "test" },
            };
          } finally {
            answerInFlight -= 1;
          }
        }
        return { ok: true };
      }),
    },
  });
}

function findButton(label: string): HTMLButtonElement | undefined {
  return Array.from(document.querySelectorAll("button")).find(
    (b) => b.textContent === label,
  );
}

async function renderAndFill(): Promise<void> {
  // @ts-expect-error: sidepanel.ts is a script entry (no exports)
  await import("../src/sidepanel/sidepanel.js");
  await vi.waitFor(
    () => {
      expect(findButton("Fill page")).toBeTruthy();
    },
    { timeout: 3_000, interval: 10 },
  );
  findButton("Fill page")?.click();
  await vi.waitFor(
    () => {
      expect(answerAndFillAnswers).not.toBeNull();
    },
    { timeout: 3_000, interval: 10 },
  );
}

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
  document.body.innerHTML = '<div id="root"></div>';
  stubChrome();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("sidepanel parallel answers (AUD-53)", () => {
  it("answers all open questions concurrently, audits each, preserves order", async () => {
    await renderAndFill();
    expect(maxAnswerInFlight).toBe(3);
    expect(answerAndFillAnswers?.map((a) => a.index)).toEqual([0, 1, 2]);
    expect(answerAndFillAnswers?.map((a) => a.answer)).toEqual([
      "answer-Q1",
      "answer-Q2",
      "answer-Q3",
    ]);
    const used = auditMessages.filter((m) => m.event === "answer_used");
    expect(used).toHaveLength(3);
    expect(
      used.map((m) => (m.details as { label: string }).label).sort(),
    ).toEqual(["Q1", "Q2", "Q3"]);
    await vi.waitFor(
      () => {
        expect(document.getElementById("status")?.textContent).toContain(
          "Filled 0 field(s) from your profile + 3 answered",
        );
      },
      { timeout: 3_000, interval: 10 },
    );
  }, 15_000);

  it("drops a failed answer but still fills and audits the rest", async () => {
    failQuestion = "Q2";
    await renderAndFill();
    expect(maxAnswerInFlight).toBeGreaterThan(1);
    expect(answerAndFillAnswers?.map((a) => a.label)).toEqual(["Q1", "Q3"]);
    const used = auditMessages.filter((m) => m.event === "answer_used");
    expect(used).toHaveLength(2);
    await vi.waitFor(
      () => {
        expect(document.getElementById("status")?.textContent).toContain(
          "+ 2 answered",
        );
      },
      { timeout: 3_000, interval: 10 },
    );
  }, 15_000);
});
