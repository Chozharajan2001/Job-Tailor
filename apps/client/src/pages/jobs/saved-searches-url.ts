/**
 * JobsPage saved-searches extraction. Single shared constant for the
 * two /search/saved call sites (list GET + create POST). The
 * per-search DELETE lives at a different path and stays in
 * saved-search-delete-url; request bodies differ per caller so only
 * the shared endpoint string moves here — same split as
 * SOURCES_URL / JOBS_URL / FEEDBACK_URL. No network, no state.
 */
export const SAVED_SEARCHES_URL = "/search/saved" as const;
