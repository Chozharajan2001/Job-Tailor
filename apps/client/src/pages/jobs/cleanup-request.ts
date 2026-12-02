export interface CleanupRequest {
  url: string;
  body: Record<string, never>;
}

/**
 * JobsPage cleanup extraction. Pure helper: no input, POST request
 * out. Verbatim endpoint and empty body from the page's
 * runCleanupMutation. No network, no state.
 */
export function buildCleanupRequest(): CleanupRequest {
  return {
    url: "/search/cleanup",
    body: {},
  };
}
