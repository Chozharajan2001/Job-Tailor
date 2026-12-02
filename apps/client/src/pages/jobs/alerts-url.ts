/**
 * JobsPage alerts extraction. Single shared constant for the
 * /search/alerts collection (list GET). The per-alert PATCH lives in
 * alert-read-url and derives from this base; the dismiss-all PATCH
 * stays inline in the page (single use, no helper). Same split as
 * SAVED_SEARCHES_URL / WATCHES_URL / JOBS_URL. No network, no state.
 */
export const ALERTS_URL = "/search/alerts" as const;
