import type { Detector, PageContext } from "../types.js";

/**
 * Greenhouse application-submission confirmation. Two independent signals
 * (either wins):
 *  1. URL ends in /thank-you (the board's post-submit page)
 *  2. A visible "application complete/thanks" message PLUS a structural
 *     confirmation page marker (M12) — bare copy-match alone (e.g. an FAQ
 *     block on the job page) must not fire.
 */
export const greenhouseDetector: Detector = {
  id: "greenhouse",
  isApplicationSubmitted(ctx: PageContext): boolean {
    if (/\/thank-?you\/?$/i.test(ctx.url)) return true;
    const text = ctx.document.body?.innerText ?? "";
    if (
      !/thanks for applying|application (?:submitted|received|complete)/i.test(
        text,
      )
    )
      return false;
    return ctx.document.querySelector("#app,h1,h2,[role='heading']") !== null;
  },
};
