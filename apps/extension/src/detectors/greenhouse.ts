import type { Detector, PageContext } from "../types.js";
import { hasHeadingMatching } from "../utils/text.js";

/**
 * Greenhouse application-submission confirmation (AUD-44).
 *
 * A heading matching CONFIRMATION_COPY is a standalone structural
 * signal. The /thank-you URL is corroboration only: it never fires
 * on its own, it only allows a generic confirmation heading (e.g.
 * "Thank you!") to count. Heading-scoped (#11 hardening): job pages
 * contain these phrases in FAQ/body copy AND always contain heading
 * chrome, so page-level or URL-only checks false-fire on postings.
 */
const CONFIRMATION_COPY =
  /thanks for applying|thank you for applying|application (?:submitted|received|complete|confirmed)|successfully submitted/i;
const GENERIC_CONFIRMATION_HEADING =
  /thank|success|submitted|received|complete|confirmed/i;
const THANK_YOU_URL = /\/thank-?you\/?$/i;

export const greenhouseDetector: Detector = {
  id: "greenhouse",
  isApplicationSubmitted(ctx: PageContext): boolean {
    if (hasHeadingMatching(ctx.document, CONFIRMATION_COPY)) return true;
    if (!THANK_YOU_URL.test(ctx.url)) return false;
    return hasHeadingMatching(ctx.document, GENERIC_CONFIRMATION_HEADING);
  },
};
