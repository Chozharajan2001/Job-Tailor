import { detectCapturePlatform, detectPlatform } from "../platform-registry.js";
import type { PlatformConfig } from "../types.js";
import {
  advanceStep,
  attachPdfToFileInput,
  collectFields,
  fillElement,
  fillFromProfile,
  hasSubmitButton,
} from "../autofill/filler.js";
import { classifyField, type AutofillProfileLike } from "../autofill/mapper.js";

/**
 * Content script entry.
 *
 * Auto-track (existing): on the 4 ATS platforms, watches for the
 * application-submission confirmation and messages the background
 * worker with the extracted draft — once per tab.
 *
 * Copilot (#14): on ATS + capture platforms, answers side-panel /
 * background messages to fill forms, advance steps (never submit),
 * attach the tailored resume, detect user edits for learn-on-
 * correction, and capture postings. This script never touches the
 * network and never executes page JS; the background worker holds
 * the API key and performs every server call.
 */
const platform = detectPlatform(location.href);
const capturePlatform = detectCapturePlatform(location.href);
if (platform) {
  void init(platform);
  registerCopilotHandlers(platform);
} else if (capturePlatform) {
  registerCopilotHandlers(null);
}

interface FilledRecord {
  label: string;
  value: string;
  index: number;
}
let lastFilled: FilledRecord[] = [];
let lastUnfilled: Array<{ index: number; label: string; kind: string }> = [];

async function init(config: PlatformConfig): Promise<void> {
  if (!(await isPlatformEnabled(config.id))) return;

  let sent = false;

  function check(): void {
    if (sent) return;
    const ctx = { url: location.href, document };
    if (!config.detector.isApplicationSubmitted(ctx)) return;
    try {
      const draft = config.extractor.extract(ctx);
      sent = true;
      observer.disconnect();
      chrome.runtime.sendMessage({ type: "DETECTED", draft }).catch(() => {
        /* extension reloaded — user refreshes the page */
      });
    } catch (err) {
      console.warn("JobTailor extract failed:", err);
    }
  }

  const observer = new MutationObserver(() => check());
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  // Workday and Ashby are SPAs — submit is a client-side navigation.
  window.addEventListener("popstate", check);
  window.addEventListener("hashchange", check);
  check(); // already on a thank-you page (e.g. mid-page reload)
}

function isPlatformEnabled(id: PlatformConfig["id"]): Promise<boolean> {
  return new Promise((resolve) => {
    chrome.storage.sync.get(["enabledPlatforms"], (data) => {
      const map = (data.enabledPlatforms ?? {}) as Record<string, boolean>;
      resolve(map[id] !== false); // default: enabled
    });
  });
}

interface CopilotMessage {
  type: string;
  profile?: AutofillProfileLike;
  overwrite?: boolean;
  answers?: Array<{ index: number; answer: string }>;
  filename?: string;
  contentBase64?: string;
}

function registerCopilotHandlers(config: PlatformConfig | null): void {
  chrome.runtime.onMessage.addListener(
    (msg: CopilotMessage, _sender, sendResponse) => {
      void (async () => {
        try {
          switch (msg.type) {
            case "COPILOT_FILL": {
              const report = fillFromProfile(document, msg.profile ?? {}, {
                overwrite: msg.overwrite ?? false,
              });
              lastFilled = report.filled.map((f) => ({
                label: f.label,
                value: f.value,
                index: report.fields.findIndex(
                  (c) =>
                    (c.element as HTMLInputElement).value === f.value &&
                    c.label === f.label,
                ),
              }));
              lastUnfilled = report.unfilledLearnable.map((u) => ({
                index: u.index,
                label: u.label,
                kind: u.kind,
              }));
              sendResponse({
                ok: true,
                filled: report.filled,
                skipped: report.skipped,
                openQuestions: report.openQuestions,
                unfilledLearnable: report.unfilledLearnable,
              });
              return;
            }
            case "COPILOT_ANSWER_AND_FILL": {
              const fields = collectFields(document);
              let filledCount = 0;
              for (const entry of msg.answers ?? []) {
                const target = fields[entry.index];
                if (target) {
                  fillElement(target.element, entry.answer);
                  filledCount += 1;
                  lastFilled.push({
                    label: target.label,
                    value: entry.answer,
                    index: entry.index,
                  });
                }
              }
              sendResponse({ ok: true, filledCount });
              return;
            }
            case "COPILOT_NEXT": {
              const result = advanceStep(document);
              sendResponse({
                ok: true,
                ...result,
                hasSubmit: hasSubmitButton(document),
              });
              return;
            }
            case "COPILOT_ATTACH": {
              const attached = attachPdfToFileInput(
                document,
                msg.filename ?? "resume.pdf",
                msg.contentBase64 ?? "",
              );
              sendResponse({ ok: true, attached });
              return;
            }
            case "COPILOT_DETECT_EDITS": {
              const fields = collectFields(document);
              const edits: Array<{
                label: string;
                question: string;
                value: string;
              }> = [];
              const seen = new Set<string>();
              const pushEdit = (label: string, value: string): void => {
                const key = `${label}\n${value}`;
                if (seen.has(key)) return;
                seen.add(key);
                edits.push({ label, question: label, value });
              };
              // (a) corrections to fields the copilot filled
              for (const record of lastFilled) {
                const field = fields[record.index];
                if (!field) continue;
                const current = (field.element as HTMLInputElement).value ?? "";
                if (current !== record.value && current.trim() !== "") {
                  pushEdit(record.label, current);
                }
              }
              // (b) answers typed into fields the copilot could not
              //     fill (lack of information) - learnable, and never
              //     sensitive (those are excluded upstream)
              for (const record of lastUnfilled) {
                const field = fields[record.index];
                if (!field) continue;
                const current = (field.element as HTMLInputElement).value ?? "";
                if (current.trim() !== "") {
                  pushEdit(record.label, current);
                }
              }
              // (c) no fill was run: offer remembering values the user
              //     completed by hand in learnable-kind fields
              if (lastFilled.length === 0 && lastUnfilled.length === 0) {
                for (const field of fields) {
                  const kind = classifyField(field.descriptor);
                  if (
                    kind !== "unknown" &&
                    kind !== "dateOfBirth" &&
                    kind !== "phone" &&
                    kind !== "location" &&
                    kind !== "summary"
                  ) {
                    continue;
                  }
                  const current =
                    (field.element as HTMLInputElement).value ?? "";
                  if (current.trim() !== "") pushEdit(field.label, current);
                }
              }
              sendResponse({ ok: true, edits });
              return;
            }
            case "COPILOT_CAPTURE": {
              const ctx = { url: location.href, document };
              const draft = config
                ? { ...config.extractor.extract(ctx), intent: "saved" as const }
                : capturePlatform?.extractPosting(ctx);
              sendResponse({ ok: Boolean(draft), draft: draft ?? null });
              return;
            }
            default:
              sendResponse({
                ok: false,
                error: `Unknown copilot message ${msg.type}`,
              });
          }
        } catch (err) {
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      })();
      return true;
    },
  );
}
