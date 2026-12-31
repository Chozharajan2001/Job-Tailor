/**
 * Copilot side panel (#14): capture, fill, attach, advance (never
 * submit), learn-from-edits, and the background-tab queue. Every
 * string from a page is rendered via textContent (never innerHTML).
 * Server calls go through the background worker (COPILOT / QUEUE
 * messages); the panel itself never holds the API key.
 */

interface CopilotBgResponse {
  ok: boolean;
  error?: string;
  data?: unknown;
  jobId?: string;
  alreadyTracked?: boolean;
  items?: Array<{ id: string; url: string; status: string; error?: string }>;
}

interface FillReport {
  filled?: Array<{ label: string; kind: string; value: string }>;
  skipped?: Array<{ label: string; kind: string; reason: string }>;
  openQuestions?: Array<{
    index: number;
    label: string;
    descriptor?: unknown;
  }>;
}

interface AnswerEntry {
  index: number;
  answer: string;
  label: string;
  descriptor?: unknown;
}

const root = document.getElementById("root");

// AUD-15 (audit 2026-12-31): the captured posting is bound to the tab
// (and URL) it was captured from. Attach/answer/learn only use its
// jobId while that same tab is active — a stale capture from another
// tab must never attach its resume to the current application.
interface CapturedPosting {
  jobId: string;
  tabId: number | undefined;
  url: string;
}
let captured: CapturedPosting | null = null;

async function capturedJobIdForActiveTab(): Promise<string | undefined> {
  if (!captured) return undefined;
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const active = tabs[0];
  if (!active || active.id !== captured.tabId) return undefined;
  return captured.jobId;
}

try {
  chrome.tabs?.onActivated?.addListener(({ tabId }) => {
    if (captured && captured.tabId !== tabId) captured = null;
  });
} catch {
  // Tab events unavailable in this context — the active-tab check in
  // capturedJobIdForActiveTab still guards every use.
}

void render();

function el(tag: string, text: string, className = ""): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(
  label: string,
  onClick: () => void,
  primary = false,
): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.textContent = label;
  if (primary) btn.className = "primary";
  btn.addEventListener("click", () => onClick());
  return btn;
}

async function activeTabId(): Promise<number | undefined> {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0]?.id;
}

async function toBackground(
  message: Record<string, unknown>,
): Promise<CopilotBgResponse> {
  return (await chrome.runtime.sendMessage(message)) as CopilotBgResponse;
}

async function toTab(
  message: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const tabId = await activeTabId();
  if (tabId === undefined) throw new Error("No active tab.");
  const response = (await chrome.tabs.sendMessage(tabId, message)) as
    | Record<string, unknown>
    | undefined;
  if (!response)
    throw new Error("Copilot content script is not available on this page.");
  return response;
}

async function render(): Promise<void> {
  if (!root) return;
  root.replaceChildren();

  const status = el("div", "", "muted");
  status.id = "status";
  const setStatus = (text: string, cls = ""): void => {
    status.textContent = text;
    status.className = cls || "muted";
  };

  // Capture
  root.append(el("h2", "Save posting"));
  root.append(
    button("Save this posting", () => void savePosting(setStatus), true),
    el(
      "div",
      "Reads the posting on this tab and saves it to JobTailor (no apply).",
      "muted",
    ),
  );

  // Fill + advance + attach
  root.append(el("h2", "Autofill this application"));
  root.append(
    button("Fill page", () => void fillPage(setStatus), true),
    button("Next step", () => void nextStep(setStatus)),
    button("Attach tailored resume", () => void attachResume(setStatus)),
    el(
      "div",
      "Fills from your profile + remembered answers, then stops before Submit for your review.",
      "muted",
    ),
  );

  // Learn from edits
  root.append(el("h2", "Remember my corrections"));
  root.append(
    button("Check edits to filled fields", () => void checkEdits(setStatus)),
    el(
      "div",
      "Fields you edited after filling — plus fields the copilot could not fill that you completed yourself — can be remembered for next time (sensitive fields are never stored) — only when you click Remember.",
      "muted",
    ),
  );

  // Queue
  root.append(el("h2", "Background queue"));
  const urlInput = document.createElement("input");
  urlInput.type = "text";
  urlInput.placeholder = "Posting URL to queue…";
  urlInput.setAttribute("aria-label", "Queue posting URL");
  const queueList = document.createElement("ul");
  const refreshQueue = async (): Promise<void> => {
    const res = await toBackground({ type: "QUEUE_GET" });
    queueList.replaceChildren(
      ...(res.items ?? []).map((item) => {
        const li = el(
          "li",
          `${item.status} — ${item.url}${item.error ? ` (${item.error})` : ""}`,
        );
        return li;
      }),
    );
    if ((res.items ?? []).length === 0)
      queueList.replaceChildren(el("li", "Queue is empty.", "muted"));
  };
  root.append(
    urlInput,
    button("Add URL to queue", () => {
      void toBackground({ type: "QUEUE_ADD", url: urlInput.value }).then(
        async (res) => {
          setStatus(
            res.ok ? "Added." : (res.error ?? "Could not add."),
            res.ok ? "ok" : "err",
          );
          urlInput.value = "";
          await refreshQueue();
        },
      );
    }),
    button("Add current tab", () => {
      void chrome.tabs
        .query({ active: true, currentWindow: true })
        .then(async (tabs) => {
          const url = tabs[0]?.url ?? "";
          const res = await toBackground({ type: "QUEUE_ADD", url });
          setStatus(
            res.ok
              ? "Current tab queued."
              : (res.error ?? "Could not queue current tab."),
            res.ok ? "ok" : "err",
          );
          await refreshQueue();
        });
    }),
    button(
      "Start queue",
      () => {
        void toBackground({ type: "QUEUE_START" }).then(() => {
          setStatus(
            "Queue started — jobs open in background tabs and stop before Submit for your review.",
          );
          void refreshQueue();
        });
      },
      true,
    ),
    button("Cancel queue", () => {
      void toBackground({ type: "QUEUE_CANCEL" }).then(
        () => void refreshQueue(),
      );
    }),
    queueList,
  );

  root.append(status);
  await refreshQueue();

  async function savePosting(
    setStatus: (t: string, c?: string) => void,
  ): Promise<void> {
    try {
      const tabs = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      const captureTabId = tabs[0]?.id;
      const captureUrl = tabs[0]?.url ?? "";
      const capture = await toTab({ type: "COPILOT_CAPTURE" });
      if (!capture.ok || !capture.draft) {
        setStatus("Could not read a posting on this page.", "err");
        return;
      }
      const res = await toBackground({
        type: "CAPTURE_SAVE",
        draft: capture.draft,
      });
      if (res.ok) {
        if (res.jobId) {
          captured = { jobId: res.jobId, tabId: captureTabId, url: captureUrl };
        }
        setStatus(
          res.alreadyTracked
            ? "Posting already saved."
            : "Posting saved to JobTailor.",
          "ok",
        );
      } else {
        setStatus(res.error ?? "Could not save the posting.", "err");
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err), "err");
    }
  }

  async function fillPage(
    setStatus: (t: string, c?: string) => void,
  ): Promise<void> {
    try {
      const profileRes = await toBackground({ type: "COPILOT_GET_PROFILE" });
      if (!profileRes.ok) {
        setStatus(profileRes.error ?? "Could not load your profile.", "err");
        return;
      }
      const fill = (await toTab({
        type: "COPILOT_FILL",
        profile: profileRes.data,
      })) as unknown as { ok: boolean } & FillReport;
      if (!fill.ok) {
        setStatus("Fill failed on this page.", "err");
        return;
      }
      // AUD-53: answer open questions in parallel instead of one
      // server round-trip at a time. The questions are independent
      // and each entry carries its own index/descriptor, so
      // completion order does not matter; Promise.all preserves
      // the openQuestions order in the result array regardless.
      // The answer_used audit event still fires once per answered
      // question, as that answer resolves.
      const answerJobId = await capturedJobIdForActiveTab();
      const answerEntries = await Promise.all(
        (fill.openQuestions ?? []).map(
          async (q): Promise<AnswerEntry | null> => {
            const answerRes = await toBackground({
              type: "COPILOT_ANSWER",
              question: q.label,
              jobId: answerJobId,
            });
            const data = answerRes.data as
              | { answer?: string; source?: string }
              | undefined;
            if (!answerRes.ok || !data?.answer) return null;
            await toBackground({
              type: "COPILOT_AUDIT",
              event: "answer_used",
              jobId: answerJobId,
              details: { label: q.label, source: data.source ?? "unknown" },
            });
            return {
              index: q.index,
              answer: data.answer,
              label: q.label,
              descriptor: q.descriptor,
            };
          },
        ),
      );
      const answers: AnswerEntry[] = answerEntries.filter(
        (entry): entry is AnswerEntry => entry !== null,
      );
      if (answers.length > 0) {
        await toTab({ type: "COPILOT_ANSWER_AND_FILL", answers });
      }
      const skippedNote = (fill.skipped ?? [])
        .map((s) => `${s.label}: ${s.reason}`)
        .join("; ");
      setStatus(
        `Filled ${(fill.filled ?? []).length} field(s) from your profile${answers.length ? ` + ${answers.length} answered` : ""}.${skippedNote ? ` Skipped: ${skippedNote}.` : ""}`,
        "ok",
      );
      await toBackground({ type: "COPILOT_AUDIT", event: "fill_completed" });
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err), "err");
    }
  }

  async function nextStep(
    setStatus: (t: string, c?: string) => void,
  ): Promise<void> {
    try {
      const res = await toTab({ type: "COPILOT_NEXT" });
      if (res.advanced) {
        setStatus("Advanced to the next step. Fill again, then Next.", "ok");
      } else if (res.stoppedBeforeSubmit || res.hasSubmit) {
        setStatus(
          "Stopped before Submit — review the application and submit it yourself when ready.",
          "warn",
        );
        await toBackground({
          type: "COPILOT_AUDIT",
          event: "stopped_before_submit",
        });
      } else {
        setStatus("No Next button found on this step.", "muted");
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err), "err");
    }
  }

  async function attachResume(
    setStatus: (t: string, c?: string) => void,
  ): Promise<void> {
    try {
      if (!captured) {
        setStatus(
          "Save the posting first so we know which job to tailor for.",
          "err",
        );
        return;
      }
      const attachJobId = await capturedJobIdForActiveTab();
      if (!attachJobId) {
        setStatus(
          "The saved posting belongs to a different tab. Switch back to that tab, or save the posting on this tab first.",
          "err",
        );
        return;
      }
      const pdf = await toBackground({
        type: "COPILOT_TAILORED_PDF",
        jobId: attachJobId,
      });
      if (!pdf.ok) {
        setStatus(pdf.error ?? "Could not fetch the tailored resume.", "err");
        return;
      }
      const data = pdf.data as { filename?: string; contentBase64?: string };
      const attached = await toTab({
        type: "COPILOT_ATTACH",
        filename: data.filename ?? "resume.pdf",
        contentBase64: data.contentBase64 ?? "",
      });
      setStatus(
        attached.attached
          ? `Attached ${data.filename ?? "resume.pdf"}.`
          : "No file input found on this page.",
        attached.attached ? "ok" : "err",
      );
      if (attached.attached) {
        await toBackground({
          type: "COPILOT_AUDIT",
          event: "resume_attached",
          jobId: attachJobId,
          details: { filename: data.filename ?? null },
        });
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err), "err");
    }
  }

  async function checkEdits(
    setStatus: (t: string, c?: string) => void,
  ): Promise<void> {
    try {
      const res = await toTab({ type: "COPILOT_DETECT_EDITS" });
      const edits = (res.edits ?? []) as Array<{
        label: string;
        question: string;
        value: string;
      }>;
      if (edits.length === 0) {
        setStatus("No edited fields detected since filling.", "muted");
        return;
      }
      root?.append(el("h2", "Edited fields — remember?"));
      for (const edit of edits) {
        const row = el("div", `${edit.label}: ${edit.value}`);
        row.append(
          button("Remember", () => {
            void (async () => {
              const learnJobId = await capturedJobIdForActiveTab();
              return toBackground({
                type: "COPILOT_LEARN",
                question: edit.question,
                answer: edit.value,
                jobId: learnJobId,
              });
            })().then((learnRes) => {
              setStatus(
                learnRes.ok
                  ? "Remembered — JobTailor will reuse it next time."
                  : (learnRes.error ?? "Could not remember that answer."),
                learnRes.ok ? "ok" : "err",
              );
            });
          }),
        );
        root?.append(row);
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err), "err");
    }
  }
}
