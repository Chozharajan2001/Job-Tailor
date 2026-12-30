import type { ApplicationDraft, PageContext } from "../types.js";
import { htmlToText } from "../utils/text.js";

/**
 * Read-only posting capture for job-board domains (#14 v2).
 * Capture = user-invoked extraction of title/company/JD from the
 * posting DOM, saved with intent "saved". No clicking, no Easy Apply
 * automation, no execution of page JS. Selectors are defensive
 * chains (specific testid/class first, structural fallbacks after)
 * because board DOMs drift - the manual real-DOM phase verifies them.
 */
function textOf(doc: Document, selectors: string[]): string {
  for (const selector of selectors) {
    try {
      const el = doc.querySelector(selector);
      const text = el?.textContent?.trim();
      if (text) return text;
    } catch {
      // Invalid selector in the chain - fall through to the next.
    }
  }
  return "";
}

function jdTextOf(doc: Document, selectors: string[]): string {
  for (const selector of selectors) {
    try {
      const el = doc.querySelector(selector);
      if (el) {
        const text = htmlToText(el.innerHTML).trim();
        if (text.length > 20) return text;
      }
    } catch {
      // fall through
    }
  }
  const main = doc.querySelector("main");
  return main ? htmlToText(main.innerHTML).trim() : "";
}

function draft(
  ctx: PageContext,
  platform: ApplicationDraft["platform"],
  companyName: string,
  jobTitle: string,
  jdRawText: string,
): ApplicationDraft {
  return {
    platform,
    sourceUrl: ctx.url,
    companyName: companyName || "Unknown company",
    jobTitle: jobTitle || docTitle(ctx) || "Untitled role",
    jdRawText: jdRawText.slice(0, 20000),
    detectedAt: new Date().toISOString(),
    intent: "saved",
  };
}

function docTitle(ctx: PageContext): string {
  return ctx.document.title.replace(/\s*\|\s*.*$/, "").trim();
}

export function extractLinkedinPosting(ctx: PageContext): ApplicationDraft {
  const doc = ctx.document;
  const title = textOf(doc, [
    ".job-details-jobs-unified-top-card__job-title h1",
    ".jobs-unified-top-card__job-title",
    "h1",
  ]);
  const company = textOf(doc, [
    ".job-details-jobs-unified-top-card__company-name a",
    ".jobs-unified-top-card__company-name",
    "[data-testid='job-details-company-name']",
  ]);
  const jd = jdTextOf(doc, [
    ".jobs-description__container",
    "#job-details",
    "[data-testid='job-details']",
    ".jobs-box__html-content",
  ]);
  return draft(ctx, "linkedin", company, title, jd);
}

export function extractIndeedPosting(ctx: PageContext): ApplicationDraft {
  const doc = ctx.document;
  const title = textOf(doc, [
    "h1.jobsearch-JobInfoHeader-title",
    "[data-testid='jobsearch-JobInfoHeaderTitle']",
    "h1",
  ]);
  const company = textOf(doc, [
    "[data-testid='inlineHeader-companyName']",
    "div.jobsearch-CompanyInfoContainer span",
  ]);
  const jd = jdTextOf(doc, [
    "#jobDescriptionText",
    "#jobDescriptionPage",
    "main",
  ]);
  return draft(ctx, "indeed", company, title, jd);
}

export function extractNaukriPosting(ctx: PageContext): ApplicationDraft {
  const doc = ctx.document;
  const title = textOf(doc, [
    ".styles_jd-header-title-wrapper h1",
    ".jd-header h1",
    "h1",
  ]);
  const company = textOf(doc, [
    ".styles_jd-header-comp__row a",
    ".styles_jd-header-comp__row span",
  ]);
  const jd = jdTextOf(doc, [
    "#jobDescription1",
    ".styles_job-desc-container",
    ".job-desc",
  ]);
  return draft(ctx, "naukri", company, title, jd);
}

/** Generic board heuristic: first h1 + a company-ish subtitle + main text. */
export function extractGenericPosting(
  ctx: PageContext,
  platform: ApplicationDraft["platform"] = "generic",
): ApplicationDraft {
  const doc = ctx.document;
  const title =
    textOf(doc, ["h1"]) ||
    doc
      .querySelector('meta[property="og:title"]')
      ?.getAttribute("content")
      ?.trim() ||
    "";
  const company = textOf(doc, [
    '[data-testid*="company"]',
    ".company",
    '[class*="company-name"]',
  ]);
  const jd = jdTextOf(doc, ["article", "main"]);
  return draft(ctx, platform, company, title, jd);
}
