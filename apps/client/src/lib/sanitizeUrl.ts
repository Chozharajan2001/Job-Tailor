/**
 * URL sanitizer for rendering external/user-supplied URLs as anchors.
 * Blocks dangerous schemes (javascript:, data:, vbscript:, file: ...)
 * to prevent XSS via crafted href values.
 *
 * Relative references are parsed against a dummy base and accepted only
 * when they resolve same-origin to that base: a raw startsWith("/") check
 * is bypassable because browsers strip tabs/newlines and treat backslashes
 * as slashes, so "/\t/evil.example" or "/\\evil.example" normalize to the
 * protocol-relative "//evil.example". Both are rejected outright here.
 */
const SAFE_SCHEMES = new Set(["http:", "https:", "mailto:"]);

/** Dummy origin used only as a parse base; it is never rendered. */
const DUMMY_BASE = "https://jobtailor.invalid/";
const DUMMY_ORIGIN = "https://jobtailor.invalid";

/** Absolute URLs carry an explicit scheme; protocol-relative ones do not. */
const EXPLICIT_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Backslashes and C0/DEL control chars (tab, LF, CR, ...) are never
 * legitimate here. Checked by char code rather than a regex literal so
 * the no-control-regex lint rule stays green without a disable comment.
 */
function containsForbiddenChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 0x5c || code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

export function sanitizeUrl(
  url: string | undefined | null,
  fallback = "#",
): string {
  if (!url) return fallback;
  if (containsForbiddenChars(url)) return fallback;

  const trimmed = url.trim();
  if (!trimmed) return fallback;

  let parsed: URL;
  try {
    parsed = new URL(trimmed, DUMMY_BASE);
  } catch {
    return fallback;
  }

  if (parsed.origin === DUMMY_ORIGIN) {
    if (EXPLICIT_SCHEME.test(trimmed)) {
      // Absolute URL aimed at the dummy host itself: keep only its
      // same-origin path/query/fragment, never the dummy host.
      if (!SAFE_SCHEMES.has(parsed.protocol)) return fallback;
      return `${parsed.pathname}${parsed.search}${parsed.hash}` || "/";
    }
    // Genuine relative reference: it resolved against the dummy base,
    // so the browser will resolve it against our own origin too.
    return trimmed;
  }

  if (!SAFE_SCHEMES.has(parsed.protocol)) return fallback;
  // External http(s) URLs are fine only with an explicit scheme. A
  // protocol-relative "//host/path" reference has none and is rejected,
  // preserving the previous behaviour for "//evil.example" inputs.
  if (!EXPLICIT_SCHEME.test(trimmed)) return fallback;
  return parsed.toString();
}
