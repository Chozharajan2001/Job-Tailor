import type { Detector, PageContext } from "../types.js";

/**
 * Lever confirmation pages live at /<company>/<postingId>/thank-you.
 * Older Lever hosts also show a "Thanks for your application" block — that
 * copy match needs a structural application-page marker (M12) so FAQ-style
 * copy elsewhere on the board cannot fire the detector.
 */
export const leverDetector: Detector = {
  id: "lever",
  isApplicationSubmitted(ctx: PageContext): boolean {
    if (/\/thank-?you\/?$/i.test(ctx.url)) return true;
    const text = ctx.document.body?.innerText ?? "";
    if (
      !/thanks for your application|application (?:submitted|received|complete)/i.test(
        text,
      )
    )
      return false;
    return (
      ctx.document.querySelector(
        ".posting-name,.posting,.application-form,form,h1,h2,h3",
      ) !== null
    );
  },
};
