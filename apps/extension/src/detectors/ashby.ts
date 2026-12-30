import type { Detector, PageContext } from "../types.js";
import { hasHeadingMatching } from "../utils/text.js";

/**
 * Ashby applications confirm at /applications/success/<id> (and the
 * legacy /job-posting pages redirect there after submit). The
 * body-copy fallback is heading-scoped (#11 hardening): posting
 * pages always have main/h1/form chrome, so the previous
 * any-of-those-present check reduced to a bare body copy match.
 */
const CONFIRMATION_COPY =
  /application (?:submitted|received|complete)|thank you for applying/i;

export const ashbyDetector: Detector = {
  id: "ashby",
  isApplicationSubmitted(ctx: PageContext): boolean {
    if (/\/applications\/success\//i.test(ctx.url)) return true;
    return hasHeadingMatching(ctx.document, CONFIRMATION_COPY);
  },
};
