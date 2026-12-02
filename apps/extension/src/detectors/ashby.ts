import type { Detector, PageContext } from "../types.js";

/**
 * Ashby applications confirm at /applications/success/<id> (and the
 * legacy /job-posting pages redirect there after submit). Copy matches need
 * a structural page marker (M12) — bare text in an unrelated block is not
 * a submission.
 */
export const ashbyDetector: Detector = {
  id: "ashby",
  isApplicationSubmitted(ctx: PageContext): boolean {
    if (/\/applications\/success\//i.test(ctx.url)) return true;
    const text = ctx.document.body?.innerText ?? "";
    if (
      !/application (?:submitted|received|complete)|thank you for applying/i.test(
        text,
      )
    )
      return false;
    return ctx.document.querySelector("main,h1,h2,form,[data-testid]") !== null;
  },
};
