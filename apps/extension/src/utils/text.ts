/**
 * Shared text helpers for extractors. Not a general HTML parser — job pages
 * use a narrow tag subset, and the output feeds a plain-text field.
 */
export function htmlToText(html: string): string {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** "stripe" → "Stripe", "acme-tools" → "Acme Tools". */
export function humanizeSlug(slug: string): string {
  return slug
    .split(/[-_%]/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * True when any heading element (h1-h3 or role=heading) carries text
 * matching `pattern`. Confirmation copy scoped to a heading is the
 * structural signal detectors rely on (#11 hardening): job pages
 * routinely contain the same phrases in FAQs/body copy and always
 * contain h1/form/main chrome, so page-level presence checks fire on
 * posting pages. Heading text is the part a confirmation page styles
 * as its headline.
 */
export function hasHeadingMatching(doc: Document, pattern: RegExp): boolean {
  const headings = doc.querySelectorAll("h1,h2,h3,[role='heading']");
  return Array.from(headings).some((h) => pattern.test(h.textContent ?? ""));
}
