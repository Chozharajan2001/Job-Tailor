/**
 * JobsPage watches extraction. Single shared constant for the
 * two /search/watches collection call sites (list GET + create POST).
 * Per-watch PATCH/DELETE interpolate the id and stay in
 * watch-toggle-request / watch-delete-url; request bodies differ per
 * caller so only the shared endpoint string moves here — same split
 * as SAVED_SEARCHES_URL / SOURCES_URL / JOBS_URL. No network, no state.
 */
export const WATCHES_URL = "/search/watches" as const;
