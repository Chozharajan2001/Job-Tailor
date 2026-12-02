import type { Detector, PageContext } from "../types.js";

/**
 * Workday tenants each customize their copy, but every submission lands on
 * a page whose document title or body carries a variant of "Application
 * complete / submitted / thank you", and the URL gains /apply/ or
 * jobApplication state.
 *
 * Title match is a strong single signal (kept as-is). Body-copy matches
 * need a structural Workday marker (M12: data-automation-id, section, or
 * heading) so unrelated help text cannot fire the detector.
 */
export const workdayDetector: Detector = {
  id: "workday",
  isApplicationSubmitted(ctx: PageContext): boolean {
    const title = ctx.document.title ?? "";
    if (/application (?:complete|submitted|received)/i.test(title)) return true;
    const text = ctx.document.body?.innerText ?? "";
    if (
      !/thank you for (?:your|the) application|application has been (?:submitted|received)/i.test(
        text,
      )
    )
      return false;
    return (
      ctx.document.querySelector("[data-automation-id],section,h1,main") !==
      null
    );
  },
};
