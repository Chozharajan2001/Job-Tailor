import type { Detector, PageContext } from "../types.js";
import { hasHeadingMatching } from "../utils/text.js";

/**
 * Lever confirmation pages live at /<company>/<postingId>/thank-you.
 * Older Lever hosts also show a "Thanks for your application" block -
 * that copy only counts when a heading carries it (#11 hardening).
 * The application <form> itself is NOT a marker: it exists on the
 * posting page before submit, which is exactly the false positive
 * the previous selector list invited.
 */
const CONFIRMATION_COPY =
  /thanks for your application|application (?:submitted|received|complete)/i;

export const leverDetector: Detector = {
  id: "lever",
  isApplicationSubmitted(ctx: PageContext): boolean {
    if (/\/thank-?you\/?$/i.test(ctx.url)) return true;
    return hasHeadingMatching(ctx.document, CONFIRMATION_COPY);
  },
};
