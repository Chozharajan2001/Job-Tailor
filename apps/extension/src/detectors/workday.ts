import type { Detector, PageContext } from "../types.js";
import { hasHeadingMatching } from "../utils/text.js";

/**
 * Workday tenants each customize their copy, but every submission lands on
 * a page whose document title or a heading carries a variant of
 * "Application complete / submitted / thank you".
 *
 * Title match is a strong single signal (kept as-is). The body-copy
 * fallback is heading-scoped (#11 hardening): section/main chrome is
 * present on every Workday page, so the previous presence check
 * reduced to a bare copy match anywhere in help text.
 */
const CONFIRMATION_COPY =
  /thank you for (?:your|the) application|application has been (?:submitted|received)/i;

export const workdayDetector: Detector = {
  id: "workday",
  isApplicationSubmitted(ctx: PageContext): boolean {
    const title = ctx.document.title ?? "";
    if (/application (?:complete|submitted|received)/i.test(title)) return true;
    return hasHeadingMatching(ctx.document, CONFIRMATION_COPY);
  },
};
