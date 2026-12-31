import type { Detector, PageContext } from "../types.js";
import { hasHeadingMatching } from "../utils/text.js";

/**
 * Ashby application-submission confirmation (AUD-44).
 *
 * A heading matching CONFIRMATION_COPY is a standalone structural
 * signal. The /applications/success/ URL is corroboration only: it
 * never fires on its own, it only allows a generic confirmation
 * heading (e.g. "Thank you!") to count. Heading-scoped (#11
 * hardening): posting pages always have main/h1/form chrome, so a
 * bare body-copy or URL-only check false-fires on posting pages.
 */
const CONFIRMATION_COPY =
  /application (?:submitted|received|complete|confirmed)|thank you for applying|thanks for applying|successfully submitted/i;
const GENERIC_CONFIRMATION_HEADING =
  /thank|success|submitted|received|complete|confirmed/i;
const SUCCESS_URL = /\/applications\/success\//i;

export const ashbyDetector: Detector = {
  id: "ashby",
  isApplicationSubmitted(ctx: PageContext): boolean {
    if (hasHeadingMatching(ctx.document, CONFIRMATION_COPY)) return true;
    if (!SUCCESS_URL.test(ctx.url)) return false;
    return hasHeadingMatching(ctx.document, GENERIC_CONFIRMATION_HEADING);
  },
};
