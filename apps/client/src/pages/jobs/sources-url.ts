/**
 * JobsPage sources-endpoint extraction. Single shared constant for the
 * two /search/sources call sites (create-source POST and the sources
 * list GET). The request bodies differ per caller so only the endpoint
 * string moves here — same split as FEEDBACK_URL. No network, no state.
 */
export const SOURCES_URL = "/search/sources" as const;
