export interface IngestRequest {
  url: string;
  body: { url: string };
}

/**
 * JobsPage ingest-request extraction. Pure helper: raw URL in, POST
 * request out. Verbatim endpoint and body from the page's
 * ingestUrlMutation (endpoint fixed, body carries the raw input —
 * validation lives in WatchesPanel/ingest form, not here). Pairs with
 * buildIngestSuccessMessage/buildIngestErrorMessage. No network.
 */
export function buildIngestRequest(url: string): IngestRequest {
  return {
    url: "/search/ingest/url",
    body: { url },
  };
}
