import {
  buildSearchClickPayload,
  type SearchJobLike,
} from "./search-click-payload";

export interface AnalyticsClickRequest {
  url: string;
  body: { canonicalJobId: string };
}

/**
 * JobsPage analytics-click extraction. Pure helper: viewed job in,
 * POST request or null out. Composes buildSearchClickPayload (null
 * when there is nothing to track) with the endpoint verbatim from
 * the page's handleViewSearchJob. Mirrors buildCreateWatchRequest.
 * No network, no state.
 */
export function buildAnalyticsClickRequest(
  job: SearchJobLike | null | undefined,
): AnalyticsClickRequest | null {
  const body = buildSearchClickPayload(job);
  if (!body) return null;
  return {
    url: "/search/analytics/click",
    body,
  };
}
