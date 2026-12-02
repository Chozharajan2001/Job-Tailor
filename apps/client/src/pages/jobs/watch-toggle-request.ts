export interface WatchToggleParams {
  id: string;
  isEnabled: boolean;
}

export interface WatchToggleRequest {
  url: string;
  body: { isEnabled: boolean };
}

/**
 * JobsPage watch-toggle extraction. Pure helper: toggle params in,
 * PATCH request out. Verbatim endpoint and body from the page's
 * toggleWatchMutation (URL interpolates the watch id, body carries
 * the flag). Mirrors buildTrustRequest. No network, no state.
 */
export function buildWatchToggleRequest({
  id,
  isEnabled,
}: WatchToggleParams): WatchToggleRequest {
  return {
    url: `/search/watches/${id}`,
    body: { isEnabled },
  };
}
