export interface TrustRequestParams {
  id: string;
  trustScore: number;
}

export interface TrustRequest {
  url: string;
  body: { trustScore: number };
}

/**
 * JobsPage trust-request extraction. Pure helper: trust override in,
 * POST request out. Verbatim endpoint and body from the page's
 * updateTrustMutation (URL interpolates the source id, body carries
 * the score). No network, no state.
 */
export function buildTrustRequest({
  id,
  trustScore,
}: TrustRequestParams): TrustRequest {
  return {
    url: `/search/sources/${id}/trust`,
    body: { trustScore },
  };
}
