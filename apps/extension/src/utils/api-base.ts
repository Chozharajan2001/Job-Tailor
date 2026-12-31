/**
 * M11: apiBase validation + normalization for the extension.
 *
 * The key itself lives in chrome.storage.local (device-only); this module
 * guards the *server URL* so a pasted `http://evil` value can never become
 * a credential-bearing request target. Plain http is allowed only on
 * loopback (dev: localhost / 127.0.0.1 / ::1) -- everything else must be
 * https. Pure functions, unit-tested; the background/options call sites
 * enforce them before any fetch.
 *
 * AUD-45: the deployment host is not pinned yet, so any https host stays
 * accepted -- but a base URL is an origin + optional clean path prefix
 * only. Embedded credentials (`https://user:pass@host`), query/fragment
 * smuggling (`?` / `#`), backslash/control-char host tricks, dot-segment
 * or encoded-traversal paths (`..`, `%2e%2e`, `%2f`), and empty path
 * segments (`//`) are rejected. Existing bases keep working: root,
 * `/api/v1`, trailing slash (stripped by normalizeApiBase), and loopback
 * http dev URLs. The options page additionally confirms any origin
 * change with the user before a new origin can receive the API key.
 */

function stripBrackets(host: string): string {
  return host.replace(/^\[|\]$/g, "");
}

function isLoopbackHostname(hostname: string): boolean {
  const host = stripBrackets(hostname).toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

/**
 * Spaces/control chars and backslashes are never legitimate in a pasted
 * base URL. The WHATWG parser silently strips tabs/newlines and treats
 * backslashes as slashes for special schemes, so a raw check is required
 * to stop `https://good\\@evil` style smuggling after parsing.
 */
function containsForbiddenChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f || code === 0x5c) return true;
  }
  return false;
}

/**
 * A `.` / `..` path segment in the raw value, including `%2e` spellings:
 * the WHATWG parser collapses all of them before we ever see pathname.
 */
const RAW_DOT_SEGMENT = /(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)/i;

function hasCleanPath(pathname: string): boolean {
  if (pathname === "/") return true;
  const segments = pathname.split("/").slice(1);
  // One trailing slash is normalized away by normalizeApiBase.
  if (segments.length > 0 && segments[segments.length - 1] === "") {
    segments.pop();
  }
  for (const segment of segments) {
    if (segment === "") return false;
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return false;
    }
    const lower = decoded.toLowerCase();
    if (lower === "." || lower === "..") return false;
    if (decoded.includes("/") || decoded.includes("\\")) return false;
  }
  return true;
}

export function isValidApiBase(raw: string): boolean {
  const value = raw.trim();
  if (!value) return false;
  if (containsForbiddenChars(value)) return false;
  // A base is later concatenated with `/applications/...`; a query or
  // fragment would silently re-target that suffix.
  if (value.includes("?") || value.includes("#")) return false;
  if (RAW_DOT_SEGMENT.test(value)) return false;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.username || parsed.password) return false;
  if (!hasCleanPath(parsed.pathname)) return false;
  if (parsed.protocol === "https:") return true;
  if (parsed.protocol === "http:") return isLoopbackHostname(parsed.hostname);
  return false;
}

export function normalizeApiBase(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

/** Origin (`scheme://host[:port]`) of a base URL, or null if unparseable. */
export function apiBaseOrigin(raw: string): string | null {
  try {
    return new URL(raw.trim()).origin;
  } catch {
    return null;
  }
}

/**
 * True when `nextRaw` carries a non-empty origin different from the
 * origin of `previousRaw` (including first-ever setup, where previous
 * is empty/unparseable). Clearing the base (empty next) is not a change
 * to a new origin and returns false.
 */
export function hasApiBaseOriginChanged(
  previousRaw: string,
  nextRaw: string,
): boolean {
  const next = apiBaseOrigin(nextRaw);
  if (!next) return false;
  return apiBaseOrigin(previousRaw) !== next;
}
