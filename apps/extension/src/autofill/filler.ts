import {
  buildFillPlan,
  classifyField,
  valueForKind,
  type AutofillProfileLike,
  type FieldDescriptor,
  type FieldKind,
} from "./mapper.js";

/**
 * DOM side of copilot autofill (#14). Content scripts only: fills
 * inputs via the native value setter (React-controlled inputs reset
 * plain `.value` writes), dispatches input/change, and classifies
 * Next vs Submit buttons. HARD INVARIANT: this module never clicks a
 * submit button - `findNextButton` whitelists Next/Continue only,
 * and `hasSubmitButton` exists so the driver can STOP before it.
 * Page data is only read via textContent/value - never innerHTML.
 */

export type FillableElement =
  | HTMLInputElement
  | HTMLTextAreaElement
  | HTMLSelectElement;

export interface CollectedField {
  element: FillableElement;
  descriptor: FieldDescriptor;
  label: string;
}

const SKIP_INPUT_TYPES = new Set([
  "hidden",
  "submit",
  "button",
  "image",
  "checkbox",
  "radio",
  "file",
  "reset",
]);

function labelTextFor(el: FillableElement): string {
  const labelledBy = el.getAttribute("aria-labelledby");
  if (labelledBy) {
    const parts = labelledBy
      .split(/\s+/)
      .map(
        (id) => el.ownerDocument.getElementById(id)?.textContent?.trim() ?? "",
      )
      .filter(Boolean);
    if (parts.length > 0) return parts.join(" ");
  }
  const ariaLabel = el.getAttribute("aria-label")?.trim();
  if (ariaLabel) return ariaLabel;
  const labels = (el as HTMLInputElement).labels;
  if (labels && labels.length > 0) {
    return labels[0].textContent?.trim() ?? "";
  }
  const closestLabel = el.closest("label");
  if (closestLabel) return closestLabel.textContent?.trim() ?? "";
  return el.getAttribute("placeholder")?.trim() ?? "";
}

export function collectFields(doc: Document): CollectedField[] {
  const elements = Array.from(
    doc.querySelectorAll<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >("input, textarea, select"),
  );
  const collected: CollectedField[] = [];
  for (const element of elements) {
    if (element.disabled) continue;
    if (element.tagName === "INPUT") {
      const input = element as HTMLInputElement;
      if (SKIP_INPUT_TYPES.has(input.type)) continue;
      if (input.readOnly) continue;
    }
    if (
      element.tagName === "TEXTAREA" &&
      (element as HTMLTextAreaElement).readOnly
    )
      continue;
    const descriptor: FieldDescriptor = {
      label: labelTextFor(element),
      name: element.getAttribute("name") ?? "",
      id: element.id ?? "",
      type:
        element.tagName === "TEXTAREA"
          ? "textarea"
          : ((element as HTMLInputElement).type ?? ""),
      autocomplete: element.getAttribute("autocomplete") ?? "",
      tag:
        element.tagName === "TEXTAREA"
          ? "textarea"
          : element.tagName === "SELECT"
            ? "select"
            : "input",
    };
    collected.push({ element, descriptor, label: descriptor.label });
  }
  return collected;
}

function setNativeValue(el: FillableElement, value: string): void {
  if (el.tagName === "SELECT") {
    const select = el as HTMLSelectElement;
    const hasOption = Array.from(select.options).some((o) => o.value === value);
    if (hasOption) select.value = value;
    return;
  }
  const proto =
    el.tagName === "TEXTAREA"
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) {
    setter.call(el, value);
  } else {
    (el as HTMLInputElement).value = value;
  }
}

export function fillElement(el: FillableElement, value: string): void {
  setNativeValue(el, value);
  el.dispatchEvent(new InputEvent("input", { bubbles: true, data: value }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export interface FillReportEntry {
  label: string;
  kind: FieldKind;
  value: string;
  source: "profile";
}
export interface SkipReportEntry {
  label: string;
  kind: FieldKind;
  reason: "sensitive" | "no-data" | "already-filled";
}
export interface OpenQuestionEntry {
  index: number;
  label: string;
  /** Fingerprint captured at plan time (AUD-14): second-stage fills
   * re-resolve the field by descriptor, never by raw index alone. */
  descriptor: FieldDescriptor;
}

/**
 * Fill every mappable field from the profile. Returns what was
 * filled, what was skipped (sensitive / no-data / already-filled),
 * and open-ended textarea questions for the AI-answer path.
 * Already-filled fields are left untouched unless `overwrite`.
 */
export interface UnfilledLearnableEntry {
  index: number;
  label: string;
  kind: FieldKind;
}

export function fillFromProfile(
  doc: Document,
  profile: AutofillProfileLike,
  options: { overwrite?: boolean } = {},
): {
  filled: FillReportEntry[];
  skipped: SkipReportEntry[];
  openQuestions: OpenQuestionEntry[];
  unfilledLearnable: UnfilledLearnableEntry[];
  fields: CollectedField[];
} {
  const fields = collectFields(doc);
  const descriptors = fields.map((f) => f.descriptor);
  const plan = buildFillPlan(descriptors, profile);
  const plannedByIndex = new Map(plan.map((p) => [p.index, p]));

  const filled: FillReportEntry[] = [];
  const skipped: SkipReportEntry[] = [];
  const openQuestions: OpenQuestionEntry[] = [];
  const unfilledLearnable: UnfilledLearnableEntry[] = [];

  fields.forEach((field, index) => {
    const kind = classifyField(field.descriptor);
    const planned = plannedByIndex.get(index);
    if (planned) {
      const current = (field.element as HTMLInputElement).value ?? "";
      if (current.trim() !== "" && !options.overwrite) {
        skipped.push({ label: field.label, kind, reason: "already-filled" });
        return;
      }
      fillElement(field.element, planned.value);
      filled.push({
        label: field.label,
        kind,
        value: planned.value,
        source: "profile",
      });
      return;
    }
    if (kind === "sensitive") {
      skipped.push({ label: field.label, kind, reason: "sensitive" });
      return;
    }
    if (kind === "phone" || kind === "location") {
      skipped.push({ label: field.label, kind, reason: "no-data" });
      unfilledLearnable.push({ index, label: field.label, kind });
      return;
    }
    // Learnable blanks: fields the extension could not fill for lack
    // of information. If the user types into them, the side panel can
    // offer to remember the answer (sensitive kinds never reach here).
    const learnable =
      kind === "unknown" || kind === "dateOfBirth" || kind === "summary";
    if (learnable) {
      unfilledLearnable.push({ index, label: field.label, kind });
      if (field.descriptor.tag === "textarea" || kind === "dateOfBirth") {
        openQuestions.push({
          index,
          label: field.label,
          descriptor: field.descriptor,
        });
      }
    }
    void valueForKind(kind, profile);
  });

  return { filled, skipped, openQuestions, unfilledLearnable, fields };
}

// --- Next / Submit classification (the hard stop) ---------------------------

export type ButtonAction = "next" | "submit" | "other";

// AUD-01 (audit 2026-12-31): fail closed. Signals are checked
// SEPARATELY (aria-label, visible text, value) — concatenating them
// once let "Next step" + "Submit Application" classify as next. Any
// submit token anywhere in any signal wins over a next signal.
const SUBMIT_TOKEN =
  /\b(submit|send application|submit application|apply(?: now)?|finish|complete application|send)\b/i;
const NEXT_TEXT = /^(next|continue|proceed|review)\b/i;

function buttonSignals(el: HTMLElement): string[] {
  const value =
    el instanceof HTMLInputElement ? (el.getAttribute("value") ?? "") : "";
  return [el.getAttribute("aria-label") ?? "", el.textContent ?? "", value]
    .map((s) => s.trim())
    .filter(Boolean);
}

export function classifyButton(el: HTMLElement): ButtonAction {
  const type = (el as HTMLButtonElement).type;
  if (type === "submit") return "submit";
  const signals = buttonSignals(el);
  if (signals.some((s) => SUBMIT_TOKEN.test(s))) return "submit";
  if (signals.some((s) => NEXT_TEXT.test(s))) return "next";
  return "other";
}

function isVisible(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el);
  return style.display !== "none" && style.visibility !== "hidden";
}

function visibleButtons(scope: Document | HTMLElement): HTMLElement[] {
  const buttons = Array.from(
    scope.querySelectorAll<HTMLElement>("button, input[type='submit']"),
  );
  return buttons.filter(
    (b) => !(b as HTMLButtonElement).disabled && isVisible(b),
  );
}

/** True when a submit control is present on the page (review/final step). */
export function hasSubmitButton(doc: Document): boolean {
  return visibleButtons(doc).some((b) => classifyButton(b) === "submit");
}

/** First whitelisted Next/Continue control, or null. Never a submit. */
export function findNextButton(doc: Document): HTMLElement | null {
  const inForm = doc.querySelector("form");
  const scope: Document | HTMLElement = inForm ?? doc;
  const buttons = Array.from(
    scope.querySelectorAll<HTMLElement>("button, input[type='button']"),
  ).filter((b) => !(b as HTMLButtonElement).disabled && isVisible(b));
  return buttons.find((b) => classifyButton(b) === "next") ?? null;
}

/** Click Next if one exists; otherwise report why the copilot stops.
 * AUD-01: when a submit control is visible on the current step the
 * copilot refuses to advance at all — a "Next/Continue" button on a
 * final/review step may be wired straight to submission. */
export function advanceStep(doc: Document): {
  advanced: boolean;
  stoppedBeforeSubmit: boolean;
} {
  if (hasSubmitButton(doc)) {
    return { advanced: false, stoppedBeforeSubmit: true };
  }
  const next = findNextButton(doc);
  if (next) {
    next.click();
    return { advanced: true, stoppedBeforeSubmit: false };
  }
  return { advanced: false, stoppedBeforeSubmit: false };
}

// --- Resume attach -------------------------------------------------------------

export function attachPdfToFileInput(
  doc: Document,
  filename: string,
  contentBase64: string,
): boolean {
  const input = doc.querySelector<HTMLInputElement>("input[type='file']");
  if (!input) return false;
  const binary = atob(contentBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const file = new File([bytes], filename, { type: "application/pdf" });
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}
