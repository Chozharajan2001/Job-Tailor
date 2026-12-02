/**
 * M11: apiBase validation + normalization for the extension.
 *
 * The key itself lives in chrome.storage.local (device-only); this module
 * guards the *server URL* so a pasted `http://evil` value can never become
 * a credential-bearing request target. Plain http is allowed only on
 * loopback (dev: localhost / 127.0.0.1 / ::1) — everything else must be
 * https. Pure functions, unit-tested; the background/options call sites
 * enforce them before any fetch.
 */

function stripBrackets(host: string): string {
  return host.replace(/^\[|\]$/g, "");
}

function isLoopbackHostname(hostname: string): boolean {
  const host = stripBrackets(hostname).toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

export function isValidApiBase(raw: string): boolean {
  const value = raw.trim();
  if (!value) return false;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.protocol === "https:") return true;
  if (parsed.protocol === "http:") return isLoopbackHostname(parsed.hostname);
  return false;
}

export function normalizeApiBase(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}
