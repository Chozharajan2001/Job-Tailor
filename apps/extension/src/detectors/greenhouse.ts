import type { Detector, PageContext } from "../types.js";
import { hasHeadingMatching } from "../utils/text.js";

/**
 * Greenhouse application-submission confirmation. Two independent signals
 * (either wins):
 *  1. URL ends in /thank-you (the board's post-submit page)
 *  2. A heading carrying the confirmation copy ("Thanks for applying",
 *     "Application submitted", ...). Heading-scoped (#11 hardening):
 *     job pages contain those phrases in FAQ/body copy AND always
 *     contain h1/main chrome, so the previous body-copy + any-heading
 *     check false-fired on posting pages.
 */
const CONFIRMATION_COPY =
  /thanks for applying|application (?:submitted|received|complete)/i;

export const greenhouseDetector: Detector = {
  id: "greenhouse",
  isApplicationSubmitted(ctx: PageContext): boolean {
    if (/\/thank-?you\/?$/i.test(ctx.url)) return true;
    return hasHeadingMatching(ctx.document, CONFIRMATION_COPY);
  },
};
