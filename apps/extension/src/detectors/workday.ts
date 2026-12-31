import type { Detector, PageContext } from "../types.js";
import { hasHeadingMatching } from "../utils/text.js";

/**
 * Workday application-submission confirmation (AUD-44).
 *
 * Tenants customize their copy, but a heading matching
 * CONFIRMATION_COPY is required in every case. The document title
 * ("Application complete/submitted/...") is corroboration only: it
 * never fires on its own, it only allows a generic confirmation
 * heading (e.g. "Thank you!") to count. Heading-scoped (#11
 * hardening): section/main chrome and help-text copy are present on
 * every Workday page, so title-only or body-copy checks false-fire.
 */
const CONFIRMATION_COPY =
  /thank you for (?:your|the) application|thanks for (?:applying|your application)|application (?:complete|submitted|received|confirmed)|application has been (?:submitted|received|complete)|successfully submitted/i;
const GENERIC_CONFIRMATION_HEADING =
  /thank|success|submitted|received|complete|confirmed/i;
const TITLE_SIGNAL = /application (?:complete|submitted|received|confirmed)/i;

export const workdayDetector: Detector = {
  id: "workday",
  isApplicationSubmitted(ctx: PageContext): boolean {
    if (hasHeadingMatching(ctx.document, CONFIRMATION_COPY)) return true;
    const title = ctx.document.title ?? "";
    if (!TITLE_SIGNAL.test(title)) return false;
    return hasHeadingMatching(ctx.document, GENERIC_CONFIRMATION_HEADING);
  },
};
