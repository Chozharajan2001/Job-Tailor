import type { Detector, PageContext } from "../types.js";
import { hasHeadingMatching } from "../utils/text.js";

/**
 * Lever application-submission confirmation (AUD-44).
 *
 * A heading matching CONFIRMATION_COPY is a standalone structural
 * signal. The /thank-you URL is corroboration only: it never fires
 * on its own, it only allows a generic confirmation heading (e.g.
 * "Thank you!") to count. The application <form> itself is NOT a
 * marker: it exists on the posting page before submit.
 */
const CONFIRMATION_COPY =
  /thanks for your application|thank you for your application|thanks for applying|thank you for applying|application (?:submitted|received|complete|confirmed)|successfully submitted/i;
const GENERIC_CONFIRMATION_HEADING =
  /thank|success|submitted|received|complete|confirmed/i;
const THANK_YOU_URL = /\/thank-?you\/?$/i;

export const leverDetector: Detector = {
  id: "lever",
  isApplicationSubmitted(ctx: PageContext): boolean {
    if (hasHeadingMatching(ctx.document, CONFIRMATION_COPY)) return true;
    if (!THANK_YOU_URL.test(ctx.url)) return false;
    return hasHeadingMatching(ctx.document, GENERIC_CONFIRMATION_HEADING);
  },
};
